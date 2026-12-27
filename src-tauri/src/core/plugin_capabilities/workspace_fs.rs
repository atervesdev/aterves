use std::collections::HashMap;
use std::fs::{self, File};
use std::io::Read;
use std::path::{Path, PathBuf};

use rusqlite::params;
use serde::Serialize;
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Manager, State};

use crate::core::db::{canonicalize_dir, normalize_win_path, resolve_stored_path, AppState};
use crate::core::fs_ops::unique_path_in_dir;
use crate::core::plugin_host::{
    ensure_within_workspace_read, require_any_plugin_permission, require_plugin_permission,
    resolve_safe_relative,
};
use crate::core::updater::hex_encode_lower;
use crate::modules::explorer::classify_file;

use super::MAX_PROCESS_OUTPUT_BYTES;

const MAX_WALK_FILES: usize = 50_000;
const MAX_HASH_BATCH: usize = 2_000;

pub(super) fn workspace_root_for_id(state: &AppState, workspace_id: &str) -> Result<PathBuf, String> {
    let conn = state
        .db
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;
    let stored: String = conn
        .query_row(
            "SELECT path FROM workspaces WHERE id = ?1",
            params![workspace_id],
            |row| row.get(0),
        )
        .map_err(|_| "Workspace not found".to_string())?;
    let root = resolve_stored_path(&stored);
    if !root.is_dir() {
        return Err("Workspace directory does not exist".to_string());
    }
    Ok(root)
}

pub(super) fn resolve_workspace_sub_dir(ws_root: &Path, rel_dir: Option<&str>) -> PathBuf {
    let Some(raw) = rel_dir.map(str::trim).filter(|s| !s.is_empty()) else {
        return ws_root.to_path_buf();
    };
    let clean = raw.replace('\\', "/");
    let mut target = ws_root.to_path_buf();
    for seg in clean.split('/') {
        if seg.is_empty() || seg == "." || seg == ".." {
            continue;
        }
        target.push(seg);
    }
    if target.is_dir() {
        target
    } else {
        ws_root.to_path_buf()
    }
}

pub(super) fn find_enclosing_marker_dir(
    start: &Path,
    stop_at: &Path,
    marker: &str,
) -> Option<PathBuf> {
    let clean_marker = marker.trim();
    if clean_marker.is_empty()
        || clean_marker.contains('/')
        || clean_marker.contains('\\')
        || clean_marker == "."
        || clean_marker == ".."
    {
        return None;
    }
    let mut cur = start.to_path_buf();
    loop {
        if cur.join(clean_marker).exists() {
            return Some(cur);
        }
        if cur == stop_at {
            break;
        }
        if !cur.pop() || !cur.starts_with(stop_at) {
            break;
        }
    }
    None
}

fn to_rel_posix(ws_root: &Path, path: &Path) -> String {
    path.strip_prefix(ws_root)
        .ok()
        .map(|p| p.to_string_lossy().replace('\\', "/"))
        .unwrap_or_default()
}

