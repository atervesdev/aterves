use std::fs;
use std::path::Path;

use chrono::{DateTime, Local, TimeZone};
use rusqlite::{params, OptionalExtension};
use serde::Serialize;
use tauri::{AppHandle, Manager};

use crate::core::db::{
    new_id, now_unix, require_active_root_dir, resolve_stored_path, to_stored_relative_path,
    AppState,
};
use crate::core::fs_ops::{move_path_cross_device, unique_path_in_dir};
use crate::modules::explorer::{
    classify_file, clean_virtual_path, format_size, get_workspace_root, is_virtual_workspace,
    normalize_rel_path, parent_virtual_path, safe_join_rel,
};
use crate::modules::moodboard::ArchivedMoodboardItem;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AshtrayItemDto {
    pub id: String,
    pub file_id: String,
    pub workspace_id: String,
    pub original_rel_path: String,
    pub name: String,
    pub ext: String,
    pub category: String,
    pub size_bytes: u64,
    pub size_label: String,
    pub tags: Vec<String>,
    pub note: String,
    pub deleted_at: String,
    pub source_kind: String,
    pub moodboard_id: Option<String>,
    pub moodboard_name: Option<String>,
    pub library_bucket: Option<String>,
    pub payload_json: Option<String>,
    pub trash_path: Option<String>,
}

pub(crate) fn format_unix_local(ts: i64) -> String {
    Local
        .timestamp_opt(ts, 0)
        .single()
        .map(|dt: DateTime<Local>| dt.format("%Y-%m-%d %H:%M").to_string())
        .unwrap_or_else(|| "—".to_string())
}

#[tauri::command]
pub async fn list_ashtray(
    app: AppHandle,
    _workspace_id: Option<String>,
) -> Result<Vec<AshtrayItemDto>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let conn = state.db.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT id, file_id, workspace_id, original_rel_path, name, ext, category,
                        size_bytes, size_label, tags_json, note, deleted_at,
                        source_kind, moodboard_id, moodboard_name, library_bucket, moodboard_item_json,
                        trash_path
                 FROM ashtray
                 ORDER BY deleted_at DESC",
            )
            .map_err(|e| format!("failed to query ashtray: {e}"))?;

        let rows = stmt
            .query_map([], |row| {
                let tags_json: String = row.get(9)?;
                let tags: Vec<String> = serde_json::from_str(&tags_json).unwrap_or_default();
                let deleted_ts: i64 = row.get(11)?;
                let source_kind: String = row
                    .get::<_, Option<String>>(12)?
                    .unwrap_or_else(|| "workspace".to_string());
                let mb_id: String = row.get::<_, Option<String>>(13)?.unwrap_or_default();
                let mb_name: String = row.get::<_, Option<String>>(14)?.unwrap_or_default();
                let lib_bucket: String = row.get::<_, Option<String>>(15)?.unwrap_or_default();
                let payload_json: Option<String> = row.get(16)?;
                let trash_path_raw: String = row.get::<_, Option<String>>(17)?.unwrap_or_default();
                let trash_path = if trash_path_raw.is_empty() {
                    None
                } else {
                    Some(
                        resolve_stored_path(&trash_path_raw)
                            .to_string_lossy()
                            .to_string(),
                    )
                };
                Ok(AshtrayItemDto {
                    id: row.get(0)?,
                    file_id: row.get(1)?,
                    workspace_id: row.get(2)?,
                    original_rel_path: row.get(3)?,
                    name: row.get(4)?,
                    ext: row.get(5)?,
                    category: row.get(6)?,
                    size_bytes: row.get::<_, i64>(7)? as u64,
                    size_label: row.get(8)?,
                    tags,
                    note: row.get(10)?,
                    deleted_at: format_unix_local(deleted_ts),
                    source_kind,
                    moodboard_id: if mb_id.is_empty() { None } else { Some(mb_id) },
                    moodboard_name: if mb_name.is_empty() { None } else { Some(mb_name) },
                    library_bucket: if lib_bucket.is_empty() { None } else { Some(lib_bucket) },
                    payload_json,
                    trash_path,
                })
            })
            .map_err(|e| e.to_string())?;

        let mut list = Vec::new();
        for r in rows {
            list.push(r.map_err(|e| e.to_string())?);
        }
        Ok(list)
    })
    .await
    .map_err(|e| format!("ashtray list task failed: {e}"))?
}

