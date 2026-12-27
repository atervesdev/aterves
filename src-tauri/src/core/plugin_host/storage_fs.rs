use std::fs;

use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use rusqlite::params;
use tauri::State;

use crate::core::db::{canonicalize_dir, resolve_stored_path, AppState};

use super::manifest::{
    ensure_within_workspace_read, ensure_within_workspace_write, plugin_private_files_dir,
    require_plugin_permission,
};
use super::MAX_FS_WRITE_BYTES;

#[tauri::command]
pub fn plugin_fs_read_text(
    state: State<'_, AppState>,
    plugin_id: String,
    workspace_id: String,
    rel_path: String,
) -> Result<String, String> {
    require_plugin_permission(&plugin_id, "fs:workspace-read")?;
    let ws_root = {
        let conn = state
            .db
            .lock()
            .map_err(|_| "Database lock poisoned".to_string())?;
        let stored: String = conn
            .query_row(
                "SELECT path FROM workspaces WHERE id = ?1",
                params![workspace_id],
                |row| row.get(0),
            )
            .map_err(|_| "Workspace not found".to_string())?;
        resolve_stored_path(&stored)
    };
    let target = ensure_within_workspace_read(&ws_root, &rel_path)?;
    fs::read_to_string(&target).map_err(|e| format!("Failed to read file: {e}"))
}

#[tauri::command]
pub fn plugin_fs_write_text(
    state: State<'_, AppState>,
    plugin_id: String,
    workspace_id: String,
    rel_path: String,
    content: String,
) -> Result<(), String> {
    require_plugin_permission(&plugin_id, "fs:workspace-write")?;
    if content.len() > MAX_FS_WRITE_BYTES {
        return Err("File write exceeds 8 MiB limit".to_string());
    }
    let ws_root = {
        let conn = state
            .db
            .lock()
            .map_err(|_| "Database lock poisoned".to_string())?;
        let stored: String = conn
            .query_row(
                "SELECT path FROM workspaces WHERE id = ?1",
                params![workspace_id],
                |row| row.get(0),
            )
            .map_err(|_| "Workspace not found".to_string())?;
        resolve_stored_path(&stored)
    };
    let target = ensure_within_workspace_write(&ws_root, &rel_path)?;
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed to create parent dir: {e}"))?;
    }
    fs::write(&target, content).map_err(|e| format!("Failed to write file: {e}"))
}

#[tauri::command]
pub fn plugin_fs_read_bytes(
    state: State<'_, AppState>,
    plugin_id: String,
    workspace_id: String,
    rel_path: String,
) -> Result<String, String> {
    require_plugin_permission(&plugin_id, "fs:workspace-read")?;
    let ws_root = {
        let conn = state
            .db
            .lock()
            .map_err(|_| "Database lock poisoned".to_string())?;
        let stored: String = conn
            .query_row(
                "SELECT path FROM workspaces WHERE id = ?1",
                params![workspace_id],
                |row| row.get(0),
            )
            .map_err(|_| "Workspace not found".to_string())?;
        resolve_stored_path(&stored)
    };
    let target = ensure_within_workspace_read(&ws_root, &rel_path)?;
    let meta = fs::metadata(&target).map_err(|e| format!("Failed to stat file: {e}"))?;
    if meta.len() > MAX_FS_WRITE_BYTES as u64 {
        return Err("File read exceeds 8 MiB limit".to_string());
    }
    let bytes = fs::read(&target).map_err(|e| format!("Failed to read file: {e}"))?;
    Ok(BASE64.encode(bytes))
}

#[tauri::command]
pub fn plugin_fs_write_bytes(
    state: State<'_, AppState>,
    plugin_id: String,
    workspace_id: String,
    rel_path: String,
    base64_data: String,
) -> Result<(), String> {
    require_plugin_permission(&plugin_id, "fs:workspace-write")?;
    let bytes = decode_plugin_base64_bytes(&base64_data)?;
    let ws_root = {
        let conn = state
            .db
            .lock()
            .map_err(|_| "Database lock poisoned".to_string())?;
        let stored: String = conn
            .query_row(
                "SELECT path FROM workspaces WHERE id = ?1",
                params![workspace_id],
                |row| row.get(0),
            )
            .map_err(|_| "Workspace not found".to_string())?;
        resolve_stored_path(&stored)
    };
    let target = ensure_within_workspace_write(&ws_root, &rel_path)?;
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed to create parent dir: {e}"))?;
    }
    fs::write(&target, bytes).map_err(|e| format!("Failed to write file: {e}"))
}

pub(super) fn decode_plugin_base64_bytes(base64_data: &str) -> Result<Vec<u8>, String> {
    // Reject absurdly large encoded strings before decoding
    if base64_data.len() > MAX_FS_WRITE_BYTES * 2 {
        return Err("Binary write exceeds 8 MiB limit".to_string());
    }
    let bytes = BASE64
        .decode(base64_data.trim())
        .map_err(|e| format!("Invalid base64 payload: {e}"))?;
    if bytes.len() > MAX_FS_WRITE_BYTES {
        return Err("Binary write exceeds 8 MiB limit".to_string());
    }
    Ok(bytes)
}

