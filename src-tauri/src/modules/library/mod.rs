use std::collections::HashMap;
use std::fs::{self, OpenOptions};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

use crate::core::db::{
    canonicalize_dir, get_active_root_dir, new_id, now_unix, require_active_root_dir,
    to_stored_relative_path, AppState,
};
use crate::core::fs_ops::{
    copy_path_with_progress, move_path_cross_device, move_path_with_progress,
};
use crate::core::watcher::start_watching_many_non_recursive;
use crate::modules::ashtray::{format_unix_local, AshtrayItemDto};
use crate::modules::explorer::{
    build_item_dto, classify_file, clean_virtual_path, format_modified, format_size,
    get_workspace_root, is_virtual_workspace, normalize_rel_path, safe_join_rel,
};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryItemDto {
    pub name: String,
    pub ext: String,
    pub category: String,
    pub path: String,
    pub rel_path: String,
    pub is_dir: bool,
    pub size_bytes: u64,
    pub size_label: String,
    pub modified: String,
    pub modified_unix: i64,
    pub bucket: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LibrarySnapshotDto {
    pub bucket: String,
    pub root_dir: String,
    pub current_dir: String,
    pub rel_dir: String,
    pub items: Vec<LibraryItemDto>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryCountsDto {
    pub documents: usize,
    pub pictures: usize,
    pub audio: usize,
    pub videos: usize,
    #[serde(flatten)]
    pub custom: HashMap<String, usize>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TransferLibraryResultDto {
    pub status: String,
    pub rel_path: Option<String>,
    pub existing_name: Option<String>,
    pub suggested_name: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryBatchRenameEntry {
    pub old_rel_path: String,
    pub new_name: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryBatchRenameResultDto {
    pub renamed_count: usize,
    pub errors: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MovedToLibraryDto {
    pub bucket: String,
    pub final_name: String,
    pub dest_path: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SortedItemDto {
    pub name: String,
    pub final_name: String,
    pub bucket: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SortWorkspaceResultDto {
    pub moved_count: usize,
    pub skipped_unsettled: usize,
    pub documents: usize,
    pub pictures: usize,
    pub audio: usize,
    pub videos: usize,
    pub items: Vec<SortedItemDto>,
}

pub fn bucket_dir_name(bucket: &str) -> Result<(String, String), String> {
    match bucket.trim().to_lowercase().as_str() {
        "documents" => Ok(("documents".into(), "Documents".into())),
        "pictures" => Ok(("pictures".into(), "Pictures".into())),
        "audio" => Ok(("audio".into(), "Audio".into())),
        "videos" => Ok(("videos".into(), "Videos".into())),
        _ => {
            let name = bucket.trim();
            if name.is_empty() || name == "." || name == ".." || name.chars().any(|c| matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|') || c.is_control()) {
                return Err("Invalid library folder name".into());
            }
            Ok((name.to_string(), name.to_string()))
        }
    }
}

pub fn classify_library_bucket(ext_lower: &str) -> Option<&'static str> {
    match ext_lower {
        "png" | "jpg" | "jpeg" | "webp" | "gif" | "bmp" | "svg" | "avif" | "ico" | "tif"
        | "tiff" | "heic" | "heif" | "psd" => Some("pictures"),
        "mp4" | "mkv" | "mov" | "webm" | "avi" | "m4v" | "wmv" | "flv" => Some("videos"),
        "wav" | "mp3" | "flac" | "ogg" | "opus" | "m4a" | "aac" | "wma" | "aiff" | "mid"
        | "midi" => Some("audio"),
        "pdf" | "doc" | "docx" | "xls" | "xlsx" | "ppt" | "pptx" | "odt" | "ods" | "odp"
        | "rtf" | "txt" | "md" | "markdown" | "csv" | "tsv" | "epub" => Some("documents"),
        _ => None,
    }
}

pub fn resolve_bucket_root(bucket: &str) -> Result<(String, PathBuf), String> {
    let (norm, dir_name) = bucket_dir_name(bucket)?;
    let root = require_active_root_dir()?;
    let dir = root.join("Library").join(&dir_name);
    fs::create_dir_all(&dir)
        .map_err(|e| format!("failed to prepare Library/{dir_name} folder: {e}"))?;
    Ok((norm, dir))
}

#[tauri::command]
pub fn list_library_folders() -> Result<Vec<String>, String> {
    let root = require_active_root_dir()?.join("Library");
    fs::create_dir_all(&root).map_err(|e| e.to_string())?;
    let mut folders = fs::read_dir(root).map_err(|e| e.to_string())?
        .filter_map(Result::ok).filter(|entry| entry.path().is_dir())
        .map(|entry| entry.file_name().to_string_lossy().to_string()).collect::<Vec<_>>();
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
        params![&ash_id, new_id(), workspace_id, &clean, &trash_path, deleted_at, &clean],
    )
    .map_err(|e| format!("failed to record removed Library folder in Ashtray: {e}"))?;
    Ok(())
}

fn is_ignored_entry(name: &str) -> bool {
    let lower = name.to_lowercase();
    lower.starts_with('.')
        || lower == "desktop.ini"
        || lower == "thumbs.db"
        || lower.ends_with(".crdownload")
        || lower.ends_with(".part")
        || lower.ends_with(".tmp")
        || lower.ends_with(".download")
}

fn is_file_settled(path: &Path) -> bool {
    let Ok(meta) = fs::metadata(path) else {
        return false;
    };
    if !meta.is_file() {
        return false;
    }
    if let Ok(modified) = meta.modified() {
        if let Ok(elapsed) = SystemTime::now().duration_since(modified) {
            if elapsed.as_millis() < 600 {
                return false;
            }
        }
    }
    // Check file is not exclusively locked for writing
    OpenOptions::new().read(true).write(true).open(path).is_ok()
}

pub fn unique_numbered_path_in_dir(dir: &Path, filename: &str) -> (String, PathBuf) {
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

fn sanitize_name(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed == "." || trimmed == ".." {
        return Err("Invalid name".into());
    }
    if trimmed.chars().any(|c| {
        matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|') || c.is_control()
    }) {
        return Err("Name contains invalid filename characters".into());
    }
    Ok(trimmed.to_string())
}

fn count_bucket_entries(dir: &Path) -> usize {
    let Ok(entries) = fs::read_dir(dir) else {
        return 0;
    };
    entries
        .filter_map(Result::ok)
        .filter(|e| !is_ignored_entry(&e.file_name().to_string_lossy()))
        .count()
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
    let clean_name = sanitize_name(&name)?;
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
    let clean_name = sanitize_name(&filename)?;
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
    let clean_name = sanitize_name(&new_name)?;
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
            let clean = match sanitize_name(&entry.new_name) {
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

        if src.is_dir() && (dest_norm == src_norm || dest_norm.starts_with(&format!("{src_norm}\\"))) {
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

        let direct_dest = dest_dir.join(&name);
        let strategy = conflict_strategy
            .as_deref()
            .unwrap_or("ask")
            .trim()
            .to_lowercase();

        let (final_name, dest_full) = if direct_dest.exists() {
            match strategy.as_str() {
                "replace" => {
                    if direct_dest == src {
                        return Ok(TransferLibraryResultDto {
                            status: "ok".to_string(),
                            rel_path: Some(normalize_rel_path(&dest_rel_dir, &name)),
                            existing_name: None,
                            suggested_name: None,
                        });
                    }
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
                    return Ok(TransferLibraryResultDto {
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
                    return Ok(TransferLibraryResultDto {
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
                    .ok_or_else(|| format!("File format '.{ext_lower}' does not match Documents, Pictures, Audio, or Videos"))?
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

// ---------------------------------------------------------------------------
// System Drive -> Library OS Intake (Documents is intentionally excluded!)
// ---------------------------------------------------------------------------

const OS_INTAKE_PREF_KEY: &str = "libraryOsIntake";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OsIntakeSourceDto {
    pub id: String,
    pub label: String,
    pub jp_label: String,
    pub path: String,
    pub exists: bool,
    pub mode: String, // "off" | "manual" | "auto"
    pub pending_count: usize,
    pub target_hint: String,
    pub inside_aterves_root: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OsIntakeSnapshotDto {
    pub sources: Vec<OsIntakeSourceDto>,
    pub total_pending_enabled: usize,
    pub auto_active_count: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OsIntakeSweepResultDto {
    pub moved_count: usize,
    pub skipped_unsettled: usize,
    pub documents: usize,
    pub pictures: usize,
    pub audio: usize,
    pub videos: usize,
    pub items: Vec<SortedItemDto>,
    pub errors: Vec<String>,
}

struct OsIntakeSourceSpec {
    id: &'static str,
    label: &'static str,
    jp_label: &'static str,
    target_hint: &'static str,
    allowed_buckets: &'static [&'static str],
}

/// Safe OS drop zones that may optionally flow into `<AtervesRoot>\Library`.
/// NOTE: `Documents` is intentionally NEVER listed here so Windows/app/game data stays safe.
const OS_INTAKE_SPECS: &[OsIntakeSourceSpec] = &[
    OsIntakeSourceSpec {
        id: "downloads",
        label: "Downloads",
        jp_label: "ダウンロード",
        target_hint: "Documents · Pictures · Audio · Videos (skips installers & archives)",
        allowed_buckets: &["documents", "pictures", "audio", "videos"],
    },
    OsIntakeSourceSpec {
        id: "screenshots",
        label: "Screenshots",
        jp_label: "スクリーンショット",
        target_hint: "Pictures · Videos",
        allowed_buckets: &["pictures", "videos"],
    },
    OsIntakeSourceSpec {
        id: "pictures",
        label: "Pictures",
        jp_label: "ピクチャ",
        target_hint: "Pictures (loose files only)",
        allowed_buckets: &["pictures"],
    },
    OsIntakeSourceSpec {
        id: "captures",
        label: "Captures",
        jp_label: "キャプチャ",
        target_hint: "Videos · Pictures",
        allowed_buckets: &["videos", "pictures"],
    },
    OsIntakeSourceSpec {
        id: "videos",
        label: "Videos",
        jp_label: "ビデオ",
        target_hint: "Videos (loose files only)",
        allowed_buckets: &["videos"],
    },
    OsIntakeSourceSpec {
        id: "music",
        label: "Music",
        jp_label: "ミュージック",
        target_hint: "Audio (loose files only)",
        allowed_buckets: &["audio"],
    },
    OsIntakeSourceSpec {
        id: "desktop",
        label: "Desktop",
        jp_label: "デスクトップ",
        target_hint: "Loose media & docs only (skips shortcuts, apps & folders)",
        allowed_buckets: &["documents", "pictures", "audio", "videos"],
    },
];

fn normalize_intake_mode(raw: &str) -> &'static str {
    match raw.trim().to_lowercase().as_str() {
        "auto" => "auto",
        "manual" => "manual",
        _ => "off",
    }
}

fn user_profile_dir() -> Option<PathBuf> {
    std::env::var("USERPROFILE").ok().map(PathBuf::from)
}

fn resolve_os_intake_path(app: &AppHandle, source_id: &str) -> Option<PathBuf> {
    let profile = user_profile_dir();
    match source_id {
        "downloads" => app
            .path()
            .download_dir()
            .ok()
            .or_else(|| profile.map(|p| p.join("Downloads"))),
        "screenshots" => {
            let pics = app
                .path()
                .picture_dir()
                .ok()
                .or_else(|| profile.map(|p| p.join("Pictures")))?;
            Some(pics.join("Screenshots"))
        }
        "pictures" => app
            .path()
            .picture_dir()
            .ok()
            .or_else(|| profile.map(|p| p.join("Pictures"))),
        "captures" => {
            let vids = app
                .path()
                .video_dir()
                .ok()
                .or_else(|| profile.map(|p| p.join("Videos")))?;
            Some(vids.join("Captures"))
        }
        "videos" => app
            .path()
            .video_dir()
            .ok()
            .or_else(|| profile.map(|p| p.join("Videos"))),
        "music" => app
            .path()
            .audio_dir()
            .ok()
            .or_else(|| profile.map(|p| p.join("Music"))),
        "desktop" => app
            .path()
            .desktop_dir()
            .ok()
            .or_else(|| profile.map(|p| p.join("Desktop"))),
        _ => None,
    }
}

fn is_path_inside_aterves_root(dir: &Path) -> bool {
    let Some(root) = get_active_root_dir() else {
        return false;
    };
    let root_lower = canonicalize_dir(&root)
        .to_string_lossy()
        .trim_end_matches(['\\', '/'])
        .to_lowercase();
    let cand_lower = canonicalize_dir(dir)
        .to_string_lossy()
        .trim_end_matches(['\\', '/'])
        .to_lowercase();
    cand_lower == root_lower || cand_lower.starts_with(&format!("{root_lower}\\"))
}

fn is_ignored_os_intake_file(name: &str) -> bool {
    if is_ignored_entry(name) {
        return true;
    }
    let lower = name.to_lowercase();
    lower.ends_with(".lnk")
        || lower.ends_with(".url")
        || lower.ends_with(".exe")
        || lower.ends_with(".msi")
        || lower.ends_with(".bat")
        || lower.ends_with(".cmd")
        || lower.ends_with(".ps1")
        || lower.ends_with(".appref-ms")
        || lower.ends_with(".opdownload")
        || lower.ends_with(".ini")
        || lower.starts_with("~$")
}

fn load_os_intake_modes(conn: &Connection) -> HashMap<String, String> {
    let raw: Option<String> = conn
        .query_row(
            "SELECT value FROM preferences WHERE key = ?1",
            params![OS_INTAKE_PREF_KEY],
            |row| row.get(0),
        )
        .optional()
        .ok()
        .flatten();

    let mut map: HashMap<String, String> = raw
        .and_then(|s| serde_json::from_str::<HashMap<String, String>>(&s).ok())
        .unwrap_or_default();

    // Ensure only valid spec keys & normalized values exist
    let mut clean = HashMap::new();
    for spec in OS_INTAKE_SPECS {
        let mode = map
            .remove(spec.id)
            .map(|m| normalize_intake_mode(&m).to_string())
            .unwrap_or_else(|| "off".to_string());
        clean.insert(spec.id.to_string(), mode);
    }
    clean
}

fn save_os_intake_modes(conn: &Connection, modes: &HashMap<String, String>) -> Result<(), String> {
    let json = serde_json::to_string(modes).map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO preferences(key, value) VALUES(?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![OS_INTAKE_PREF_KEY, json],
    )
    .map_err(|e| format!("failed to save OS intake preferences: {e}"))?;
    Ok(())
}

fn classify_intake_file(spec: &OsIntakeSourceSpec, path: &Path) -> Option<&'static str> {
    let meta = fs::symlink_metadata(path).ok()?;
    if meta.file_type().is_symlink() || !meta.is_file() {
        return None;
    }
    let name = path.file_name()?.to_string_lossy();
    if is_ignored_os_intake_file(&name) {
        return None;
    }
    let ext_lower = path
        .extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .unwrap_or_default();
    let bucket = classify_library_bucket(&ext_lower)?;
    if spec.allowed_buckets.contains(&bucket) {
        Some(bucket)
    } else {
        None
    }
}

fn count_pending_intake_files(spec: &OsIntakeSourceSpec, dir: &Path) -> usize {
    if !dir.is_dir() || is_path_inside_aterves_root(dir) {
        return 0;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return 0;
    };
    entries
        .filter_map(Result::ok)
        .filter(|e| classify_intake_file(spec, &e.path()).is_some())
        .count()
}

fn build_os_intake_snapshot(
    app: &AppHandle,
    modes: &HashMap<String, String>,
) -> OsIntakeSnapshotDto {
    let mut sources = Vec::with_capacity(OS_INTAKE_SPECS.len());
    let mut total_pending_enabled = 0usize;
    let mut auto_active_count = 0usize;

    for spec in OS_INTAKE_SPECS {
        let resolved = resolve_os_intake_path(app, spec.id);
        let exists = resolved.as_ref().map(|p| p.is_dir()).unwrap_or(false);
        let inside_aterves_root = resolved
            .as_ref()
            .map(|p| is_path_inside_aterves_root(p))
            .unwrap_or(false);
        let mode = modes
            .get(spec.id)
            .map(|s| normalize_intake_mode(s).to_string())
            .unwrap_or_else(|| "off".to_string());
        let pending_count = match (&resolved, exists, inside_aterves_root) {
            (Some(dir), true, false) => count_pending_intake_files(spec, dir),
            _ => 0,
        };
        if mode != "off" {
            total_pending_enabled += pending_count;
        }
        if mode == "auto" && exists && !inside_aterves_root {
            auto_active_count += 1;
        }

        sources.push(OsIntakeSourceDto {
            id: spec.id.to_string(),
            label: spec.label.to_string(),
            jp_label: spec.jp_label.to_string(),
            path: resolved
                .map(|p| p.to_string_lossy().to_string())
                .unwrap_or_default(),
            exists,
            mode,
            pending_count,
            target_hint: spec.target_hint.to_string(),
            inside_aterves_root,
        });
    }

    OsIntakeSnapshotDto {
        sources,
        total_pending_enabled,
        auto_active_count,
    }
}

fn sync_intake_watcher_inner(
    app: &AppHandle,
    state: &AppState,
    modes: &HashMap<String, String>,
) -> Result<(), String> {
    if get_active_root_dir().is_none() {
        if let Ok(mut guard) = state.intake_watcher.lock() {
            *guard = None;
        }
        return Ok(());
    }

    let mut dirs_to_watch = Vec::new();
    for spec in OS_INTAKE_SPECS {
        if modes.get(spec.id).map(|m| m.as_str()) == Some("auto") {
            if let Some(dir) = resolve_os_intake_path(app, spec.id) {
                if dir.is_dir() && !is_path_inside_aterves_root(&dir) {
                    dirs_to_watch.push(dir);
                }
            }
        }
    }

    let handle = start_watching_many_non_recursive(
        app.clone(),
        &dirs_to_watch,
        "aterves://os-intake-changed",
    )?;
    let mut guard = state.intake_watcher.lock().map_err(|e| e.to_string())?;
    *guard = handle;
    Ok(())
}

#[tauri::command]
pub async fn get_os_intake_status(app: AppHandle) -> Result<OsIntakeSnapshotDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let modes = {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            load_os_intake_modes(&conn)
        };
        Ok(build_os_intake_snapshot(&app, &modes))
    })
    .await
    .map_err(|e| format!("OS intake status task failed: {e}"))?
}

#[tauri::command]
pub async fn set_os_intake_mode(
    app: AppHandle,
    source_id: String,
    mode: String,
) -> Result<OsIntakeSnapshotDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let clean_id = source_id.trim().to_lowercase();
        if !OS_INTAKE_SPECS.iter().any(|s| s.id == clean_id) {
            return Err(format!("Unsupported OS intake source: {source_id}"));
        }
        let clean_mode = normalize_intake_mode(&mode).to_string();

        let modes = {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            let mut modes = load_os_intake_modes(&conn);
            modes.insert(clean_id, clean_mode);
            save_os_intake_modes(&conn, &modes)?;
            modes
        };

        let _ = sync_intake_watcher_inner(&app, &state, &modes);
        Ok(build_os_intake_snapshot(&app, &modes))
    })
    .await
    .map_err(|e| format!("OS intake mode task failed: {e}"))?
}

#[tauri::command]
pub async fn sync_os_intake_watcher(app: AppHandle) -> Result<OsIntakeSnapshotDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let modes = {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            load_os_intake_modes(&conn)
        };
        let _ = sync_intake_watcher_inner(&app, &state, &modes);
        Ok(build_os_intake_snapshot(&app, &modes))
    })
    .await
    .map_err(|e| format!("OS intake sync task failed: {e}"))?
}

#[tauri::command]
pub async fn run_os_intake_sweep(
    app: AppHandle,
    source_id: Option<String>,
    only_settled: Option<bool>,
) -> Result<OsIntakeSweepResultDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let _ = require_active_root_dir()?;
        let require_settled = only_settled.unwrap_or(false);

        let modes = {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            load_os_intake_modes(&conn)
        };

        let target_specs: Vec<&OsIntakeSourceSpec> = if let Some(ref sid) = source_id {
            let clean = sid.trim().to_lowercase();
            let Some(spec) = OS_INTAKE_SPECS.iter().find(|s| s.id == clean) else {
                return Err(format!("Unsupported OS intake source: {sid}"));
            };
            vec![spec]
        } else {
            OS_INTAKE_SPECS
                .iter()
                .filter(|spec| {
                    let m = modes.get(spec.id).map(|s| s.as_str()).unwrap_or("off");
                    if require_settled {
                        m == "auto"
                    } else {
                        m == "auto" || m == "manual"
                    }
                })
                .collect()
        };

        let mut result = OsIntakeSweepResultDto {
            moved_count: 0,
            skipped_unsettled: 0,
            documents: 0,
            pictures: 0,
            audio: 0,
            videos: 0,
            items: Vec::new(),
            errors: Vec::new(),
        };

        for spec in target_specs {
            let Some(dir) = resolve_os_intake_path(&app, spec.id) else {
                continue;
            };
            if !dir.is_dir() || is_path_inside_aterves_root(&dir) {
                continue;
            }
            let Ok(entries) = fs::read_dir(&dir) else {
                continue;
            };

            for entry in entries.filter_map(Result::ok) {
                let path = entry.path();
                let Some(bucket) = classify_intake_file(spec, &path) else {
                    continue;
                };

                if require_settled && !is_file_settled(&path) {
                    result.skipped_unsettled += 1;
                    continue;
                }

                let name = entry.file_name().to_string_lossy().to_string();
                let Ok((_, bucket_root)) = resolve_bucket_root(bucket) else {
                    continue;
                };
                let (final_name, dest_full) = unique_numbered_path_in_dir(&bucket_root, &name);

                match move_path_cross_device(&path, &dest_full) {
                    Ok(()) => {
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
                    }
                    Err(err) => {
                        if require_settled {
                            result.skipped_unsettled += 1;
                        } else {
                            result.errors.push(format!("{name}: {err}"));
                        }
                    }
                }
            }
        }

        Ok(result)
    })
    .await
    .map_err(|e| format!("OS intake sweep task failed: {e}"))?
}