#[tauri::command]
pub async fn flick_to_ashtray(
    app: AppHandle,
    workspace_id: String,
    rel_path: String,
) -> Result<AshtrayItemDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        // 1. Read DB metadata briefly, handle virtual folder deletion if applicable, then drop lock
        let (root, existing_row) = {
            let conn = state.db.lock().map_err(|e| e.to_string())?;

            if is_virtual_workspace(&conn, &workspace_id) {
                let clean_vpath = clean_virtual_path(&rel_path);
                let existing_vf: Option<String> = conn
                    .query_row(
                        "SELECT id FROM virtual_folders WHERE workspace_id = ?1 AND path = ?2",
                        params![&workspace_id, &clean_vpath],
                        |row| row.get(0),
                    )
                    .optional()
                    .map_err(|e| e.to_string())?;

                if let Some(vf_id) = existing_vf {
                    let parent_vdir = parent_virtual_path(&clean_vpath);
                    let prefix = format!("{clean_vpath}/");
                    let _ = conn.execute(
                        "UPDATE files SET virtual_folder = ?1, updated_at = ?2
                         WHERE workspace_id = ?3 AND (virtual_folder = ?4 OR virtual_folder LIKE ?5)",
                        params![
                            &parent_vdir,
                            now_unix(),
                            &workspace_id,
                            &clean_vpath,
                            format!("{prefix}%")
                        ],
                    );
                    let _ = conn.execute(
                        "DELETE FROM virtual_folders WHERE workspace_id = ?1 AND (path = ?2 OR path LIKE ?3)",
                        params![&workspace_id, &clean_vpath, format!("{prefix}%")],
                    );
                    let name = clean_vpath
                        .rsplit_once('/')
                        .map(|(_, n)| n)
                        .unwrap_or(clean_vpath.as_str())
                        .to_string();

                    return Ok(AshtrayItemDto {
                        id: new_id(),
                        file_id: vf_id,
                        workspace_id,
                        original_rel_path: clean_vpath,
                        name,
                        ext: "VDIR".to_string(),
                        category: "folder".to_string(),
                        size_bytes: 0,
                        size_label: "—".to_string(),
                        tags: Vec::new(),
                        note: String::new(),
                        deleted_at: "just now".to_string(),
                        source_kind: "workspace".to_string(),
                        moodboard_id: None,
                        moodboard_name: None,
                        library_bucket: None,
                        payload_json: None,
                        trash_path: None,
                    });
                }
            }

            let root = get_workspace_root(&conn, &workspace_id)?;
            let existing: Option<(String, String, String, Option<String>)> = conn
                .query_row(
                    "SELECT id, tags_json, note, media_json FROM files
                     WHERE workspace_id = ?1 AND rel_path = ?2",
                    params![&workspace_id, &rel_path],
                    |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
                )
                .optional()
                .map_err(|e| e.to_string())?;
            (root, existing)
        };

        // 2. Perform disk metadata + move WITHOUT holding the DB lock
        let source_path = safe_join_rel(&root, &rel_path)?;
        if !source_path.exists() {
            return Err("Item does not exist on disk".into());
        }

        let meta = fs::metadata(&source_path).map_err(|e| format!("metadata error: {e}"))?;
        let is_dir = meta.is_dir();
        let name = source_path
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_default();

        let ext_lower = if is_dir {
            "dir".to_string()
        } else {
            source_path
                .extension()
                .map(|e| e.to_string_lossy().to_lowercase())
                .unwrap_or_else(|| "file".to_string())
        };
        let category = classify_file(&ext_lower, is_dir).to_string();
        let size_bytes = if is_dir { 0 } else { meta.len() };
        let size_label = format_size(size_bytes, is_dir);

        let (file_id, tags_json, note, media_json) = match existing_row {
            Some(row) => row,
            None => (new_id(), "[]".to_string(), String::new(), None),
        };

        let ash_id = new_id();
        let trash_dir = state.current_app_data_dir().join("ashtray").join(&ash_id);
        let trash_target = trash_dir.join(&name);

        move_path_cross_device(&source_path, &trash_target)?;

        let deleted_ts = now_unix();
        let trash_path_str = to_stored_relative_path(&trash_target);

        // 3. Re-lock DB briefly to commit ashtray record and remove active file index
        {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            conn.execute(
                "INSERT INTO ashtray(
                    id, file_id, workspace_id, original_rel_path, name, ext, category,
                    size_bytes, size_label, trash_path, tags_json, note, media_json, deleted_at
                 ) VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)",
                params![
                    &ash_id,
                    &file_id,
                    &workspace_id,
                    &rel_path,
                    &name,
                    ext_lower.to_uppercase(),
                    &category,
                    size_bytes as i64,
                    &size_label,
                    &trash_path_str,
                    &tags_json,
                    &note,
                    &media_json,
                    deleted_ts,
                ],
            )
            .map_err(|e| format!("failed to record ashtray item: {e}"))?;

            let _ = conn.execute(
                "DELETE FROM files WHERE workspace_id = ?1 AND (rel_path = ?2 OR rel_path LIKE ?3)",
                params![
                    &workspace_id,
                    &rel_path,
                    format!("{}/%", rel_path.trim_end_matches('/'))
                ],
            );
        }

        let tags: Vec<String> = serde_json::from_str(&tags_json).unwrap_or_default();

        Ok(AshtrayItemDto {
            id: ash_id,
            file_id,
            workspace_id,
            original_rel_path: rel_path,
            name,
            ext: ext_lower.to_uppercase(),
            category,
            size_bytes,
            size_label,
            tags,
            note,
            deleted_at: format_unix_local(deleted_ts),
            source_kind: "workspace".to_string(),
            moodboard_id: None,
            moodboard_name: None,
            library_bucket: None,
            payload_json: None,
            trash_path: None,
        })
    })
    .await
    .map_err(|e| format!("ashtray flick task failed: {e}"))?
}

