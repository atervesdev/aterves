use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use rusqlite::params;
use serde::Serialize;
use tauri::{AppHandle, Manager};

use crate::core::db::{new_id, now_unix, to_stored_relative_path, AppState};
use crate::core::fs_ops::{
    copy_path_with_progress, move_path_cross_device, move_path_with_progress,
};
use crate::modules::ashtray::AshtrayItemDto;
use crate::modules::explorer::{
    build_item_dto, classify_file, clean_virtual_path, format_modified, format_size,
    get_workspace_root, is_virtual_workspace, normalize_rel_path, safe_join_rel,
};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadItemDto {
    pub name: String,
    pub ext: String,
    pub category: String,
    pub path: String,
    pub is_dir: bool,
    pub size_bytes: u64,
    pub size_label: String,
    pub modified: String,
    pub modified_unix: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadsSnapshotDto {
    pub downloads_dir: String,
    pub items: Vec<DownloadItemDto>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TransferDownloadResultDto {
    pub status: String,
    pub rel_path: Option<String>,
    pub existing_name: Option<String>,
    pub suggested_name: Option<String>,
}

fn unique_numbered_path_in_dir(dir: &Path, filename: &str) -> (String, PathBuf) {
    let candidate = dir.join(filename);
    if !candidate.exists() {
        return (filename.to_string(), candidate);
    }

    let p = Path::new(filename);
    let stem = p
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| filename.to_string());
    let ext = p.extension().map(|e| e.to_string_lossy().to_string());

    for n in 2..=999 {
        let next_name = match &ext {
            Some(e) => format!("{stem} ({n}).{e}"),
            None => format!("{stem} ({n})"),
        };
        let next_path = dir.join(&next_name);
        if !next_path.exists() {
            return (next_name, next_path);
        }
    }

    let fallback = format!("{stem}_{}", now_unix());
    let path = dir.join(&fallback);
    (fallback, path)
}

fn resolve_downloads_dir(app: &AppHandle) -> Result<PathBuf, String> {
    if let Ok(dir) = app.path().download_dir() {
        if dir.is_dir() {
            return Ok(dir);
        }
    }
    if let Ok(profile) = std::env::var("USERPROFILE") {
        let candidate = PathBuf::from(profile).join("Downloads");
        if candidate.is_dir() {
            return Ok(candidate);
        }
    }
    Err("Could not locate OS Downloads folder".into())
}

fn is_ignored_download_entry(name: &str) -> bool {
    let lower = name.to_lowercase();
    lower.starts_with('.')
        || lower == "desktop.ini"
        || lower == "thumbs.db"
        || lower.ends_with(".crdownload")
        || lower.ends_with(".part")
        || lower.ends_with(".tmp")
}

#[tauri::command]
pub async fn list_downloads(app: AppHandle) -> Result<DownloadsSnapshotDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let dir = resolve_downloads_dir(&app)?;
        let downloads_dir = dir.to_string_lossy().to_string();

        let mut items: Vec<DownloadItemDto> = Vec::new();
        let entries =
            fs::read_dir(&dir).map_err(|e| format!("failed to read Downloads folder: {e}"))?;

        for entry in entries.filter_map(Result::ok) {
            let name = entry.file_name().to_string_lossy().to_string();
            if is_ignored_download_entry(&name) {
                continue;
            }
            let path = entry.path();
            let Ok(meta) = fs::metadata(&path) else {
                continue;
            };
            let is_dir = meta.is_dir();
            let ext_lower = if is_dir {
                "dir".to_string()
            } else {
                path.extension()
                    .map(|e| e.to_string_lossy().to_lowercase())
                    .unwrap_or_else(|| "file".to_string())
            };
            let category = classify_file(&ext_lower, is_dir).to_string();
            let size_bytes = if is_dir { 0 } else { meta.len() };
            let modified_unix = meta
                .modified()
                .ok()
                .and_then(|st| st.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_secs() as i64)
                .unwrap_or(0);

            items.push(DownloadItemDto {
                name,
                ext: ext_lower.to_uppercase(),
                category,
                path: path.to_string_lossy().to_string(),
                is_dir,
                size_bytes,
                size_label: format_size(size_bytes, is_dir),
                modified: format_modified(&meta),
                modified_unix,
            });
        }

        items.sort_by(|a, b| {
            b.modified_unix
                .cmp(&a.modified_unix)
                .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
        });

        Ok(DownloadsSnapshotDto {
            downloads_dir,
            items,
        })
    })
    .await
    .map_err(|e| format!("downloads list task failed: {e}"))?
}

