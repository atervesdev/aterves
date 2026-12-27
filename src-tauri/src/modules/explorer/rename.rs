use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

use rusqlite::params;
use tauri::{AppHandle, Manager};

use crate::core::db::{new_id, now_unix, AppState};
use crate::core::file_identity::rewrite_related_file_paths;

use super::dto::{BatchRenameEntry, BatchRenameResultDto};
use super::helpers::{
    clean_virtual_path, get_workspace_root, is_virtual_workspace, normalize_rel_path,
    parent_virtual_path, safe_join_rel,
};
use super::mutations::{relocate_virtual_folder_tree, update_relocated_file_records};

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

                    relocate_virtual_folder_tree(
                        &conn,
                        &workspace_id,
                        &clean_old,
                        &new_vpath,
                        "rename",
                    )?;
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

        update_relocated_file_records(
            &state,
            &workspace_id,
            &root,
            &old_rel_path,
            &new_rel_path,
            &old_full,
            &new_full,
            "failed to update metadata path",
        )?;

        Ok(new_rel_path)
    })
    .await
    .map_err(|e| format!("rename task failed: {e}"))?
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
        let mut planned: Vec<(String, String, PathBuf, PathBuf)> = Vec::new();
        let mut errors: Vec<String> = Vec::new();
        let mut target_set: HashSet<String> = HashSet::new();

        for entry in entries {
            let trimmed = entry.new_name.trim();
            if trimmed.is_empty()
                || trimmed.contains('/')
                || trimmed.contains('\\')
                || trimmed.contains("..")
                || trimmed
                    .chars()
                    .any(|c| matches!(c, '<' | '>' | ':' | '"' | '|' | '?' | '*'))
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

        let source_keys: HashSet<String> = planned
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
        let mut staged: Vec<(String, String, PathBuf, PathBuf, PathBuf)> =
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
