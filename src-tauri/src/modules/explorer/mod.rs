use std::collections::HashMap;
use std::fs::{self, File};
use std::io::Read;
use std::path::{Component, Path, PathBuf};
use std::process::Command;

use chrono::{DateTime, Local};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

use crate::core::db::{new_id, now_unix, resolve_stored_path, AppState};
use crate::core::file_identity::{
    capture_fingerprint, has_meaningful_metadata, reconcile_workspace_files_with_db,
    rewrite_related_file_paths, stamp_file_fingerprint, ReconcileResultDto, RelinkedRecordDto,
};
use crate::core::fs_ops::{
    copy_path_with_progress, move_path_with_progress, unique_path_in_dir,
};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaSpecsDto {
    #[serde(default)]
    pub format: Option<String>,
    #[serde(default)]
    pub audio: Option<String>,
    #[serde(default)]
    pub subtitle_tracks: Vec<String>,
    pub resolution: Option<String>,
    pub codec: String,
    pub fps: Option<String>,
    pub duration: Option<String>,
    pub bitrate: String,
    pub sample_rate: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceItemDto {
    pub id: String,
    pub index: String,
    pub name: String,
    pub ext: String,
    pub category: String,
    pub path: String,
    pub rel_path: String,
    pub size_bytes: u64,
    pub size_label: String,
    pub modified: String,
    pub tags: Vec<String>,
    pub note: String,
    pub media: Option<MediaSpecsDto>,
    pub ai_tag_status: String,
    pub ai_tag_error: String,
    pub ai_tag_attempts: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FolderNodeDto {
    pub name: String,
    pub rel_path: String,
    pub path: String,
    pub children: Vec<FolderNodeDto>,
}

pub fn get_workspace_root(conn: &Connection, workspace_id: &str) -> Result<PathBuf, String> {
    let path: String = conn
        .query_row(
            "SELECT path FROM workspaces WHERE id = ?1",
            params![workspace_id],
            |row| row.get(0),
        )
        .map_err(|e| format!("workspace not found: {e}"))?;
    Ok(resolve_stored_path(&path))
}

pub fn is_virtual_workspace(conn: &Connection, workspace_id: &str) -> bool {
    conn.query_row(
        "SELECT organization_mode FROM workspaces WHERE id = ?1",
        params![workspace_id],
        |row| row.get::<_, String>(0),
    )
    .map(|m| m.eq_ignore_ascii_case("virtual"))
    .unwrap_or(false)
}

pub fn clean_virtual_path(raw: &str) -> String {
    raw.trim()
        .replace('\\', "/")
        .split('/')
        .filter(|s| !s.is_empty() && *s != "." && *s != "..")
        .collect::<Vec<_>>()
        .join("/")
}

pub fn parent_virtual_path(path: &str) -> String {
    match path.rsplit_once('/') {
        Some((parent, _)) => parent.to_string(),
        None => String::new(),
    }
}

fn format_unix_ts(ts: i64) -> String {
    DateTime::from_timestamp(ts, 0)
        .map(|dt| {
            let local: DateTime<Local> = dt.into();
            local.format("%Y-%m-%d %H:%M").to_string()
        })
        .unwrap_or_else(|| "—".to_string())
}

fn build_virtual_folder_tree(all_paths: &[String], parent: &str) -> Vec<FolderNodeDto> {
    let mut direct: Vec<&String> = all_paths
        .iter()
        .filter(|p| parent_virtual_path(p) == parent)
        .collect();
    direct.sort_by(|a, b| a.to_lowercase().cmp(&b.to_lowercase()));

    direct
        .into_iter()
        .map(|p| {
            let name = p
                .rsplit_once('/')
                .map(|(_, n)| n)
                .unwrap_or(p.as_str())
                .to_string();
            let children = build_virtual_folder_tree(all_paths, p);
            FolderNodeDto {
                name,
                rel_path: p.clone(),
                path: p.clone(),
                children,
            }
        })
        .collect()
}

pub fn safe_join_rel(root: &Path, rel: &str) -> Result<PathBuf, String> {
    let mut target = root.to_path_buf();
    for comp in Path::new(rel).components() {
        match comp {
            Component::Normal(part) => target.push(part),
            Component::CurDir => {}
            _ => return Err("Invalid relative path".into()),
        }
    }
    Ok(target)
}

pub fn normalize_rel_path(rel_dir: &str, name: &str) -> String {
    let clean_dir = rel_dir.trim().trim_matches('/').trim_matches('\\');
    if clean_dir.is_empty() {
        name.to_string()
    } else {
        format!("{}/{}", clean_dir.replace('\\', "/"), name)
    }
}

pub fn format_size(bytes: u64, is_dir: bool) -> String {
    if is_dir {
        return "—".to_string();
    }
    const KB: f64 = 1024.0;
    const MB: f64 = KB * 1024.0;
    const GB: f64 = MB * 1024.0;
    let b = bytes as f64;
    if b >= GB {
        format!("{:.1} GB", b / GB)
    } else if b >= MB {
        format!("{:.1} MB", b / MB)
    } else if b >= KB {
        format!("{:.1} KB", b / KB)
    } else {
        format!("{bytes} B")
    }
}

pub fn classify_file(ext_lower: &str, is_dir: bool) -> &'static str {
    if is_dir {
        return "folder";
    }
    match ext_lower {
        "mp4" | "mkv" | "mov" | "webm" | "avi" | "m4v" => "video",
        "wav" | "mp3" | "flac" | "ogg" | "opus" | "m4a" | "aac" => "audio",
        "png" | "jpg" | "jpeg" | "webp" | "gif" | "bmp" | "svg" | "avif" => "image",
        "rs" | "ts" | "tsx" | "js" | "jsx" | "py" | "html" | "css" | "scss" | "json"
        | "toml" | "yaml" | "yml" | "sh" | "ps1" | "c" | "cpp" | "h" | "go" | "java"
        | "sql" | "xml" => "code",
        _ => "text",
    }
}

pub fn format_modified(meta: &fs::Metadata) -> String {
    meta.modified()
        .ok()
        .map(|st| {
            let dt: DateTime<Local> = st.into();
            dt.format("%Y-%m-%d %H:%M").to_string()
        })
        .unwrap_or_else(|| "—".to_string())
}

pub fn ensure_file_record(
    conn: &Connection,
    workspace_id: &str,
    rel_path: &str,
    category: &str,
) -> Result<(String, Vec<String>, String, Option<MediaSpecsDto>), String> {
    let existing: Option<(String, String, String, Option<String>)> = conn
        .query_row(
            "SELECT id, tags_json, note, media_json FROM files
             WHERE workspace_id = ?1 AND rel_path = ?2",
            params![workspace_id, rel_path],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
        )
        .optional()
        .map_err(|e| e.to_string())?;

    if let Some((id, tags_json, note, media_json)) = existing {
        let tags: Vec<String> = serde_json::from_str(&tags_json).unwrap_or_default();
        let media: Option<MediaSpecsDto> = media_json
            .as_deref()
            .and_then(|s| serde_json::from_str(s).ok())
            .or_else(|| default_media_placeholder(category));
        return Ok((id, tags, note, media));
    }

    let id = new_id();
    let default_media = default_media_placeholder(category);
    let media_json = default_media
        .as_ref()
        .and_then(|m| serde_json::to_string(m).ok());

    let (fs_id, size_bytes, quick_hash) = get_workspace_root(conn, workspace_id)
        .ok()
        .and_then(|root| safe_join_rel(&root, rel_path).ok())
        .and_then(|full| capture_fingerprint(&full, true))
        .map(|fp| (fp.fs_id, fp.size_bytes, fp.quick_hash))
        .unwrap_or_else(|| (String::new(), -1, String::new()));

    conn.execute(
        "INSERT INTO files(id, workspace_id, rel_path, tags_json, note, media_json, updated_at, fs_id, size_bytes, quick_hash, missing_since)
         VALUES(?1, ?2, ?3, '[]', '', ?4, ?5, ?6, ?7, ?8, 0)",
        params![&id, workspace_id, rel_path, media_json, now_unix(), &fs_id, size_bytes, &quick_hash],
    )
    .map_err(|e| format!("failed to index file in SQLite: {e}"))?;

    Ok((id, Vec::new(), String::new(), default_media))
}

fn default_media_placeholder(category: &str) -> Option<MediaSpecsDto> {
    match category {
        "video" | "audio" | "image" => Some(MediaSpecsDto {
            format: None,
            audio: None,
            subtitle_tracks: Vec::new(),
            resolution: if category == "audio" { None } else { Some(String::new()) },
            codec: String::new(),
            fps: if category == "video" { Some(String::new()) } else { None },
            duration: if category == "image" { None } else { Some(String::new()) },
            bitrate: String::new(),
            sample_rate: if category == "audio" { Some(String::new()) } else { None },
        }),
        _ => None,
    }
}

pub fn build_item_dto(
    conn: &Connection,
    workspace_id: &str,
    rel_dir: &str,
    entry_path: &Path,
    idx: usize,
) -> Result<WorkspaceItemDto, String> {
    let meta = fs::metadata(entry_path).map_err(|e| format!("metadata error: {e}"))?;
    let is_dir = meta.is_dir();
    let name = entry_path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_default();

    let ext_lower = if is_dir {
        "dir".to_string()
    } else {
        entry_path
            .extension()
            .map(|e| e.to_string_lossy().to_lowercase())
            .unwrap_or_else(|| "file".to_string())
    };

    let category = classify_file(&ext_lower, is_dir);
    let rel_path = normalize_rel_path(rel_dir, &name);
    let (id, tags, note, media) = ensure_file_record(conn, workspace_id, &rel_path, category)?;
    let (ai_tag_status, ai_tag_error, ai_tag_attempts): (String, String, i64) = conn
        .query_row(
            "SELECT ai_tag_status, ai_tag_error, ai_tag_attempts FROM files WHERE id = ?1",
            params![&id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .unwrap_or_else(|_| ("none".to_string(), String::new(), 0));
    let size_bytes = if is_dir { 0 } else { meta.len() };

    Ok(WorkspaceItemDto {
        id,
        index: format!("{:02}", idx + 1),
        name,
        ext: ext_lower.to_uppercase(),
        category: category.to_string(),
        path: entry_path.to_string_lossy().to_string(),
        rel_path,
        size_bytes,
        size_label: format_size(size_bytes, is_dir),
        modified: format_modified(&meta),
        tags,
        note,
        media,
        ai_tag_status,
        ai_tag_error,
        ai_tag_attempts,
    })
}

pub const LAZY_FILE_ID_PREFIX: &str = "lazy:";

pub fn make_lazy_file_id(workspace_id: &str, rel_path: &str) -> String {
    format!("{LAZY_FILE_ID_PREFIX}{workspace_id}:{rel_path}")
}

pub fn parse_lazy_file_id(file_id: &str) -> Option<(&str, &str)> {
    let rest = file_id.strip_prefix(LAZY_FILE_ID_PREFIX)?;
    rest.split_once(':')
}

struct IndexedFileRow {
    id: String,
    tags: Vec<String>,
    note: String,
    media: Option<MediaSpecsDto>,
    ai_tag_status: String,
    ai_tag_error: String,
    ai_tag_attempts: i64,
    virtual_folder: String,
}

fn load_workspace_file_rows(
    conn: &Connection,
    workspace_id: &str,
) -> Result<HashMap<String, IndexedFileRow>, String> {
    let mut map = HashMap::new();
    let mut stmt = conn
        .prepare(
            "SELECT id, rel_path, tags_json, note, media_json,
                    ai_tag_status, ai_tag_error, ai_tag_attempts, virtual_folder
             FROM files WHERE workspace_id = ?1",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![workspace_id], |row| {
            let tags_json: String = row.get(2)?;
            let media_json: Option<String> = row.get(4)?;
            Ok((
                row.get::<_, String>(1)?,
                IndexedFileRow {
                    id: row.get(0)?,
                    tags: serde_json::from_str(&tags_json).unwrap_or_default(),
                    note: row.get(3)?,
                    media: media_json
                        .as_deref()
                        .and_then(|s| serde_json::from_str(s).ok()),
                    ai_tag_status: row.get(5)?,
                    ai_tag_error: row.get(6)?,
                    ai_tag_attempts: row.get(7)?,
                    virtual_folder: row.get(8)?,
                },
            ))
        })
        .map_err(|e| e.to_string())?;

    for (rel_path, info) in rows.flatten() {
        map.insert(rel_path, info);
    }
    Ok(map)
}

struct ScannedEntry {
    name: String,
    rel_path: String,
    full_path: PathBuf,
    is_dir: bool,
    ext_lower: String,
    category: &'static str,
    size_bytes: u64,
    modified: String,
}

fn scan_single_entry(rel_path: String, full_path: PathBuf) -> Option<ScannedEntry> {
    let meta = fs::metadata(&full_path).ok()?;
    let is_dir = meta.is_dir();
    let name = full_path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_default();
    let ext_lower = if is_dir {
        "dir".to_string()
    } else {
        full_path
            .extension()
            .map(|e| e.to_string_lossy().to_lowercase())
            .unwrap_or_else(|| "file".to_string())
    };
    let category = classify_file(&ext_lower, is_dir);
    let size_bytes = if is_dir { 0 } else { meta.len() };
    let modified = format_modified(&meta);
    Some(ScannedEntry {
        name,
        rel_path,
        full_path,
        is_dir,
        ext_lower,
        category,
        size_bytes,
        modified,
    })
}

#[tauri::command]
pub async fn list_directory(
    app: AppHandle,
    workspace_id: String,
    rel_dir: String,
) -> Result<Vec<WorkspaceItemDto>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();

        // 1. Read workspace metadata briefly under lock, then drop lock before any disk I/O
        let (root, is_virtual, vfolders) = {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            let root = get_workspace_root(&conn, &workspace_id)?;
            let is_virtual = is_virtual_workspace(&conn, &workspace_id);
            let mut vfolders: Vec<(String, String, i64)> = Vec::new();
            if is_virtual {
                let target_vdir = clean_virtual_path(&rel_dir);
                let mut stmt = conn
                    .prepare(
                        "SELECT id, path, created_at FROM virtual_folders WHERE workspace_id = ?1",
                    )
                    .map_err(|e| e.to_string())?;
                let rows = stmt
                    .query_map(params![&workspace_id], |row| {
                        Ok((
                            row.get::<_, String>(0)?,
                            row.get::<_, String>(1)?,
                            row.get::<_, i64>(2)?,
                        ))
                    })
                    .map_err(|e| e.to_string())?;
                for r in rows.flatten() {
                    if parent_virtual_path(&r.1) == target_vdir {
                        vfolders.push(r);
                    }
                }
                vfolders.sort_by(|a, b| a.1.to_lowercase().cmp(&b.1.to_lowercase()));
            }
            (root, is_virtual, vfolders)
        };

        if is_virtual {
            if !root.is_dir() {
                return Err("Workspace root directory does not exist".into());
            }
            let target_vdir = clean_virtual_path(&rel_dir);

            // 2. Scan disk WITHOUT holding the SQLite mutex
            let mut walked = Vec::new();
            walk_workspace_entries(&root, &root, "", 8, 5_000, &mut walked);

            let mut file_entries: Vec<(String, String, PathBuf)> = walked
                .into_iter()
                .filter(|(_, _, _, is_dir)| !*is_dir)
                .map(|(name, rel_path, full_path, _)| (name, rel_path, full_path))
                .collect();
            file_entries.sort_by(|a, b| a.0.to_lowercase().cmp(&b.0.to_lowercase()));

            let scanned: Vec<ScannedEntry> = file_entries
                .into_iter()
                .filter_map(|(_, rel_path, full_path)| scan_single_entry(rel_path, full_path))
                .collect();

            // 3. Read-only SQLite lookup (lazy indexing: zero DB writes on directory listing!)
            let existing = {
                let conn = state.db.lock().map_err(|e| e.to_string())?;
                load_workspace_file_rows(&conn, &workspace_id)?
            };

            let mut items: Vec<WorkspaceItemDto> = Vec::new();
            for (vf_id, vf_path, created_at) in vfolders {
                let name = vf_path
                    .rsplit_once('/')
                    .map(|(_, n)| n)
                    .unwrap_or(vf_path.as_str())
                    .to_string();
                let idx = items.len();
                items.push(WorkspaceItemDto {
                    id: vf_id,
                    index: format!("{:02}", idx + 1),
                    name,
                    ext: "VDIR".to_string(),
                    category: "folder".to_string(),
                    path: root.to_string_lossy().to_string(),
                    rel_path: vf_path,
                    size_bytes: 0,
                    size_label: "—".to_string(),
                    modified: format_unix_ts(created_at),
                    tags: Vec::new(),
                    note: String::new(),
                    media: None,
                    ai_tag_status: "none".to_string(),
                    ai_tag_error: String::new(),
                    ai_tag_attempts: 0,
                });
            }

            for entry in scanned {
                let meta_opt = existing.get(&entry.rel_path);
                let vfolder = meta_opt
                    .map(|m| clean_virtual_path(&m.virtual_folder))
                    .unwrap_or_default();
                if vfolder != target_vdir {
                    continue;
                }
                let idx = items.len();
                let (id, tags, note, media, ai_tag_status, ai_tag_error, ai_tag_attempts) =
                    match meta_opt {
                        Some(meta) => (
                            meta.id.clone(),
                            meta.tags.clone(),
                            meta.note.clone(),
                            meta.media
                                .clone()
                                .or_else(|| default_media_placeholder(entry.category)),
                            meta.ai_tag_status.clone(),
                            meta.ai_tag_error.clone(),
                            meta.ai_tag_attempts,
                        ),
                        None => (
                            make_lazy_file_id(&workspace_id, &entry.rel_path),
                            Vec::new(),
                            String::new(),
                            default_media_placeholder(entry.category),
                            "none".to_string(),
                            String::new(),
                            0,
                        ),
                    };
                items.push(WorkspaceItemDto {
                    id,
                    index: format!("{:02}", idx + 1),
                    name: entry.name,
                    ext: entry.ext_lower.to_uppercase(),
                    category: entry.category.to_string(),
                    path: entry.full_path.to_string_lossy().to_string(),
                    rel_path: entry.rel_path,
                    size_bytes: entry.size_bytes,
                    size_label: format_size(entry.size_bytes, entry.is_dir),
                    modified: entry.modified,
                    tags,
                    note,
                    media,
                    ai_tag_status,
                    ai_tag_error,
                    ai_tag_attempts,
                });
            }

            return Ok(items);
        }

        // Standard folder mode: scan disk WITHOUT holding the SQLite mutex
        let dir_path = safe_join_rel(&root, &rel_dir)?;
        if !dir_path.is_dir() {
            return Err("Directory does not exist".into());
        }

        let mut raw_entries: Vec<(bool, String, PathBuf)> = fs::read_dir(&dir_path)
            .map_err(|e| format!("failed to read directory: {e}"))?
            .filter_map(Result::ok)
            .filter_map(|entry| {
                let p = entry.path();
                let name = entry.file_name().to_string_lossy().to_string();
                let is_dir = entry.file_type().map(|ft| ft.is_dir()).unwrap_or(false);
                Some((is_dir, name, p))
            })
            .collect();

        // Folders first, then alphabetical case-insensitive
        raw_entries.sort_by(|a, b| {
            b.0.cmp(&a.0)
                .then_with(|| a.1.to_lowercase().cmp(&b.1.to_lowercase()))
        });

        let scanned: Vec<ScannedEntry> = raw_entries
            .into_iter()
            .filter_map(|(_, name, path)| {
                let rel_path = normalize_rel_path(&rel_dir, &name);
                scan_single_entry(rel_path, path)
            })
            .collect();

        // Read-only SQLite lookup (lazy indexing: rows are only created on metadata/AI/media writes)
        let existing = {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            load_workspace_file_rows(&conn, &workspace_id)?
        };

        let mut items = Vec::with_capacity(scanned.len());
        for (idx, entry) in scanned.into_iter().enumerate() {
            let (id, tags, note, media, ai_tag_status, ai_tag_error, ai_tag_attempts) =
                match existing.get(&entry.rel_path) {
                    Some(meta) => (
                        meta.id.clone(),
                        meta.tags.clone(),
                        meta.note.clone(),
                        meta.media
                            .clone()
                            .or_else(|| default_media_placeholder(entry.category)),
                        meta.ai_tag_status.clone(),
                        meta.ai_tag_error.clone(),
                        meta.ai_tag_attempts,
                    ),
                    None => (
                        make_lazy_file_id(&workspace_id, &entry.rel_path),
                        Vec::new(),
                        String::new(),
                        default_media_placeholder(entry.category),
                        "none".to_string(),
                        String::new(),
                        0,
                    ),
                };
            items.push(WorkspaceItemDto {
                id,
                index: format!("{:02}", idx + 1),
                name: entry.name,
                ext: entry.ext_lower.to_uppercase(),
                category: entry.category.to_string(),
                path: entry.full_path.to_string_lossy().to_string(),
                rel_path: entry.rel_path,
                size_bytes: entry.size_bytes,
                size_label: format_size(entry.size_bytes, entry.is_dir),
                modified: entry.modified,
                tags,
                note,
                media,
                ai_tag_status,
                ai_tag_error,
                ai_tag_attempts,
            });
        }
        Ok(items)
    })
    .await
    .map_err(|e| format!("directory listing task failed: {e}"))?
}

