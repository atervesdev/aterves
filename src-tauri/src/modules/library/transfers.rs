use std::fs;
use std::path::{Path, PathBuf};

use rusqlite::params;
use tauri::{AppHandle, Manager};

use crate::core::db::{new_id, now_unix, to_stored_relative_path, AppState};
use crate::core::fs_ops::{
    copy_path_with_progress, move_path_cross_device, move_path_with_progress,
    unique_numbered_path_in_dir,
};
use crate::modules::ashtray::{format_unix_local, AshtrayItemDto};
use crate::modules::explorer::{
    build_item_dto, classify_file, clean_virtual_path, format_size, get_workspace_root,
    is_virtual_workspace, normalize_rel_path, safe_join_rel,
};

use super::dto::{
    MovedToLibraryDto, SortWorkspaceResultDto, SortedItemDto, TransferLibraryResultDto,
};
use super::helpers::{
    classify_library_bucket, is_file_settled, is_ignored_entry, resolve_bucket_root,
};

pub(crate) enum ConflictTarget {
    Noop,
    Conflict(TransferLibraryResultDto),
    Ready(String, PathBuf),
}

pub(crate) fn resolve_transfer_target(
    src: &Path,
    dest_dir: &Path,
    name: &str,
    conflict_strategy: Option<String>,
    check_same_src: bool,
) -> Result<ConflictTarget, String> {
    let direct_dest = dest_dir.join(name);
    if !direct_dest.exists() {
        return Ok(ConflictTarget::Ready(name.to_string(), direct_dest));
    }
    let strategy = conflict_strategy
        .as_deref()
        .unwrap_or("ask")
        .trim()
        .to_lowercase();
    match strategy.as_str() {
        "replace" => {
            if check_same_src && direct_dest == src {
                return Ok(ConflictTarget::Noop);
            }
            if direct_dest.is_dir() {
                fs::remove_dir_all(&direct_dest)
                    .map_err(|e| format!("failed to replace existing folder: {e}"))?;
            } else {
                fs::remove_file(&direct_dest)
                    .map_err(|e| format!("failed to replace existing file: {e}"))?;
            }
            Ok(ConflictTarget::Ready(name.to_string(), direct_dest))
        }
        "rename" => {
            let (final_name, dest_full) = unique_numbered_path_in_dir(dest_dir, name);
            Ok(ConflictTarget::Ready(final_name, dest_full))
        }
        _ => {
            let (suggested_name, _) = unique_numbered_path_in_dir(dest_dir, name);
            Ok(ConflictTarget::Conflict(TransferLibraryResultDto {
                status: "conflict".to_string(),
                rel_path: None,
                existing_name: Some(name.to_string()),
                suggested_name: Some(suggested_name),
            }))
        }
    }
}

