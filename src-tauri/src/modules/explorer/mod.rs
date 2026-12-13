use std::fs;
use std::path::{Component, Path, PathBuf};
use std::process::Command;

use chrono::{DateTime, Local};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::core::db::{next_sequence_id, now_unix, AppState};
use crate::core::fs_ops::{copy_path_recursive, move_path_cross_device, unique_path_in_dir};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaSpecsDto {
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
    Ok(PathBuf::from(path))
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
        "wav" | "mp3" | "flac" | "ogg" | "m4a" | "aac" => "audio",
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

    let id = next_sequence_id(conn, "file_id", "F")?;
    let default_media = default_media_placeholder(category);
    let media_json = default_media
        .as_ref()
        .and_then(|m| serde_json::to_string(m).ok());

    conn.execute(
        "INSERT INTO files(id, workspace_id, rel_path, tags_json, note, media_json, updated_at)
         VALUES(?1, ?2, ?3, '[]', '', ?4, ?5)",
        params![&id, workspace_id, rel_path, media_json, now_unix()],
    )
    .map_err(|e| format!("failed to index file in SQLite: {e}"))?;

    Ok((id, Vec::new(), String::new(), default_media))
}

fn default_media_placeholder(category: &str) -> Option<MediaSpecsDto> {
    match category {
        "video" | "audio" | "image" => Some(MediaSpecsDto {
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
    })
}

#[tauri::command]
pub fn list_directory(
    state: State<'_, AppState>,
    workspace_id: String,
    rel_dir: String,
) -> Result<Vec<WorkspaceItemDto>, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let root = get_workspace_root(&conn, &workspace_id)?;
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

    let mut items = Vec::with_capacity(raw_entries.len());
    for (idx, (_, _, path)) in raw_entries.into_iter().enumerate() {
        if let Ok(dto) = build_item_dto(&conn, &workspace_id, &rel_dir, &path, idx) {
            items.push(dto);
        }
    }
    Ok(items)
}