fn read_folder_children(dir: &Path, rel_prefix: &str, depth: usize) -> Vec<FolderNodeDto> {
    if depth == 0 {
        return Vec::new();
    }
    let mut dirs: Vec<(String, PathBuf)> = fs::read_dir(dir)
        .into_iter()
        .flatten()
        .filter_map(Result::ok)
        .filter(|e| {
            e.file_type()
                .map(|ft| ft.is_dir() && !ft.is_symlink())
                .unwrap_or(false)
        })
        .map(|e| (e.file_name().to_string_lossy().to_string(), e.path()))
        .filter(|(name, _)| !name.starts_with('.') && name != "node_modules" && name != "target")
        .collect();

    dirs.sort_by(|a, b| a.0.to_lowercase().cmp(&b.0.to_lowercase()));

    dirs.into_iter()
        .map(|(name, path)| {
            let rel_path = normalize_rel_path(rel_prefix, &name);
            let children = read_folder_children(&path, &rel_path, depth - 1);
            FolderNodeDto {
                name,
                rel_path,
                path: path.to_string_lossy().to_string(),
                children,
            }
        })
        .collect()
}

#[tauri::command]
pub async fn list_folder_tree(
    app: AppHandle,
    workspace_id: String,
) -> Result<Vec<FolderNodeDto>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let root = {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            if is_virtual_workspace(&conn, &workspace_id) {
                let mut stmt = conn
                    .prepare(
                        "SELECT path FROM virtual_folders WHERE workspace_id = ?1 ORDER BY path ASC",
                    )
                    .map_err(|e| e.to_string())?;
                let paths: Vec<String> = stmt
                    .query_map(params![&workspace_id], |row| row.get::<_, String>(0))
                    .map_err(|e| e.to_string())?
                    .filter_map(Result::ok)
                    .collect();
                return Ok(build_virtual_folder_tree(&paths, ""));
            }
            get_workspace_root(&conn, &workspace_id)?
        };

        if !root.is_dir() {
            return Ok(Vec::new());
        }
        Ok(read_folder_children(&root, "", 2))
    })
    .await
    .map_err(|e| format!("folder tree task failed: {e}"))?
}