#[tauri::command]
pub async fn transfer_download_to_workspace(
    app: AppHandle,
    source_path: String,
    workspace_id: String,
    target_rel_dir: String,
    copy_mode: bool,
    conflict_strategy: Option<String>,
) -> Result<TransferDownloadResultDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let src = PathBuf::from(&source_path);
        if !src.exists() {
            return Err("Download item no longer exists on disk".into());
        }
        let name = src
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .ok_or_else(|| "Invalid download filename".to_string())?;

        // Read workspace root briefly under lock, then drop lock before any disk transfer
        let (root, is_virtual) = {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            (
                get_workspace_root(&conn, &workspace_id)?,
                is_virtual_workspace(&conn, &workspace_id),
            )
        };

        let dest_dir = if is_virtual {
            root.clone()
        } else {
            safe_join_rel(&root, &target_rel_dir)?
        };
        if !dest_dir.is_dir() {
            return Err("Target workspace directory does not exist".into());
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
                    return Ok(TransferDownloadResultDto {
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

        let rel_path = if is_virtual {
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

        Ok(TransferDownloadResultDto {
            status: "ok".to_string(),
            rel_path: Some(rel_path),
            existing_name: None,
            suggested_name: None,
        })
    })
    .await
    .map_err(|e| format!("download transfer task failed: {e}"))?
}

#[tauri::command]
pub async fn flick_download_to_ashtray(
    app: AppHandle,
    source_path: String,
    active_workspace_id: Option<String>,
) -> Result<AshtrayItemDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let src = Path::new(&source_path);
        if !src.exists() {
            return Err("Download item no longer exists on disk".into());
        }

        let meta = fs::metadata(src).map_err(|e| format!("metadata error: {e}"))?;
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

        move_path_cross_device(src, &trash_target)?;

        let deleted_ts = now_unix();
        let trash_path_str = to_stored_relative_path(&trash_target);
        let ws_id = active_workspace_id.unwrap_or_default();

        let conn = state.db.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO ashtray(
                id, file_id, workspace_id, original_rel_path, name, ext, category,
                size_bytes, size_label, trash_path, tags_json, note, media_json, deleted_at,
                source_kind
             ) VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, '[]', '', NULL, ?11, 'downloads')",
            params![
                &ash_id,
                &file_id,
                &ws_id,
                &name,
                &name,
                ext_lower.to_uppercase(),
                &category,
                size_bytes as i64,
                &size_label,
                &trash_path_str,
                deleted_ts,
            ],
        )
        .map_err(|e| format!("failed to record ashtray item: {e}"))?;

        Ok(AshtrayItemDto {
            id: ash_id,
            file_id,
            workspace_id: ws_id,
            original_rel_path: name.clone(),
            name,
            ext: ext_lower.to_uppercase(),
            category,
            size_bytes,
            size_label,
            tags: Vec::new(),
            note: String::new(),
            deleted_at: "just now".to_string(),
            source_kind: "downloads".to_string(),
            moodboard_id: None,
            moodboard_name: None,
            library_bucket: None,
            payload_json: None,
            trash_path: None,
        })
    })
    .await
    .map_err(|e| format!("download ashtray task failed: {e}"))?
}
