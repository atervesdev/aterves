use std::collections::HashMap;
use std::fs::{self, OpenOptions};
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use rusqlite::params;
use tauri::{AppHandle, Manager};

use crate::core::db::{
    new_id, now_unix, require_active_root_dir, to_stored_relative_path, AppState,
};
use crate::core::fs_ops::{move_path_cross_device, sanitize_filename};
use crate::modules::explorer::{
    classify_file, format_modified, format_size, normalize_rel_path, safe_join_rel,
};

use super::dto::{
    LibraryBatchRenameEntry, LibraryBatchRenameResultDto, LibraryCountsDto, LibraryItemDto,
    LibrarySnapshotDto,
};
use super::helpers::{
    bucket_dir_name, count_bucket_entries, is_ignored_entry, resolve_bucket_root,
};

#[tauri::command]
pub fn list_library_folders() -> Result<Vec<String>, String> {
    let root = require_active_root_dir()?.join("Library");
    fs::create_dir_all(&root).map_err(|e| e.to_string())?;
    let mut folders = fs::read_dir(root)
        .map_err(|e| e.to_string())?
        .filter_map(Result::ok)
        .filter(|entry| entry.path().is_dir())
        .map(|entry| entry.file_name().to_string_lossy().to_string())
        .collect::<Vec<_>>();
    folders.sort_by_key(|name| name.to_lowercase());
    Ok(folders)
}

#[tauri::command]
pub fn create_library_root_folder(name: String) -> Result<String, String> {
    let (_, clean) = bucket_dir_name(&name)?;
    let lib_root = require_active_root_dir()?.join("Library");
    if lib_root.exists() {
        let entries =
            fs::read_dir(&lib_root).map_err(|e| format!("failed to read Library: {e}"))?;
        for entry in entries.flatten() {
            let existing = entry.file_name().to_string_lossy().to_string();
            if existing.eq_ignore_ascii_case(&clean) {
                return Err(format!(
                    "A Library folder named \"{existing}\" already exists."
                ));
            }
        }
    }
    let path = lib_root.join(&clean);
    fs::create_dir_all(&path).map_err(|e| format!("failed to create Library/{clean}: {e}"))?;
    Ok(clean)
}

#[tauri::command]
pub async fn remove_custom_library_folder(
    app: AppHandle,
    name: String,
    active_workspace_id: Option<String>,
) -> Result<(), String> {
    let (_, clean) = bucket_dir_name(&name)?;
    if ["documents", "pictures", "audio", "videos"]
        .iter()
        .any(|core| core.eq_ignore_ascii_case(&clean))
    {
        return Err("Core Library folders cannot be removed".into());
    }

    let root = require_active_root_dir()?.join("Library");
    let canonical_root = root
        .canonicalize()
        .map_err(|e| format!("failed to locate Library root: {e}"))?;
    let target = root.join(&clean);
    let metadata = fs::symlink_metadata(&target)
        .map_err(|e| format!("failed to locate custom Library folder: {e}"))?;
    if !metadata.is_dir() || metadata.file_type().is_symlink() {
        return Err("Target is not a custom Library folder".into());
    }
    let canonical_target = target
        .canonicalize()
        .map_err(|e| format!("failed to resolve custom Library folder: {e}"))?;
    if canonical_target.parent() != Some(canonical_root.as_path()) {
        return Err("Custom Library folder must be directly inside Library".into());
    }
    let ash_id = new_id();
    let state = app.state::<AppState>();
    let trash_dir = state.current_app_data_dir().join("ashtray").join(&ash_id);
    let trash_target = trash_dir.join(&clean);
    move_path_cross_device(&canonical_target, &trash_target)?;
    let trash_path = to_stored_relative_path(&trash_target);
    let deleted_at = now_unix();
    let workspace_id = active_workspace_id.unwrap_or_default();
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO ashtray(
            id, file_id, workspace_id, original_rel_path, name, ext, category,
            size_bytes, size_label, trash_path, tags_json, note, media_json, deleted_at,
            source_kind, library_bucket
         ) VALUES(?1, ?2, ?3, '', ?4, 'library', 'folder', 0, '—', ?5, '[]', '', NULL, ?6, 'library_root', ?7)",
        params![
            &ash_id,
            new_id(),
            workspace_id,
            &clean,
            &trash_path,
            deleted_at,
            &clean
        ],
    )
    .map_err(|e| format!("failed to record removed Library folder in Ashtray: {e}"))?;
    Ok(())
}