// ============================================================================
// 2. Workspace Scan, Batch Hashing & Extended Workspace FS (`fs:workspace-*`)
// ============================================================================

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginWalkedFileDto {
    pub name: String,
    pub rel_path: String,
    pub path: String,
    pub ext: String,
    pub category: String,
    pub bytes: u64,
    pub modified_unix: i64,
    pub modified: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginWalkWorkspaceDto {
    pub total_folders: usize,
    pub files: Vec<PluginWalkedFileDto>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginDirEntryDto {
    pub name: String,
    pub rel_path: String,
    pub is_dir: bool,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginPathStatDto {
    pub exists: bool,
    pub is_file: bool,
    pub is_dir: bool,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginWriteUniqueResultDto {
    pub rel_path: String,
    pub full_path: String,
}

fn should_skip_walk_dir(name: &str, include_ignored: bool) -> bool {
    if include_ignored {
        return name == ".git";
    }
    name.starts_with('.')
        || matches!(
            name,
            "node_modules" | "target" | "dist" | "build" | "__pycache__" | ".next" | ".venv"
        )
}

fn format_modified_meta(meta: &fs::Metadata) -> (i64, String) {
    let ts = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    let label = chrono::DateTime::from_timestamp(ts, 0)
        .map(|dt| dt.format("%Y-%m-%d %H:%M").to_string())
        .unwrap_or_default();
    (ts, label)
}

fn walk_workspace_recursive(
    root: &Path,
    dir: &Path,
    depth: usize,
    max_depth: usize,
    max_files: usize,
    include_ignored: bool,
    total_folders: &mut usize,
    out: &mut Vec<PluginWalkedFileDto>,
) {
    if depth > max_depth || out.len() >= max_files {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        if out.len() >= max_files {
            break;
        }
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        let Ok(ft) = entry.file_type() else {
            continue;
        };
        if ft.is_symlink() {
            continue;
        }
        if ft.is_dir() {
            if should_skip_walk_dir(&name, include_ignored) {
                continue;
            }
            *total_folders += 1;
            walk_workspace_recursive(
                root,
                &path,
                depth + 1,
                max_depth,
                max_files,
                include_ignored,
                total_folders,
                out,
            );
        } else if ft.is_file() {
            let Ok(meta) = entry.metadata() else {
                continue;
            };
            let bytes = meta.len();
            let rel_path = to_rel_posix(root, &path);
            let ext = path
                .extension()
                .map(|e| e.to_string_lossy().to_lowercase())
                .unwrap_or_default();
            let category = classify_file(&ext, false).to_string();
            let (modified_unix, modified) = format_modified_meta(&meta);
            out.push(PluginWalkedFileDto {
                name,
                rel_path,
                path: path.to_string_lossy().to_string(),
                ext: ext.to_uppercase(),
                category,
                bytes,
                modified_unix,
                modified,
            });
        }
    }
}

#[tauri::command]
pub async fn plugin_fs_walk_workspace(
    app: AppHandle,
    plugin_id: String,
    workspace_id: String,
    include_ignored: Option<bool>,
    max_depth: Option<usize>,
    max_files: Option<usize>,
) -> Result<PluginWalkWorkspaceDto, String> {
    require_plugin_permission(&plugin_id, "fs:workspace-scan")?;
    let depth_lim = max_depth.unwrap_or(12).clamp(1, 16);
    let file_lim = max_files.unwrap_or(30_000).clamp(100, MAX_WALK_FILES);
    let inc_ign = include_ignored.unwrap_or(false);

    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let root = workspace_root_for_id(&state, &workspace_id)?;
        let mut total_folders = 0usize;
        let mut files = Vec::new();
        walk_workspace_recursive(
            &root,
            &root,
            0,
            depth_lim,
            file_lim,
            inc_ign,
            &mut total_folders,
            &mut files,
        );
        Ok(PluginWalkWorkspaceDto {
            total_folders,
            files,
        })
    })
    .await
    .map_err(|e| format!("Workspace walk failed: {e}"))?
}

fn sha256_file_bounded(path: &Path, max_bytes: Option<usize>) -> Result<String, String> {
    let mut f = File::open(path).map_err(|e| format!("open failed: {e}"))?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 65536];
    let mut read_total = 0usize;
    loop {
        let to_read = match max_bytes {
            Some(lim) if read_total >= lim => break,
            Some(lim) => (lim - read_total).min(buf.len()),
            None => buf.len(),
        };
        let n = f
            .read(&mut buf[..to_read])
            .map_err(|e| format!("read failed: {e}"))?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
        read_total += n;
    }
    Ok(hex_encode_lower(&hasher.finalize()))
}

#[tauri::command]
pub async fn plugin_fs_hash_files(
    app: AppHandle,
    plugin_id: String,
    workspace_id: String,
    rel_paths: Vec<String>,
    max_bytes: Option<usize>,
) -> Result<HashMap<String, String>, String> {
    require_plugin_permission(&plugin_id, "fs:workspace-scan")?;
    if rel_paths.len() > MAX_HASH_BATCH {
        return Err(format!(
            "Cannot hash more than {MAX_HASH_BATCH} files per batch"
        ));
    }

    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let root = workspace_root_for_id(&state, &workspace_id)?;
        let mut out = HashMap::with_capacity(rel_paths.len());
        for rel in rel_paths {
            if let Ok(full) = ensure_within_workspace_read(&root, &rel) {
                if full.is_file() {
                    if let Ok(digest) = sha256_file_bounded(&full, max_bytes) {
                        out.insert(rel, digest);
                    }
                }
            }
        }
        Ok(out)
    })
    .await
    .map_err(|e| format!("Hash batch failed: {e}"))?
}

#[tauri::command]
pub fn plugin_fs_list_dir(
    state: State<'_, AppState>,
    plugin_id: String,
    workspace_id: String,
    rel_dir: Option<String>,
) -> Result<Vec<PluginDirEntryDto>, String> {
    require_plugin_permission(&plugin_id, "fs:workspace-read")?;
    let root = workspace_root_for_id(&state, &workspace_id)?;
    let target = match rel_dir.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        Some(rel) => ensure_within_workspace_read(&root, rel)?,
        None => canonicalize_dir(&root),
    };
    if !target.is_dir() {
        return Ok(Vec::new());
    }
    let canonical_root = canonicalize_dir(&root);
    let mut out = Vec::new();
    let entries = fs::read_dir(&target).map_err(|e| format!("Failed reading directory: {e}"))?;
    for entry in entries.flatten() {
        let Ok(ft) = entry.file_type() else {
            continue;
        };
        if ft.is_symlink() {
            continue;
        }
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        let size_bytes = entry.metadata().map(|m| m.len()).unwrap_or(0);
        let rel_path = to_rel_posix(&canonical_root, &path);
        out.push(PluginDirEntryDto {
            name,
            rel_path,
            is_dir: ft.is_dir(),
            size_bytes,
        });
    }
    out.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(out)
}