#[tauri::command]
pub fn open_with_default(path: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        Command::new("cmd")
            .args(["/C", "start", "", &path])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("failed to open file: {e}"))?;
        return Ok(());
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = path;
        Err("Unsupported platform".into())
    }
}

#[cfg(target_os = "windows")]
fn resolve_default_browser_exe() -> Option<String> {
    use winreg::enums::{HKEY_CLASSES_ROOT, HKEY_CURRENT_USER};
    use winreg::RegKey;

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let user_choice = hkcu
        .open_subkey(r"Software\Microsoft\Windows\Shell\Associations\UrlAssociations\https\UserChoice")
        .ok()?;
    let prog_id: String = user_choice.get_value("ProgId").ok()?;

    let hkcr = RegKey::predef(HKEY_CLASSES_ROOT);
    let cmd_key = hkcr
        .open_subkey(format!(r"{prog_id}\shell\open\command"))
        .ok()?;
    let cmd_line: String = cmd_key.get_value("").ok()?;
    let trimmed = cmd_line.trim();

    if let Some(rest) = trimmed.strip_prefix('"') {
        let end = rest.find('"')?;
        Some(rest[..end].to_string())
    } else {
        trimmed.split_whitespace().next().map(|s| s.to_string())
    }
}

#[tauri::command]
pub fn open_in_browser(path: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let normalized = path.replace('\\', "/");
        let encoded = normalized
            .replace('%', "%25")
            .replace(' ', "%20")
            .replace('#', "%23");
        let file_url = if encoded.starts_with('/') {
            format!("file://{encoded}")
        } else {
            format!("file:///{encoded}")
        };

        if let Some(browser_exe) = resolve_default_browser_exe() {
            if Command::new(&browser_exe).arg(&file_url).spawn().is_ok() {
                return Ok(());
            }
        }

        // Fallback to Windows shell open
        Command::new("cmd")
            .args(["/C", "start", "", &file_url])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("failed to open in browser: {e}"))?;
        return Ok(());
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = path;
        Err("Unsupported platform".into())
    }
}

#[tauri::command]
pub fn reveal_in_explorer(path: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let p = Path::new(&path);
        if p.is_file() {
            Command::new("explorer")
                .arg(format!("/select,{path}"))
                .spawn()
                .map_err(|e| format!("failed to reveal in explorer: {e}"))?;
        } else {
            Command::new("explorer")
                .arg(&path)
                .spawn()
                .map_err(|e| format!("failed to open explorer: {e}"))?;
        }
        return Ok(());
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = path;
        Err("Unsupported platform".into())
    }
}

#[tauri::command]
pub fn open_in_terminal(path: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let p = Path::new(&path);
        let dir = if p.is_file() {
            p.parent().unwrap_or(p)
        } else {
            p
        };
        let dir_str = dir.to_string_lossy().to_string();

        // Prefer Windows Terminal (wt.exe), fallback to PowerShell
        if Command::new("wt.exe")
            .args(["-d", &dir_str])
            .spawn()
            .is_ok()
        {
            return Ok(());
        }

        Command::new("cmd")
            .args([
                "/C",
                "start",
                "powershell.exe",
                "-NoExit",
                "-Command",
                &format!("Set-Location -LiteralPath '{}'", dir_str.replace('\'', "''")),
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("failed to open terminal: {e}"))?;
        return Ok(());
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = path;
        Err("Unsupported platform".into())
    }
}

