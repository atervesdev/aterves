use std::collections::HashMap;
use std::fs::{self, File};
use std::io::Read;
use std::net::IpAddr;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::thread;
use std::time::Duration;

use futures_util::StreamExt;
use reqwest::header::CONTENT_TYPE;
use reqwest::{redirect, Url};
use rusqlite::params;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Emitter, Manager, State};

use super::binaries::{check_tools, resolve_binary, resolve_executable_dir, MediaToolsStatusDto};
use super::db::{
    canonicalize_dir, normalize_win_path, require_active_root_dir, resolve_stored_path, AppState,
};
use super::fs_ops::unique_path_in_dir;
use super::media_core::JobProgressEvent;
use super::plugin_host::{
    ensure_within_workspace_read, is_valid_plugin_id, require_any_plugin_permission,
    require_plugin_permission, resolve_safe_relative,
};
use super::updater::hex_encode_lower;
use crate::modules::explorer::{classify_file, open_in_browser};
use crate::modules::workspaces::{register_workspace_dir, sanitize_workspace_name, WorkspaceDto};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

const MAX_NET_FETCH_BYTES: usize = 4 * 1024 * 1024; // 4 MiB
const MAX_PROCESS_OUTPUT_BYTES: usize = 8 * 1024 * 1024; // 8 MiB
const MAX_WALK_FILES: usize = 50_000;
const MAX_HASH_BATCH: usize = 2_000;

const ALLOWED_PKG_MANAGERS: &[&str] = &["bun", "pnpm", "yarn", "npm"];