#[tauri::command]
pub async fn transfer_path_to_library_dir(
    app: AppHandle,
    source_path: String,
    dest_bucket: String,
    dest_rel_dir: String,
    copy_mode: bool,
    conflict_strategy: Option<String>,
) -> Result<TransferLibraryResultDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let (_, bucket_root) = resolve_bucket_root(&dest_bucket)?;
        let dest_dir = safe_join_rel(&bucket_root, &dest_rel_dir)?;
        if !dest_dir.is_dir() {
            return Err("Target library folder does not exist".into());
        }

        let src = PathBuf::from(source_path.trim());
        if !src.exists() {
            return Err("Source item no longer exists on disk".into());
        }

        let dest_norm = dest_dir
            .to_string_lossy()
            .replace('/', "\\")
            .trim_end_matches('\\')
            .to_lowercase();
        let src_norm = src
            .to_string_lossy()
            .replace('/', "\\")
            .trim_end_matches('\\')
            .to_lowercase();

        if src.is_dir()
            && (dest_norm == src_norm || dest_norm.starts_with(&format!("{src_norm}\\")))
        {
            return Err("Cannot place a folder inside itself".into());
        }

        let name = src
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .ok_or_else(|| "Invalid source filename".to_string())?;

        if !copy_mode {
            if let Some(p) = src.parent() {
                let p_norm = p
                    .to_string_lossy()
                    .replace('/', "\\")
                    .trim_end_matches('\\')
                    .to_lowercase();
                if p_norm == dest_norm {
                    return Ok(TransferLibraryResultDto {
                        status: "ok".to_string(),
                        rel_path: Some(normalize_rel_path(&dest_rel_dir, &name)),
                        existing_name: None,
                        suggested_name: None,
                    });
                }
            }
        }

        let (final_name, dest_full) =
            match resolve_transfer_target(&src, &dest_dir, &name, conflict_strategy, true)? {
                ConflictTarget::Noop => {
                    return Ok(TransferLibraryResultDto {
                        status: "ok".to_string(),
                        rel_path: Some(normalize_rel_path(&dest_rel_dir, &name)),
                        existing_name: None,
                        suggested_name: None,
                    });
                }
                ConflictTarget::Conflict(dto) => return Ok(dto),
                ConflictTarget::Ready(f, p) => (f, p),
            };

        if copy_mode {
            copy_path_with_progress(&app, &src, &dest_full, "Copying")?;
        } else {
            move_path_with_progress(&app, &src, &dest_full)?;
        }

        Ok(TransferLibraryResultDto {
            status: "ok".to_string(),
            rel_path: Some(normalize_rel_path(&dest_rel_dir, &final_name)),
            existing_name: None,
            suggested_name: None,
        })
    })
    .await
    .map_err(|e| format!("library transfer task failed: {e}"))?
}

#[tauri::command]
pub async fn transfer_library_to_workspace(
    app: AppHandle,
    bucket: String,
    rel_path: String,
    workspace_id: String,
    target_rel_dir: String,
    copy_mode: bool,
    conflict_strategy: Option<String>,
) -> Result<TransferLibraryResultDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let (_, bucket_root) = resolve_bucket_root(&bucket)?;
        let src = safe_join_rel(&bucket_root, &rel_path)?;
        if !src.exists() {
            return Err("Library item no longer exists on disk".into());
        }
        let name = src
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .ok_or_else(|| "Invalid item filename".to_string())?;

        // Read workspace root briefly under lock, then drop lock before any disk transfer
        let (ws_root, is_virtual) = {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            (
                get_workspace_root(&conn, &workspace_id)?,
                is_virtual_workspace(&conn, &workspace_id),
            )
        };

        let dest_dir = if is_virtual {
            ws_root.clone()
        } else {
            safe_join_rel(&ws_root, &target_rel_dir)?
        };
        if !dest_dir.is_dir() {
            return Err("Target workspace directory does not exist".into());
        }

        let (final_name, dest_full) =
            match resolve_transfer_target(&src, &dest_dir, &name, conflict_strategy, false)? {
                ConflictTarget::Noop => unreachable!(),
                ConflictTarget::Conflict(dto) => return Ok(dto),
                ConflictTarget::Ready(f, p) => (f, p),
            };

        if copy_mode {
            copy_path_with_progress(&app, &src, &dest_full, "Copying")?;
        } else {
            move_path_with_progress(&app, &src, &dest_full)?;
        }

        let out_rel_path = if is_virtual {
            let target_vdir = clean_virtual_path(&target_rel_dir);
            if !dest_full.is_dir() {
                let conn = state.db.lock().map_err(|e| e.to_string())?;
                if let Ok(dto) = build_item_dto(&conn, &workspace_id, "", &dest_full, 0) {
                    if !target_vdir.is_empty() {
                        let _ = conn.execute(
                            "UPDATE files SET virtual_folder = ?1, updated_at = ?2 WHERE id = ?3",
                            params![&target_vdir, now_unix(), &dto.id],
                        );
                    }
                }
            }
            final_name
        } else {
            normalize_rel_path(&target_rel_dir, &final_name)
        };

        Ok(TransferLibraryResultDto {
            status: "ok".to_string(),
            rel_path: Some(out_rel_path),
            existing_name: None,
            suggested_name: None,
        })
    })
    .await
    .map_err(|e| format!("library-to-workspace transfer task failed: {e}"))?
}

