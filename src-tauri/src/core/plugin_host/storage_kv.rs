use chrono::Utc;
use rusqlite::params;
use tauri::State;

use crate::core::db::AppState;

use super::manifest::require_plugin_permission;

const MAX_KV_KEY_LEN: usize = 128;
const MAX_KV_VALUE_BYTES: usize = 2 * 1024 * 1024; // 2 MiB

#[tauri::command]
pub fn plugin_kv_get(
    state: State<'_, AppState>,
    plugin_id: String,
    key: String,
) -> Result<Option<String>, String> {
    require_plugin_permission(&plugin_id, "storage:kv")?;
    if key.is_empty() || key.len() > MAX_KV_KEY_LEN {
        return Err("Invalid storage key length".to_string());
    }
    let conn = state
        .db
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;
    let mut stmt = conn
        .prepare("SELECT value_json FROM plugin_kv WHERE plugin_id = ?1 AND key = ?2")
        .map_err(|e| format!("Failed to prepare plugin_kv query: {e}"))?;
    let mut rows = stmt
        .query(params![plugin_id, key])
        .map_err(|e| format!("Failed to query plugin_kv: {e}"))?;
    if let Some(row) = rows.next().map_err(|e| e.to_string())? {
        let val: String = row.get(0).map_err(|e| e.to_string())?;
        Ok(Some(val))
    } else {
        Ok(None)
    }
}

#[tauri::command]
pub fn plugin_kv_set(
    state: State<'_, AppState>,
    plugin_id: String,
    key: String,
    value_json: String,
) -> Result<(), String> {
    require_plugin_permission(&plugin_id, "storage:kv")?;
    if key.is_empty() || key.len() > MAX_KV_KEY_LEN {
        return Err("Invalid storage key length".to_string());
    }
    if value_json.len() > MAX_KV_VALUE_BYTES {
        return Err("Plugin storage value exceeds 2 MiB limit".to_string());
    }
    let now = Utc::now().timestamp_millis();
    let conn = state
        .db
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;
    conn.execute(
        "INSERT INTO plugin_kv (plugin_id, key, value_json, updated_at)
         VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT(plugin_id, key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at",
        params![plugin_id, key, value_json, now],
    )
    .map_err(|e| format!("Failed to write plugin_kv: {e}"))?;
    Ok(())
}

#[tauri::command]
pub fn plugin_kv_delete(
    state: State<'_, AppState>,
    plugin_id: String,
    key: String,
) -> Result<(), String> {
    require_plugin_permission(&plugin_id, "storage:kv")?;
    if key.is_empty() || key.len() > MAX_KV_KEY_LEN {
        return Err("Invalid storage key length".to_string());
    }
    let conn = state
        .db
        .lock()
        .map_err(|_| "Database lock poisoned".to_string())?;
    conn.execute(
        "DELETE FROM plugin_kv WHERE plugin_id = ?1 AND key = ?2",
        params![plugin_id, key],
    )
    .map_err(|e| format!("Failed to delete plugin_kv: {e}"))?;
    Ok(())
}
