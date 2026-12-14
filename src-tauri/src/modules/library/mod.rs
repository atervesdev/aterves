use std::fs::{self, OpenOptions};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::params;
use serde::Serialize;
use tauri::State;

use crate::core::db::{
    new_id, now_unix, require_active_root_dir, to_stored_relative_path, AppState,
};
use crate::core::fs_ops::{copy_path_recursive, move_path_cross_device};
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
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TransferLibraryResultDto {
    pub status: String,
    pub rel_path: Option<String>,
    pub existing_name: Option<String>,
    pub suggested_name: Option<String>,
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

pub fn bucket_dir_name(bucket: &str) -> Result<(&'static str, &'static str), String> {
    match bucket.trim().to_lowercase().as_str() {
        "documents" => Ok(("documents", "Documents")),
        "pictures" => Ok(("pictures", "Pictures")),
        "audio" => Ok(("audio", "Audio")),
        "videos" => Ok(("videos", "Videos")),
        other => Err(format!("Unknown library bucket: {other}")),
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

fn resolve_bucket_root(bucket: &str) -> Result<(&'static str, PathBuf), String> {
    let (norm, dir_name) = bucket_dir_name(bucket)?;
    let root = require_active_root_dir()?;
    let dir = root.join("Library").join(dir_name);
    fs::create_dir_all(&dir)
        .map_err(|e| format!("failed to prepare Library/{dir_name} folder: {e}"))?;
    Ok((norm, dir))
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
pub fn list_library_counts() -> Result<LibraryCountsDto, String> {
    let Ok(root) = require_active_root_dir() else {
        return Ok(LibraryCountsDto {
            documents: 0,
            pictures: 0,
            audio: 0,
            videos: 0,
        });
    };
    let lib = root.join("Library");
    Ok(LibraryCountsDto {
        documents: count_bucket_entries(&lib.join("Documents")),
        pictures: count_bucket_entries(&lib.join("Pictures")),
        audio: count_bucket_entries(&lib.join("Audio")),
        videos: count_bucket_entries(&lib.join("Videos")),
    })
}

#[tauri::command]
pub fn list_library_bucket(
    bucket: String,
    rel_dir: Option<String>,
) -> Result<LibrarySnapshotDto, String> {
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
pub fn transfer_library_to_workspace(
    state: State<'_, AppState>,
    bucket: String,
    rel_path: String,
    workspace_id: String,
    target_rel_dir: String,
    copy_mode: bool,
    conflict_strategy: Option<String>,
) -> Result<TransferLibraryResultDto, String> {
    let (_, bucket_root) = resolve_bucket_root(&bucket)?;
    let src = safe_join_rel(&bucket_root, &rel_path)?;
    if !src.exists() {
        return Err("Library item no longer exists on disk".into());
    }
    let name = src
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .ok_or_else(|| "Invalid item filename".to_string())?;

    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let ws_root = get_workspace_root(&conn, &workspace_id)?;
    let is_virtual = is_virtual_workspace(&conn, &workspace_id);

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
        copy_path_recursive(&src, &dest_full)?;
    } else {
        move_path_cross_device(&src, &dest_full)?;
    }

    let out_rel_path = if is_virtual {
        let target_vdir = clean_virtual_path(&target_rel_dir);
        if !dest_full.is_dir() {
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
}

#[tauri::command]
pub fn move_workspace_item_to_library(
    state: State<'_, AppState>,
    workspace_id: String,
    rel_path: String,
    target_bucket: Option<String>,
    copy_mode: Option<bool>,
) -> Result<MovedToLibraryDto, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let ws_root = get_workspace_root(&conn, &workspace_id)?;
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

    if is_copy {
        copy_path_recursive(&src, &dest_full)?;
    } else {
        move_path_cross_device(&src, &dest_full)?;
        let _ = conn.execute(
            "DELETE FROM files WHERE workspace_id = ?1 AND (rel_path = ?2 OR rel_path LIKE ?3)",
            params![
                &workspace_id,
                &rel_path,
                format!("{}/%", rel_path.trim_end_matches('/'))
            ],
        );
    }

    Ok(MovedToLibraryDto {
        bucket: norm_bucket.to_string(),
        final_name,
        dest_path: dest_full.to_string_lossy().to_string(),
    })
}

#[tauri::command]
pub fn flick_library_to_ashtray(
    state: State<'_, AppState>,
    bucket: String,
    rel_path: String,
    active_workspace_id: Option<String>,
) -> Result<AshtrayItemDto, String> {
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
    })
}

#[tauri::command]
pub fn sort_workspace_to_library(
    state: State<'_, AppState>,
    workspace_id: String,
    only_settled: Option<bool>,
) -> Result<SortWorkspaceResultDto, String> {
    let require_settled = only_settled.unwrap_or(false);
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let ws_root = get_workspace_root(&conn, &workspace_id)?;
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
            let _ = conn.execute(
                "DELETE FROM files WHERE workspace_id = ?1 AND rel_path = ?2",
                params![&workspace_id, &name],
            );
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

    Ok(result)
}
