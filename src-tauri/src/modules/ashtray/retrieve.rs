use std::fs;
use std::path::Path;

use rusqlite::params;
use tauri::{AppHandle, Manager};

use crate::core::db::{
    new_id, now_unix, require_active_root_dir, resolve_stored_path, to_stored_relative_path,
    AppState,
};
use crate::core::fs_ops::{
    move_path_cross_device, unique_numbered_path_in_dir, unique_path_in_dir,
};
use crate::modules::explorer::{get_workspace_root, normalize_rel_path, safe_join_rel};
use crate::modules::library::bucket_dir_name;
use crate::modules::moodboard::ArchivedMoodboardItem;

use super::helpers::{sanitize_export_filename, strip_mbi_prefix};

pub(crate) fn retrieve_from_ashtray_impl(
    state: &AppState,
    ashtray_id: String,
) -> Result<String, String> {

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

            let ws_root_opt = if (row.8 == "library" && !row.9.is_empty())
                || row.8 == "library_root"
                || row.8 == "note"
            {
                None
            } else {
                Some(get_workspace_root(&conn, &row.1)?)
            };
            (
                row.0,
                row.1,
                row.2,
                row.3,
                row.4,
                row.5,
                row.6,
                row.7,
                row.8,
                row.9,
                ws_root_opt,
                row.10,
            )
        };

        if source_kind == "note" {
            #[derive(serde::Deserialize)]
            #[serde(rename_all = "camelCase")]
            struct NotePayload {
                note_id: String,
                workspace_id: String,
                title: String,
                content: String,
                pinned: bool,
                color: String,
                updated_at: i64,
            }
            let item: NotePayload =
                serde_json::from_str(payload_json.as_deref().ok_or("Missing note payload")?)
                    .map_err(|e| e.to_string())?;
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            conn.execute(
                "INSERT OR REPLACE INTO notes(id,workspace_id,title,content,pinned,color,created_at,updated_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?7)",
                params![
                    item.note_id,
                    item.workspace_id,
                    item.title,
                    item.content,
                    if item.pinned { 1i64 } else { 0i64 },
                    item.color,
                    item.updated_at
                ],
            )
            .map_err(|e| format!("failed to restore note: {e}"))?;
            conn.execute("DELETE FROM ashtray WHERE id=?1", params![ashtray_id])
                .map_err(|e| e.to_string())?;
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
            let (_, resolved_bucket_dir) = bucket_dir_name(&library_bucket)?;
            if ["documents", "pictures", "audio", "videos"]
                .iter()
                .any(|core| core.eq_ignore_ascii_case(&resolved_bucket_dir))
            {
                return Err(
                    "Core Library folders cannot be restored from a removed-folder entry".into(),
                );
            }
            let library_parent = require_active_root_dir()?.join("Library");
            fs::create_dir_all(&library_parent)
                .map_err(|e| format!("failed to prepare Library root: {e}"))?;
            let archived_folder_is_empty = fs::read_dir(&trash_path)
                .map_err(|e| format!("failed to inspect archived Library folder: {e}"))?
                .next()
                .is_none();
            let existing_folder = library_parent.join(&resolved_bucket_dir);
            let restored_name = if existing_folder.is_dir() && archived_folder_is_empty {
                if let Some(ash_dir) = trash_path.parent() {
                    let _ = fs::remove_dir_all(ash_dir);
                }
                resolved_bucket_dir
            } else {
                let (restored_name, destination) =
                    unique_numbered_path_in_dir(&library_parent, &resolved_bucket_dir);
                move_path_cross_device(&trash_path, &destination)?;
                if let Some(ash_dir) = trash_path.parent() {
                    let _ = fs::remove_dir_all(ash_dir);
                }
                restored_name
            };
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            conn.execute("DELETE FROM ashtray WHERE id = ?1", params![&ashtray_id])
                .map_err(|e| format!("failed to remove ashtray row: {e}"))?;
            return Ok(format!("Library/{restored_name}"));
        }

        if source_kind == "library" && !library_bucket.is_empty() {
            let (_, resolved_bucket_dir) = bucket_dir_name(&library_bucket)?;
            let lib_root = require_active_root_dir()?
                .join("Library")
                .join(resolved_bucket_dir);
            let parent_rel = Path::new(&original_rel_path)
                .parent()
                .map(|p| p.to_string_lossy().replace('\\', "/"))
                .unwrap_or_default();
            let dest_dir = safe_join_rel(&lib_root, &parent_rel)?;
            fs::create_dir_all(&dest_dir)
                .map_err(|e| format!("failed to recreate library folder: {e}"))?;
            if dest_dir.join(&name).exists() {
                return Err(format!(
                    "Restore conflict: '{}' already exists at its original Library path. Rename or move the existing item, then retry.",
                    name
                ));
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
            return Err(format!(
                "Restore conflict: '{}' already exists at the original path. Rename or move the existing item, then retry.",
                name
            ));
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
}

#[tauri::command]
pub async fn retrieve_from_ashtray(app: AppHandle, ashtray_id: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        retrieve_from_ashtray_impl(&state, ashtray_id)
    })
    .await
    .map_err(|e| format!("ashtray retrieve task failed: {e}"))?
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
                &item_json_opt
                    .ok_or_else(|| "Missing archived moodboard item payload".to_string())?,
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
            let item_id = if id_exists {
                new_id()
            } else {
                archived.id.clone()
            };
            (workspace_id, trash_path_str, archived, board_id, item_id)
        };

        let mut restored_asset_path = String::new();
        if !trash_path_str.is_empty() {
            let trash_path = resolve_stored_path(&trash_path_str);
            if trash_path.exists() {
                let board_dir = state
                    .current_app_data_dir()
                    .join("moodboards")
                    .join(&board_id);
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
                    let _ =
                        conn.execute("DELETE FROM ashtray WHERE id = ?1", params![&ashtray_id]);
                }
                return Err("Stored ashtray file is missing from disk".into());
            }
            let raw_file_name = trash_path
                .file_name()
                .map(|n| strip_mbi_prefix(&n.to_string_lossy()))
                .unwrap_or_else(|| sanitize_export_filename(&name));
            let (final_name, final_dest) =
                unique_path_in_dir(&dest_dir, &raw_file_name, "restored");
            move_path_cross_device(&trash_path, &final_dest)?;
            if let Some(ash_dir) = trash_path.parent() {
                let _ = fs::remove_dir(ash_dir);
            }
            normalize_rel_path(&parent_rel, &final_name)
        } else if source_kind == "moodboard" {
            let archived: ArchivedMoodboardItem = serde_json::from_str(
                &item_json_opt
                    .ok_or_else(|| "Missing archived moodboard item payload".to_string())?,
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
            let (final_name, final_dest) =
                unique_path_in_dir(&dest_dir, &desired_name, "restored");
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