#[tauri::command]
pub fn plugin_data_read_bytes(plugin_id: String, rel_path: String) -> Result<String, String> {
    require_plugin_permission(&plugin_id, "storage:files")?;
    let files_root = plugin_private_files_dir(&plugin_id)?;
    if !files_root.is_dir() {
        return Err("File not found".to_string());
    }
    let target = ensure_within_workspace_read(&files_root, &rel_path)
        .map_err(|e| e.replace("workspace root", "plugin data root"))?;
    let meta = fs::metadata(&target).map_err(|e| format!("Failed to stat plugin file: {e}"))?;
    if meta.len() > MAX_FS_WRITE_BYTES as u64 {
        return Err("Plugin file read exceeds 8 MiB limit".to_string());
    }
    let bytes = fs::read(&target).map_err(|e| format!("Failed to read plugin file: {e}"))?;
    Ok(BASE64.encode(bytes))
}

#[tauri::command]
pub fn plugin_data_write_bytes(
    plugin_id: String,
    rel_path: String,
    base64_data: String,
) -> Result<(), String> {
    require_plugin_permission(&plugin_id, "storage:files")?;
    let bytes = decode_plugin_base64_bytes(&base64_data)?;
    let files_root = plugin_private_files_dir(&plugin_id)?;
    fs::create_dir_all(&files_root)
        .map_err(|e| format!("Failed to create plugin files dir: {e}"))?;
    let target = ensure_within_workspace_write(&files_root, &rel_path)
        .map_err(|e| e.replace("workspace root", "plugin data root"))?;
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed to create parent dir: {e}"))?;
    }
    fs::write(&target, bytes).map_err(|e| format!("Failed to write plugin file: {e}"))
}

// ============================================================================
// Plugin-Private File Storage (storage:files -> .aterves/plugin_data/<id>/files/)
// ============================================================================

#[tauri::command]
pub fn plugin_data_read_text(plugin_id: String, rel_path: String) -> Result<String, String> {
    require_plugin_permission(&plugin_id, "storage:files")?;
    let files_root = plugin_private_files_dir(&plugin_id)?;
    if !files_root.is_dir() {
        return Err("File not found".to_string());
    }
    let target = ensure_within_workspace_read(&files_root, &rel_path)
        .map_err(|e| e.replace("workspace root", "plugin data root"))?;
    fs::read_to_string(&target).map_err(|e| format!("Failed to read plugin file: {e}"))
}

#[tauri::command]
pub fn plugin_data_write_text(
    plugin_id: String,
    rel_path: String,
    content: String,
) -> Result<(), String> {
    require_plugin_permission(&plugin_id, "storage:files")?;
    if content.len() > MAX_FS_WRITE_BYTES {
        return Err("Plugin file write exceeds 8 MiB limit".to_string());
    }
    let files_root = plugin_private_files_dir(&plugin_id)?;
    fs::create_dir_all(&files_root)
        .map_err(|e| format!("Failed to create plugin files dir: {e}"))?;
    let target = ensure_within_workspace_write(&files_root, &rel_path)
        .map_err(|e| e.replace("workspace root", "plugin data root"))?;
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed to create parent dir: {e}"))?;
    }
    fs::write(&target, content).map_err(|e| format!("Failed to write plugin file: {e}"))
}

#[tauri::command]
pub fn plugin_data_delete(plugin_id: String, rel_path: String) -> Result<(), String> {
    require_plugin_permission(&plugin_id, "storage:files")?;
    let files_root = plugin_private_files_dir(&plugin_id)?;
    if !files_root.is_dir() {
        return Ok(());
    }
    let target = match ensure_within_workspace_read(&files_root, &rel_path) {
        Ok(p) => p,
        Err(e) if e.starts_with("Failed to resolve file:") => return Ok(()),
        Err(e) => return Err(e.replace("workspace root", "plugin data root")),
    };
    if target.is_file() {
        fs::remove_file(&target).map_err(|e| format!("Failed to delete plugin file: {e}"))?;
    }
    Ok(())
}

#[tauri::command]
pub fn plugin_data_list(
    plugin_id: String,
    rel_dir: Option<String>,
) -> Result<Vec<String>, String> {
    require_plugin_permission(&plugin_id, "storage:files")?;
    let files_root = plugin_private_files_dir(&plugin_id)?;
    if !files_root.is_dir() {
        return Ok(Vec::new());
    }
    let canonical_root = canonicalize_dir(&files_root);
    let search_dir = match rel_dir.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        Some(sub) => {
            let candidate = ensure_within_workspace_read(&canonical_root, sub)
                .map_err(|e| e.replace("workspace root", "plugin data root"))?;
            if !candidate.is_dir() {
                return Ok(Vec::new());
            }
            candidate
        }
        None => canonical_root.clone(),
    };

    let mut out = Vec::new();
    let entries =
        fs::read_dir(&search_dir).map_err(|e| format!("Failed to list plugin files: {e}"))?;
    for entry in entries.flatten() {
        let p = entry.path();
        let canonical = canonicalize_dir(&p);
        if let Ok(rel) = canonical.strip_prefix(&canonical_root) {
            let norm = rel.to_string_lossy().replace('\\', "/");
            if !norm.is_empty() {
                out.push(norm);
            }
        }
    }
    out.sort();
    Ok(out)
}