#[tauri::command]
pub fn plugin_fs_stat_path(
    state: State<'_, AppState>,
    plugin_id: String,
    workspace_id: String,
    rel_path: String,
) -> Result<PluginPathStatDto, String> {
    require_plugin_permission(&plugin_id, "fs:workspace-read")?;
    let root = workspace_root_for_id(&state, &workspace_id)?;
    let canonical_root = canonicalize_dir(&root);
    let candidate = resolve_safe_relative(&canonical_root, &rel_path)?;
    if !candidate.exists() {
        return Ok(PluginPathStatDto {
            exists: false,
            is_file: false,
            is_dir: false,
            size_bytes: 0,
        });
    }
    let canonical_target = PathBuf::from(normalize_win_path(
        &candidate
            .canonicalize()
            .map_err(|e| format!("Failed to resolve path: {e}"))?,
    ));
    if !canonical_target.starts_with(&canonical_root) {
        return Err("Resolved path escapes workspace root".to_string());
    }
    let meta = fs::metadata(&canonical_target).map_err(|e| e.to_string())?;
    Ok(PluginPathStatDto {
        exists: true,
        is_file: meta.is_file(),
        is_dir: meta.is_dir(),
        size_bytes: meta.len(),
    })
}

#[tauri::command]
pub fn plugin_fs_find_enclosing(
    state: State<'_, AppState>,
    plugin_id: String,
    workspace_id: String,
    rel_dir: Option<String>,
    marker: String,
) -> Result<Option<String>, String> {
    require_plugin_permission(&plugin_id, "fs:workspace-read")?;
    let root = workspace_root_for_id(&state, &workspace_id)?;
    let start = resolve_workspace_sub_dir(&root, rel_dir.as_deref());
    Ok(find_enclosing_marker_dir(&start, &root, &marker).map(|p| to_rel_posix(&root, &p)))
}

#[tauri::command]
pub fn plugin_fs_write_unique_text(
    state: State<'_, AppState>,
    plugin_id: String,
    workspace_id: String,
    rel_dir: Option<String>,
    filename: String,
    fallback_stem: Option<String>,
    content: String,
) -> Result<PluginWriteUniqueResultDto, String> {
    require_plugin_permission(&plugin_id, "fs:workspace-write")?;
    if content.len() > MAX_PROCESS_OUTPUT_BYTES {
        return Err("File content exceeds 8 MiB limit".to_string());
    }
    let clean_name = filename.trim();
    if clean_name.is_empty() || clean_name.contains('/') || clean_name.contains('\\') {
        return Err("Filename must not contain folder separators".to_string());
    }
    let root = workspace_root_for_id(&state, &workspace_id)?;
    let target_dir = resolve_workspace_sub_dir(&root, rel_dir.as_deref());
    let fallback = fallback_stem.as_deref().unwrap_or("file");
    let (_, dest) = unique_path_in_dir(&target_dir, clean_name, fallback);
    fs::write(&dest, content.as_bytes()).map_err(|e| format!("Failed writing file: {e}"))?;
    Ok(PluginWriteUniqueResultDto {
        rel_path: to_rel_posix(&root, &dest),
        full_path: dest.to_string_lossy().to_string(),
    })
}

#[tauri::command]
pub fn plugin_fs_resolve_workspace_path(
    state: State<'_, AppState>,
    plugin_id: String,
    workspace_id: String,
    rel_path: Option<String>,
    create_dir: Option<bool>,
) -> Result<String, String> {
    require_any_plugin_permission(
        &plugin_id,
        &[
            "fs:workspace-read",
            "fs:workspace-write",
            "process:yt-dlp",
            "process:git",
            "process:ffmpeg",
            "process:waifu2x",
        ],
    )?;
    let root = workspace_root_for_id(&state, &workspace_id)?;
    let canonical_root = canonicalize_dir(&root);
    let target = match rel_path.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        Some(rel) => resolve_safe_relative(&canonical_root, rel)?,
        None => canonical_root,
    };
    if create_dir.unwrap_or(false) {
        fs::create_dir_all(&target).map_err(|e| format!("Failed creating directory: {e}"))?;
    }
    Ok(target.to_string_lossy().to_string())
}
