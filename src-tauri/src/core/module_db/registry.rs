use std::collections::{BTreeMap, HashMap};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use rusqlite::{params, Connection};
use serde::Serialize;
use tauri::State;

use crate::core::db::AppState;

pub(super) fn is_valid_module_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 64
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.')
        && !id.contains("..")
        && !id.starts_with('.')
        && !id.ends_with('.')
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
/// `<AtervesRoot>/.aterves/plugin_data/<module_id>/plugin.db`.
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

// ============================================================================
// Plugin Data Usage Inspection & Safe Purge
// ============================================================================

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginDataUsageDto {
    pub id: String,
    pub size_bytes: u64,
    pub has_db: bool,
    pub has_state_json: bool,
    pub has_files: bool,
    pub kv_entries: usize,
}

fn dir_size_bytes(path: &Path) -> u64 {
    if path.is_file() {
        return fs::metadata(path).map(|m| m.len()).unwrap_or(0);
    }
    if !path.is_dir() {
        return 0;
    }
    let mut total = 0u64;
    let Ok(entries) = fs::read_dir(path) else {
        return 0;
    };
    for entry in entries.flatten() {
        let p = entry.path();
        if p.is_dir() {
            total = total.saturating_add(dir_size_bytes(&p));
        } else if let Ok(meta) = entry.metadata() {
            total = total.saturating_add(meta.len());
        }
    }
    total
}

pub fn collect_plugin_data_usage(state: &AppState) -> Result<Vec<PluginDataUsageDto>, String> {
    let mut by_id: BTreeMap<String, PluginDataUsageDto> = BTreeMap::new();

    if state.current_root_dir().is_some() {
        let app_data = state.current_app_data_dir();
        let plugin_data_root = app_data.join("plugin_data");

        if plugin_data_root.is_dir() {
            if let Ok(entries) = fs::read_dir(&plugin_data_root) {
                for entry in entries.flatten() {
                    let p = entry.path();
                    if !p.is_dir() {
                        continue;
                    }
                    let id = entry.file_name().to_string_lossy().to_string();
                    if !is_valid_module_id(&id) {
                        continue;
                    }
                    let size_bytes = dir_size_bytes(&p);
                    let has_db = p.join("plugin.db").is_file();
                    let has_state_json = p.join("state.json").is_file();
                    let has_files =
                        p.join("files").is_dir() && dir_size_bytes(&p.join("files")) > 0;
                    if size_bytes > 0 || has_db || has_state_json || has_files {
                        by_id.insert(
                            id.clone(),
                            PluginDataUsageDto {
                                id,
                                size_bytes,
                                has_db,
                                has_state_json,
                                has_files,
                                kv_entries: 0,
                            },
                        );
                    }
                }
            }
        }

        // Attribute encrypted vault blobs (.aterves/vault_files) to the vault plugin
        let vault_files = app_data.join("vault_files");
        if vault_files.is_dir() {
            let vf_size = dir_size_bytes(&vault_files);
            if vf_size > 0 {
                let entry = by_id
                    .entry("vault".to_string())
                    .or_insert_with(|| PluginDataUsageDto {
                        id: "vault".to_string(),
                        size_bytes: 0,
                        has_db: false,
                        has_state_json: false,
                        has_files: false,
                        kv_entries: 0,
                    });
                entry.size_bytes = entry.size_bytes.saturating_add(vf_size);
                entry.has_files = true;
            }
        }
    }

    // Include external plugin_kv storage stored in aterves.db
    {
        let conn = state.db.lock().map_err(|e| e.to_string())?;
        if let Ok(mut stmt) = conn.prepare(
            "SELECT plugin_id, COUNT(*), COALESCE(SUM(LENGTH(CAST(value_json AS BLOB))), 0)
             FROM plugin_kv
             GROUP BY plugin_id",
        ) {
            if let Ok(rows) = stmt.query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, i64>(1)?,
                    r.get::<_, i64>(2)?,
                ))
            }) {
                for (id, count, bytes) in rows.flatten() {
                    if count <= 0 || !is_valid_module_id(&id) {
                        continue;
                    }
                    let entry = by_id
                        .entry(id.clone())
                        .or_insert_with(|| PluginDataUsageDto {
                            id,
                            size_bytes: 0,
                            has_db: false,
                            has_state_json: false,
                            has_files: false,
                            kv_entries: 0,
                        });
                    entry.kv_entries = count as usize;
                    entry.size_bytes = entry.size_bytes.saturating_add(bytes.max(0) as u64);
                }
            }
        };
    }

    Ok(by_id.into_values().collect())
}

pub fn clear_plugin_data_impl(
    state: &AppState,
    plugin_id: &str,
    confirmation: Option<&str>,
) -> Result<(), String> {
    if !is_valid_module_id(plugin_id) {
        return Err(format!("Invalid plugin id '{plugin_id}'"));
    }
    if plugin_id == "vault" && confirmation.map(str::trim) != Some("WIPE VAULT") {
        return Err("Type WIPE VAULT exactly to confirm permanent Vault erasure.".into());
    }

    // Release any open SQLite handle first (required on Windows before removing plugin.db)
    state.module_dbs.close(plugin_id);

    if state.current_root_dir().is_some() {
        let data_dir = ModuleDbRegistry::module_data_dir(state, plugin_id);
        if data_dir.is_dir() {
            fs::remove_dir_all(&data_dir).map_err(|e| {
                format!("failed to remove plugin data directory for '{plugin_id}': {e}")
            })?;
        }
        if plugin_id == "vault" {
            let vf_dir = state.current_app_data_dir().join("vault_files");
            if vf_dir.is_dir() {
                fs::remove_dir_all(&vf_dir)
                    .map_err(|e| format!("failed to remove encrypted vault_files: {e}"))?;
            }
        }
    }

    if plugin_id == "vault" {
        if let Ok(mut guard) = state.vault.lock() {
            guard.reset_all();
        }
    }

    {
        let conn = state.db.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "DELETE FROM plugin_kv WHERE plugin_id = ?1",
            params![plugin_id],
        )
        .map_err(|e| format!("failed to clean plugin_kv for '{plugin_id}': {e}"))?;
    }

    Ok(())
}

#[tauri::command]
pub fn list_plugin_data_usage(
    state: State<'_, AppState>,
) -> Result<Vec<PluginDataUsageDto>, String> {
    collect_plugin_data_usage(&state)
}

#[tauri::command]
pub fn clear_plugin_data(
    state: State<'_, AppState>,
    plugin_id: String,
    confirmation: Option<String>,
) -> Result<(), String> {
    clear_plugin_data_impl(&state, &plugin_id, confirmation.as_deref())
}
