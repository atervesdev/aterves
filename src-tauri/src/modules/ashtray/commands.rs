use std::fs;

use rusqlite::{params, OptionalExtension};
use tauri::{AppHandle, Manager};

use crate::core::db::{
    new_id, now_unix, resolve_stored_path, to_stored_relative_path, AppState,
};
use crate::core::fs_ops::move_path_cross_device;
use crate::modules::explorer::{
    classify_file, clean_virtual_path, format_size, get_workspace_root, is_virtual_workspace,
    parent_virtual_path, safe_join_rel,
};

use super::dto::AshtrayItemDto;
use super::helpers::{delete_trash_on_disk, format_unix_local};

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
                    moodboard_name: if mb_name.is_empty() {
                        None
                    } else {
                        Some(mb_name)
                    },
                    library_bucket: if lib_bucket.is_empty() {
                        None
                    } else {
                        Some(lib_bucket)
                    },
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
pub async fn burn_ashtray_item(app: AppHandle, ashtray_id: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let trash_record: Option<(String, String)> = {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            conn.query_row(
                "SELECT trash_path, file_id FROM ashtray WHERE id = ?1",
                params![&ashtray_id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()
            .map_err(|e| e.to_string())?
        };

        if let Some((tp, file_id)) = trash_record {
            delete_trash_on_disk(&resolve_stored_path(&tp));
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            conn.execute("DELETE FROM note_history WHERE note_id=?1", params![file_id])
                .map_err(|e| e.to_string())?;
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
        let (paths, note_ids): (Vec<String>, Vec<String>) = {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            let mut stmt = conn
                .prepare("SELECT trash_path FROM ashtray")
                .map_err(|e| e.to_string())?;
            let collected = stmt
                .query_map([], |r| r.get(0))
                .map_err(|e| e.to_string())?
                .filter_map(Result::ok)
                .collect();
            let note_ids = conn
                .prepare("SELECT file_id FROM ashtray WHERE source_kind='note'")
                .map_err(|e| e.to_string())?
                .query_map([], |r| r.get::<_, String>(0))
                .map_err(|e| e.to_string())?
                .filter_map(Result::ok)
                .collect();
            (collected, note_ids)
        };

        // Delete potentially large trashed folders WITHOUT holding the SQLite lock
        for tp in paths {
            delete_trash_on_disk(&resolve_stored_path(&tp));
        }

        let conn = state.db.lock().map_err(|e| e.to_string())?;
        for note_id in note_ids {
            conn.execute(
                "DELETE FROM note_history WHERE note_id=?1",
                params![note_id],
            )
            .map_err(|e| e.to_string())?;
        }
        conn.execute("DELETE FROM ashtray", [])
            .map_err(|e| format!("failed to clear ashtray: {e}"))?;
        Ok(())
    })
    .await
    .map_err(|e| format!("ashtray clear task failed: {e}"))?
}