#[tauri::command]
pub async fn rename_item(
    app: AppHandle,
    workspace_id: String,
    old_rel_path: String,
    new_name: String,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let trimmed = new_name.trim().to_string();
        if trimmed.is_empty() || trimmed.contains('/') || trimmed.contains('\\') {
            return Err("Invalid filename".into());
        }

        let root = {
            let conn = state.db.lock().map_err(|e| e.to_string())?;

            if is_virtual_workspace(&conn, &workspace_id) {
                let clean_old = clean_virtual_path(&old_rel_path);
                let is_vfolder: bool = conn
                    .query_row(
                        "SELECT EXISTS(SELECT 1 FROM virtual_folders WHERE workspace_id = ?1 AND path = ?2)",
                        params![&workspace_id, &clean_old],
                        |row| row.get(0),
                    )
                    .unwrap_or(false);

                if is_vfolder {
                    let parent = parent_virtual_path(&clean_old);
                    let new_vpath = normalize_rel_path(&parent, &trimmed);
                    let exists: bool = conn
                        .query_row(
                            "SELECT EXISTS(SELECT 1 FROM virtual_folders WHERE workspace_id = ?1 AND path = ?2)",
                            params![&workspace_id, &new_vpath],
                            |row| row.get(0),
                        )
                        .unwrap_or(false);
                    if exists {
                        return Err("A virtual folder with that name already exists".into());
                    }

                    conn.execute(
                        "UPDATE virtual_folders SET path = ?1 WHERE workspace_id = ?2 AND path = ?3",
                        params![&new_vpath, &workspace_id, &clean_old],
                    )
                    .map_err(|e| format!("failed to rename virtual folder: {e}"))?;

                    let old_prefix = format!("{clean_old}/");
                    let new_prefix = format!("{new_vpath}/");
                    let mut stmt = conn
                        .prepare("SELECT id, path FROM virtual_folders WHERE workspace_id = ?1 AND path LIKE ?2")
                        .map_err(|e| e.to_string())?;
                    let descendants: Vec<(String, String)> = stmt
                        .query_map(params![&workspace_id, format!("{old_prefix}%")], |row| {
                            Ok((row.get(0)?, row.get(1)?))
                        })
                        .map_err(|e| e.to_string())?
                        .filter_map(Result::ok)
                        .collect();
                    drop(stmt);

                    for (vf_id, vf_path) in descendants {
                        if let Some(suffix) = vf_path.strip_prefix(&old_prefix) {
                            let updated = format!("{new_prefix}{suffix}");
                            let _ = conn.execute(
                                "UPDATE virtual_folders SET path = ?1 WHERE id = ?2",
                                params![updated, vf_id],
                            );
                        }
                    }

                    let _ = conn.execute(
                        "UPDATE files SET virtual_folder = ?1, updated_at = ?2
                         WHERE workspace_id = ?3 AND virtual_folder = ?4",
                        params![&new_vpath, now_unix(), &workspace_id, &clean_old],
                    );
                    let mut fstmt = conn
                        .prepare("SELECT id, virtual_folder FROM files WHERE workspace_id = ?1 AND virtual_folder LIKE ?2")
                        .map_err(|e| e.to_string())?;
                    let fdesc: Vec<(String, String)> = fstmt
                        .query_map(params![&workspace_id, format!("{old_prefix}%")], |row| {
                            Ok((row.get(0)?, row.get(1)?))
                        })
                        .map_err(|e| e.to_string())?
                        .filter_map(Result::ok)
                        .collect();
                    drop(fstmt);

                    for (fid, fvf) in fdesc {
                        if let Some(suffix) = fvf.strip_prefix(&old_prefix) {
                            let updated = format!("{new_prefix}{suffix}");
                            let _ = conn.execute(
                                "UPDATE files SET virtual_folder = ?1, updated_at = ?2 WHERE id = ?3",
                                params![updated, now_unix(), fid],
                            );
                        }
                    }

                    return Ok(new_vpath);
                }
            }

            get_workspace_root(&conn, &workspace_id)?
        };

        let old_full = safe_join_rel(&root, &old_rel_path)?;
        if !old_full.exists() {
            return Err("Item does not exist".into());
        }

        let parent_rel = Path::new(&old_rel_path)
            .parent()
            .map(|p| p.to_string_lossy().replace('\\', "/"))
            .unwrap_or_default();
        let new_rel_path = normalize_rel_path(&parent_rel, &trimmed);
        let new_full = safe_join_rel(&root, &new_rel_path)?;

        if new_full.exists() {
            return Err("An item with that name already exists".into());
        }

        // Perform filesystem rename WITHOUT holding the DB lock
        fs::rename(&old_full, &new_full).map_err(|e| format!("rename failed: {e}"))?;

        // Re-lock DB briefly and update metadata in a single transaction
        let new_fp = capture_fingerprint(&new_full, true);
        let mut conn = state.db.lock().map_err(|e| e.to_string())?;
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        let now = now_unix();
        if let Some(ref fp) = new_fp {
            tx.execute(
                "UPDATE files
                 SET rel_path = ?1, fs_id = ?2, size_bytes = ?3, quick_hash = ?4, missing_since = 0, updated_at = ?5
                 WHERE workspace_id = ?6 AND rel_path = ?7",
                params![&new_rel_path, &fp.fs_id, fp.size_bytes, &fp.quick_hash, now, &workspace_id, &old_rel_path],
            )
            .map_err(|e| format!("failed to update metadata path: {e}"))?;
        } else {
            tx.execute(
                "UPDATE files SET rel_path = ?1, missing_since = 0, updated_at = ?2
                 WHERE workspace_id = ?3 AND rel_path = ?4",
                params![&new_rel_path, now, &workspace_id, &old_rel_path],
            )
            .map_err(|e| format!("failed to update metadata path: {e}"))?;
        }
        rewrite_related_file_paths(
            &tx,
            &workspace_id,
            &workspace_id,
            &old_rel_path,
            &new_rel_path,
            &old_full,
            &new_full,
        );

        let old_prefix = format!("{}/", old_rel_path.trim_end_matches('/'));
        let new_prefix = format!("{}/", new_rel_path.trim_end_matches('/'));
        let descendants: Vec<(String, String)> = {
            let mut stmt = tx
                .prepare("SELECT id, rel_path FROM files WHERE workspace_id = ?1 AND rel_path LIKE ?2")
                .map_err(|e| e.to_string())?;
            let collected = stmt
                .query_map(params![&workspace_id, format!("{old_prefix}%")], |row| {
                    Ok((row.get(0)?, row.get(1)?))
                })
                .map_err(|e| e.to_string())?
                .filter_map(Result::ok)
                .collect();
            collected
        };

        for (child_id, child_rel) in descendants {
            if let Some(suffix) = child_rel.strip_prefix(&old_prefix) {
                let updated_child = format!("{new_prefix}{suffix}");
                let _ = tx.execute(
                    "UPDATE files SET rel_path = ?1, missing_since = 0, updated_at = ?2 WHERE id = ?3",
                    params![&updated_child, now, &child_id],
                );
                if let (Ok(c_old), Ok(c_new)) = (
                    safe_join_rel(&root, &child_rel),
                    safe_join_rel(&root, &updated_child),
                ) {
                    rewrite_related_file_paths(
                        &tx,
                        &workspace_id,
                        &workspace_id,
                        &child_rel,
                        &updated_child,
                        &c_old,
                        &c_new,
                    );
                }
            }
        }
        tx.commit().map_err(|e| e.to_string())?;

        Ok(new_rel_path)
    })
    .await
    .map_err(|e| format!("rename task failed: {e}"))?
}

#[derive(Debug, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchRenameEntry {
    pub old_rel_path: String,
    pub new_name: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchRenameResultDto {
    pub renamed_count: usize,
    pub errors: Vec<String>,
}

#[tauri::command]
pub async fn batch_rename_items(
    app: AppHandle,
    workspace_id: String,
    entries: Vec<BatchRenameEntry>,
) -> Result<BatchRenameResultDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        if entries.is_empty() {
            return Ok(BatchRenameResultDto {
                renamed_count: 0,
                errors: Vec::new(),
            });
        }

        let state = app.state::<AppState>();
        let root = {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            get_workspace_root(&conn, &workspace_id)?
        };

        // Validate & collect planned renames WITHOUT holding the DB lock
        let mut planned: Vec<(String, String, std::path::PathBuf, std::path::PathBuf)> = Vec::new();
        let mut errors: Vec<String> = Vec::new();
        let mut target_set: std::collections::HashSet<String> = std::collections::HashSet::new();

        for entry in entries {
            let trimmed = entry.new_name.trim();
            if trimmed.is_empty()
                || trimmed.contains('/')
                || trimmed.contains('\\')
                || trimmed.contains("..")
                || trimmed.chars().any(|c| matches!(c, '<' | '>' | ':' | '"' | '|' | '?' | '*'))
            {
                errors.push(format!("Invalid name: {}", entry.new_name));
                continue;
            }
            let old_rel = entry.old_rel_path.trim().trim_matches('/').replace('\\', "/");
            let parent_rel = Path::new(&old_rel)
                .parent()
                .map(|p| p.to_string_lossy().replace('\\', "/"))
                .unwrap_or_default();
            let new_rel = normalize_rel_path(&parent_rel, trimmed);
            if old_rel == new_rel {
                continue;
            }
            let target_key = new_rel.to_lowercase();
            if !target_set.insert(target_key) {
                errors.push(format!("Duplicate target name: {new_rel}"));
                continue;
            }
            let Ok(old_full) = safe_join_rel(&root, &old_rel) else {
                errors.push(format!("Unsafe source path: {old_rel}"));
                continue;
            };
            let Ok(new_full) = safe_join_rel(&root, &new_rel) else {
                errors.push(format!("Unsafe target path: {new_rel}"));
                continue;
            };
            if !old_full.exists() {
                errors.push(format!("Not found: {old_rel}"));
                continue;
            }
            planned.push((old_rel, new_rel, old_full, new_full));
        }

        if !errors.is_empty() {
            return Ok(BatchRenameResultDto {
                renamed_count: 0,
                errors,
            });
        }
        if planned.is_empty() {
            return Ok(BatchRenameResultDto {
                renamed_count: 0,
                errors: Vec::new(),
            });
        }

        let source_keys: std::collections::HashSet<String> = planned
            .iter()
            .map(|(old_rel, _, _, _)| old_rel.to_lowercase())
            .collect();
        for (_, new_rel, _, new_full) in &planned {
            if new_full.exists() && !source_keys.contains(&new_rel.to_lowercase()) {
                errors.push(format!("Target already exists: {new_rel}"));
            }
        }
        if !errors.is_empty() {
            return Ok(BatchRenameResultDto {
                renamed_count: 0,
                errors,
            });
        }

        let batch_token = new_id();
        let mut staged: Vec<(String, String, std::path::PathBuf, std::path::PathBuf, std::path::PathBuf)> =
            Vec::with_capacity(planned.len());

        for (idx, (old_rel, new_rel, old_full, new_full)) in planned.into_iter().enumerate() {
            let parent_dir = old_full.parent().unwrap_or(&root);
            let temp_name = format!(".aterves_batch_{}_{}", batch_token, idx);
            let temp_full = parent_dir.join(temp_name);
            if let Err(e) = fs::rename(&old_full, &temp_full) {
                for (_, _, orig, _, tmp) in staged.into_iter().rev() {
                    let _ = fs::rename(&tmp, &orig);
                }
                return Err(format!("Batch rename failed during staging ({old_rel}): {e}"));
            }
            staged.push((old_rel, new_rel, old_full, new_full, temp_full));
        }

        let now = now_unix();
        let mut renamed_count = 0usize;
        let mut path_updates: Vec<(String, String)> = Vec::new();

        for (old_rel, new_rel, orig_full, new_full, temp_full) in staged {
            match fs::rename(&temp_full, &new_full) {
                Ok(()) => {
                    renamed_count += 1;
                    path_updates.push((old_rel, new_rel));
                }
                Err(e) => {
                    let _ = fs::rename(&temp_full, &orig_full);
                    errors.push(format!("Failed to finalize {old_rel} -> {new_rel}: {e}"));
                }
            }
        }

        // Update SQLite file records in ONE transaction
        if !path_updates.is_empty() {
            let mut conn = state.db.lock().map_err(|e| e.to_string())?;
            let tx = conn.transaction().map_err(|e| e.to_string())?;
            for (idx, (old_rel, _)) in path_updates.iter().enumerate() {
                let temp_rel = format!("__aterves_tmp__{batch_token}__{idx}");
                let _ = tx.execute(
                    "UPDATE files SET rel_path = ?1, updated_at = ?2 WHERE workspace_id = ?3 AND rel_path = ?4",
                    params![&temp_rel, now, &workspace_id, old_rel],
                );
            }
            for (idx, (old_rel, new_rel)) in path_updates.iter().enumerate() {
                let temp_rel = format!("__aterves_tmp__{batch_token}__{idx}");
                let _ = tx.execute(
                    "UPDATE files SET rel_path = ?1, missing_since = 0, updated_at = ?2 WHERE workspace_id = ?3 AND rel_path = ?4",
                    params![new_rel, now, &workspace_id, &temp_rel],
                );
                if let (Ok(old_abs), Ok(new_abs)) = (
                    safe_join_rel(&root, old_rel),
                    safe_join_rel(&root, new_rel),
                ) {
                    rewrite_related_file_paths(
                        &tx,
                        &workspace_id,
                        &workspace_id,
                        old_rel,
                        new_rel,
                        &old_abs,
                        &new_abs,
                    );
                }

                let old_prefix = format!("{}/", old_rel.trim_end_matches('/'));
                let new_prefix = format!("{}/", new_rel.trim_end_matches('/'));
                let descendants: Vec<(String, String)> = tx
                    .prepare(
                        "SELECT id, rel_path FROM files WHERE workspace_id = ?1 AND rel_path LIKE ?2",
                    )
                    .ok()
                    .and_then(|mut stmt| {
                        stmt.query_map(params![&workspace_id, format!("{old_prefix}%")], |row| {
                            Ok((row.get(0)?, row.get(1)?))
                        })
                        .ok()
                        .map(|rows| rows.filter_map(Result::ok).collect())
                    })
                    .unwrap_or_default();
                for (child_id, child_rel) in descendants {
                    if let Some(suffix) = child_rel.strip_prefix(&old_prefix) {
                        let updated_child = format!("{new_prefix}{suffix}");
                        let _ = tx.execute(
                            "UPDATE files SET rel_path = ?1, updated_at = ?2 WHERE id = ?3",
                            params![updated_child, now, child_id],
                        );
                    }
                }
            }
            let _ = tx.commit();
        }

        Ok(BatchRenameResultDto {
            renamed_count,
            errors,
        })
    })
    .await
    .map_err(|e| format!("batch rename task failed: {e}"))?
}