#[tauri::command]
pub async fn list_library_counts() -> Result<LibraryCountsDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let Ok(root) = require_active_root_dir() else {
            return Ok(LibraryCountsDto {
                documents: 0,
                pictures: 0,
                audio: 0,
                videos: 0,
                custom: HashMap::new(),
            });
        };
        let lib = root.join("Library");
        let mut custom = HashMap::new();
        if let Ok(entries) = fs::read_dir(&lib) {
            for entry in entries.filter_map(Result::ok) {
                let path = entry.path();
                if !path.is_dir() {
                    continue;
                }
                let name = entry.file_name().to_string_lossy().to_string();
                if ["documents", "pictures", "audio", "videos"]
                    .iter()
                    .any(|built_in| name.eq_ignore_ascii_case(built_in))
                {
                    continue;
                }
                custom.insert(name, count_bucket_entries(&path));
            }
        }
        Ok(LibraryCountsDto {
            documents: count_bucket_entries(&lib.join("Documents")),
            pictures: count_bucket_entries(&lib.join("Pictures")),
            audio: count_bucket_entries(&lib.join("Audio")),
            videos: count_bucket_entries(&lib.join("Videos")),
            custom,
        })
    })
    .await
    .map_err(|e| format!("library counts task failed: {e}"))?
}

#[tauri::command]
pub async fn list_library_bucket(
    bucket: String,
    rel_dir: Option<String>,
) -> Result<LibrarySnapshotDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let (norm_bucket, bucket_root) = resolve_bucket_root(&bucket)?;
        let clean_rel = rel_dir
            .unwrap_or_default()
            .trim()
            .replace('\\', "/")
            .trim_matches('/')
            .to_string();
        let current_dir = safe_join_rel(&bucket_root, &clean_rel)?;
        if !current_dir.is_dir() {
            return Err("Library subfolder does not exist".into());
        }

        let mut items: Vec<LibraryItemDto> = Vec::new();
        let entries = fs::read_dir(&current_dir)
            .map_err(|e| format!("failed to read Library/{norm_bucket}: {e}"))?;

        for entry in entries.filter_map(Result::ok) {
            let name = entry.file_name().to_string_lossy().to_string();
            if is_ignored_entry(&name) {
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
            let rel_path = normalize_rel_path(&clean_rel, &name);

            items.push(LibraryItemDto {
                name,
                ext: ext_lower.to_uppercase(),
                category,
                path: path.to_string_lossy().to_string(),
                rel_path,
                is_dir,
                size_bytes,
                size_label: format_size(size_bytes, is_dir),
                modified: format_modified(&meta),
                modified_unix,
                bucket: norm_bucket.to_string(),
            });
        }

        items.sort_by(|a, b| {
            b.is_dir
                .cmp(&a.is_dir)
                .then_with(|| b.modified_unix.cmp(&a.modified_unix))
                .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
        });

        Ok(LibrarySnapshotDto {
            bucket: norm_bucket.to_string(),
            root_dir: bucket_root.to_string_lossy().to_string(),
            current_dir: current_dir.to_string_lossy().to_string(),
            rel_dir: clean_rel,
            items,
        })
    })
    .await
    .map_err(|e| format!("library bucket task failed: {e}"))?
}

#[tauri::command]
pub fn create_library_folder(
    bucket: String,
    rel_dir: String,
    name: String,
) -> Result<String, String> {
    let (_, bucket_root) = resolve_bucket_root(&bucket)?;
    let clean_name = sanitize_filename(&name)?;
    let parent = safe_join_rel(&bucket_root, &rel_dir)?;
    let target = parent.join(&clean_name);
    if target.exists() {
        return Err("A folder or file with that name already exists".into());
    }
    fs::create_dir_all(&target).map_err(|e| format!("failed to create folder: {e}"))?;
    Ok(normalize_rel_path(&rel_dir, &clean_name))
}