#[tauri::command]
pub async fn move_workspace_item_to_library(
    app: AppHandle,
    workspace_id: String,
    rel_path: String,
    target_bucket: Option<String>,
    copy_mode: Option<bool>,
) -> Result<MovedToLibraryDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let ws_root = {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            get_workspace_root(&conn, &workspace_id)?
        };
        let src = safe_join_rel(&ws_root, &rel_path)?;
        if !src.exists() {
            return Err("Workspace item no longer exists on disk".into());
        }

        let name = src
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .ok_or_else(|| "Invalid filename".to_string())?;

        let resolved_bucket = match target_bucket.filter(|b| !b.trim().is_empty()) {
            Some(b) => b,
            None => {
                if src.is_dir() {
                    return Err("Specify a Library bucket to move a folder".into());
                }
                let ext_lower = src
                    .extension()
                    .map(|e| e.to_string_lossy().to_lowercase())
                    .unwrap_or_default();
                classify_library_bucket(&ext_lower)
                    .ok_or_else(|| {
                        format!(
                            "File format '.{ext_lower}' does not match Documents, Pictures, Audio, or Videos"
                        )
                    })?
                    .to_string()
            }
        };

        let (norm_bucket, bucket_root) = resolve_bucket_root(&resolved_bucket)?;
        let (final_name, dest_full) = unique_numbered_path_in_dir(&bucket_root, &name);
        let is_copy = copy_mode.unwrap_or(false);

        // Perform copy/move WITHOUT holding the SQLite lock
        if is_copy {
            copy_path_with_progress(&app, &src, &dest_full, "Copying")?;
        } else {
            move_path_with_progress(&app, &src, &dest_full)?;
            if let Ok(conn) = state.db.lock() {
                let _ = conn.execute(
                    "DELETE FROM files WHERE workspace_id = ?1 AND (rel_path = ?2 OR rel_path LIKE ?3)",
                    params![
                        &workspace_id,
                        &rel_path,
                        format!("{}/%", rel_path.trim_end_matches('/'))
                    ],
                );
            }
        }

        Ok(MovedToLibraryDto {
            bucket: norm_bucket.to_string(),
            final_name,
            dest_path: dest_full.to_string_lossy().to_string(),
        })
    })
    .await
    .map_err(|e| format!("workspace-to-library transfer task failed: {e}"))?
}

#[tauri::command]
pub async fn flick_library_to_ashtray(
    app: AppHandle,
    bucket: String,
    rel_path: String,
    active_workspace_id: Option<String>,
) -> Result<AshtrayItemDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let (norm_bucket, bucket_root) = resolve_bucket_root(&bucket)?;
        let src = safe_join_rel(&bucket_root, &rel_path)?;
        if !src.exists() {
            return Err("Library item no longer exists on disk".into());
        }

        let meta = fs::metadata(&src).map_err(|e| format!("metadata error: {e}"))?;
        let is_dir = meta.is_dir();
        let name = src
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_default();

        let ext_lower = if is_dir {
            "dir".to_string()
        } else {
            src.extension()
                .map(|e| e.to_string_lossy().to_lowercase())
                .unwrap_or_else(|| "file".to_string())
        };
        let category = classify_file(&ext_lower, is_dir).to_string();
        let size_bytes = if is_dir { 0 } else { meta.len() };
        let size_label = format_size(size_bytes, is_dir);

        let file_id = new_id();
        let ash_id = new_id();
        let trash_dir = state.current_app_data_dir().join("ashtray").join(&ash_id);
        let trash_target = trash_dir.join(&name);

        move_path_cross_device(&src, &trash_target)?;

        let deleted_ts = now_unix();
        let trash_path_str = to_stored_relative_path(&trash_target);
        let ws_id = active_workspace_id.unwrap_or_default();

        let conn = state.db.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO ashtray(
                id, file_id, workspace_id, original_rel_path, name, ext, category,
                size_bytes, size_label, trash_path, tags_json, note, media_json, deleted_at,
                source_kind, library_bucket
             ) VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, '[]', '', NULL, ?11, 'library', ?12)",
            params![
                &ash_id,
                &file_id,
                &ws_id,
                &rel_path,
                &name,
                ext_lower.to_uppercase(),
                &category,
                size_bytes as i64,
                &size_label,
                &trash_path_str,
                deleted_ts,
                norm_bucket,
            ],
        )
        .map_err(|e| format!("failed to record ashtray item: {e}"))?;

        Ok(AshtrayItemDto {
            id: ash_id,
            file_id,
            workspace_id: ws_id,
            original_rel_path: rel_path,
            name,
            ext: ext_lower.to_uppercase(),
            category,
            size_bytes,
            size_label,
            tags: Vec::new(),
            note: String::new(),
            deleted_at: format_unix_local(deleted_ts),
            source_kind: "library".to_string(),
            moodboard_id: None,
            moodboard_name: None,
            library_bucket: Some(norm_bucket.to_string()),
            payload_json: None,
            trash_path: None,
        })
    })
    .await
    .map_err(|e| format!("library ashtray task failed: {e}"))?
}