#[tauri::command]
pub async fn move_item(
    app: AppHandle,
    workspace_id: String,
    source_rel_path: String,
    target_rel_dir: String,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let src_rel = source_rel_path.trim().trim_matches('/').replace('\\', "/");
        let dst_dir_rel = target_rel_dir.trim().trim_matches('/').replace('\\', "/");

        if src_rel.is_empty() {
            return Err("Invalid source path".into());
        }
        if dst_dir_rel == src_rel || dst_dir_rel.starts_with(&format!("{src_rel}/")) {
            return Err("Cannot move a folder into itself".into());
        }

        let root = {
            let conn = state.db.lock().map_err(|e| e.to_string())?;

            if is_virtual_workspace(&conn, &workspace_id) {
                let clean_src = clean_virtual_path(&src_rel);
                let clean_dst = clean_virtual_path(&dst_dir_rel);

                let is_vfolder: bool = conn
                    .query_row(
                        "SELECT EXISTS(SELECT 1 FROM virtual_folders WHERE workspace_id = ?1 AND path = ?2)",
                        params![&workspace_id, &clean_src],
                        |row| row.get(0),
                    )
                    .unwrap_or(false);

                if is_vfolder {
                    let name = clean_src
                        .rsplit_once('/')
                        .map(|(_, n)| n)
                        .unwrap_or(clean_src.as_str());
                    let dest_vpath = normalize_rel_path(&clean_dst, name);
                    if dest_vpath == clean_src {
                        return Ok(dest_vpath);
                    }
                    let exists: bool = conn
                        .query_row(
                            "SELECT EXISTS(SELECT 1 FROM virtual_folders WHERE workspace_id = ?1 AND path = ?2)",
                            params![&workspace_id, &dest_vpath],
                            |row| row.get(0),
                        )
                        .unwrap_or(false);
                    if exists {
                        return Err("A virtual folder with that name already exists in the destination".into());
                    }

                    conn.execute(
                        "UPDATE virtual_folders SET path = ?1 WHERE workspace_id = ?2 AND path = ?3",
                        params![&dest_vpath, &workspace_id, &clean_src],
                    )
                    .map_err(|e| format!("failed to move virtual folder: {e}"))?;

                    let old_prefix = format!("{clean_src}/");
                    let new_prefix = format!("{dest_vpath}/");
                    let mut stmt = conn
                        .prepare("SELECT id, path FROM virtual_folders WHERE workspace_id = ?1 AND path LIKE ?2")
                        .map_err(|e| e.to_string())?;
                    let descendants: Vec<(String, String)> = stmt
                        .query_map(params![&workspace_id, format!("{old_prefix}%")], |row| {
                            Ok((row.get(0)?, row.get(1)?))
                        })
                        .map_err(|e| e.to_string())?
                        .filter_map(Result::ok)
                        .collect();
                    drop(stmt);

                    for (vf_id, vf_path) in descendants {
                        if let Some(suffix) = vf_path.strip_prefix(&old_prefix) {
                            let updated = format!("{new_prefix}{suffix}");
                            let _ = conn.execute(
                                "UPDATE virtual_folders SET path = ?1 WHERE id = ?2",
                                params![updated, vf_id],
                            );
                        }
                    }

                    let _ = conn.execute(
                        "UPDATE files SET virtual_folder = ?1, updated_at = ?2
                         WHERE workspace_id = ?3 AND virtual_folder = ?4",
                        params![&dest_vpath, now_unix(), &workspace_id, &clean_src],
                    );
                    let mut fstmt = conn
                        .prepare("SELECT id, virtual_folder FROM files WHERE workspace_id = ?1 AND virtual_folder LIKE ?2")
                        .map_err(|e| e.to_string())?;
                    let fdesc: Vec<(String, String)> = fstmt
                        .query_map(params![&workspace_id, format!("{old_prefix}%")], |row| {
                            Ok((row.get(0)?, row.get(1)?))
                        })
                        .map_err(|e| e.to_string())?
                        .filter_map(Result::ok)
                        .collect();
                    drop(fstmt);

                    for (fid, fvf) in fdesc {
                        if let Some(suffix) = fvf.strip_prefix(&old_prefix) {
                            let updated = format!("{new_prefix}{suffix}");
                            let _ = conn.execute(
                                "UPDATE files SET virtual_folder = ?1, updated_at = ?2 WHERE id = ?3",
                                params![updated, now_unix(), fid],
                            );
                        }
                    }

                    return Ok(dest_vpath);
                }

                let root = get_workspace_root(&conn, &workspace_id)?;
                let src_full = safe_join_rel(&root, &src_rel)?;
                if !src_full.exists() {
                    return Err("Source item does not exist".into());
                }
                let ext_lower = src_full
                    .extension()
                    .map(|e| e.to_string_lossy().to_lowercase())
                    .unwrap_or_else(|| "file".to_string());
                let category = classify_file(&ext_lower, src_full.is_dir());
                let (file_id, _, _, _) = ensure_file_record(&conn, &workspace_id, &src_rel, category)?;

                conn.execute(
                    "UPDATE files SET virtual_folder = ?1, updated_at = ?2 WHERE id = ?3",
                    params![&clean_dst, now_unix(), &file_id],
                )
                .map_err(|e| format!("failed to update virtual folder: {e}"))?;

                return Ok(src_rel);
            }

            get_workspace_root(&conn, &workspace_id)?
        };

        // Disk move WITHOUT holding the SQLite lock
        let src_full = safe_join_rel(&root, &src_rel)?;
        let dst_dir_full = safe_join_rel(&root, &dst_dir_rel)?;

        if !src_full.exists() {
            return Err("Source item does not exist".into());
        }
        if !dst_dir_full.is_dir() {
            return Err("Target folder does not exist".into());
        }

        let name = src_full
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .ok_or_else(|| "Invalid source filename".to_string())?;

        let dest_rel = normalize_rel_path(&dst_dir_rel, &name);
        if dest_rel == src_rel {
            return Ok(dest_rel);
        }

        let dest_full = dst_dir_full.join(&name);
        if dest_full.exists() {
            return Err("An item with that name already exists in the destination folder".into());
        }

        move_path_with_progress(&app, &src_full, &dest_full)?;

        // Re-lock DB briefly and update metadata in a single transaction
        let dest_fp = capture_fingerprint(&dest_full, true);
        let mut conn = state.db.lock().map_err(|e| e.to_string())?;
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        let now = now_unix();
        if let Some(ref fp) = dest_fp {
            tx.execute(
                "UPDATE files
                 SET rel_path = ?1, fs_id = ?2, size_bytes = ?3, quick_hash = ?4, missing_since = 0, updated_at = ?5
                 WHERE workspace_id = ?6 AND rel_path = ?7",
                params![&dest_rel, &fp.fs_id, fp.size_bytes, &fp.quick_hash, now, &workspace_id, &src_rel],
            )
            .map_err(|e| format!("failed to update moved metadata: {e}"))?;
        } else {
            tx.execute(
                "UPDATE files SET rel_path = ?1, missing_since = 0, updated_at = ?2
                 WHERE workspace_id = ?3 AND rel_path = ?4",
                params![&dest_rel, now, &workspace_id, &src_rel],
            )
            .map_err(|e| format!("failed to update moved metadata: {e}"))?;
        }
        rewrite_related_file_paths(
            &tx,
            &workspace_id,
            &workspace_id,
            &src_rel,
            &dest_rel,
            &src_full,
            &dest_full,
        );

        let old_prefix = format!("{src_rel}/");
        let new_prefix = format!("{dest_rel}/");
        let descendants: Vec<(String, String)> = {
            let mut stmt = tx
                .prepare("SELECT id, rel_path FROM files WHERE workspace_id = ?1 AND rel_path LIKE ?2")
                .map_err(|e| e.to_string())?;
            let collected = stmt
                .query_map(params![&workspace_id, format!("{old_prefix}%")], |row| {
                    Ok((row.get(0)?, row.get(1)?))
                })
                .map_err(|e| e.to_string())?
                .filter_map(Result::ok)
                .collect();
            collected
        };

        for (child_id, child_rel) in descendants {
            if let Some(suffix) = child_rel.strip_prefix(&old_prefix) {
                let updated_child = format!("{new_prefix}{suffix}");
                let _ = tx.execute(
                    "UPDATE files SET rel_path = ?1, missing_since = 0, updated_at = ?2 WHERE id = ?3",
                    params![&updated_child, now, &child_id],
                );
                if let (Ok(c_old), Ok(c_new)) = (
                    safe_join_rel(&root, &child_rel),
                    safe_join_rel(&root, &updated_child),
                ) {
                    rewrite_related_file_paths(
                        &tx,
                        &workspace_id,
                        &workspace_id,
                        &child_rel,
                        &updated_child,
                        &c_old,
                        &c_new,
                    );
                }
            }
        }
        tx.commit().map_err(|e| e.to_string())?;

        Ok(dest_rel)
    })
    .await
    .map_err(|e| format!("move task failed: {e}"))?
}