#[tauri::command]
pub async fn retrieve_from_ashtray(
    app: AppHandle,
    ashtray_id: String,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();

        let (
            file_id,
            workspace_id,
            original_rel_path,
            name,
            trash_path_str,
            tags_json,
            note,
            media_json,
            source_kind,
            library_bucket,
            ws_root_opt,
            payload_json,
        ) = {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            let row: (
                String,
                String,
                String,
                String,
                String,
                String,
                String,
                Option<String>,
                String,
                String,
                Option<String>,
            ) = conn
                .query_row(
                    "SELECT file_id, workspace_id, original_rel_path, name, trash_path,
                            tags_json, note, media_json, source_kind, library_bucket, moodboard_item_json
                     FROM ashtray WHERE id = ?1",
                    params![&ashtray_id],
                    |r| {
                        Ok((
                            r.get(0)?,
                            r.get(1)?,
                            r.get(2)?,
                            r.get(3)?,
                            r.get(4)?,
                            r.get(5)?,
                            r.get(6)?,
                            r.get(7)?,
                            r.get::<_, Option<String>>(8)?
                                .unwrap_or_else(|| "workspace".to_string()),
                            r.get::<_, Option<String>>(9)?.unwrap_or_default(),
                            r.get(10)?,
                        ))
                    },
                )
                .map_err(|e| format!("ashtray item not found: {e}"))?;

            let ws_root_opt = if (row.8 == "library" && !row.9.is_empty()) || row.8 == "library_root" || row.8 == "youtube" || row.8 == "note" {
                None
            } else {
                Some(get_workspace_root(&conn, &row.1)?)
            };
            (
                row.0, row.1, row.2, row.3, row.4, row.5, row.6, row.7, row.8, row.9, ws_root_opt, row.10,
            )
        };

        if source_kind == "youtube" {
            #[derive(serde::Deserialize)]
            #[serde(rename_all="camelCase")]
            struct YoutubePayload { id:String, workspace_id:String, video_id:String, url:String, title:String, note:String, created_at:i64 }
            let item: YoutubePayload = serde_json::from_str(payload_json.as_deref().ok_or("Missing YouTube payload")?).map_err(|e|e.to_string())?;
            crate::modules::youtube::restore_youtube_from_ashtray(
                &state,
                &item.id,
                &item.workspace_id,
                &item.video_id,
                &item.url,
                &item.title,
                &item.note,
                item.created_at,
            )?;
            let conn=state.db.lock().map_err(|e|e.to_string())?;
            conn.execute("DELETE FROM ashtray WHERE id=?1",params![ashtray_id]).map_err(|e|e.to_string())?;
            return Ok(item.id);
        }
        if source_kind == "note" {
            #[derive(serde::Deserialize)]
            #[serde(rename_all="camelCase")]
            struct NotePayload { note_id:String, workspace_id:String, title:String, content:String, pinned:bool, color:String, updated_at:i64 }
            let item: NotePayload = serde_json::from_str(payload_json.as_deref().ok_or("Missing note payload")?).map_err(|e|e.to_string())?;
            let conn=state.db.lock().map_err(|e|e.to_string())?;
            conn.execute("INSERT OR REPLACE INTO notes(id,workspace_id,title,content,pinned,color,created_at,updated_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?7)",params![item.note_id,item.workspace_id,item.title,item.content,if item.pinned {1i64}else{0i64},item.color,item.updated_at]).map_err(|e|format!("failed to restore note: {e}"))?;
            conn.execute("DELETE FROM ashtray WHERE id=?1",params![ashtray_id]).map_err(|e|e.to_string())?;
            return Ok(item.note_id);
        }

        let trash_path = resolve_stored_path(&trash_path_str);
        if !trash_path.exists() {
            if let Ok(conn) = state.db.lock() {
                let _ = conn.execute("DELETE FROM ashtray WHERE id = ?1", params![&ashtray_id]);
            }
            return Err("Stored ashtray file is missing from disk".into());
        }

        if source_kind == "library_root" && !library_bucket.is_empty() {
            let (_, bucket_dir_name) = crate::modules::library::bucket_dir_name(&library_bucket)?;
            if ["documents", "pictures", "audio", "videos"]
                .iter()
                .any(|core| core.eq_ignore_ascii_case(&bucket_dir_name))
            {
                return Err("Core Library folders cannot be restored from a removed-folder entry".into());
            }
            let library_parent = require_active_root_dir()?.join("Library");
            fs::create_dir_all(&library_parent)
                .map_err(|e| format!("failed to prepare Library root: {e}"))?;
            let archived_folder_is_empty = fs::read_dir(&trash_path)
                .map_err(|e| format!("failed to inspect archived Library folder: {e}"))?
                .next()
                .is_none();
            let existing_folder = library_parent.join(&bucket_dir_name);
            let restored_name = if existing_folder.is_dir() && archived_folder_is_empty {
                if let Some(ash_dir) = trash_path.parent() {
                    let _ = fs::remove_dir_all(ash_dir);
                }
                bucket_dir_name
            } else {
                let (restored_name, destination) = crate::modules::library::
                    unique_numbered_path_in_dir(&library_parent, &bucket_dir_name);
                move_path_cross_device(&trash_path, &destination)?;
                if let Some(ash_dir) = trash_path.parent() {
                    let _ = fs::remove_dir(ash_dir);
                }
                restored_name
            };
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            conn.execute("DELETE FROM ashtray WHERE id = ?1", params![&ashtray_id])
                .map_err(|e| format!("failed to remove ashtray row: {e}"))?;
            return Ok(format!("Library/{restored_name}"));
        }

        if source_kind == "library" && !library_bucket.is_empty() {
            let (_, bucket_dir_name) = crate::modules::library::bucket_dir_name(&library_bucket)?;
            let lib_root = require_active_root_dir()?.join("Library").join(bucket_dir_name);
            let parent_rel = Path::new(&original_rel_path)
                .parent()
                .map(|p| p.to_string_lossy().replace('\\', "/"))
                .unwrap_or_default();
            let dest_dir = safe_join_rel(&lib_root, &parent_rel)?;
            fs::create_dir_all(&dest_dir)
                .map_err(|e| format!("failed to recreate library folder: {e}"))?;
            if dest_dir.join(&name).exists() {
                return Err(format!("Restore conflict: '{}' already exists at its original Library path. Rename or move the existing item, then retry.", name));
            }
            let final_name = name.clone();
            let final_dest = dest_dir.join(&final_name);
            let final_rel = normalize_rel_path(&parent_rel, &final_name);

            move_path_cross_device(&trash_path, &final_dest)?;
            if let Some(ash_dir) = trash_path.parent() {
                let _ = fs::remove_dir(ash_dir);
            }
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            conn.execute("DELETE FROM ashtray WHERE id = ?1", params![&ashtray_id])
                .map_err(|e| format!("failed to remove ashtray row: {e}"))?;
            return Ok(final_rel);
        }

        let root = ws_root_opt.ok_or_else(|| "Workspace root not found".to_string())?;
        let parent_rel = Path::new(&original_rel_path)
            .parent()
            .map(|p| p.to_string_lossy().replace('\\', "/"))
            .unwrap_or_default();
        let dest_dir = safe_join_rel(&root, &parent_rel)?;
        fs::create_dir_all(&dest_dir)
            .map_err(|e| format!("failed to recreate parent folder: {e}"))?;

        if dest_dir.join(&name).exists() {
            return Err(format!("Restore conflict: '{}' already exists at the original path. Rename or move the existing item, then retry.", name));
        }

        let final_name = name.clone();
        let final_dest = dest_dir.join(&final_name);
        let final_rel = normalize_rel_path(&parent_rel, &final_name);

        move_path_cross_device(&trash_path, &final_dest)?;

        if let Some(ash_dir) = trash_path.parent() {
            let _ = fs::remove_dir(ash_dir);
        }

        let conn = state.db.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT OR REPLACE INTO files(id, workspace_id, rel_path, tags_json, note, media_json, updated_at)
             VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                &file_id,
                &workspace_id,
                &final_rel,
                &tags_json,
                &note,
                &media_json,
                now_unix()
            ],
        )
        .map_err(|e| format!("failed to restore metadata: {e}"))?;

        conn.execute("DELETE FROM ashtray WHERE id = ?1", params![&ashtray_id])
            .map_err(|e| format!("failed to remove ashtray row: {e}"))?;

        Ok(final_rel)
    })
    .await
    .map_err(|e| format!("ashtray retrieve task failed: {e}"))?
}

