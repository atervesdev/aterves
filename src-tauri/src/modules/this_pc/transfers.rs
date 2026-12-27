use std::fs;

use rusqlite::params;
use tauri::{AppHandle, Manager};

use crate::core::db::{normalize_win_path, now_unix, AppState};
use crate::core::fs_ops::{
    copy_path_with_progress, move_path_with_progress, unique_numbered_path_in_dir,
};
use crate::modules::explorer::{
    build_item_dto, clean_virtual_path, get_workspace_root, is_virtual_workspace,
    normalize_rel_path, safe_join_rel,
};
use crate::modules::library::{classify_library_bucket, resolve_bucket_root, MovedToLibraryDto};

use super::discovery::{is_drive_root, normalize_input_dir_path};
use super::dto::{PcBatchOpResultDto, TransferPcItemResultDto, TransferPcToWorkspaceResultDto};

#[tauri::command]
pub async fn transfer_path_to_pc_dir(
    app: AppHandle,
    source_path: String,
    dest_dir: String,
    copy_mode: bool,
    conflict_strategy: Option<String>,
) -> Result<TransferPcItemResultDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let dest = normalize_input_dir_path(&dest_dir);
        if !dest.is_dir() {
            return Err("Destination folder does not exist".into());
        }
        let src = normalize_input_dir_path(&source_path);
        if !src.exists() {
            return Err("Source item no longer exists on disk".into());
        }
        if is_drive_root(&src) {
            return Err("Cannot move or copy a drive root".into());
        }

        let dest_lower = normalize_win_path(&dest)
            .trim_end_matches(['\\', '/'])
            .to_lowercase();
        let src_lower = normalize_win_path(&src)
            .trim_end_matches(['\\', '/'])
            .to_lowercase();

        if src.is_dir()
            && (dest_lower == src_lower || dest_lower.starts_with(&format!("{src_lower}\\")))
        {
            return Err("Cannot place a folder inside itself".into());
        }

        let name = src
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .ok_or_else(|| "Invalid source filename".to_string())?;

        if !copy_mode {
            if let Some(p) = src.parent() {
                let p_lower = normalize_win_path(p)
                    .trim_end_matches(['\\', '/'])
                    .to_lowercase();
                if p_lower == dest_lower {
                    return Ok(TransferPcItemResultDto {
                        status: "ok".to_string(),
                        dest_path: Some(normalize_win_path(&src)),
                        existing_name: None,
                        suggested_name: None,
                    });
                }
            }
        }

        let direct_dest = dest.join(&name);
        let strategy = conflict_strategy
            .as_deref()
            .unwrap_or("ask")
            .trim()
            .to_lowercase();

        let target = if direct_dest.exists() {
            match strategy.as_str() {
                "replace" => {
                    if direct_dest == src {
                        return Ok(TransferPcItemResultDto {
                            status: "ok".to_string(),
                            dest_path: Some(normalize_win_path(&src)),
                            existing_name: None,
                            suggested_name: None,
                        });
                    }
                    if direct_dest.is_dir() {
                        fs::remove_dir_all(&direct_dest)
                            .map_err(|e| format!("Failed to replace existing folder: {e}"))?;
                    } else {
                        fs::remove_file(&direct_dest)
                            .map_err(|e| format!("Failed to replace existing file: {e}"))?;
                    }
                    direct_dest
                }
                "rename" => unique_numbered_path_in_dir(&dest, &name).1,
                _ => {
                    let (suggested_name, _) = unique_numbered_path_in_dir(&dest, &name);
                    return Ok(TransferPcItemResultDto {
                        status: "conflict".to_string(),
                        dest_path: None,
                        existing_name: Some(name),
                        suggested_name: Some(suggested_name),
                    });
                }
            }
        } else {
            direct_dest
        };

        if copy_mode {
            copy_path_with_progress(&app, &src, &target, "Copying")?;
        } else {
            move_path_with_progress(&app, &src, &target)?;
        }

        Ok(TransferPcItemResultDto {
            status: "ok".to_string(),
            dest_path: Some(normalize_win_path(&target)),
            existing_name: None,
            suggested_name: None,
        })
    })
    .await
    .map_err(|e| format!("PC transfer task failed: {e}"))?
}