#[tauri::command]
pub async fn transfer_workspace_item(
    app: AppHandle,
    source_workspace_id: String,
    source_rel_path: String,
    target_workspace_id: String,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        if source_workspace_id == target_workspace_id {
            return Err("Source and destination workspaces are the same".into());
        }
        let src_rel = source_rel_path.trim().trim_matches('/').replace('\\', "/");
        if src_rel.is_empty() {
            return Err("Invalid source path".into());
        }
        let state = app.state::<AppState>();
        let (src_root, dst_root, src_virtual, dst_virtual) = {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            (
                get_workspace_root(&conn, &source_workspace_id)?,
                get_workspace_root(&conn, &target_workspace_id)?,
                is_virtual_workspace(&conn, &source_workspace_id),
                is_virtual_workspace(&conn, &target_workspace_id),
            )
        };
        if src_virtual || dst_virtual {
            return Err("Transfers to or from virtual workspaces are not supported".into());
        }
        let src_full = safe_join_rel(&src_root, &src_rel)?;
        if !src_full.exists() {
            return Err("Source item does not exist".into());
        }
        let name = src_full.file_name().ok_or("Invalid source filename")?.to_string_lossy().to_string();
        let dst_full = dst_root.join(&name);
        if dst_full.exists() {
            return Err(format!("An item named '{name}' already exists in the destination workspace"));
        }

        move_path_with_progress(&app, &src_full, &dst_full)?;
        let dest_rel = name;
        let fp = capture_fingerprint(&dst_full, true);
        let mut conn = state.db.lock().map_err(|e| e.to_string())?;
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        let now = now_unix();
        let records: Vec<(String, String, String, String, Option<String>)> = {
            let mut stmt = tx.prepare("SELECT id, rel_path, tags_json, note, media_json FROM files WHERE workspace_id = ?1 AND (rel_path = ?2 OR rel_path LIKE ?3) ORDER BY LENGTH(rel_path)").map_err(|e| e.to_string())?;
            let collected = stmt.query_map(params![&source_workspace_id, &src_rel, format!("{}/%", src_rel)], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?)))
                .map_err(|e| e.to_string())?.filter_map(Result::ok).collect();
            collected
        };
        for (_id, rel, tags, note, media) in &records {
            let suffix = rel.strip_prefix(&src_rel).unwrap_or("");
            let target_rel = format!("{dest_rel}{suffix}");
            let path = safe_join_rel(&dst_root, &target_rel)?;
            let child_fp = capture_fingerprint(&path, true);
            let (fs_id, size_bytes, quick_hash) = child_fp.map(|f| (f.fs_id, f.size_bytes, f.quick_hash)).unwrap_or_default();
            let id = new_id();
            tx.execute("INSERT OR REPLACE INTO files(id, workspace_id, rel_path, tags_json, note, media_json, fs_id, size_bytes, quick_hash, missing_since, updated_at) VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 0, ?10)", params![id, &target_workspace_id, &target_rel, tags, note, media, fs_id, size_bytes, quick_hash, now]).map_err(|e| e.to_string())?;
            let old_abs = safe_join_rel(&src_root, rel)?;
            rewrite_related_file_paths(&tx, &source_workspace_id, &target_workspace_id, rel, &target_rel, &old_abs, &path);
        }
        tx.execute("DELETE FROM files WHERE workspace_id = ?1 AND (rel_path = ?2 OR rel_path LIKE ?3)", params![&source_workspace_id, &src_rel, format!("{}/%", src_rel)]).map_err(|e| e.to_string())?;
        // Ensure a record exists for transferred files that were not indexed yet.
        if records.is_empty() && !dst_full.is_dir() {
            let category = classify_file(&dst_full.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default(), false);
            let _ = ensure_file_record(&tx, &target_workspace_id, &dest_rel, category)?;
            if let Some(ref f) = fp {
                tx.execute("UPDATE files SET fs_id = ?1, size_bytes = ?2, quick_hash = ?3, updated_at = ?4 WHERE workspace_id = ?5 AND rel_path = ?6", params![&f.fs_id, f.size_bytes, &f.quick_hash, now, &target_workspace_id, &dest_rel]).map_err(|e| e.to_string())?;
            }
        }
        tx.commit().map_err(|e| e.to_string())?;
        Ok(dest_rel)
    }).await.map_err(|e| format!("workspace transfer task failed: {e}"))?
}

#[tauri::command]
pub async fn copy_item(
    app: AppHandle,
    workspace_id: String,
    source_rel_path: String,
    target_rel_dir: String,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let src_rel = source_rel_path.trim().trim_matches('/').replace('\\', "/");
        let dst_dir_rel = target_rel_dir.trim().trim_matches('/').replace('\\', "/");

        if src_rel.is_empty() {
            return Err("Invalid source path".into());
        }
        if dst_dir_rel == src_rel || dst_dir_rel.starts_with(&format!("{src_rel}/")) {
            return Err("Cannot copy a folder into itself".into());
        }

        let root = {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            get_workspace_root(&conn, &workspace_id)?
        };

        let src_full = safe_join_rel(&root, &src_rel)?;
        let dst_dir_full = safe_join_rel(&root, &dst_dir_rel)?;

        if !src_full.exists() {
            return Err("Source item does not exist".into());
        }
        if !dst_dir_full.is_dir() {
            return Err("Target folder does not exist".into());
        }

        let name = src_full
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .ok_or_else(|| "Invalid source filename".to_string())?;

        let (final_name, dest_full) = unique_path_in_dir(&dst_dir_full, &name, "copy");
        let dest_rel = normalize_rel_path(&dst_dir_rel, &final_name);

        // Perform potentially huge recursive copy WITHOUT holding the SQLite lock
        copy_path_with_progress(&app, &src_full, &dest_full, "Copying")?;

        // Re-lock DB briefly to clone metadata onto the new copy
        let conn = state.db.lock().map_err(|e| e.to_string())?;
        let existing_meta: Option<(String, String, Option<String>)> = conn
            .query_row(
                "SELECT tags_json, note, media_json FROM files
                 WHERE workspace_id = ?1 AND rel_path = ?2",
                params![&workspace_id, &src_rel],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .optional()
            .map_err(|e| e.to_string())?;

        if let Some((tags_json, note, media_json)) = existing_meta {
            let new_id = new_id();
            let _ = conn.execute(
                "INSERT OR REPLACE INTO files(id, workspace_id, rel_path, tags_json, note, media_json, updated_at)
                 VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                params![
                    &new_id,
                    &workspace_id,
                    &dest_rel,
                    &tags_json,
                    &note,
                    &media_json,
                    now_unix()
                ],
            );
            stamp_file_fingerprint(&conn, &new_id, &dest_full);
        }

        Ok(dest_rel)
    })
    .await
    .map_err(|e| format!("copy task failed: {e}"))?
}

