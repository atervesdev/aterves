use std::path::Path;

use rusqlite::{params, Connection, OptionalExtension};
use tauri::{AppHandle, Manager};

use crate::core::db::{new_id, now_unix, AppState};
use crate::core::file_identity::{
    capture_fingerprint, rewrite_related_file_paths, stamp_file_fingerprint,
};
use crate::core::fs_ops::{copy_path_with_progress, move_path_with_progress};

use super::dto::ExplorerTransferResultDto;
use super::helpers::{
    classify_file, clean_virtual_path, ensure_file_record, get_workspace_root,
    is_virtual_workspace, normalize_rel_path, safe_join_rel,
};
use super::transfer_conflict::{ok_transfer_result, resolve_transfer_conflict, ConflictOutcome};

pub(super) fn relocate_virtual_folder_tree(
    conn: &Connection,
    workspace_id: &str,
    old_vpath: &str,
    new_vpath: &str,
    verb: &str,
) -> Result<(), String> {
    conn.execute(
        "UPDATE virtual_folders SET path = ?1 WHERE workspace_id = ?2 AND path = ?3",
        params![new_vpath, workspace_id, old_vpath],
    )
    .map_err(|e| format!("failed to {verb} virtual folder: {e}"))?;

    let old_prefix = format!("{old_vpath}/");
    let new_prefix = format!("{new_vpath}/");
    let mut stmt = conn
        .prepare("SELECT id, path FROM virtual_folders WHERE workspace_id = ?1 AND path LIKE ?2")
        .map_err(|e| e.to_string())?;
    let descendants: Vec<(String, String)> = stmt
        .query_map(params![workspace_id, format!("{old_prefix}%")], |row| {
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
        params![new_vpath, now_unix(), workspace_id, old_vpath],
    );
    let mut fstmt = conn
        .prepare(
            "SELECT id, virtual_folder FROM files WHERE workspace_id = ?1 AND virtual_folder LIKE ?2",
        )
        .map_err(|e| e.to_string())?;
    let fdesc: Vec<(String, String)> = fstmt
        .query_map(params![workspace_id, format!("{old_prefix}%")], |row| {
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

    Ok(())
}

pub(super) fn update_relocated_file_records(
    state: &AppState,
    workspace_id: &str,
    root: &Path,
    old_rel: &str,
    new_rel: &str,
    old_full: &Path,
    new_full: &Path,
    err_label: &str,
) -> Result<(), String> {
    // Capture fingerprint BEFORE acquiring DB mutex
    let new_fp = capture_fingerprint(new_full, true);
    let mut conn = state.db.lock().map_err(|e| e.to_string())?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    let now = now_unix();
    let old_prefix = format!("{}/", old_rel.trim_end_matches('/'));
    let new_prefix = format!("{}/", new_rel.trim_end_matches('/'));
    let descendants: Vec<(String, String)> = {
        let mut stmt = tx
            .prepare("SELECT id, rel_path FROM files WHERE workspace_id = ?1 AND rel_path LIKE ?2")
            .map_err(|e| e.to_string())?;
        let collected = stmt
            .query_map(params![workspace_id, format!("{old_prefix}%")], |row| {
                Ok((row.get(0)?, row.get(1)?))
            })
            .map_err(|e| e.to_string())?
            .filter_map(Result::ok)
            .collect();
        collected
    };

    // Remove any replaced or stale destination records before moving rows into new_rel.
    if old_rel != new_rel {
        tx.execute(
            "DELETE FROM files WHERE workspace_id = ?1 AND rel_path = ?2",
            params![workspace_id, new_rel],
        )
        .map_err(|e| format!("{err_label}: {e}"))?;

        if new_full.is_dir() {
            tx.execute(
                "DELETE FROM files WHERE workspace_id = ?1 AND rel_path LIKE ?2 AND rel_path NOT LIKE ?3",
                params![workspace_id, format!("{new_prefix}%"), format!("{old_prefix}%")],
            )
            .map_err(|e| format!("{err_label}: {e}"))?;
        }
    }

    if let Some(ref fp) = new_fp {
        tx.execute(
            "UPDATE files
             SET rel_path = ?1, fs_id = ?2, size_bytes = ?3, quick_hash = ?4, missing_since = 0, updated_at = ?5
             WHERE workspace_id = ?6 AND rel_path = ?7",
            params![
                new_rel,
                &fp.fs_id,
                fp.size_bytes,
                &fp.quick_hash,
                now,
                workspace_id,
                old_rel
            ],
        )
        .map_err(|e| format!("{err_label}: {e}"))?;
    } else {
        tx.execute(
            "UPDATE files SET rel_path = ?1, missing_since = 0, updated_at = ?2
             WHERE workspace_id = ?3 AND rel_path = ?4",
            params![new_rel, now, workspace_id, old_rel],
        )
        .map_err(|e| format!("{err_label}: {e}"))?;
    }
    rewrite_related_file_paths(
        &tx,
        workspace_id,
        workspace_id,
        old_rel,
        new_rel,
        old_full,
        new_full,
    );

    for (child_id, child_rel) in descendants {
        if let Some(suffix) = child_rel.strip_prefix(&old_prefix) {
            let updated_child = format!("{new_prefix}{suffix}");
            tx.execute(
                "DELETE FROM files WHERE workspace_id = ?1 AND rel_path = ?2 AND id != ?3",
                params![workspace_id, &updated_child, &child_id],
            )
            .map_err(|e| format!("{err_label}: {e}"))?;
            tx.execute(
                "UPDATE files SET rel_path = ?1, missing_since = 0, updated_at = ?2 WHERE id = ?3",
                params![&updated_child, now, &child_id],
            )
            .map_err(|e| format!("{err_label}: {e}"))?;
            if let (Ok(c_old), Ok(c_new)) = (
                safe_join_rel(root, &child_rel),
                safe_join_rel(root, &updated_child),
            ) {
                rewrite_related_file_paths(
                    &tx,
                    workspace_id,
                    workspace_id,
                    &child_rel,
                    &updated_child,
                    &c_old,
                    &c_new,
                );
            }
        }
    }
    tx.commit().map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub async fn move_item(
    app: AppHandle,
    workspace_id: String,
    source_rel_path: String,
    target_rel_dir: String,
    conflict_strategy: Option<String>,
) -> Result<ExplorerTransferResultDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let src_rel = source_rel_path.trim().trim_matches('/').replace('\\', "/");
        let dst_dir_rel = target_rel_dir.trim().trim_matches('/').replace('\\', "/");
        let strategy = conflict_strategy
            .unwrap_or_else(|| "ask".to_string())
            .to_lowercase();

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
                        return Ok(ExplorerTransferResultDto {
                            status: "ok".into(),
                            rel_path: Some(dest_vpath),
                            existing_name: None,
                            suggested_name: None,
                        });
                    }
                    let exists: bool = conn
                        .query_row(
                            "SELECT EXISTS(SELECT 1 FROM virtual_folders WHERE workspace_id = ?1 AND path = ?2)",
                            params![&workspace_id, &dest_vpath],
                            |row| row.get(0),
                        )
                        .unwrap_or(false);
                    if exists {
                        return Err(
                            "A virtual folder with that name already exists in the destination"
                                .into(),
                        );
                    }

                    relocate_virtual_folder_tree(
                        &conn,
                        &workspace_id,
                        &clean_src,
                        &dest_vpath,
                        "move",
                    )?;
                    return Ok(ExplorerTransferResultDto {
                        status: "ok".into(),
                        rel_path: Some(dest_vpath),
                        existing_name: None,
                        suggested_name: None,
                    });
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
                let (file_id, _, _, _) =
                    ensure_file_record(&conn, &workspace_id, &src_rel, category)?;

                conn.execute(
                    "UPDATE files SET virtual_folder = ?1, updated_at = ?2 WHERE id = ?3",
                    params![&clean_dst, now_unix(), &file_id],
                )
                .map_err(|e| format!("failed to update virtual folder: {e}"))?;

                return Ok(ExplorerTransferResultDto {
                    status: "ok".into(),
                    rel_path: Some(src_rel),
                    existing_name: None,
                    suggested_name: None,
                });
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

        let initial_rel = normalize_rel_path(&dst_dir_rel, &name);
        if initial_rel == src_rel {
            return Ok(ok_transfer_result(initial_rel));
        }

        let (dest_rel, dest_full) = match resolve_transfer_conflict(
            &dst_dir_full,
            &dst_dir_rel,
            &name,
            strategy.as_str(),
            None,
        )? {
            ConflictOutcome::EarlyReturn(res) => return Ok(res),
            ConflictOutcome::Proceed {
                dest_rel,
                dest_full,
            } => (dest_rel, dest_full),
        };

        move_path_with_progress(&app, &src_full, &dest_full)?;

        update_relocated_file_records(
            &state,
            &workspace_id,
            &root,
            &src_rel,
            &dest_rel,
            &src_full,
            &dest_full,
            "failed to update moved metadata",
        )?;

        Ok(ok_transfer_result(dest_rel))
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
        let name = src_full
            .file_name()
            .ok_or("Invalid source filename")?
            .to_string_lossy()
            .to_string();
        let dst_full = dst_root.join(&name);
        if dst_full.exists() {
            return Err(format!(
                "An item named '{name}' already exists in the destination workspace"
            ));
        }

        move_path_with_progress(&app, &src_full, &dst_full)?;
        let dest_rel = name;
        let fp = capture_fingerprint(&dst_full, true);
        let mut conn = state.db.lock().map_err(|e| e.to_string())?;
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        let now = now_unix();
        let records: Vec<(String, String, String, String, Option<String>)> = {
            let mut stmt = tx
                .prepare("SELECT id, rel_path, tags_json, note, media_json FROM files WHERE workspace_id = ?1 AND (rel_path = ?2 OR rel_path LIKE ?3) ORDER BY LENGTH(rel_path)")
                .map_err(|e| e.to_string())?;
            let collected = stmt
                .query_map(
                    params![&source_workspace_id, &src_rel, format!("{}/%", src_rel)],
                    |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?)),
                )
                .map_err(|e| e.to_string())?
                .filter_map(Result::ok)
                .collect();
            collected
        };
        for (_id, rel, tags, note, media) in &records {
            let suffix = rel.strip_prefix(&src_rel).unwrap_or("");
            let target_rel = format!("{dest_rel}{suffix}");
            let path = safe_join_rel(&dst_root, &target_rel)?;
            let child_fp = capture_fingerprint(&path, true);
            let (fs_id, size_bytes, quick_hash) = child_fp
                .map(|f| (f.fs_id, f.size_bytes, f.quick_hash))
                .unwrap_or_default();
            let id = new_id();
            tx.execute(
                "INSERT OR REPLACE INTO files(id, workspace_id, rel_path, tags_json, note, media_json, fs_id, size_bytes, quick_hash, missing_since, updated_at) VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 0, ?10)",
                params![id, &target_workspace_id, &target_rel, tags, note, media, fs_id, size_bytes, quick_hash, now],
            )
            .map_err(|e| e.to_string())?;
            let old_abs = safe_join_rel(&src_root, rel)?;
            rewrite_related_file_paths(
                &tx,
                &source_workspace_id,
                &target_workspace_id,
                rel,
                &target_rel,
                &old_abs,
                &path,
            );
        }
        tx.execute(
            "DELETE FROM files WHERE workspace_id = ?1 AND (rel_path = ?2 OR rel_path LIKE ?3)",
            params![&source_workspace_id, &src_rel, format!("{}/%", src_rel)],
        )
        .map_err(|e| e.to_string())?;
        // Ensure a record exists for transferred files that were not indexed yet.
        if records.is_empty() && !dst_full.is_dir() {
            let category = classify_file(
                &dst_full
                    .extension()
                    .map(|e| e.to_string_lossy().to_lowercase())
                    .unwrap_or_default(),
                false,
            );
            let _ = ensure_file_record(&tx, &target_workspace_id, &dest_rel, category)?;
            if let Some(ref f) = fp {
                tx.execute(
                    "UPDATE files SET fs_id = ?1, size_bytes = ?2, quick_hash = ?3, updated_at = ?4 WHERE workspace_id = ?5 AND rel_path = ?6",
                    params![&f.fs_id, f.size_bytes, &f.quick_hash, now, &target_workspace_id, &dest_rel],
                )
                .map_err(|e| e.to_string())?;
            }
        }
        tx.commit().map_err(|e| e.to_string())?;
        Ok(dest_rel)
    })
    .await
    .map_err(|e| format!("workspace transfer task failed: {e}"))?
}

#[tauri::command]
pub async fn copy_item(
    app: AppHandle,
    workspace_id: String,
    source_rel_path: String,
    target_rel_dir: String,
    conflict_strategy: Option<String>,
) -> Result<ExplorerTransferResultDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let src_rel = source_rel_path.trim().trim_matches('/').replace('\\', "/");
        let dst_dir_rel = target_rel_dir.trim().trim_matches('/').replace('\\', "/");
        let strategy = conflict_strategy
            .unwrap_or_else(|| "rename".to_string())
            .to_lowercase();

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

        let (dest_rel, dest_full) = match resolve_transfer_conflict(
            &dst_dir_full,
            &dst_dir_rel,
            &name,
            strategy.as_str(),
            Some("copy"),
        )? {
            ConflictOutcome::EarlyReturn(res) => return Ok(res),
            ConflictOutcome::Proceed {
                dest_rel,
                dest_full,
            } => (dest_rel, dest_full),
        };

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

        Ok(ExplorerTransferResultDto {
            status: "ok".into(),
            rel_path: Some(dest_rel),
            existing_name: None,
            suggested_name: None,
        })
    })
    .await
    .map_err(|e| format!("copy task failed: {e}"))?
}