fn strip_mbi_prefix(name: &str) -> String {
    if let Some(rest) = name.strip_prefix("MBI-") {
        if let Some(idx) = rest.find('_') {
            let after = &rest[idx + 1..];
            if !after.is_empty() {
                return after.to_string();
            }
        }
    }
    name.to_string()
}

fn sanitize_export_filename(raw: &str) -> String {
    let cleaned: String = raw
        .chars()
        .map(|c| {
            if matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|') || c.is_control() {
                '_'
            } else {
                c
            }
        })
        .collect();
    let trimmed = cleaned.trim().trim_matches('.');
    if trimmed.is_empty() {
        "moodboard-item".to_string()
    } else {
        trimmed.to_string()
    }
}

#[tauri::command]
pub async fn retrieve_ashtray_to_moodboard(
    app: AppHandle,
    ashtray_id: String,
    target_board_id: Option<String>,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let (workspace_id, trash_path_str, archived, board_id, item_id) = {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            let row: (String, String, String, Option<String>) = conn
                .query_row(
                    "SELECT workspace_id, trash_path, source_kind, moodboard_item_json
                     FROM ashtray WHERE id = ?1",
                    params![&ashtray_id],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
                )
                .map_err(|e| format!("ashtray item not found: {e}"))?;

            let (workspace_id, trash_path_str, source_kind, item_json_opt) = row;
            if source_kind != "moodboard" {
                return Err("Item is not a moodboard item".into());
            }

            let archived: ArchivedMoodboardItem = serde_json::from_str(
                &item_json_opt.ok_or_else(|| "Missing archived moodboard item payload".to_string())?,
            )
            .map_err(|e| format!("failed to parse archived moodboard item: {e}"))?;

            let board_id = target_board_id
                .filter(|s| !s.trim().is_empty())
                .unwrap_or_else(|| archived.board_id.clone());

            let board_exists: bool = conn
                .query_row(
                    "SELECT EXISTS(SELECT 1 FROM moodboards WHERE id = ?1)",
                    params![&board_id],
                    |r| r.get(0),
                )
                .unwrap_or(false);

            let ts = now_unix();
            if !board_exists {
                let board_name = if archived.board_name.trim().is_empty() {
                    "Restored Board".to_string()
                } else {
                    archived.board_name.clone()
                };
                conn.execute(
                    "INSERT INTO moodboards(id, workspace_id, name, pan_x, pan_y, zoom, created_at, updated_at)
                     VALUES(?1, ?2, ?3, 0.0, 0.0, 1.0, ?4, ?5)",
                    params![&board_id, &workspace_id, &board_name, ts, ts],
                )
                .map_err(|e| format!("failed to recreate moodboard: {e}"))?;
            }

            let id_exists: bool = conn
                .query_row(
                    "SELECT EXISTS(SELECT 1 FROM moodboard_items WHERE id = ?1)",
                    params![&archived.id],
                    |r| r.get(0),
                )
                .unwrap_or(false);
            let item_id = if id_exists { new_id() } else { archived.id.clone() };
            (workspace_id, trash_path_str, archived, board_id, item_id)
        };

        let mut restored_asset_path = String::new();
        if !trash_path_str.is_empty() {
            let trash_path = resolve_stored_path(&trash_path_str);
            if trash_path.exists() {
                let board_dir = state.current_app_data_dir().join("moodboards").join(&board_id);
                fs::create_dir_all(&board_dir)
                    .map_err(|e| format!("failed to create moodboard dir: {e}"))?;
                let clean_base = if !archived.original_asset_name.is_empty() {
                    strip_mbi_prefix(&archived.original_asset_name)
                } else {
                    trash_path
                        .file_name()
                        .map(|n| strip_mbi_prefix(&n.to_string_lossy()))
                        .unwrap_or_else(|| "asset".to_string())
                };
                let dest = board_dir.join(format!("{item_id}_{clean_base}"));
                move_path_cross_device(&trash_path, &dest)?;
                if let Some(ash_dir) = trash_path.parent() {
                    let _ = fs::remove_dir(ash_dir);
                }
                restored_asset_path = to_stored_relative_path(&dest);
            }
        }

        let ts = now_unix();
        let conn = state.db.lock().map_err(|e| e.to_string())?;
        let max_z: Option<i64> = conn
            .query_row(
                "SELECT MAX(z_index) FROM moodboard_items WHERE board_id = ?1",
                params![&board_id],
                |r| r.get(0),
            )
            .unwrap_or(None);
        let next_z = max_z.unwrap_or(0).max(archived.z_index) + 1;

        conn.execute(
            "INSERT INTO moodboard_items(
                id, board_id, workspace_id, kind, title, content, asset_path, ext,
                size_bytes, x, y, width, height, z_index, meta_json, created_at, updated_at
             ) VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17)",
            params![
                &item_id,
                &board_id,
                &workspace_id,
                &archived.kind,
                &archived.title,
                &archived.content,
                &restored_asset_path,
                &archived.ext,
                archived.size_bytes as i64,
                archived.x,
                archived.y,
                archived.width,
                archived.height,
                next_z,
                &archived.meta_json,
                ts,
                ts,
            ],
        )
        .map_err(|e| format!("failed to restore moodboard item: {e}"))?;

        let _ = conn.execute(
            "UPDATE moodboards SET updated_at = ?1 WHERE id = ?2",
            params![ts, &board_id],
        );

        conn.execute("DELETE FROM ashtray WHERE id = ?1", params![&ashtray_id])
            .map_err(|e| format!("failed to remove ashtray row: {e}"))?;

        Ok(board_id)
    })
    .await
    .map_err(|e| format!("ashtray moodboard retrieve task failed: {e}"))?
}

