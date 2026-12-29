use std::fs;
use std::path::{Path, PathBuf};

use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;

use crate::core::db::{canonicalize_dir, normalize_win_path};
use crate::core::plugin_host::{
    plugin_managed_dir, require_plugin_permission, resolve_safe_relative,
};

use super::workspace_fs::{PluginDirEntryDto, PluginPathStatDto};

fn ensure_within_dir(root: &Path, rel: &str, must_exist: bool) -> Result<PathBuf, String> {
    let canonical_root = canonicalize_dir(root);
    let candidate = if rel.trim().is_empty() {
        canonical_root.clone()
    } else {
        resolve_safe_relative(&canonical_root, rel)?
    };

    if candidate.exists() {
        let canonical_target = PathBuf::from(normalize_win_path(
            &candidate
                .canonicalize()
                .map_err(|e| format!("Failed to resolve path: {e}"))?,
        ));
        if !canonical_target.starts_with(&canonical_root) {
            return Err("Resolved path escapes plugin managed directory".to_string());
        }
        return Ok(canonical_target);
    }

    if must_exist {
        return Err(format!("Path does not exist: {rel}"));
    }

    let mut ancestor = candidate.parent();
    while let Some(dir) = ancestor {
        if dir.exists() {
            let canonical_dir = canonicalize_dir(dir);
            if !canonical_dir.starts_with(&canonical_root) {
                return Err("Resolved parent directory escapes plugin managed directory".to_string());
            }
            break;
        }
        ancestor = dir.parent();
    }
    Ok(candidate)
}

#[tauri::command]
pub fn plugin_dir_get_root(plugin_id: String) -> Result<String, String> {
    require_plugin_permission(&plugin_id, "fs:plugin-dir")?;
    let dir = plugin_managed_dir(&plugin_id)?;
    fs::create_dir_all(&dir)
        .map_err(|e| format!("Failed to create plugin managed directory: {e}"))?;
    Ok(normalize_win_path(&canonicalize_dir(&dir)))
}

#[tauri::command]
pub fn plugin_dir_list(
    plugin_id: String,
    rel_dir: Option<String>,
) -> Result<Vec<PluginDirEntryDto>, String> {
    require_plugin_permission(&plugin_id, "fs:plugin-dir")?;
    let root = plugin_managed_dir(&plugin_id)?;
    fs::create_dir_all(&root)
        .map_err(|e| format!("Failed to create plugin managed directory: {e}"))?;
    let rel = rel_dir.unwrap_or_default();
    let target = ensure_within_dir(&root, &rel, true)?;
    if !target.is_dir() {
        return Err("Target path is not a directory".to_string());
    }

    let canonical_root = canonicalize_dir(&root);
    let mut entries = Vec::new();
    let read = fs::read_dir(&target).map_err(|e| format!("Failed to read directory: {e}"))?;
    for item in read.flatten() {
        let name = item.file_name().to_string_lossy().to_string();
        let path = item.path();
        let Ok(meta) = fs::metadata(&path) else {
            continue;
        };
        let rel_path = path
            .strip_prefix(&canonical_root)
            .unwrap_or(&path)
            .to_string_lossy()
            .replace('\\', "/");
        entries.push(PluginDirEntryDto {
            name,
            rel_path,
            is_dir: meta.is_dir(),
            size_bytes: if meta.is_file() { meta.len() } else { 0 },
        });
    }
    entries.sort_by(|a, b| match (a.is_dir, b.is_dir) {
        (true, false) => std::cmp::Ordering::Less,
        (false, true) => std::cmp::Ordering::Greater,
        _ => a.name.to_lowercase().cmp(&b.name.to_lowercase()),
    });
    Ok(entries)
}

