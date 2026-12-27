use std::fs;

use serde::{Deserialize, Serialize};
use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;

use super::manifest::require_plugin_permission;
use super::MAX_FS_WRITE_BYTES;

// ============================================================================
// User-Consented Native File Picker Text I/O (dialogs:file-io)
// ============================================================================

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginDialogFilter {
    pub name: String,
    pub extensions: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginDialogReadResult {
    pub path: String,
    pub name: String,
    pub content: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginDialogSaveResult {
    pub path: String,
    pub size_bytes: usize,
}

#[tauri::command]
pub async fn plugin_dialog_open_text(
    app: AppHandle,
    plugin_id: String,
    title: Option<String>,
    filters: Option<Vec<PluginDialogFilter>>,
) -> Result<Option<PluginDialogReadResult>, String> {
    require_plugin_permission(&plugin_id, "dialogs:file-io")?;
    tauri::async_runtime::spawn_blocking(move || {
        let mut builder = app.dialog().file();
        if let Some(t) = title.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            builder = builder.set_title(t);
        }
        if let Some(ref flist) = filters {
            for f in flist {
                let exts: Vec<&str> = f.extensions.iter().map(String::as_str).collect();
                builder = builder.add_filter(&f.name, &exts);
            }
        }
        let Some(picked) = builder.blocking_pick_file() else {
            return Ok(None);
        };
        let path = picked
            .into_path()
            .map_err(|e| format!("Selected file path is not accessible: {e}"))?;
        let meta = fs::metadata(&path).map_err(|e| format!("Failed to stat selected file: {e}"))?;
        if meta.len() > MAX_FS_WRITE_BYTES as u64 {
            return Err("Selected text file exceeds 8 MiB limit".to_string());
        }
        let content =
            fs::read_to_string(&path).map_err(|e| format!("Failed to read selected file: {e}"))?;
        let name = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("")
            .to_string();
        Ok(Some(PluginDialogReadResult {
            path: path.to_string_lossy().to_string(),
            name,
            content,
        }))
    })
    .await
    .map_err(|e| format!("Dialog task failed: {e}"))?
}

#[tauri::command]
pub async fn plugin_dialog_save_text(
    app: AppHandle,
    plugin_id: String,
    title: Option<String>,
    default_name: Option<String>,
    filters: Option<Vec<PluginDialogFilter>>,
    content: String,
) -> Result<Option<PluginDialogSaveResult>, String> {
    require_plugin_permission(&plugin_id, "dialogs:file-io")?;
    if content.len() > MAX_FS_WRITE_BYTES {
        return Err("Export content exceeds 8 MiB limit".to_string());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let mut builder = app.dialog().file();
        if let Some(t) = title.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            builder = builder.set_title(t);
        }
        if let Some(name) = default_name
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            builder = builder.set_file_name(name);
        }
        if let Some(ref flist) = filters {
            for f in flist {
                let exts: Vec<&str> = f.extensions.iter().map(String::as_str).collect();
                builder = builder.add_filter(&f.name, &exts);
            }
        }
        let Some(picked) = builder.blocking_save_file() else {
            return Ok(None);
        };
        let path = picked
            .into_path()
            .map_err(|e| format!("Target save path is not accessible: {e}"))?;
        let size_bytes = content.len();
        fs::write(&path, content.as_bytes()).map_err(|e| format!("Failed to write file: {e}"))?;
        Ok(Some(PluginDialogSaveResult {
            path: path.to_string_lossy().to_string(),
            size_bytes,
        }))
    })
    .await
    .map_err(|e| format!("Dialog task failed: {e}"))?
}