fn workspace_root_for_id(state: &AppState, workspace_id: &str) -> Result<PathBuf, String> {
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

fn resolve_workspace_sub_dir(ws_root: &Path, rel_dir: Option<&str>) -> PathBuf {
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

fn find_enclosing_marker_dir(start: &Path, stop_at: &Path, marker: &str) -> Option<PathBuf> {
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
// 1. Bounded Network Fetch (`net:fetch`)
// ============================================================================

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginNetFetchResponse {
    pub status: u16,
    pub final_url: String,
    pub content_type: String,
    pub body: String,
}

fn is_disallowed_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => {
            v4.is_loopback()
                || v4.is_private()
                || v4.is_link_local()
                || v4.is_broadcast()
                || v4.is_unspecified()
                || v4.is_multicast()
                || (v4.octets()[0] == 100 && (v4.octets()[1] & 0b1100_0000) == 64) // CGNAT 100.64/10
        }
        IpAddr::V6(v6) => {
            if let Some(mapped) = v6.to_ipv4_mapped() {
                return is_disallowed_ip(IpAddr::V4(mapped));
            }
            let seg0 = v6.segments()[0];
            v6.is_loopback()
                || v6.is_unspecified()
                || v6.is_multicast()
                || (seg0 & 0xfe00) == 0xfc00 // unique local fc00::/7
                || (seg0 & 0xffc0) == 0xfe80 // link-local fe80::/10
        }
    }
}

pub(crate) fn validate_plugin_fetch_url(url: &Url) -> Result<(), String> {
    let scheme = url.scheme();
    if scheme != "https" && scheme != "http" {
        return Err("Only http:// and https:// URLs are permitted".to_string());
    }
    if !url.username().is_empty() || url.password().is_some() {
        return Err("Embedded credentials in URLs are not permitted".to_string());
    }
    let host = url
        .host_str()
        .ok_or_else(|| "URL must include a valid host".to_string())?
        .trim_end_matches('.')
        .to_ascii_lowercase();
    if host.is_empty()
        || host == "localhost"
        || host.ends_with(".localhost")
        || host.ends_with(".local")
        || host.ends_with(".internal")
    {
        return Err("Fetching local or private hosts is not permitted".to_string());
    }
    let bare_host = host.trim_start_matches('[').trim_end_matches(']');
    if let Ok(ip) = bare_host.parse::<IpAddr>() {
        if is_disallowed_ip(ip) {
            return Err("Fetching private, loopback, or link-local IPs is not permitted".to_string());
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn plugin_net_fetch_text(
    plugin_id: String,
    url: String,
    timeout_ms: Option<u64>,
) -> Result<PluginNetFetchResponse, String> {
    require_plugin_permission(&plugin_id, "net:fetch")?;
    let parsed = Url::parse(url.trim()).map_err(|e| format!("Invalid URL: {e}"))?;
    validate_plugin_fetch_url(&parsed)?;

    let timeout = Duration::from_millis(timeout_ms.unwrap_or(12_000).clamp(1_000, 30_000));
    let policy = redirect::Policy::custom(|attempt| {
        if attempt.previous().len() >= 5 {
            return attempt.error("Too many HTTP redirects");
        }
        if let Err(reason) = validate_plugin_fetch_url(attempt.url()) {
            return attempt.error(reason);
        }
        attempt.follow()
    });

    let client = reqwest::Client::builder()
        .timeout(timeout)
        .redirect(policy)
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AtervesStudio/1.0")
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))?;

    let resp = client
        .get(parsed)
        .send()
        .await
        .map_err(|e| format!("Network request failed: {e}"))?;

    let status = resp.status().as_u16();
    let final_url = resp.url().to_string();
    let content_type = resp
        .headers()
        .get(CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_string();

    let mut buf = Vec::new();
    let mut stream = resp.bytes_stream();
    while let Some(chunk_res) = stream.next().await {
        let chunk = chunk_res.map_err(|e| format!("Failed reading response body: {e}"))?;
        if buf.len().saturating_add(chunk.len()) > MAX_NET_FETCH_BYTES {
            let remaining = MAX_NET_FETCH_BYTES.saturating_sub(buf.len());
            buf.extend_from_slice(&chunk[..remaining]);
            break;
        }
        buf.extend_from_slice(&chunk);
    }

    Ok(PluginNetFetchResponse {
        status,
        final_url,
        content_type,
        body: String::from_utf8_lossy(&buf).into_owned(),
    })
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
        return Err(format!("Cannot hash more than {MAX_HASH_BATCH} files per batch"));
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

// ============================================================================
// 3. Scoped Process Execution (`process:*`) & Streaming Jobs
// ============================================================================

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginProcessCwd {
    pub mode: String, // "workspace" | "workspacesRoot" | "binaryDir"
    #[serde(default)]
    pub workspace_id: Option<String>,
    #[serde(default)]
    pub rel_dir: Option<String>,
    #[serde(default)]
    pub enclosing_marker: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginProcessExecResult {
    pub success: bool,
    pub exit_code: i32,
    pub stdout: String,
    pub stderr: String,
    pub binary_found: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginProcessStreamEvent {
    pub stream_id: String,
    pub plugin_id: String,
    pub kind: String, // "stdout" | "stderr" | "exit" | "error"
    pub line: Option<String>,
    pub success: Option<bool>,
    pub exit_code: Option<i32>,
    pub message: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginBinariesInfoDto {
    pub tools: MediaToolsStatusDto,
    pub waifu2x_dir: Option<String>,
}

pub(crate) fn required_permissions_for_tool(tool: &str) -> Result<&'static [&'static str], String> {
    match tool.trim().to_ascii_lowercase().as_str() {
        "ffmpeg" => Ok(&["process:ffmpeg", "process:waifu2x"]),
        "ffprobe" => Ok(&["process:ffmpeg"]),
        "waifu2x-ncnn-vulkan" => Ok(&["process:waifu2x"]),
        "yt-dlp" => Ok(&["process:yt-dlp"]),
        "git" => Ok(&["process:git"]),
        "bun" | "pnpm" | "yarn" | "npm" => Ok(&["process:pkg-managers"]),
        other => Err(format!(
            "Executable '{other}' is not in Aterves's allowlisted plugin tools"
        )),
    }
}

fn resolve_tool_executable(state: &AppState, tool: &str) -> Result<String, String> {
    let normalized = tool.trim().to_ascii_lowercase();
    match normalized.as_str() {
        "ffmpeg" => {
            let conn = state.db.lock().map_err(|_| "DB lock poisoned".to_string())?;
            Ok(resolve_binary(&conn, "ffmpegPath", "ffmpeg"))
        }
        "ffprobe" => {
            let conn = state.db.lock().map_err(|_| "DB lock poisoned".to_string())?;
            Ok(resolve_binary(&conn, "ffprobePath", "ffprobe"))
        }
        "waifu2x-ncnn-vulkan" => {
            let conn = state.db.lock().map_err(|_| "DB lock poisoned".to_string())?;
            Ok(resolve_binary(&conn, "waifu2xPath", "waifu2x-ncnn-vulkan"))
        }
        "yt-dlp" => {
            let conn = state.db.lock().map_err(|_| "DB lock poisoned".to_string())?;
            Ok(resolve_binary(&conn, "ytDlpPath", "yt-dlp"))
        }
        "git" => Ok("git".to_string()),
        "bun" => Ok(if cfg!(target_os = "windows") {
            "bun.exe".to_string()
        } else {
            "bun".to_string()
        }),
        "npm" => Ok(if cfg!(target_os = "windows") {
            "npm.cmd".to_string()
        } else {
            "npm".to_string()
        }),
        "pnpm" => Ok(if cfg!(target_os = "windows") {
            "pnpm.cmd".to_string()
        } else {
            "pnpm".to_string()
        }),
        "yarn" => Ok(if cfg!(target_os = "windows") {
            "yarn.cmd".to_string()
        } else {
            "yarn".to_string()
        }),
        other => Err(format!("Unsupported plugin executable '{other}'")),
    }
}

fn resolve_process_cwd(
    state: &AppState,
    plugin_id: &str,
    bin_path: &str,
    cwd: Option<&PluginProcessCwd>,
) -> Result<Option<PathBuf>, String> {
    let Some(spec) = cwd else {
        return Ok(None);
    };
    match spec.mode.as_str() {
        "none" | "" => Ok(None),
        "binaryDir" => {
            let dir = resolve_executable_dir(bin_path).ok_or_else(|| {
                format!("Executable directory could not be resolved for '{bin_path}'")
            })?;
            Ok(Some(dir))
        }
        "workspacesRoot" => {
            require_plugin_permission(plugin_id, "workspace:manage")?;
            let root = require_active_root_dir()?;
            let ws_dir = root.join("Workspaces");
            fs::create_dir_all(&ws_dir)
                .map_err(|e| format!("Failed preparing Workspaces folder: {e}"))?;
            Ok(Some(ws_dir))
        }
        "workspace" => {
            let ws_id = spec
                .workspace_id
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .ok_or_else(|| "Missing workspaceId for workspace cwd".to_string())?;
            let ws_root = workspace_root_for_id(state, ws_id)?;
            let target = resolve_workspace_sub_dir(&ws_root, spec.rel_dir.as_deref());
            if let Some(marker) = spec
                .enclosing_marker
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
            {
                let enclosing = find_enclosing_marker_dir(&target, &ws_root, marker)
                    .ok_or_else(|| format!("Enclosing '{marker}' directory not found"))?;
                Ok(Some(enclosing))
            } else {
                Ok(Some(target))
            }
        }
        other => Err(format!("Unsupported process cwd mode '{other}'")),
    }
}

#[tauri::command]
pub async fn plugin_process_exec(
    app: AppHandle,
    plugin_id: String,
    tool: String,
    args: Vec<String>,
    cwd: Option<PluginProcessCwd>,
) -> Result<PluginProcessExecResult, String> {
    let perms = required_permissions_for_tool(&tool)?;
    require_any_plugin_permission(&plugin_id, perms)?;
    if args.len() > 256 {
        return Err("Too many command arguments".to_string());
    }

    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let bin = resolve_tool_executable(&state, &tool)?;
        let resolved_cwd = resolve_process_cwd(&state, &plugin_id, &bin, cwd.as_ref())?;

        let mut cmd = Command::new(&bin);
        if let Some(dir) = resolved_cwd {
            cmd.current_dir(dir);
        }
        if tool.eq_ignore_ascii_case("git") {
            cmd.env("GIT_TERMINAL_PROMPT", "0");
        }
        cmd.args(&args);
        #[cfg(target_os = "windows")]
        cmd.creation_flags(CREATE_NO_WINDOW);

        match cmd.output() {
            Ok(out) => {
                let stdout_slice = &out.stdout[..out.stdout.len().min(MAX_PROCESS_OUTPUT_BYTES)];
                let stderr_slice = &out.stderr[..out.stderr.len().min(MAX_PROCESS_OUTPUT_BYTES)];
                Ok(PluginProcessExecResult {
                    success: out.status.success(),
                    exit_code: out.status.code().unwrap_or(-1),
                    stdout: String::from_utf8_lossy(stdout_slice).into_owned(),
                    stderr: String::from_utf8_lossy(stderr_slice).into_owned(),
                    binary_found: true,
                })
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(PluginProcessExecResult {
                success: false,
                exit_code: -1,
                stdout: String::new(),
                stderr: format!("Executable '{bin}' not found"),
                binary_found: false,
            }),
            Err(e) => Err(format!("Failed running '{tool}': {e}")),
        }
    })
    .await
    .map_err(|e| format!("Process task failed: {e}"))?
}

fn stream_pipe_lines(
    mut reader: impl Read,
    app: AppHandle,
    stream_id: String,
    plugin_id: String,
    kind: &'static str,
    split_cr: bool,
) {
    let mut buf = [0u8; 1024];
    let mut carry = String::new();
    while let Ok(n) = reader.read(&mut buf) {
        if n == 0 {
            break;
        }
        carry.push_str(&String::from_utf8_lossy(&buf[..n]));
        loop {
            let pos = if split_cr {
                carry.find(['\r', '\n'])
            } else {
                carry.find('\n')
            };
            let Some(idx) = pos else {
                break;
            };
            let line = carry[..idx].trim_end_matches('\r').to_string();
            carry = carry[idx + 1..].to_string();
            if !line.is_empty() {
                let _ = app.emit(
                    "aterves://plugin-process-event",
                    PluginProcessStreamEvent {
                        stream_id: stream_id.clone(),
                        plugin_id: plugin_id.clone(),
                        kind: kind.to_string(),
                        line: Some(line),
                        success: None,
                        exit_code: None,
                        message: None,
                    },
                );
            }
        }
    }
    let rem = carry.trim().to_string();
    if !rem.is_empty() {
        let _ = app.emit(
            "aterves://plugin-process-event",
            PluginProcessStreamEvent {
                stream_id,
                plugin_id,
                kind: kind.to_string(),
                line: Some(rem),
                success: None,
                exit_code: None,
                message: None,
            },
        );
    }
}

#[tauri::command]
pub fn plugin_process_spawn_stream(
    app: AppHandle,
    state: State<'_, AppState>,
    plugin_id: String,
    stream_id: String,
    tool: String,
    args: Vec<String>,
    cwd: Option<PluginProcessCwd>,
    split_cr: Option<bool>,
) -> Result<String, String> {
    let perms = required_permissions_for_tool(&tool)?;
    require_any_plugin_permission(&plugin_id, perms)?;
    if stream_id.trim().is_empty() || stream_id.len() > 128 {
        return Err("Invalid streamId".to_string());
    }
    if args.len() > 256 {
        return Err("Too many command arguments".to_string());
    }

    let bin = resolve_tool_executable(&state, &tool)?;
    let resolved_cwd = resolve_process_cwd(&state, &plugin_id, &bin, cwd.as_ref())?;
    let do_split_cr = split_cr.unwrap_or(false);
    let sid_ret = stream_id.clone();

    thread::spawn(move || {
        let mut cmd = Command::new(&bin);
        if let Some(dir) = resolved_cwd {
            cmd.current_dir(dir);
        }
        if tool.eq_ignore_ascii_case("git") {
            cmd.env("GIT_TERMINAL_PROMPT", "0");
        }
        cmd.args(&args)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        #[cfg(target_os = "windows")]
        cmd.creation_flags(CREATE_NO_WINDOW);

        let mut child = match cmd.spawn() {
            Ok(c) => c,
            Err(e) => {
                let _ = app.emit(
                    "aterves://plugin-process-event",
                    PluginProcessStreamEvent {
                        stream_id,
                        plugin_id,
                        kind: "error".to_string(),
                        line: None,
                        success: Some(false),
                        exit_code: Some(-1),
                        message: Some(format!("Failed to launch {tool} ({bin}): {e}")),
                    },
                );
                return;
            }
        };

        let out_handle = child.stdout.take().map(|stdout| {
            let app_c = app.clone();
            let sid_c = stream_id.clone();
            let pid_c = plugin_id.clone();
            thread::spawn(move || {
                stream_pipe_lines(stdout, app_c, sid_c, pid_c, "stdout", do_split_cr);
            })
        });

        let err_handle = child.stderr.take().map(|stderr| {
            let app_c = app.clone();
            let sid_c = stream_id.clone();
            let pid_c = plugin_id.clone();
            thread::spawn(move || {
                stream_pipe_lines(stderr, app_c, sid_c, pid_c, "stderr", do_split_cr);
            })
        });

        if let Some(h) = out_handle {
            let _ = h.join();
        }
        if let Some(h) = err_handle {
            let _ = h.join();
        }

        match child.wait() {
            Ok(status) => {
                let _ = app.emit(
                    "aterves://plugin-process-event",
                    PluginProcessStreamEvent {
                        stream_id,
                        plugin_id,
                        kind: "exit".to_string(),
                        line: None,
                        success: Some(status.success()),
                        exit_code: Some(status.code().unwrap_or(-1)),
                        message: None,
                    },
                );
            }
            Err(e) => {
                let _ = app.emit(
                    "aterves://plugin-process-event",
                    PluginProcessStreamEvent {
                        stream_id,
                        plugin_id,
                        kind: "error".to_string(),
                        line: None,
                        success: Some(false),
                        exit_code: Some(-1),
                        message: Some(format!("Process wait failed: {e}")),
                    },
                );
            }
        }
    });

    Ok(sid_ret)
}

#[tauri::command]
pub async fn plugin_binaries_info(
    app: AppHandle,
    plugin_id: String,
) -> Result<PluginBinariesInfoDto, String> {
    require_any_plugin_permission(
        &plugin_id,
        &[
            "process:ffmpeg",
            "process:waifu2x",
            "process:yt-dlp",
            "process:git",
            "process:pkg-managers",
        ],
    )?;
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let tools = {
            let conn = state.db.lock().map_err(|_| "DB lock poisoned".to_string())?;
            check_tools(&conn)
        };
        let waifu2x_dir = if tools.waifu2x_found {
            resolve_executable_dir(&tools.waifu2x_path)
                .map(|p| p.to_string_lossy().to_string())
        } else {
            None
        };
        Ok(PluginBinariesInfoDto { tools, waifu2x_dir })
    })
    .await
    .map_err(|e| format!("Binaries check failed: {e}"))?
}

pub(crate) fn compute_unique_sibling_path(
    input_path: &Path,
    desired_filename: &str,
    force_unique: bool,
) -> Result<PathBuf, String> {
    let clean = desired_filename.trim();
    if clean.is_empty()
        || clean.contains('/')
        || clean.contains('\\')
        || clean == "."
        || clean == ".."
    {
        return Err("Output filename must not contain folder separators".to_string());
    }
    let parent = input_path
        .parent()
        .ok_or_else(|| "Cannot resolve parent directory".to_string())?;
    let candidate = if force_unique {
        unique_path_in_dir(parent, clean, "").1
    } else {
        parent.join(clean)
    };
    if candidate == input_path {
        return Err("Output filename must differ from the input file".to_string());
    }
    Ok(candidate)
}

#[tauri::command]
pub fn plugin_path_sibling_output(
    plugin_id: String,
    input_path: String,
    output_filename: String,
    force_unique: Option<bool>,
) -> Result<String, String> {
    require_any_plugin_permission(&plugin_id, &["process:ffmpeg", "process:waifu2x"])?;
    let in_p = PathBuf::from(input_path.trim());
    if !in_p.is_file() {
        return Err(format!("Input file not found: {input_path}"));
    }
    let out = compute_unique_sibling_path(&in_p, &output_filename, force_unique.unwrap_or(false))?;
    Ok(out.to_string_lossy().to_string())
}

#[tauri::command]
pub fn plugin_path_file_size(plugin_id: String, path: String) -> Result<Option<u64>, String> {
    require_any_plugin_permission(
        &plugin_id,
        &["process:ffmpeg", "process:waifu2x", "process:yt-dlp"],
    )?;
    let p = Path::new(path.trim());
    if p.is_file() {
        Ok(fs::metadata(p).ok().map(|m| m.len()))
    } else {
        Ok(None)
    }
}

#[tauri::command]
pub fn plugin_temp_file_path(plugin_id: String, filename: String) -> Result<String, String> {
    require_any_plugin_permission(&plugin_id, &["process:ffmpeg", "process:waifu2x"])?;
    if !is_valid_plugin_id(&plugin_id) {
        return Err("Invalid plugin id".to_string());
    }
    let clean = filename.trim();
    if clean.is_empty()
        || clean.contains('/')
        || clean.contains('\\')
        || clean.contains("..")
    {
        return Err("Invalid temporary filename".to_string());
    }
    let dir = std::env::temp_dir().join(format!("aterves-plugin-{plugin_id}"));
    fs::create_dir_all(&dir).map_err(|e| format!("Failed creating plugin temp dir: {e}"))?;
    Ok(dir.join(clean).to_string_lossy().to_string())
}

#[tauri::command]
pub fn plugin_temp_file_remove(plugin_id: String, filename: String) -> Result<(), String> {
    require_any_plugin_permission(&plugin_id, &["process:ffmpeg", "process:waifu2x"])?;
    if !is_valid_plugin_id(&plugin_id) {
        return Err("Invalid plugin id".to_string());
    }
    let clean = filename.trim();
    if clean.is_empty()
        || clean.contains('/')
        || clean.contains('\\')
        || clean.contains("..")
    {
        return Err("Invalid temporary filename".to_string());
    }
    let target = std::env::temp_dir()
        .join(format!("aterves-plugin-{plugin_id}"))
        .join(clean);
    if target.is_file() {
        let _ = fs::remove_file(target);
    }
    Ok(())
}

// ============================================================================
// 4. Shell, Terminal, Workspace Manage & Job Progress
// ============================================================================

#[tauri::command]
pub fn plugin_shell_open_external(plugin_id: String, url: String) -> Result<(), String> {
    require_plugin_permission(&plugin_id, "shell:open-external")?;
    let trimmed = url.trim();
    if !trimmed.starts_with("http://") && !trimmed.starts_with("https://") {
        return Err("Only http:// and https:// URLs can be opened externally".to_string());
    }
    open_in_browser(trimmed.to_string())
}

pub(crate) fn format_ps_arg(arg: &str) -> String {
    format!("'{}'", arg.replace('\'', "''"))
}

#[tauri::command]
pub fn plugin_shell_open_terminal(
    state: State<'_, AppState>,
    plugin_id: String,
    workspace_id: String,
    rel_dir: Option<String>,
    enclosing_marker: Option<String>,
    tool: String,
    args: Vec<String>,
) -> Result<String, String> {
    require_plugin_permission(&plugin_id, "shell:terminal")?;
    require_plugin_permission(&plugin_id, "process:pkg-managers")?;

    let clean_tool = tool.trim().to_ascii_lowercase();
    if !ALLOWED_PKG_MANAGERS.contains(&clean_tool.as_str()) {
        return Err(format!("Unsupported terminal tool '{clean_tool}'"));
    }
    for a in &args {
        if a.contains('\n') || a.contains('\r') || a.contains('\0') {
            return Err("Terminal arguments cannot contain control characters".to_string());
        }
    }

    let ws_root = workspace_root_for_id(&state, &workspace_id)?;
    let target = resolve_workspace_sub_dir(&ws_root, rel_dir.as_deref());
    let dir = if let Some(marker) = enclosing_marker
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        find_enclosing_marker_dir(&target, &ws_root, marker)
            .ok_or_else(|| format!("Enclosing '{marker}' directory not found"))?
    } else {
        target
    };

    let escaped_args = args
        .iter()
        .map(|a| {
            if a.chars()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.' | ':'))
            {
                a.clone()
            } else {
                format_ps_arg(a)
            }
        })
        .collect::<Vec<_>>()
        .join(" ");

    let command_line = if escaped_args.is_empty() {
        clean_tool.clone()
    } else {
        format!("{clean_tool} {escaped_args}")
    };
    let display_cmd = if args.is_empty() {
        clean_tool
    } else {
        format!("{clean_tool} {}", args.join(" "))
    };

    #[cfg(target_os = "windows")]
    {
        let dir_str = dir.to_string_lossy().to_string();
        if Command::new("wt.exe")
            .args([
                "-d",
                &dir_str,
                "--",
                "powershell.exe",
                "-NoExit",
                "-Command",
                &command_line,
            ])
            .spawn()
            .is_ok()
        {
            return Ok(display_cmd);
        }

        let ps_command = format!(
            "Set-Location -LiteralPath {}; {}",
            format_ps_arg(&dir_str),
            command_line
        );
        Command::new("cmd")
            .current_dir(&dir)
            .args([
                "/C",
                "start",
                "powershell.exe",
                "-NoExit",
                "-Command",
                &ps_command,
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("Failed to open terminal: {e}"))?;
        Ok(display_cmd)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (dir, command_line, display_cmd);
        Err("Opening an OS terminal is currently supported on Windows only".to_string())
    }
}

#[tauri::command]
pub fn plugin_workspace_register_cloned(
    app: AppHandle,
    state: State<'_, AppState>,
    plugin_id: String,
    folder_name: String,
) -> Result<WorkspaceDto, String> {
    require_plugin_permission(&plugin_id, "workspace:manage")?;
    let clean_name = sanitize_workspace_name(&folder_name)?;
    let root = require_active_root_dir()?;
    let target_dir = root.join("Workspaces").join(&clean_name);
    if !target_dir.is_dir() {
        return Err(format!(
            "Cloned workspace folder '{}' does not exist",
            clean_name
        ));
    }
    register_workspace_dir(&app, &state, &target_dir, &clean_name)
}

#[tauri::command]
pub fn plugin_emit_job_progress(
    app: AppHandle,
    plugin_id: String,
    event: JobProgressEvent,
) -> Result<(), String> {
    require_any_plugin_permission(
        &plugin_id,
        &[
            "jobs:progress",
            "process:ffmpeg",
            "process:waifu2x",
            "process:yt-dlp",
            "process:git",
        ],
    )?;
    app.emit("aterves://job-progress", event)
        .map_err(|e| format!("Failed emitting job progress: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn net_fetch_url_blocks_ssrf_and_allows_public_http() {
        assert!(validate_plugin_fetch_url(&Url::parse("https://example.com/article").unwrap()).is_ok());
        assert!(validate_plugin_fetch_url(
            &Url::parse("https://www.youtube.com/oembed?url=https://youtu.be/abc&format=json").unwrap()
        )
        .is_ok());

        for bad in [
            "file:///C:/Windows/win.ini",
            "ftp://example.com/a",
            "http://localhost:8080/secret",
            "http://127.0.0.1/admin",
            "http://10.0.0.5/internal",
            "http://192.168.1.1/",
            "http://169.254.169.254/latest/meta-data/",
            "http://[::1]:3000/",
            "https://user:pass@example.com/",
            "http://printer.local/",
        ] {
            let u = Url::parse(bad).unwrap();
            assert!(
                validate_plugin_fetch_url(&u).is_err(),
                "expected URL to be rejected: {bad}"
            );
        }
    }

    #[test]
    fn tool_allowlist_rejects_shells_and_arbitrary_binaries() {
        assert!(required_permissions_for_tool("ffmpeg").is_ok());
        assert!(required_permissions_for_tool("ffprobe").is_ok());
        assert!(required_permissions_for_tool("waifu2x-ncnn-vulkan").is_ok());
        assert!(required_permissions_for_tool("yt-dlp").is_ok());
        assert!(required_permissions_for_tool("git").is_ok());
        assert!(required_permissions_for_tool("bun").is_ok());
        assert!(required_permissions_for_tool("npm").is_ok());

        for bad in ["powershell", "powershell.exe", "cmd", "cmd.exe", "sh", "bash", "curl", "python"] {
            assert!(
                required_permissions_for_tool(bad).is_err(),
                "expected binary to be rejected: {bad}"
            );
        }
    }

    #[test]
    fn sibling_output_blocks_traversal_and_overwrite() {
        let input = PathBuf::from("C:/studio/clip.mp4");
        assert!(compute_unique_sibling_path(&input, "clip_8mb.mp4", false).is_ok());
        assert!(compute_unique_sibling_path(&input, "clip.mp4", false).is_err());
        assert!(compute_unique_sibling_path(&input, "../escape.mp4", false).is_err());
        assert!(compute_unique_sibling_path(&input, "sub/clip.mp4", false).is_err());
    }

    #[test]
    fn ps_arg_quoting_escapes_single_quotes() {
        assert_eq!(format_ps_arg("dev:watch"), "'dev:watch'");
        assert_eq!(format_ps_arg("a'b;calc"), "'a''b;calc'");
    }
}