#[tauri::command]
pub fn plugin_dir_stat(plugin_id: String, rel_path: String) -> Result<PluginPathStatDto, String> {
    require_plugin_permission(&plugin_id, "fs:plugin-dir")?;
    let root = plugin_managed_dir(&plugin_id)?;
    if !root.exists() {
        return Ok(PluginPathStatDto {
            exists: false,
            is_file: false,
            is_dir: false,
            size_bytes: 0,
        });
    }
    let target = ensure_within_dir(&root, &rel_path, false)?;
    if !target.exists() {
        return Ok(PluginPathStatDto {
            exists: false,
            is_file: false,
            is_dir: false,
            size_bytes: 0,
        });
    }
    let meta = fs::metadata(&target).map_err(|e| format!("Failed to stat path: {e}"))?;
    Ok(PluginPathStatDto {
        exists: true,
        is_file: meta.is_file(),
        is_dir: meta.is_dir(),
        size_bytes: if meta.is_file() { meta.len() } else { 0 },
    })
}

#[tauri::command]
pub fn plugin_dir_mkdir(plugin_id: String, rel_dir: String) -> Result<String, String> {
    require_plugin_permission(&plugin_id, "fs:plugin-dir")?;
    let root = plugin_managed_dir(&plugin_id)?;
    fs::create_dir_all(&root)
        .map_err(|e| format!("Failed to create plugin managed directory: {e}"))?;
    let target = ensure_within_dir(&root, &rel_dir, false)?;
    fs::create_dir_all(&target).map_err(|e| format!("Failed to create subfolder: {e}"))?;
    Ok(normalize_win_path(&canonicalize_dir(&target)))
}

#[tauri::command]
pub fn plugin_dir_move(
    plugin_id: String,
    from_rel: String,
    to_rel: String,
) -> Result<(), String> {
    require_plugin_permission(&plugin_id, "fs:plugin-dir")?;
    let root = plugin_managed_dir(&plugin_id)?;
    let from = ensure_within_dir(&root, &from_rel, true)?;
    let to = ensure_within_dir(&root, &to_rel, false)?;
    if let Some(parent) = to.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed to create target parent: {e}"))?;
    }
    fs::rename(&from, &to).map_err(|e| format!("Failed to move entry: {e}"))
}

#[tauri::command]
pub async fn plugin_dir_pick_custom_root(
    app: AppHandle,
    plugin_id: String,
    title: Option<String>,
) -> Result<Option<String>, String> {
    require_plugin_permission(&plugin_id, "fs:plugin-dir")?;
    let dialog_title = title.unwrap_or_else(|| "Select Folder".to_string());
    let (tx, rx) = tokio::sync::oneshot::channel();
    app.dialog()
        .file()
        .set_title(&dialog_title)
        .pick_folder(move |folder| {
            let _ = tx.send(folder.map(|f| f.to_string()));
        });
    match rx.await {
        Ok(Some(path)) => Ok(Some(normalize_win_path(&PathBuf::from(path)))),
        _ => Ok(None),
    }
}

#[tauri::command]
pub fn plugin_dir_open(plugin_id: String, rel_path: Option<String>) -> Result<(), String> {
    require_plugin_permission(&plugin_id, "fs:plugin-dir")?;
    let root = plugin_managed_dir(&plugin_id)?;
    fs::create_dir_all(&root)
        .map_err(|e| format!("Failed to create plugin managed directory: {e}"))?;
    let target = ensure_within_dir(&root, rel_path.as_deref().unwrap_or(""), true)?;
    let normalized = normalize_win_path(&target);
    crate::modules::explorer::open_with_default(normalized)
}

#[tauri::command]
pub fn plugin_dir_reveal(plugin_id: String, rel_path: Option<String>) -> Result<(), String> {
    require_plugin_permission(&plugin_id, "fs:plugin-dir")?;
    let root = plugin_managed_dir(&plugin_id)?;
    fs::create_dir_all(&root)
        .map_err(|e| format!("Failed to create plugin managed directory: {e}"))?;
    let target = ensure_within_dir(&root, rel_path.as_deref().unwrap_or(""), true)?;
    let normalized = normalize_win_path(&target);
    crate::modules::explorer::reveal_in_explorer(normalized)
}