// ============================================================================
// Recursive Workspace Search & Safe File Preview (for AI & Global Search)
// ============================================================================

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchWorkspaceFilesRequest {
    pub workspace_id: String,
    pub root_path: Option<String>,
    pub library_bucket: Option<String>,
    pub query: Option<String>,
    pub category: Option<String>,
    pub extensions: Option<Vec<String>>,
    pub tags: Option<Vec<String>>,
    pub modified_after: Option<String>,
    pub modified_before: Option<String>,
    pub include_content: Option<bool>,
    pub limit: Option<usize>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceSearchHitDto {
    pub id: String,
    pub name: String,
    pub ext: String,
    pub category: String,
    pub path: String,
    pub rel_path: String,
    pub size_bytes: u64,
    pub size_label: String,
    pub modified: String,
    pub tags: Vec<String>,
    pub note: String,
    pub snippet: Option<String>,
    pub score: i32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceFilePreviewDto {
    pub id: String,
    pub name: String,
    pub ext: String,
    pub category: String,
    pub path: String,
    pub rel_path: String,
    pub size_bytes: u64,
    pub modified: String,
    pub tags: Vec<String>,
    pub note: String,
    pub media: Option<MediaSpecsDto>,
    pub content: Option<String>,
    pub truncated: bool,
}

pub(crate) fn should_skip_search_dir(name: &str) -> bool {
    name.starts_with('.')
        || matches!(
            name,
            "node_modules"
                | "target"
                | "dist"
                | "build"
                | ".next"
                | ".nuxt"
                | ".venv"
                | "venv"
                | "__pycache__"
                | ".cache"
                | "vendor"
                | "out"
                | "coverage"
        )
}

fn extract_content_snippet(text: &str, token: &str) -> String {
    let lower = text.to_lowercase();
    let Some(byte_pos) = lower.find(token) else {
        return String::new();
    };
    let mut start = byte_pos.saturating_sub(70);
    while start > 0 && !text.is_char_boundary(start) {
        start -= 1;
    }
    let mut end = (byte_pos + token.len() + 130).min(text.len());
    while end < text.len() && !text.is_char_boundary(end) {
        end += 1;
    }
    let raw = text[start..end].replace('\r', " ").replace('\n', " ");
    let collapsed = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    let prefix = if start > 0 { "…" } else { "" };
    let suffix = if end < text.len() { "…" } else { "" };
    format!("{prefix}{collapsed}{suffix}")
}

pub(crate) fn walk_workspace_entries(
    root: &Path,
    dir: &Path,
    rel_prefix: &str,
    depth: usize,
    max_entries: usize,
    out: &mut Vec<(String, String, PathBuf, bool)>,
) {
    if depth == 0 || out.len() >= max_entries {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        if out.len() >= max_entries {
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
        let is_dir = ft.is_dir();
        if is_dir && should_skip_search_dir(&name) {
            continue;
        }
        let rel_path = normalize_rel_path(rel_prefix, &name);
        out.push((name, rel_path.clone(), path.clone(), is_dir));
        if is_dir {
            walk_workspace_entries(root, &path, &rel_path, depth - 1, max_entries, out);
        }
    }
}

#[tauri::command]
pub async fn search_workspace_files(
    app: AppHandle,
    request: SearchWorkspaceFilesRequest,
) -> Result<Vec<WorkspaceSearchHitDto>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let (root, meta_map) = {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            let workspace_root = if request.library_bucket.is_some() {
                PathBuf::new()
            } else {
                get_workspace_root(&conn, &request.workspace_id)?
            };
            let scan_root = if let Some(bucket) = request.library_bucket.as_deref() {
                crate::modules::library::resolve_bucket_root(bucket)?.1
            } else {
                workspace_root
            };
            let root = if let Some(relative) = request.root_path.as_deref().filter(|p| !p.trim().is_empty()) {
                safe_join_rel(&scan_root, relative)?
            } else { scan_root };
            if !root.is_dir() {
                return Ok(Vec::new());
            }

            let mut meta_map: std::collections::HashMap<String, (String, Vec<String>, String)> =
                std::collections::HashMap::new();
            if request.library_bucket.is_none() {
                let mut stmt = conn
                    .prepare("SELECT id, rel_path, tags_json, note FROM files WHERE workspace_id = ?1")
                    .map_err(|e| e.to_string())?;
                let rows = stmt
                    .query_map(params![&request.workspace_id], |row| {
                        Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?, row.get::<_, String>(2)?, row.get::<_, String>(3)?))
                    })
                    .map_err(|e| e.to_string())?;
                for r in rows.flatten() {
                    let tags: Vec<String> = serde_json::from_str(&r.2).unwrap_or_default();
                    meta_map.insert(r.1, (r.0, tags, r.3));
                }
            }
            (root, meta_map)
        };

        let root_prefix = request.root_path.as_deref().unwrap_or("").trim_matches(|c| c == '/' || c == '\\').to_string();
        let mut walked: Vec<(String, String, PathBuf, bool)> = Vec::new();
        walk_workspace_entries(&root, &root, &root_prefix, 32, 50_000, &mut walked);

        let tokens: Vec<String> = request
            .query
            .as_deref()
            .unwrap_or("")
            .split(|c: char| c.is_whitespace() || c == ',' || c == ';')
            .map(|s| s.trim().to_lowercase())
            .filter(|s| !s.is_empty())
            .collect();

        let want_category = request
            .category
            .as_deref()
            .map(|s| s.trim().to_lowercase())
            .filter(|s| {
                matches!(
                    s.as_str(),
                    "image" | "video" | "audio" | "code" | "text" | "folder"
                )
            });

        let want_exts: Vec<String> = request
            .extensions
            .clone()
            .unwrap_or_default()
            .into_iter()
            .map(|e| e.trim().trim_start_matches('.').to_lowercase())
            .filter(|e| !e.is_empty() && e != "*" && e != "all" && e != "any")
            .collect();

        let want_tags: Vec<String> = request
            .tags
            .clone()
            .unwrap_or_default()
            .into_iter()
            .map(|t| t.trim().trim_start_matches('#').to_uppercase())
            .filter(|t| !t.is_empty() && t != "*" && t != "ALL" && t != "ANY")
            .collect();

        let is_iso_date = |s: &str| -> bool {
            let bytes = s.as_bytes();
            bytes.len() >= 10
                && bytes[0..4].iter().all(|b| b.is_ascii_digit())
                && bytes[4] == b'-'
                && bytes[5..7].iter().all(|b| b.is_ascii_digit())
                && bytes[7] == b'-'
                && bytes[8..10].iter().all(|b| b.is_ascii_digit())
        };

        let after_date = request
            .modified_after
            .as_deref()
            .map(|s| s.trim().to_string())
            .filter(|s| is_iso_date(s));
        let before_date = request
            .modified_before
            .as_deref()
            .map(|s| s.trim().to_string())
            .filter(|s| is_iso_date(s));

        let include_content = request.include_content.unwrap_or(true);
        let limit = request.limit.unwrap_or(25).clamp(1, 60);

        const MAX_CONTENT_SCAN_BYTES: u64 = 512 * 1024;
        let mut content_reads = 0usize;
        const MAX_CONTENT_READS: usize = 600;

        struct Candidate {
            matched_tokens: usize,
            score: i32,
            modified: String,
            id: Option<String>,
            name: String,
            ext_upper: String,
            category: &'static str,
            path: String,
            rel_path: String,
            size_bytes: u64,
            size_label: String,
            tags: Vec<String>,
            note: String,
            snippet: Option<String>,
        }

        let mut candidates: Vec<Candidate> = Vec::new();

        for (name, rel_path, full_path, is_dir) in walked {
            if is_dir && want_category.as_deref() != Some("folder") {
                continue;
            }
            let Ok(fs_meta) = fs::metadata(&full_path) else {
                continue;
            };
            let ext_lower = if is_dir {
                "dir".to_string()
            } else {
                full_path
                    .extension()
                    .map(|e| e.to_string_lossy().to_lowercase())
                    .unwrap_or_else(|| "file".to_string())
            };
            let category = classify_file(&ext_lower, is_dir);

            if let Some(ref wc) = want_category {
                if category != wc.as_str() {
                    continue;
                }
            }
            if !want_exts.is_empty() && !want_exts.iter().any(|e| e == &ext_lower) {
                continue;
            }

            let modified = format_modified(&fs_meta);
            let mod_date = modified.get(..10).unwrap_or(&modified);
            if let Some(ref after) = after_date {
                let cmp_after = after.get(..10).unwrap_or(after);
                if mod_date < cmp_after {
                    continue;
                }
            }
            if let Some(ref before) = before_date {
                let cmp_before = before.get(..10).unwrap_or(before);
                if mod_date > cmp_before {
                    continue;
                }
            }

            let (existing_id, tags, note) = match meta_map.get(&rel_path) {
                Some((id, t, n)) => (Some(id.clone()), t.clone(), n.clone()),
                None => (None, Vec::new(), String::new()),
            };

            if !want_tags.is_empty() {
                let upper_tags: Vec<String> = tags.iter().map(|t| t.to_uppercase()).collect();
                if !want_tags.iter().any(|wt| upper_tags.iter().any(|ut| ut == wt)) {
                    continue;
                }
            }

            let size_bytes = if is_dir { 0 } else { fs_meta.len() };
            let name_lower = name.to_lowercase();
            let rel_lower = rel_path.to_lowercase();
            let tags_lower: Vec<String> = tags.iter().map(|t| t.to_lowercase()).collect();
            let note_lower = note.to_lowercase();

            let mut score: i32 = 0;
            let mut matched_tokens: usize = 0;
            let mut snippet: Option<String> = None;

            if tokens.is_empty() {
                score = 10;
            } else {
                let mut content_text: Option<String> = None;
                let mut content_lower: Option<String> = None;

                for tok in &tokens {
                    let mut tok_hit = false;
                    if name_lower == *tok {
                        score += 120;
                        tok_hit = true;
                    } else if name_lower.contains(tok) {
                        score += 70;
                        tok_hit = true;
                    }
                    if rel_lower.contains(tok) {
                        score += 30;
                        tok_hit = true;
                    }
                    if tags_lower.iter().any(|t| t == tok || t.contains(tok)) {
                        score += 65;
                        tok_hit = true;
                    }
                    if !note_lower.is_empty() && note_lower.contains(tok) {
                        score += 50;
                        tok_hit = true;
                    }

                    if !tok_hit
                        && include_content
                        && !is_dir
                        && ((category == "text" || category == "code") || ext_lower == "pdf" || ext_lower == "docx")
                        && size_bytes > 0
                        && (size_bytes <= MAX_CONTENT_SCAN_BYTES || ext_lower == "pdf" || ext_lower == "docx")
                        && content_reads < MAX_CONTENT_READS
                    {
                        if content_text.is_none() {
                            content_reads += 1;
                            if ext_lower == "pdf" {
                                if let Ok(conn) = state.db.lock() {
                                    if let Some(s) = crate::modules::pdf::extract_pdf_text_cached(&conn, &full_path, 48_000) {
                                        content_lower = Some(s.to_lowercase());
                                        content_text = Some(s);
                                    }
                                }
                            } else if ext_lower == "docx" {
                                if let Ok(conn) = state.db.lock() {
                                    if let Some(s) = crate::modules::docx::extract_docx_text_cached(&conn, &full_path, 48_000) {
                                        content_lower = Some(s.to_lowercase());
                                        content_text = Some(s);
                                    }
                                }
                            } else if let Ok(bytes) = fs::read(&full_path) {
                                if let Ok(s) = String::from_utf8(bytes) {
                                    content_lower = Some(s.to_lowercase());
                                    content_text = Some(s);
                                }
                            }
                        }
                        if let (Some(ref cl), Some(ref ct)) = (&content_lower, &content_text) {
                            if cl.contains(tok) {
                                score += 40;
                                tok_hit = true;
                                if snippet.is_none() {
                                    let sn = extract_content_snippet(ct, tok);
                                    if !sn.is_empty() {
                                        snippet = Some(sn);
                                    }
                                }
                            }
                        }
                    }

                    if tok_hit {
                        matched_tokens += 1;
                    }
                }

                if matched_tokens == 0 {
                    continue;
                }
                if matched_tokens == tokens.len() {
                    score += 100;
                }
            }

            candidates.push(Candidate {
                matched_tokens,
                score,
                modified,
                id: existing_id,
                name,
                ext_upper: ext_lower.to_uppercase(),
                category,
                path: full_path.to_string_lossy().to_string(),
                rel_path,
                size_bytes,
                size_label: format_size(size_bytes, is_dir),
                tags,
                note,
                snippet,
            });
        }

        candidates.sort_by(|a, b| {
            b.matched_tokens
                .cmp(&a.matched_tokens)
                .then_with(|| b.score.cmp(&a.score))
                .then_with(|| b.modified.cmp(&a.modified))
        });
        candidates.truncate(limit);

        let conn = state.db.lock().map_err(|e| e.to_string())?;
        let mut hits = Vec::with_capacity(candidates.len());
        for c in candidates {
            let id = match c.id {
                Some(existing) => existing,
                None if request.library_bucket.is_some() => format!("library:{}:{}", request.library_bucket.as_deref().unwrap_or_default(), c.rel_path),
                None => ensure_file_record(&conn, &request.workspace_id, &c.rel_path, c.category)?.0,
            };
            hits.push(WorkspaceSearchHitDto {
                id,
                name: c.name,
                ext: c.ext_upper,
                category: c.category.to_string(),
                path: c.path,
                rel_path: c.rel_path,
                size_bytes: c.size_bytes,
                size_label: c.size_label,
                modified: c.modified,
                tags: c.tags,
                note: c.note,
                snippet: c.snippet,
                score: c.score,
            });
        }

        Ok(hits)
    })
    .await
    .map_err(|e| format!("search task failed: {e}"))?
}