fn read_folder_children(dir: &Path, rel_prefix: &str, depth: usize) -> Vec<FolderNodeDto> {
    if depth == 0 {
        return Vec::new();
    }
    let mut dirs: Vec<(String, PathBuf)> = fs::read_dir(dir)
        .into_iter()
        .flatten()
        .filter_map(Result::ok)
        .filter(|e| e.file_type().map(|ft| ft.is_dir()).unwrap_or(false))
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
pub fn list_folder_tree(
    state: State<'_, AppState>,
    workspace_id: String,
) -> Result<Vec<FolderNodeDto>, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let root = get_workspace_root(&conn, &workspace_id)?;
    if !root.is_dir() {
        return Ok(Vec::new());
    }
    Ok(read_folder_children(&root, "", 2))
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
pub fn rename_item(
    state: State<'_, AppState>,
    workspace_id: String,
    old_rel_path: String,
    new_name: String,
) -> Result<String, String> {
    let trimmed = new_name.trim();
    if trimmed.is_empty() || trimmed.contains('/') || trimmed.contains('\\') {
        return Err("Invalid filename".into());
    }

    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let root = get_workspace_root(&conn, &workspace_id)?;
    let old_full = safe_join_rel(&root, &old_rel_path)?;
    if !old_full.exists() {
        return Err("Item does not exist".into());
    }

    let parent_rel = Path::new(&old_rel_path)
        .parent()
        .map(|p| p.to_string_lossy().replace('\\', "/"))
        .unwrap_or_default();
    let new_rel_path = normalize_rel_path(&parent_rel, trimmed);
    let new_full = safe_join_rel(&root, &new_rel_path)?;

    if new_full.exists() {
        return Err("An item with that name already exists".into());
    }

    fs::rename(&old_full, &new_full).map_err(|e| format!("rename failed: {e}"))?;

    // Preserve SQLite File ID & metadata across rename
    conn.execute(
        "UPDATE files SET rel_path = ?1, updated_at = ?2
         WHERE workspace_id = ?3 AND rel_path = ?4",
        params![&new_rel_path, now_unix(), &workspace_id, &old_rel_path],
    )
    .map_err(|e| format!("failed to update metadata path: {e}"))?;

    // If renamed item was a directory, update descendant relative paths too
    let old_prefix = format!("{}/", old_rel_path.trim_end_matches('/'));
    let new_prefix = format!("{}/", new_rel_path.trim_end_matches('/'));
    let mut stmt = conn
        .prepare("SELECT id, rel_path FROM files WHERE workspace_id = ?1 AND rel_path LIKE ?2")
        .map_err(|e| e.to_string())?;
    let descendants: Vec<(String, String)> = stmt
        .query_map(params![&workspace_id, format!("{old_prefix}%")], |row| {
            Ok((row.get(0)?, row.get(1)?))
        })
        .map_err(|e| e.to_string())?
        .filter_map(Result::ok)
        .collect();
    drop(stmt);

    for (child_id, child_rel) in descendants {
        if let Some(suffix) = child_rel.strip_prefix(&old_prefix) {
            let updated_child = format!("{new_prefix}{suffix}");
            let _ = conn.execute(
                "UPDATE files SET rel_path = ?1, updated_at = ?2 WHERE id = ?3",
                params![updated_child, now_unix(), child_id],
            );
        }
    }

    Ok(new_rel_path)
}

#[tauri::command]
pub fn move_item(
    state: State<'_, AppState>,
    workspace_id: String,
    source_rel_path: String,
    target_rel_dir: String,
) -> Result<String, String> {
    let src_rel = source_rel_path.trim().trim_matches('/').replace('\\', "/");
    let dst_dir_rel = target_rel_dir.trim().trim_matches('/').replace('\\', "/");

    if src_rel.is_empty() {
        return Err("Invalid source path".into());
    }
    // Prevent moving a folder into itself or its descendant
    if dst_dir_rel == src_rel || dst_dir_rel.starts_with(&format!("{src_rel}/")) {
        return Err("Cannot move a folder into itself".into());
    }

    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let root = get_workspace_root(&conn, &workspace_id)?;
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

    move_path_cross_device(&src_full, &dest_full)?;

    // Preserve SQLite File ID & metadata across move
    conn.execute(
        "UPDATE files SET rel_path = ?1, updated_at = ?2
         WHERE workspace_id = ?3 AND rel_path = ?4",
        params![&dest_rel, now_unix(), &workspace_id, &src_rel],
    )
    .map_err(|e| format!("failed to update moved metadata: {e}"))?;

    // Update descendant rows if a directory was moved
    let old_prefix = format!("{src_rel}/");
    let new_prefix = format!("{dest_rel}/");
    let mut stmt = conn
        .prepare("SELECT id, rel_path FROM files WHERE workspace_id = ?1 AND rel_path LIKE ?2")
        .map_err(|e| e.to_string())?;
    let descendants: Vec<(String, String)> = stmt
        .query_map(params![&workspace_id, format!("{old_prefix}%")], |row| {
            Ok((row.get(0)?, row.get(1)?))
        })
        .map_err(|e| e.to_string())?
        .filter_map(Result::ok)
        .collect();
    drop(stmt);

    for (child_id, child_rel) in descendants {
        if let Some(suffix) = child_rel.strip_prefix(&old_prefix) {
            let updated_child = format!("{new_prefix}{suffix}");
            let _ = conn.execute(
                "UPDATE files SET rel_path = ?1, updated_at = ?2 WHERE id = ?3",
                params![updated_child, now_unix(), child_id],
            );
        }
    }

    Ok(dest_rel)
}

#[tauri::command]
pub fn copy_item(
    state: State<'_, AppState>,
    workspace_id: String,
    source_rel_path: String,
    target_rel_dir: String,
) -> Result<String, String> {
    let src_rel = source_rel_path.trim().trim_matches('/').replace('\\', "/");
    let dst_dir_rel = target_rel_dir.trim().trim_matches('/').replace('\\', "/");

    if src_rel.is_empty() {
        return Err("Invalid source path".into());
    }
    if dst_dir_rel == src_rel || dst_dir_rel.starts_with(&format!("{src_rel}/")) {
        return Err("Cannot copy a folder into itself".into());
    }

    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let root = get_workspace_root(&conn, &workspace_id)?;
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

    copy_path_recursive(&src_full, &dest_full)?;

    // Clone metadata (tags, note, media) onto the new copy with a fresh File ID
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
        let new_id = next_sequence_id(&conn, "file_id", "F")?;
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
    }

    Ok(dest_rel)
}