#[tauri::command]
pub async fn retrieve_ashtray_to_workspace(
    app: AppHandle,
    ashtray_id: String,
    target_rel_dir: Option<String>,
    target_workspace_id: Option<String>,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let (root, name, trash_path_str, source_kind, item_json_opt) = {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            let row: (String, String, String, String, Option<String>) = conn
                .query_row(
                    "SELECT workspace_id, name, trash_path, source_kind, moodboard_item_json
                     FROM ashtray WHERE id = ?1",
                    params![&ashtray_id],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
                )
                .map_err(|e| format!("ashtray item not found: {e}"))?;

            let (origin_workspace_id, name, trash_path_str, source_kind, item_json_opt) = row;
            let effective_ws_id = target_workspace_id
                .filter(|s| !s.trim().is_empty())
                .unwrap_or(origin_workspace_id);
            let root = get_workspace_root(&conn, &effective_ws_id)?;
            (root, name, trash_path_str, source_kind, item_json_opt)
        };

        let parent_rel = target_rel_dir.unwrap_or_default();
        let dest_dir = safe_join_rel(&root, &parent_rel)?;
        fs::create_dir_all(&dest_dir)
            .map_err(|e| format!("failed to prepare destination folder: {e}"))?;

        let final_rel = if !trash_path_str.is_empty() {
            let trash_path = resolve_stored_path(&trash_path_str);
            if !trash_path.exists() {
                if let Ok(conn) = state.db.lock() {
                    let _ = conn.execute("DELETE FROM ashtray WHERE id = ?1", params![&ashtray_id]);
                }
                return Err("Stored ashtray file is missing from disk".into());
            }
            let raw_file_name = trash_path
                .file_name()
                .map(|n| strip_mbi_prefix(&n.to_string_lossy()))
                .unwrap_or_else(|| sanitize_export_filename(&name));
            let (final_name, final_dest) = unique_path_in_dir(&dest_dir, &raw_file_name, "restored");
            move_path_cross_device(&trash_path, &final_dest)?;
            if let Some(ash_dir) = trash_path.parent() {
                let _ = fs::remove_dir(ash_dir);
            }
            normalize_rel_path(&parent_rel, &final_name)
        } else if source_kind == "moodboard" {
            let archived: ArchivedMoodboardItem = serde_json::from_str(
                &item_json_opt.ok_or_else(|| "Missing archived moodboard item payload".to_string())?,
            )
            .map_err(|e| format!("failed to parse archived moodboard item: {e}"))?;

            let base = sanitize_export_filename(if !archived.title.trim().is_empty() {
                &archived.title
            } else {
                &name
            });
            let file_ext = if archived.kind == "link" { "txt" } else { "md" };
            let desired_name = if base.to_lowercase().ends_with(&format!(".{file_ext}")) {
                base
            } else {
                format!("{base}.{file_ext}")
            };
            let (final_name, final_dest) = unique_path_in_dir(&dest_dir, &desired_name, "restored");
            let file_body = if archived.title.trim().is_empty() {
                archived.content.clone()
            } else if archived.kind == "link" {
                format!("{}\n{}\n", archived.title.trim(), archived.content.trim())
            } else {
                format!("# {}\n\n{}\n", archived.title.trim(), archived.content)
            };
            fs::write(&final_dest, file_body)
                .map_err(|e| format!("failed to write exported note to workspace: {e}"))?;
            normalize_rel_path(&parent_rel, &final_name)
        } else {
            return Err("Stored ashtray file is missing from disk".into());
        };

        let conn = state.db.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM ashtray WHERE id = ?1", params![&ashtray_id])
            .map_err(|e| format!("failed to remove ashtray row: {e}"))?;

        Ok(final_rel)
    })
    .await
    .map_err(|e| format!("ashtray workspace retrieve task failed: {e}"))?
}