#[tauri::command]
pub async fn sort_workspace_to_library(
    app: AppHandle,
    workspace_id: String,
    only_settled: Option<bool>,
) -> Result<SortWorkspaceResultDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let require_settled = only_settled.unwrap_or(false);
        let ws_root = {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            get_workspace_root(&conn, &workspace_id)?
        };
        if !ws_root.is_dir() {
            return Err("Workspace folder does not exist".into());
        }

        let entries = fs::read_dir(&ws_root)
            .map_err(|e| format!("failed to read workspace folder: {e}"))?;

        let mut result = SortWorkspaceResultDto {
            moved_count: 0,
            skipped_unsettled: 0,
            documents: 0,
            pictures: 0,
            audio: 0,
            videos: 0,
            items: Vec::new(),
        };
        let mut moved_names: Vec<String> = Vec::new();

        for entry in entries.filter_map(Result::ok) {
            let name = entry.file_name().to_string_lossy().to_string();
            if is_ignored_entry(&name) {
                continue;
            }
            let path = entry.path();
            if !path.is_file() {
                continue;
            }
            let ext_lower = path
                .extension()
                .map(|e| e.to_string_lossy().to_lowercase())
                .unwrap_or_default();
            let Some(bucket) = classify_library_bucket(&ext_lower) else {
                continue;
            };

            if require_settled && !is_file_settled(&path) {
                result.skipped_unsettled += 1;
                continue;
            }

            let Ok((_, bucket_root)) = resolve_bucket_root(bucket) else {
                continue;
            };
            let (final_name, dest_full) = unique_numbered_path_in_dir(&bucket_root, &name);

            if move_path_cross_device(&path, &dest_full).is_ok() {
                moved_names.push(name.clone());
                result.moved_count += 1;
                match bucket {
                    "documents" => result.documents += 1,
                    "pictures" => result.pictures += 1,
                    "audio" => result.audio += 1,
                    "videos" => result.videos += 1,
                    _ => {}
                }
                result.items.push(SortedItemDto {
                    name,
                    final_name,
                    bucket: bucket.to_string(),
                });
            } else if require_settled {
                result.skipped_unsettled += 1;
            }
        }

        if !moved_names.is_empty() {
            if let Ok(mut conn) = state.db.lock() {
                if let Ok(tx) = conn.transaction() {
                    for name in &moved_names {
                        let _ = tx.execute(
                            "DELETE FROM files WHERE workspace_id = ?1 AND rel_path = ?2",
                            params![&workspace_id, name],
                        );
                    }
                    let _ = tx.commit();
                }
            }
        }

        Ok(result)
    })
    .await
    .map_err(|e| format!("auto-sort task failed: {e}"))?
}
