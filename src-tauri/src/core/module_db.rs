use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use rusqlite::Connection;
use tauri::State;

use super::db::{get_active_root_dir, AppState};

const MAX_PLUGIN_STATE_JSON_BYTES: usize = 8 * 1024 * 1024; // 8 MiB

fn is_valid_module_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 64
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

pub fn apply_base_pragmas(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        "PRAGMA journal_mode = WAL;
         PRAGMA synchronous = NORMAL;
         PRAGMA busy_timeout = 5000;
         PRAGMA temp_store = MEMORY;
         PRAGMA foreign_keys = ON;",
    )
    .map_err(|e| format!("failed to initialize isolated SQLite pragmas: {e}"))
}

/// Manages lazily-opened, per-module isolated SQLite connections under
/// `<AtelierRoot>/.atelier/plugin_data/<module_id>/plugin.db`.
#[derive(Default)]
pub struct ModuleDbRegistry {
    slots: Mutex<HashMap<String, Arc<Mutex<Option<Connection>>>>>,
}

impl ModuleDbRegistry {
    pub fn module_data_dir(state: &AppState, module_id: &str) -> PathBuf {
        state
            .current_app_data_dir()
            .join("plugin_data")
            .join(module_id)
    }

    pub fn db_path(state: &AppState, module_id: &str) -> PathBuf {
        Self::module_data_dir(state, module_id).join("plugin.db")
    }

    pub fn state_json_path(state: &AppState, module_id: &str) -> PathBuf {
        Self::module_data_dir(state, module_id).join("state.json")
    }

    fn slot_for(&self, module_id: &str) -> Result<Arc<Mutex<Option<Connection>>>, String> {
        let mut map = self
            .slots
            .lock()
            .map_err(|_| "module_dbs registry lock poisoned".to_string())?;
        Ok(map
            .entry(module_id.to_string())
            .or_insert_with(|| Arc::new(Mutex::new(None)))
            .clone())
    }

    /// Returns true if a live connection for `module_id` is currently open in memory.
    pub fn is_open(&self, module_id: &str) -> bool {
        let Ok(map) = self.slots.lock() else {
            return false;
        };
        let Some(slot) = map.get(module_id).cloned() else {
            return false;
        };
        drop(map);
        slot.lock().map(|g| g.is_some()).unwrap_or(false)
    }

    /// Closes and drops a single module's SQLite handle (e.g. before wiping its folder on Windows).
    pub fn close(&self, module_id: &str) {
        let slot = {
            let Ok(mut map) = self.slots.lock() else {
                return;
            };
            map.remove(module_id)
        };
        if let Some(slot) = slot {
            if let Ok(mut guard) = slot.lock() {
                if let Some(conn) = guard.as_ref() {
                    let _ = conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);");
                }
                *guard = None;
            }
        }
    }

    /// Closes and drops every cached isolated module DB handle (called on root switch).
    pub fn reset_all(&self) {
        let slots: Vec<Arc<Mutex<Option<Connection>>>> = {
            let Ok(mut map) = self.slots.lock() else {
                return;
            };
            map.drain().map(|(_, v)| v).collect()
        };
        for slot in slots {
            if let Ok(mut guard) = slot.lock() {
                if let Some(conn) = guard.as_ref() {
                    let _ = conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);");
                }
                *guard = None;
            }
        }
    }

    /// Opens (if needed) `<app_data_dir>/plugin_data/<module_id>/plugin.db`, runs `init_schema`,
    /// and invokes `f(&Connection)` while holding only this module's lock.
    pub fn with_db<T>(
        &self,
        state: &AppState,
        module_id: &str,
        init_schema: impl FnOnce(&Connection) -> Result<(), String>,
        f: impl FnOnce(&Connection) -> Result<T, String>,
    ) -> Result<T, String> {
        let slot = self.slot_for(module_id)?;
        let mut guard = slot
            .lock()
            .map_err(|_| format!("module DB lock poisoned for '{module_id}'"))?;

        if guard.is_none() {
            let conn = if state.current_root_dir().is_some() {
                let path = Self::db_path(state, module_id);
                if let Some(parent) = path.parent() {
                    fs::create_dir_all(parent).map_err(|e| {
                        format!("failed to create plugin data directory for '{module_id}': {e}")
                    })?;
                }
                Connection::open(&path).map_err(|e| {
                    format!("failed to open isolated SQLite DB for '{module_id}': {e}")
                })?
            } else {
                Connection::open_in_memory().map_err(|e| {
                    format!("failed to open ephemeral SQLite DB for '{module_id}': {e}")
                })?
            };

            apply_base_pragmas(&conn)?;
            init_schema(&conn)?;
            *guard = Some(conn);
        }

        let conn = guard.as_ref().expect("module DB initialized");
        f(conn)
    }

    /// Read-only helper that avoids creating an empty `plugin.db` on disk for unused plugins.
    pub fn with_db_if_exists<T>(
        &self,
        state: &AppState,
        module_id: &str,
        init_schema: impl FnOnce(&Connection) -> Result<(), String>,
        f: impl FnOnce(&Connection) -> Result<T, String>,
    ) -> Result<Option<T>, String> {
        if self.is_open(module_id) {
            return self.with_db(state, module_id, init_schema, f).map(Some);
        }

        if state.current_root_dir().is_some() && Self::db_path(state, module_id).is_file() {
            return self.with_db(state, module_id, init_schema, f).map(Some);
        }

        Ok(None)
    }
}

