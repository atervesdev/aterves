use rusqlite::{params, OptionalExtension};
use tauri::{AppHandle, Manager};

use crate::core::db::{now_unix, AppState};
use crate::core::file_identity::{
    capture_fingerprint, has_meaningful_metadata, reconcile_workspace_files_with_db,
    rewrite_related_file_paths, ReconcileResultDto, RelinkedRecordDto,
};

use super::helpers::{get_workspace_root, safe_join_rel, walk_workspace_entries};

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
        let clean_target_rel = target_rel_path.trim().trim_matches('/').replace('\\', "/");
        if clean_target_rel.is_empty() {
            return Err("Invalid target relative path".into());
        }

        // 1. Read source record & target workspace root under brief lock
        let (old_ws_id, old_rel_path, old_tags_json, old_note, old_vfolder, old_root, target_root) = {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            let (ws_id, rel, tags_json, note, vfolder): (String, String, String, String, String) =
                conn.query_row(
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
            return Err(format!(
                "Target file does not exist on disk: {clean_target_rel}"
            ));
        }
        let fp = capture_fingerprint(&target_full, true);
        let old_abs =
            safe_join_rel(&old_root, &old_rel_path).unwrap_or_else(|_| old_root.join(&old_rel_path));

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
        let mut final_vfolder = if cross_workspace {
            String::new()
        } else {
            old_vfolder
        };

        if let Some((dst_id, dst_tags_json, dst_note, dst_vfolder, dst_ai_status)) = existing_target
        {
            if has_meaningful_metadata(&dst_tags_json, &dst_note, &dst_vfolder, &dst_ai_status) {
                if !merge_if_exists.unwrap_or(false) {
                    return Err(
                        "TARGET_HAS_METADATA:Target file already has saved metadata. Confirm merge to combine tags and notes."
                            .into(),
                    );
                }
                // Merge tags (deduped case-insensitively) and combine notes safely
                let mut tags: Vec<String> =
                    serde_json::from_str(&merged_tags_json).unwrap_or_default();
                let dst_tags: Vec<String> =
                    serde_json::from_str(&dst_tags_json).unwrap_or_default();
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