#[tauri::command]
pub async fn read_workspace_file_preview(
    app: AppHandle,
    workspace_id: String,
    rel_path: String,
    max_bytes: Option<usize>,
) -> Result<WorkspaceFilePreviewDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let clean_rel = rel_path.trim().trim_matches('/').replace('\\', "/");
        if clean_rel.is_empty() {
            return Err("Invalid relative path".into());
        }
        let root = {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            get_workspace_root(&conn, &workspace_id)?
        };
        let full = safe_join_rel(&root, &clean_rel)?;
        if !full.is_file() {
            return Err(format!("File not found: {clean_rel}"));
        }

        let meta = fs::metadata(&full).map_err(|e| format!("metadata error: {e}"))?;
        let name = full
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_default();
        let ext_lower = full
            .extension()
            .map(|e| e.to_string_lossy().to_lowercase())
            .unwrap_or_else(|| "file".to_string());
        let category = classify_file(&ext_lower, false);

        let (id, tags, note, media) = {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            ensure_file_record(&conn, &workspace_id, &clean_rel, category)?
        };

        let cap = max_bytes.unwrap_or(16_000).clamp(512, 120_000);
        let mut content: Option<String> = None;
        let mut truncated = false;

        if ext_lower == "pdf" {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            if let Some(text) = crate::modules::pdf::extract_pdf_text_cached(&conn, &full, cap) {
                if text.len() >= cap {
                    truncated = true;
                }
                content = Some(text);
            }
        } else if ext_lower == "docx" {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            if let Some(text) = crate::modules::docx::extract_docx_text_cached(&conn, &full, cap) {
                if text.len() >= cap {
                    truncated = true;
                }
                content = Some(text);
            }
        } else if category == "text" || category == "code" {
            // Bounded read: never load a multi-GB file into RAM just for a preview
            if let Ok(file) = File::open(&full) {
                let mut buf = Vec::with_capacity(cap.min(64 * 1024));
                if file.take((cap as u64) + 1).read_to_end(&mut buf).is_ok() {
                    if buf.len() > cap {
                        truncated = true;
                        content = Some(String::from_utf8_lossy(&buf[..cap]).to_string());
                    } else if let Ok(text) = String::from_utf8(buf) {
                        content = Some(text);
                    }
                }
            }
        }

        Ok(WorkspaceFilePreviewDto {
            id,
            name,
            ext: ext_lower.to_uppercase(),
            category: category.to_string(),
            path: full.to_string_lossy().to_string(),
            rel_path: clean_rel,
            size_bytes: meta.len(),
            modified: format_modified(&meta),
            tags,
            note,
            media,
            content,
            truncated,
        })
    })
    .await
    .map_err(|e| format!("preview task failed: {e}"))?
}

// ============================================================================
// External Move Tracking, Reconciliation & Unlinked Record Recovery
// ============================================================================

#[tauri::command]
pub async fn reconcile_workspace_files(
    app: AppHandle,
    workspace_id: String,
) -> Result<ReconcileResultDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        reconcile_workspace_files_with_db(&workspace_id, |f| {
            let mut conn = state.db.lock().map_err(|e| e.to_string())?;
            f(&mut conn)
        })
    })
    .await
    .map_err(|e| format!("reconcile task failed: {e}"))?
}

#[tauri::command]
pub async fn relink_file_record(
    app: AppHandle,
    file_id: String,
    target_workspace_id: String,
    target_rel_path: String,
    merge_if_exists: Option<bool>,
) -> Result<RelinkedRecordDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let clean_target_rel = target_rel_path
            .trim()
            .trim_matches('/')
            .replace('\\', "/");
        if clean_target_rel.is_empty() {
            return Err("Invalid target relative path".into());
        }

        // 1. Read source record & target workspace root under brief lock
        let (old_ws_id, old_rel_path, old_tags_json, old_note, old_vfolder, old_root, target_root) = {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            let (ws_id, rel, tags_json, note, vfolder): (String, String, String, String, String) = conn
                .query_row(
                    "SELECT workspace_id, rel_path, tags_json, note, virtual_folder
                     FROM files WHERE id = ?1",
                    params![&file_id],
                    |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?)),
                )
                .map_err(|e| format!("file record not found: {e}"))?;
            let old_root = get_workspace_root(&conn, &ws_id).unwrap_or_default();
            let target_root = get_workspace_root(&conn, &target_workspace_id)?;
            (ws_id, rel, tags_json, note, vfolder, old_root, target_root)
        };

        // 2. Validate target file on disk & capture fingerprint WITHOUT holding DB lock
        let target_full = safe_join_rel(&target_root, &clean_target_rel)?;
        if !target_full.exists() {
            return Err(format!("Target file does not exist on disk: {clean_target_rel}"));
        }
        let fp = capture_fingerprint(&target_full, true);
        let old_abs = safe_join_rel(&old_root, &old_rel_path).unwrap_or_else(|_| old_root.join(&old_rel_path));

        // 3. Apply relink atomically
        let mut conn = state.db.lock().map_err(|e| e.to_string())?;
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        let now = now_unix();

        let existing_target: Option<(String, String, String, String, String)> = tx
            .query_row(
                "SELECT id, tags_json, note, virtual_folder, ai_tag_status
                 FROM files WHERE workspace_id = ?1 AND rel_path = ?2 AND id != ?3",
                params![&target_workspace_id, &clean_target_rel, &file_id],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?)),
            )
            .optional()
            .map_err(|e| e.to_string())?;

        let mut merged_tags_json = old_tags_json;
        let mut merged_note = old_note;
        let cross_workspace = old_ws_id != target_workspace_id;
        let mut final_vfolder = if cross_workspace { String::new() } else { old_vfolder };

        if let Some((dst_id, dst_tags_json, dst_note, dst_vfolder, dst_ai_status)) = existing_target {
            if has_meaningful_metadata(&dst_tags_json, &dst_note, &dst_vfolder, &dst_ai_status) {
                if !merge_if_exists.unwrap_or(false) {
                    return Err(
                        "TARGET_HAS_METADATA:Target file already has saved metadata. Confirm merge to combine tags and notes."
                            .into(),
                    );
                }
                // Merge tags (deduped case-insensitively) and combine notes safely
                let mut tags: Vec<String> = serde_json::from_str(&merged_tags_json).unwrap_or_default();
                let dst_tags: Vec<String> = serde_json::from_str(&dst_tags_json).unwrap_or_default();
                for t in dst_tags {
                    if !tags.iter().any(|existing| existing.eq_ignore_ascii_case(&t)) {
                        tags.push(t);
                    }
                }
                merged_tags_json = serde_json::to_string(&tags).unwrap_or_else(|_| "[]".into());

                if !dst_note.trim().is_empty() {
                    if merged_note.trim().is_empty() {
                        merged_note = dst_note;
                    } else if merged_note.trim() != dst_note.trim() {
                        merged_note = format!("{}\n\n{}", merged_note.trim(), dst_note.trim());
                    }
                }
                if final_vfolder.is_empty() && !dst_vfolder.is_empty() {
                    final_vfolder = dst_vfolder;
                }
            }
            tx.execute("DELETE FROM files WHERE id = ?1", params![&dst_id])
                .map_err(|e| format!("failed to clear target placeholder record: {e}"))?;
        }

        let (fs_id, size_bytes, quick_hash) = match fp {
            Some(f) => (f.fs_id, f.size_bytes, f.quick_hash),
            None => (String::new(), -1, String::new()),
        };

        tx.execute(
            "UPDATE files
             SET workspace_id = ?1, rel_path = ?2, tags_json = ?3, note = ?4,
                 virtual_folder = ?5, fs_id = ?6, size_bytes = ?7, quick_hash = ?8,
                 missing_since = 0, updated_at = ?9
             WHERE id = ?10",
            params![
                &target_workspace_id,
                &clean_target_rel,
                &merged_tags_json,
                &merged_note,
                &final_vfolder,
                &fs_id,
                size_bytes,
                &quick_hash,
                now,
                &file_id
            ],
        )
        .map_err(|e| format!("failed to relink file record: {e}"))?;

        rewrite_related_file_paths(
            &tx,
            &old_ws_id,
            &target_workspace_id,
            &old_rel_path,
            &clean_target_rel,
            &old_abs,
            &target_full,
        );

        tx.commit().map_err(|e| e.to_string())?;

        Ok(RelinkedRecordDto {
            file_id,
            workspace_id: target_workspace_id,
            old_rel_path,
            new_rel_path: clean_target_rel,
            matched_by: "manual".to_string(),
        })
    })
    .await
    .map_err(|e| format!("relink task failed: {e}"))?
}

#[tauri::command]
pub fn discard_unlinked_file_records(
    state: tauri::State<'_, AppState>,
    file_ids: Vec<String>,
) -> Result<usize, String> {
    if file_ids.is_empty() {
        return Ok(0);
    }
    let mut conn = state.db.lock().map_err(|e| e.to_string())?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    let mut deleted = 0usize;
    for id in file_ids {
        let changed = tx
            .execute("DELETE FROM files WHERE id = ?1", params![id])
            .map_err(|e| format!("failed to discard unlinked record: {e}"))?;
        deleted += changed;
    }
    tx.commit().map_err(|e| e.to_string())?;
    Ok(deleted)
}

#[tauri::command]
pub async fn list_workspace_rel_paths(
    app: AppHandle,
    workspace_id: String,
) -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let root = {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            get_workspace_root(&conn, &workspace_id)?
        };
        if !root.is_dir() {
            return Ok(Vec::new());
        }
        let mut walked = Vec::new();
        walk_workspace_entries(&root, &root, "", 10, 12_000, &mut walked);
        let mut paths: Vec<String> = walked
            .into_iter()
            .filter(|(_, _, _, is_dir)| !*is_dir)
            .map(|(_, rel_path, _, _)| rel_path)
            .collect();
        paths.sort_by(|a, b| a.to_lowercase().cmp(&b.to_lowercase()));
        Ok(paths)
    })
    .await
    .map_err(|e| format!("list workspace paths task failed: {e}"))?
}