/// Opens an already-existing isolated module DB for the active Atelier root without creating one.
/// Used by low-level core hooks (e.g. `core::file_identity`) that don't take `&AppState`.
pub fn open_existing_module_db_for_active_root(module_id: &str) -> Result<Option<Connection>, String> {
    let Some(root) = get_active_root_dir() else {
        return Ok(None);
    };
    let db_path = root
        .join(".atelier")
        .join("plugin_data")
        .join(module_id)
        .join("plugin.db");
    if !db_path.is_file() {
        return Ok(None);
    }
    let conn = Connection::open(&db_path)
        .map_err(|e| format!("failed to open isolated '{module_id}' DB: {e}"))?;
    apply_base_pragmas(&conn)?;
    Ok(Some(conn))
}

// ============================================================================
// Built-in Plugin JSON State (.atelier/plugin_data/<module_id>/state.json)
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
    fs::rename(&tmp, &path).or_else(|_| {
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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::core::db::{new_id, AppState};

    #[test]
    fn test_fresh_root_has_no_optional_plugin_tables_and_resets_on_root_switch() {
        let _root_guard = crate::core::db::lock_active_root_for_test();
        let base = std::env::temp_dir().join(format!("atelier_mod_db_test_{}", new_id()));
        let bootstrap = base.join("bootstrap");
        let root_a = base.join("root_a");
        let root_b = base.join("root_b");
        fs::create_dir_all(&bootstrap).unwrap();

        let state = AppState::init(bootstrap).unwrap();
        state
            .configure_root(&root_a.to_string_lossy(), false)
            .unwrap();

        // Read-only lookups on unused plugins must NOT create empty plugin.db files
        assert!(crate::modules::tasks::with_tasks_db_if_exists(&state, |_| Ok(1))
            .unwrap()
            .is_none());
        assert!(!ModuleDbRegistry::db_path(&state, "tasks").exists());

        // Writing through tasks DB creates .atelier/plugin_data/tasks/plugin.db
        crate::modules::tasks::with_tasks_db(&state, |conn| {
            conn.execute(
                "INSERT INTO tasks (id, workspace_id, title, created_at, updated_at)
                 VALUES ('t1', 'ws1', 'Ship isolated DBs', 1, 1)",
                [],
            )
            .map_err(|e| e.to_string())?;
            Ok(())
        })
        .unwrap();
        assert!(root_a
            .join(".atelier")
            .join("plugin_data")
            .join("tasks")
            .join("plugin.db")
            .is_file());

        // Calculator state.json roundtrip + path-traversal rejection
        assert!(read_builtin_plugin_state_json(&state, "../bad").is_err());
        write_builtin_plugin_state_json(&state, "calculator", r#"{"memory":42}"#).unwrap();
        assert_eq!(
            read_builtin_plugin_state_json(&state, "calculator")
                .unwrap()
                .as_deref(),
            Some(r#"{"memory":42}"#)
        );
        assert!(root_a
            .join(".atelier")
            .join("plugin_data")
            .join("calculator")
            .join("state.json")
            .is_file());

        // Root switch must drop Root A handles and see clean Root B
        state
            .configure_root(&root_b.to_string_lossy(), false)
            .unwrap();
        assert!(crate::modules::tasks::with_tasks_db_if_exists(&state, |_| Ok(1))
            .unwrap()
            .is_none());
        assert!(read_builtin_plugin_state_json(&state, "calculator")
            .unwrap()
            .is_none());

        drop(state);
        let _ = fs::remove_dir_all(&base);
    }
}