#[tauri::command]
pub fn create_library_file(
    bucket: String,
    rel_dir: String,
    filename: String,
) -> Result<String, String> {
    let (_, bucket_root) = resolve_bucket_root(&bucket)?;
    let clean_name = sanitize_filename(&filename)?;
    let parent = safe_join_rel(&bucket_root, &rel_dir)?;
    let target = parent.join(&clean_name);
    if target.exists() {
        return Err("A folder or file with that name already exists".into());
    }
    OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&target)
        .map_err(|e| format!("failed to create file: {e}"))?;
    Ok(normalize_rel_path(&rel_dir, &clean_name))
}

#[tauri::command]
pub fn rename_library_item(
    bucket: String,
    rel_path: String,
    new_name: String,
) -> Result<String, String> {
    let (_, bucket_root) = resolve_bucket_root(&bucket)?;
    let clean_name = sanitize_filename(&new_name)?;
    let src = safe_join_rel(&bucket_root, &rel_path)?;
    if !src.exists() {
        return Err("Item does not exist".into());
    }
    let parent = src
        .parent()
        .ok_or_else(|| "Invalid item path".to_string())?;
    let dst = parent.join(&clean_name);
    if dst.exists() && dst != src {
        return Err("An item with that name already exists".into());
    }
    fs::rename(&src, &dst).map_err(|e| format!("failed to rename item: {e}"))?;
    let parent_rel = Path::new(&rel_path)
        .parent()
        .map(|p| p.to_string_lossy().replace('\\', "/"))
        .unwrap_or_default();
    Ok(normalize_rel_path(&parent_rel, &clean_name))
}

#[tauri::command]
pub async fn batch_rename_library_items(
    bucket: String,
    entries: Vec<LibraryBatchRenameEntry>,
) -> Result<LibraryBatchRenameResultDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let (_, bucket_root) = resolve_bucket_root(&bucket)?;
        let mut errors = Vec::new();
        let mut staged: Vec<(PathBuf, PathBuf, PathBuf, String)> = Vec::new();
        let ts = now_unix();

        for (idx, entry) in entries.into_iter().enumerate() {
            let clean = match sanitize_filename(&entry.new_name) {
                Ok(n) => n,
                Err(e) => {
                    errors.push(format!("{}: {e}", entry.old_rel_path));
                    continue;
                }
            };
            let src = match safe_join_rel(&bucket_root, &entry.old_rel_path) {
                Ok(p) => p,
                Err(e) => {
                    errors.push(format!("{}: {e}", entry.old_rel_path));
                    continue;
                }
            };
            if !src.exists() {
                errors.push(format!("Missing: {}", entry.old_rel_path));
                continue;
            }
            let Some(parent) = src.parent() else {
                errors.push(format!("Invalid path: {}", entry.old_rel_path));
                continue;
            };
            let final_dst = parent.join(&clean);
            if final_dst == src {
                continue;
            }
            let temp_dst = parent.join(format!(".aterves_tmp_rename_{ts}_{idx}_{clean}"));
            if let Err(e) = fs::rename(&src, &temp_dst) {
                errors.push(format!("{}: {e}", entry.old_rel_path));
                continue;
            }
            staged.push((src, temp_dst, final_dst, clean));
        }

        let mut renamed_count = 0usize;
        for (orig_src, temp_dst, final_dst, clean) in staged {
            if final_dst.exists() {
                let _ = fs::rename(&temp_dst, &orig_src);
                errors.push(format!("Target already exists: {clean}"));
                continue;
            }
            match fs::rename(&temp_dst, &final_dst) {
                Ok(()) => renamed_count += 1,
                Err(e) => {
                    let _ = fs::rename(&temp_dst, &orig_src);
                    errors.push(format!("{clean}: {e}"));
                }
            }
        }

        Ok(LibraryBatchRenameResultDto {
            renamed_count,
            errors,
        })
    })
    .await
    .map_err(|e| format!("library batch rename task failed: {e}"))?
}