#[tauri::command]
pub async fn copy_or_move_pc_items(
    app: AppHandle,
    source_paths: Vec<String>,
    dest_dir: String,
    copy_mode: bool,
) -> Result<PcBatchOpResultDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let dest = normalize_input_dir_path(&dest_dir);
        if !dest.is_dir() {
            return Err("Destination folder does not exist".into());
        }
        let dest_lower = normalize_win_path(&dest)
            .trim_end_matches(['\\', '/'])
            .to_lowercase();

        let mut ok_count = 0usize;
        let mut errors = Vec::new();

        for raw in source_paths {
            let src = normalize_input_dir_path(&raw);
            if !src.exists() {
                errors.push(format!("Missing: {raw}"));
                continue;
            }
            if is_drive_root(&src) {
                errors.push(format!("Cannot move or copy drive root: {raw}"));
                continue;
            }
            let src_lower = normalize_win_path(&src)
                .trim_end_matches(['\\', '/'])
                .to_lowercase();
            if src.is_dir()
                && (dest_lower == src_lower || dest_lower.starts_with(&format!("{src_lower}\\")))
            {
                errors.push(format!(
                    "Cannot place folder inside itself: {}",
                    src.display()
                ));
                continue;
            }

            let Some(name_os) = src.file_name() else {
                errors.push(format!("Invalid source path: {raw}"));
                continue;
            };
            let name = name_os.to_string_lossy().to_string();

            if !copy_mode {
                if let Some(p) = src.parent() {
                    let p_lower = normalize_win_path(p)
                        .trim_end_matches(['\\', '/'])
                        .to_lowercase();
                    if p_lower == dest_lower {
                        continue;
                    }
                }
            }

            let (_, target) = unique_numbered_path_in_dir(&dest, &name);
            let res = if copy_mode {
                copy_path_with_progress(&app, &src, &target, "Copying")
            } else {
                move_path_with_progress(&app, &src, &target)
            };
            match res {
                Ok(()) => ok_count += 1,
                Err(e) => errors.push(format!("{name}: {e}")),
            }
        }

        Ok(PcBatchOpResultDto { ok_count, errors })
    })
    .await
    .map_err(|e| format!("PC batch transfer task failed: {e}"))?
}

#[tauri::command]
pub async fn transfer_pc_to_workspace(
    app: AppHandle,
    source_path: String,
    workspace_id: String,
    target_rel_dir: String,
    copy_mode: bool,
    conflict_strategy: Option<String>,
) -> Result<TransferPcToWorkspaceResultDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let src = normalize_input_dir_path(&source_path);
        if !src.exists() {
            return Err("Source item no longer exists on disk".into());
        }
        if is_drive_root(&src) {
            return Err("Cannot transfer an entire drive root".into());
        }
        let name = src
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .ok_or_else(|| "Invalid filename".to_string())?;

        // Briefly read workspace root under lock, then drop lock before any disk transfer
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
            return Err("Target workspace folder does not exist".into());
        }

        let src_lower = normalize_win_path(&src)
            .trim_end_matches(['\\', '/'])
            .to_lowercase();
        let dst_lower = normalize_win_path(&dest_dir)
            .trim_end_matches(['\\', '/'])
            .to_lowercase();
        if src.is_dir()
            && (dst_lower == src_lower || dst_lower.starts_with(&format!("{src_lower}\\")))
        {
            return Err("Cannot transfer a folder into itself".into());
        }

        let direct_dest = dest_dir.join(&name);
        let strategy = conflict_strategy
            .as_deref()
            .unwrap_or("ask")
            .trim()
            .to_lowercase();

        let (final_name, dest_full) = if direct_dest.exists() {
            match strategy.as_str() {
                "replace" => {
                    if direct_dest.is_dir() {
                        fs::remove_dir_all(&direct_dest)
                            .map_err(|e| format!("failed to replace existing folder: {e}"))?;
                    } else {
                        fs::remove_file(&direct_dest)
                            .map_err(|e| format!("failed to replace existing file: {e}"))?;
                    }
                    (name.clone(), direct_dest)
                }
                "rename" => unique_numbered_path_in_dir(&dest_dir, &name),
                _ => {
                    let (suggested_name, _) = unique_numbered_path_in_dir(&dest_dir, &name);
                    return Ok(TransferPcToWorkspaceResultDto {
                        status: "conflict".to_string(),
                        rel_path: None,
                        existing_name: Some(name),
                        suggested_name: Some(suggested_name),
                    });
                }
            }
        } else {
            (name.clone(), direct_dest)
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

        Ok(TransferPcToWorkspaceResultDto {
            status: "ok".to_string(),
            rel_path: Some(out_rel_path),
            existing_name: None,
            suggested_name: None,
        })
    })
    .await
    .map_err(|e| format!("PC-to-workspace transfer task failed: {e}"))?
}

#[tauri::command]
pub async fn transfer_pc_to_library(
    app: AppHandle,
    source_path: String,
    target_bucket: Option<String>,
    copy_mode: Option<bool>,
) -> Result<MovedToLibraryDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let src = normalize_input_dir_path(&source_path);
        if !src.exists() {
            return Err("Source item no longer exists on disk".into());
        }
        if is_drive_root(&src) {
            return Err("Cannot transfer a drive root into Library".into());
        }
        let name = src
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .ok_or_else(|| "Invalid filename".to_string())?;

        let resolved_bucket = match target_bucket.filter(|b| !b.trim().is_empty()) {
            Some(b) => b,
            None => {
                if src.is_dir() {
                    return Err(
                        "Pick a Library bucket (Documents/Pictures/Audio/Videos) for folders"
                            .into(),
                    );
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

        if copy_mode.unwrap_or(false) {
            copy_path_with_progress(&app, &src, &dest_full, "Copying")?;
        } else {
            move_path_with_progress(&app, &src, &dest_full)?;
        }

        Ok(MovedToLibraryDto {
            bucket: norm_bucket.to_string(),
            final_name,
            dest_path: normalize_win_path(&dest_full),
        })
    })
    .await
    .map_err(|e| format!("PC-to-library transfer task failed: {e}"))?
}
