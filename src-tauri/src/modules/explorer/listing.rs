use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

use rusqlite::{params, Connection};
use tauri::{AppHandle, Manager};

use crate::core::db::AppState;

use super::dto::{FolderNodeDto, MediaSpecsDto, WorkspaceItemDto};
use super::helpers::{
    build_virtual_folder_tree, classify_file, clean_virtual_path, default_media_placeholder,
    format_modified, format_size, format_unix_ts, get_workspace_root, is_virtual_workspace,
    make_lazy_file_id, normalize_rel_path, parent_virtual_path, safe_join_rel,
    walk_workspace_entries,
};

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

fn build_scanned_workspace_item(
    workspace_id: &str,
    idx: usize,
    entry: ScannedEntry,
    meta_opt: Option<&IndexedFileRow>,
) -> WorkspaceItemDto {
    let (id, tags, note, media, ai_tag_status, ai_tag_error, ai_tag_attempts) = match meta_opt {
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
            make_lazy_file_id(workspace_id, &entry.rel_path),
            Vec::new(),
            String::new(),
            default_media_placeholder(entry.category),
            "none".to_string(),
            String::new(),
            0,
        ),
    };
    WorkspaceItemDto {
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
    }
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
                items.push(build_scanned_workspace_item(
                    &workspace_id,
                    idx,
                    entry,
                    meta_opt,
                ));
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
            .map(|entry| {
                let p = entry.path();
                let name = entry.file_name().to_string_lossy().to_string();
                let is_dir = entry.file_type().map(|ft| ft.is_dir()).unwrap_or(false);
                (is_dir, name, p)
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
            let meta_opt = existing.get(&entry.rel_path);
            items.push(build_scanned_workspace_item(
                &workspace_id,
                idx,
                entry,
                meta_opt,
            ));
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