fn delete_trash_on_disk(trash_path: &Path) {
    if trash_path.as_os_str().is_empty() {
        return;
    }
    if trash_path.is_dir() {
        let _ = fs::remove_dir_all(trash_path);
    } else if trash_path.exists() {
        let _ = fs::remove_file(trash_path);
    }
    if let Some(ash_dir) = trash_path.parent() {
        let _ = fs::remove_dir(ash_dir);
    }
}

#[tauri::command]
pub async fn burn_ashtray_item(app: AppHandle, ashtray_id: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let trash_record: Option<(String,String)> = {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            conn.query_row(
                "SELECT trash_path, file_id FROM ashtray WHERE id = ?1",
                params![&ashtray_id],
                |r| Ok((r.get(0)?,r.get(1)?)),
            )
            .optional()
            .map_err(|e| e.to_string())?
        };

        if let Some((tp,file_id)) = trash_record {
            delete_trash_on_disk(&resolve_stored_path(&tp));
            let conn=state.db.lock().map_err(|e|e.to_string())?;
            conn.execute("DELETE FROM note_history WHERE note_id=?1",params![file_id]).map_err(|e|e.to_string())?;
        }

        let conn = state.db.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM ashtray WHERE id = ?1", params![&ashtray_id])
            .map_err(|e| format!("failed to delete ashtray item: {e}"))?;
        Ok(())
    })
    .await
    .map_err(|e| format!("ashtray burn task failed: {e}"))?
}

