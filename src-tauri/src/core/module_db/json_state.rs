use std::fs;

use tauri::State;

use crate::core::db::AppState;

use super::registry::{is_valid_module_id, ModuleDbRegistry};

const MAX_PLUGIN_STATE_JSON_BYTES: usize = 8 * 1024 * 1024; // 8 MiB

// ============================================================================
// Built-in Plugin JSON State (.aterves/plugin_data/<module_id>/state.json)
// ============================================================================

pub fn read_builtin_plugin_state_json(
    state: &AppState,
    module_id: &str,
) -> Result<Option<String>, String> {
    if !is_valid_module_id(module_id) {
        return Err(format!("Invalid built-in plugin id '{module_id}'"));
    }
    if state.current_root_dir().is_none() {
        return Ok(None);
    }
    let path = ModuleDbRegistry::state_json_path(state, module_id);
    if !path.is_file() {
        return Ok(None);
    }
    let raw = fs::read_to_string(&path)
        .map_err(|e| format!("failed to read state.json for '{module_id}': {e}"))?;
    Ok(Some(raw))
}

pub fn write_builtin_plugin_state_json(
    state: &AppState,
    module_id: &str,
    json: &str,
) -> Result<(), String> {
    if !is_valid_module_id(module_id) {
        return Err(format!("Invalid built-in plugin id '{module_id}'"));
    }
    if json.len() > MAX_PLUGIN_STATE_JSON_BYTES {
        return Err("Plugin state exceeds 8 MiB limit".into());
    }
    if state.current_root_dir().is_none() {
        return Ok(());
    }
    let path = ModuleDbRegistry::state_json_path(state, module_id);
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("failed to create plugin data dir for '{module_id}': {e}"))?;
    }
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, json.as_bytes())
        .map_err(|e| format!("failed to write temporary state.json for '{module_id}': {e}"))?;
    fs::rename(&tmp, &path)
        .or_else(|_| {
            let _ = fs::remove_file(&path);
            fs::rename(&tmp, &path)
        })
        .map_err(|e| {
            let _ = fs::remove_file(&tmp);
            format!("failed to finalize state.json for '{module_id}': {e}")
        })
}

#[tauri::command]
pub fn builtin_plugin_state_read(
    state: State<'_, AppState>,
    module_id: String,
) -> Result<Option<String>, String> {
    read_builtin_plugin_state_json(&state, &module_id)
}

#[tauri::command]
pub fn builtin_plugin_state_write(
    state: State<'_, AppState>,
    module_id: String,
    json: String,
) -> Result<(), String> {
    write_builtin_plugin_state_json(&state, &module_id, &json)
}