#[tauri::command]
pub async fn clear_ashtray(
    app: AppHandle,
    _workspace_id: Option<String>,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let (paths, note_ids): (Vec<String>,Vec<String>) = {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            let mut stmt = conn
                .prepare("SELECT trash_path FROM ashtray")
                .map_err(|e| e.to_string())?;
            let collected = stmt
                .query_map([], |r| r.get(0))
                .map_err(|e| e.to_string())?
                .filter_map(Result::ok)
                .collect();
            let note_ids=conn.prepare("SELECT file_id FROM ashtray WHERE source_kind='note'").map_err(|e|e.to_string())?.query_map([],|r|r.get::<_,String>(0)).map_err(|e|e.to_string())?.filter_map(Result::ok).collect();
            (collected,note_ids)
        };

        // Delete potentially large trashed folders WITHOUT holding the SQLite lock
        for tp in paths {
            delete_trash_on_disk(&resolve_stored_path(&tp));
        }

        let conn = state.db.lock().map_err(|e| e.to_string())?;
        for note_id in note_ids { conn.execute("DELETE FROM note_history WHERE note_id=?1",params![note_id]).map_err(|e|e.to_string())?; }
        conn.execute("DELETE FROM ashtray", [])
            .map_err(|e| format!("failed to clear ashtray: {e}"))?;
        Ok(())
    })
    .await
    .map_err(|e| format!("ashtray clear task failed: {e}"))?
}
