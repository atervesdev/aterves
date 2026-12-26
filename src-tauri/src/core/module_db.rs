use std::collections::{BTreeMap, HashMap};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use rusqlite::{params, Connection};
use serde::Serialize;
use tauri::State;

use super::db::{now_unix, AppState};

const MAX_PLUGIN_STATE_JSON_BYTES: usize = 8 * 1024 * 1024; // 8 MiB

fn is_valid_module_id(id: &str) -> bool {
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

// ============================================================================
// Plugin Data Inspection, Safe Purge & Generic JSON/CSV Export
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

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginDataExportResultDto {
    pub path: String,
    pub format: String,
    pub record_count: usize,
    pub size_bytes: u64,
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
                    let has_files = p.join("files").is_dir() && dir_size_bytes(&p.join("files")) > 0;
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

pub(crate) fn csv_escape(raw: &str) -> String {
    if raw.contains(',') || raw.contains('"') || raw.contains('\n') || raw.contains('\r') {
        format!("\"{}\"", raw.replace('"', "\"\""))
    } else {
        raw.to_string()
    }
}

fn sql_value_to_string(v: &serde_json::Value) -> String {
    match v {
        serde_json::Value::Null => String::new(),
        serde_json::Value::Bool(b) => if *b { "true" } else { "false" }.to_string(),
        serde_json::Value::Number(n) => n.to_string(),
        serde_json::Value::String(s) => s.clone(),
        other => other.to_string(),
    }
}

fn read_table_rows(
    conn: &Connection,
    table: &str,
) -> Result<(Vec<String>, Vec<serde_json::Map<String, serde_json::Value>>), String> {
    let quoted = format!("\"{}\"", table.replace('"', "\"\""));
    let mut stmt = conn
        .prepare(&format!("SELECT * FROM {quoted}"))
        .map_err(|e| format!("failed to query table '{table}': {e}"))?;
    let cols: Vec<String> = stmt.column_names().iter().map(|s| s.to_string()).collect();
    let mut rows = stmt
        .query([])
        .map_err(|e| format!("failed to read rows from '{table}': {e}"))?;
    let mut out = Vec::new();
    while let Some(row) = rows.next().map_err(|e| e.to_string())? {
        let mut map = serde_json::Map::with_capacity(cols.len());
        for (i, name) in cols.iter().enumerate() {
            let val = match row.get_ref(i).map_err(|e| e.to_string())? {
                rusqlite::types::ValueRef::Null => serde_json::Value::Null,
                rusqlite::types::ValueRef::Integer(n) => serde_json::json!(n),
                rusqlite::types::ValueRef::Real(f) => serde_json::json!(f),
                rusqlite::types::ValueRef::Text(t) => {
                    serde_json::Value::String(String::from_utf8_lossy(t).into_owned())
                }
                rusqlite::types::ValueRef::Blob(b) => {
                    serde_json::Value::String(format!("<{} bytes>", b.len()))
                }
            };
            map.insert(name.clone(), val);
        }
        out.push(map);
    }
    Ok((cols, out))
}

fn write_export_file(dest_path: &str, bytes: &[u8]) -> Result<u64, String> {
    let dest = PathBuf::from(dest_path.trim());
    if dest.as_os_str().is_empty() {
        return Err("Export destination path is empty".into());
    }
    if let Some(parent) = dest.parent() {
        if !parent.as_os_str().is_empty() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("failed to create export directory: {e}"))?;
        }
    }
    fs::write(&dest, bytes).map_err(|e| format!("failed to write export file: {e}"))?;
    Ok(bytes.len() as u64)
}

pub fn export_plugin_data_impl(
    state: &AppState,
    plugin_id: &str,
    format: &str,
    dest_path: &str,
) -> Result<PluginDataExportResultDto, String> {
    if !is_valid_module_id(plugin_id) {
        return Err(format!("Invalid plugin id '{plugin_id}'"));
    }
    if plugin_id == "vault" {
        return Err("Vault data is encrypted. Use vault_export_data with your Master Password.".into());
    }
    let fmt = match format.trim().to_ascii_lowercase().as_str() {
        "json" => "json",
        "csv" => "csv",
        other => return Err(format!("Unsupported export format '{other}' (use 'json' or 'csv')")),
    };

    // 1. Read SQLite tables from plugin.db if present
    let mut table_order: Vec<String> = Vec::new();
    let mut table_cols: HashMap<String, Vec<String>> = HashMap::new();
    let mut tables_map: BTreeMap<String, Vec<serde_json::Map<String, serde_json::Value>>> =
        BTreeMap::new();

    if state.current_root_dir().is_some() {
        let db_path = ModuleDbRegistry::db_path(state, plugin_id);
        if db_path.is_file() {
            let conn = Connection::open(&db_path)
                .map_err(|e| format!("failed to open plugin.db for export: {e}"))?;
            apply_base_pragmas(&conn)?;
            let mut stmt = conn
                .prepare(
                    "SELECT name FROM sqlite_master
                     WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
                     ORDER BY name ASC",
                )
                .map_err(|e| e.to_string())?;
            let names: Vec<String> = stmt
                .query_map([], |r| r.get::<_, String>(0))
                .map_err(|e| e.to_string())?
                .flatten()
                .collect();
            drop(stmt);
            for tbl in names {
                let (cols, rows) = read_table_rows(&conn, &tbl)?;
                table_order.push(tbl.clone());
                table_cols.insert(tbl.clone(), cols);
                tables_map.insert(tbl, rows);
            }
        }
    }

    // 2. Read state.json if present
    let state_json: Option<serde_json::Value> =
        if let Some(raw) = read_builtin_plugin_state_json(state, plugin_id)? {
            Some(
                serde_json::from_str(&raw)
                    .unwrap_or_else(|_| serde_json::Value::String(raw)),
            )
        } else {
            None
        };

    // 3. Read plugin_kv rows if present
    let mut kv_rows: Vec<(String, String, i64)> = Vec::new();
    {
        let conn = state.db.lock().map_err(|e| e.to_string())?;
        if let Ok(mut stmt) = conn.prepare(
            "SELECT key, value_json, updated_at FROM plugin_kv WHERE plugin_id = ?1 ORDER BY key ASC",
        ) {
            if let Ok(rows) = stmt.query_map(params![plugin_id], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, i64>(2)?,
                ))
            }) {
                for r in rows.flatten() {
                    kv_rows.push(r);
                }
            }
        };
    }

    if tables_map.is_empty() && state_json.is_none() && kv_rows.is_empty() {
        return Err(format!("No stored data found for plugin '{plugin_id}'."));
    }

    if fmt == "json" {
        let mut record_count = tables_map.values().map(Vec::len).sum::<usize>() + kv_rows.len();
        if state_json.is_some() {
            record_count += 1;
        }
        let mut root = serde_json::Map::new();
        root.insert("format".into(), serde_json::json!("aterves-plugin-export-v1"));
        root.insert("pluginId".into(), serde_json::json!(plugin_id));
        root.insert("exportedAt".into(), serde_json::json!(now_unix()));
        if !tables_map.is_empty() {
            let mut t_obj = serde_json::Map::new();
            for (k, v) in tables_map {
                t_obj.insert(
                    k,
                    serde_json::Value::Array(
                        v.into_iter().map(serde_json::Value::Object).collect(),
                    ),
                );
            }
            root.insert("tables".into(), serde_json::Value::Object(t_obj));
        }
        if let Some(st) = state_json {
            root.insert("state".into(), st);
        }
        if !kv_rows.is_empty() {
            let mut kv_obj = serde_json::Map::new();
            for (k, v_str, _) in kv_rows {
                let parsed = serde_json::from_str(&v_str)
                    .unwrap_or(serde_json::Value::String(v_str));
                kv_obj.insert(k, parsed);
            }
            root.insert("kv".into(), serde_json::Value::Object(kv_obj));
        }
        let payload = serde_json::to_string_pretty(&serde_json::Value::Object(root))
            .map_err(|e| format!("JSON serialize error: {e}"))?;
        let size_bytes = write_export_file(dest_path, payload.as_bytes())?;
        return Ok(PluginDataExportResultDto {
            path: dest_path.trim().to_string(),
            format: fmt.to_string(),
            record_count,
            size_bytes,
        });
    }

    // CSV export
    let mut lines: Vec<String> = Vec::new();
    let mut record_count = 0usize;

    if plugin_id == "expenses" && tables_map.contains_key("expenses") {
        // Resolve wallet IDs to human-readable names for spreadsheet-friendly CSV
        let mut wallet_names: HashMap<String, String> = HashMap::new();
        if let Some(wallets) = tables_map.get("expense_wallets") {
            for w in wallets {
                if let (Some(id), Some(name)) = (
                    w.get("id").and_then(|v| v.as_str()),
                    w.get("name").and_then(|v| v.as_str()),
                ) {
                    wallet_names.insert(id.to_string(), name.to_string());
                }
            }
        }
        let cols = table_cols.get("expenses").cloned().unwrap_or_default();
        let mut header: Vec<String> = cols.iter().map(|c| csv_escape(c)).collect();
        header.push("wallet_name".into());
        header.push("transfer_to_wallet_name".into());
        lines.push(header.join(","));

        if let Some(rows) = tables_map.get("expenses") {
            for row in rows {
                let mut fields: Vec<String> = cols
                    .iter()
                    .map(|c| csv_escape(&row.get(c).map(sql_value_to_string).unwrap_or_default()))
                    .collect();
                let w_name = row
                    .get("wallet_id")
                    .and_then(|v| v.as_str())
                    .and_then(|id| wallet_names.get(id))
                    .cloned()
                    .unwrap_or_default();
                let to_name = row
                    .get("transfer_to_wallet_id")
                    .and_then(|v| v.as_str())
                    .and_then(|id| wallet_names.get(id))
                    .cloned()
                    .unwrap_or_default();
                fields.push(csv_escape(&w_name));
                fields.push(csv_escape(&to_name));
                lines.push(fields.join(","));
                record_count += 1;
            }
        }
    } else if !tables_map.is_empty() {
        if table_order.len() == 1 {
            let tbl = &table_order[0];
            let cols = table_cols.get(tbl).cloned().unwrap_or_default();
            lines.push(cols.iter().map(|c| csv_escape(c)).collect::<Vec<_>>().join(","));
            if let Some(rows) = tables_map.get(tbl) {
                for row in rows {
                    let line = cols
                        .iter()
                        .map(|c| csv_escape(&row.get(c).map(sql_value_to_string).unwrap_or_default()))
                        .collect::<Vec<_>>()
                        .join(",");
                    lines.push(line);
                    record_count += 1;
                }
            }
        } else {
            // Multi-table generic plugin: union columns with leading `_table` discriminator
            let mut all_cols: Vec<String> = Vec::new();
            for tbl in &table_order {
                if let Some(cols) = table_cols.get(tbl) {
                    for c in cols {
                        if !all_cols.contains(c) {
                            all_cols.push(c.clone());
                        }
                    }
                }
            }
            let mut header = vec!["_table".to_string()];
            header.extend(all_cols.iter().map(|c| csv_escape(c)));
            lines.push(header.join(","));
            for tbl in &table_order {
                if let Some(rows) = tables_map.get(tbl) {
                    for row in rows {
                        let mut fields = vec![csv_escape(tbl)];
                        for c in &all_cols {
                            fields.push(csv_escape(
                                &row.get(c).map(sql_value_to_string).unwrap_or_default(),
                            ));
                        }
                        lines.push(fields.join(","));
                        record_count += 1;
                    }
                }
            }
        }
    } else if let Some(st) = state_json {
        if plugin_id == "calculator" {
            lines.push("kind,id,title_or_expression,content_or_result,timestamp".into());
            if let Some(sheets) = st.get("sheets").and_then(|v| v.as_array()) {
                for s in sheets {
                    let id = s.get("id").map(sql_value_to_string).unwrap_or_default();
                    let title = s.get("title").map(sql_value_to_string).unwrap_or_default();
                    let content = s.get("content").map(sql_value_to_string).unwrap_or_default();
                    let ts = s.get("updatedAt").map(sql_value_to_string).unwrap_or_default();
                    lines.push(
                        [
                            csv_escape("sheet"),
                            csv_escape(&id),
                            csv_escape(&title),
                            csv_escape(&content),
                            csv_escape(&ts),
                        ]
                        .join(","),
                    );
                    record_count += 1;
                }
            }
            if let Some(hist) = st.get("history").and_then(|v| v.as_array()) {
                for h in hist {
                    let id = h.get("id").map(sql_value_to_string).unwrap_or_default();
                    let expr = h.get("expression").map(sql_value_to_string).unwrap_or_default();
                    let res = h.get("result").map(sql_value_to_string).unwrap_or_default();
                    let ts = h.get("timestamp").map(sql_value_to_string).unwrap_or_default();
                    lines.push(
                        [
                            csv_escape("history"),
                            csv_escape(&id),
                            csv_escape(&expr),
                            csv_escape(&res),
                            csv_escape(&ts),
                        ]
                        .join(","),
                    );
                    record_count += 1;
                }
            }
        } else if let Some(obj) = st.as_object() {
            lines.push("key,value".into());
            for (k, v) in obj {
                lines.push(format!("{},{}", csv_escape(k), csv_escape(&sql_value_to_string(v))));
                record_count += 1;
            }
        } else {
            lines.push("value".into());
            lines.push(csv_escape(&sql_value_to_string(&st)));
            record_count = 1;
        }
    } else if !kv_rows.is_empty() {
        lines.push("key,value_json,updated_at".into());
        for (k, v, ts) in kv_rows {
            lines.push(format!(
                "{},{},{}",
                csv_escape(&k),
                csv_escape(&v),
                ts
            ));
            record_count += 1;
        }
    }

    let csv_body = lines.join("\r\n");
    let size_bytes = write_export_file(dest_path, csv_body.as_bytes())?;
    Ok(PluginDataExportResultDto {
        path: dest_path.trim().to_string(),
        format: fmt.to_string(),
        record_count,
        size_bytes,
    })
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

#[tauri::command]
pub fn export_plugin_data(
    state: State<'_, AppState>,
    plugin_id: String,
    format: String,
    dest_path: String,
) -> Result<PluginDataExportResultDto, String> {
    export_plugin_data_impl(&state, &plugin_id, &format, &dest_path)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::core::db::{new_id, AppState};

    #[test]
    fn test_fresh_root_has_no_optional_plugin_tables_and_resets_on_root_switch() {
        let _root_guard = crate::core::db::lock_active_root_for_test();
        let base = std::env::temp_dir().join(format!("aterves_mod_db_test_{}", new_id()));
        let bootstrap = base.join("bootstrap");
        let root_a = base.join("root_a");
        let root_b = base.join("root_b");
        fs::create_dir_all(&bootstrap).unwrap();

        let state = AppState::init(bootstrap).unwrap();
        state
            .configure_root(&root_a.to_string_lossy(), false)
            .unwrap();

        let init_tasks = |conn: &Connection| -> Result<(), String> {
            conn.execute_batch(
                "CREATE TABLE IF NOT EXISTS tasks (
                    id TEXT PRIMARY KEY,
                    workspace_id TEXT NOT NULL DEFAULT '',
                    title TEXT NOT NULL DEFAULT '',
                    description TEXT NOT NULL DEFAULT '',
                    status TEXT NOT NULL DEFAULT 'todo',
                    priority TEXT NOT NULL DEFAULT 'med',
                    due_date TEXT NOT NULL DEFAULT '',
                    tags_json TEXT NOT NULL DEFAULT '[]',
                    position INTEGER NOT NULL DEFAULT 0,
                    created_at INTEGER NOT NULL,
                    updated_at INTEGER NOT NULL
                );",
            )
            .map_err(|e| e.to_string())
        };

        // Read-only lookups on unused plugins must NOT create empty plugin.db files
        assert!(state
            .module_dbs
            .with_db_if_exists(&state, "tasks", init_tasks, |_| Ok(1))
            .unwrap()
            .is_none());
        assert!(!ModuleDbRegistry::db_path(&state, "tasks").exists());

        // Writing through tasks DB creates .aterves/plugin_data/tasks/plugin.db
        state
            .module_dbs
            .with_db(&state, "tasks", init_tasks, |conn| {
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
            .join(".aterves")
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
            .join(".aterves")
            .join("plugin_data")
            .join("calculator")
            .join("state.json")
            .is_file());

        // Root switch must drop Root A handles and see clean Root B
        state
            .configure_root(&root_b.to_string_lossy(), false)
            .unwrap();
        assert!(state
            .module_dbs
            .with_db_if_exists(&state, "tasks", init_tasks, |_| Ok(1))
            .unwrap()
            .is_none());
        assert!(read_builtin_plugin_state_json(&state, "calculator")
            .unwrap()
            .is_none());

        drop(state);
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn test_plugin_data_usage_export_and_safe_clear() {
        let _root_guard = crate::core::db::lock_active_root_for_test();
        let base = std::env::temp_dir().join(format!("aterves_usage_exp_{}", new_id()));
        let bootstrap = base.join("bootstrap");
        let root = base.join("root");
        fs::create_dir_all(&bootstrap).unwrap();

        let state = AppState::init(bootstrap).unwrap();
        state.configure_root(&root.to_string_lossy(), false).unwrap();

        let init_tasks = |conn: &Connection| -> Result<(), String> {
            conn.execute_batch(
                "CREATE TABLE IF NOT EXISTS tasks (
                    id TEXT PRIMARY KEY,
                    workspace_id TEXT NOT NULL DEFAULT '',
                    title TEXT NOT NULL DEFAULT '',
                    description TEXT NOT NULL DEFAULT '',
                    status TEXT NOT NULL DEFAULT 'todo',
                    priority TEXT NOT NULL DEFAULT 'med',
                    due_date TEXT NOT NULL DEFAULT '',
                    tags_json TEXT NOT NULL DEFAULT '[]',
                    position INTEGER NOT NULL DEFAULT 0,
                    created_at INTEGER NOT NULL,
                    updated_at INTEGER NOT NULL
                );",
            )
            .map_err(|e| e.to_string())
        };

        // Populate tasks (SQLite), calculator (state.json), and an external KV plugin
        state
            .module_dbs
            .with_db(&state, "tasks", init_tasks, |conn| {
                conn.execute(
                    "INSERT INTO tasks (id, workspace_id, title, description, status, priority, due_date, tags_json, position, created_at, updated_at)
                     VALUES ('t1', 'ws1', 'Hello, \"World\"', 'line1\nline2', 'todo', 'high', '', '[]', 0, 1, 1)",
                    [],
                )
                .map_err(|e| e.to_string())?;
                Ok(())
            })
            .unwrap();

        write_builtin_plugin_state_json(
            &state,
            "calculator",
            r#"{"sheets":[{"id":"s1","title":"Budget","content":"2+2","updatedAt":10}],"history":[{"id":"h1","expression":"2+2","result":"4","timestamp":11}]}"#,
        )
        .unwrap();

        {
            let main_conn = state.db.lock().unwrap();
            main_conn
                .execute(
                    "INSERT INTO plugin_kv (plugin_id, key, value_json, updated_at)
                     VALUES ('com.example.demo', 'count', '42', 100)",
                    [],
                )
                .unwrap();
        }

        // 1. Usage inspection lists all three plugins with non-zero bytes
        let usage = collect_plugin_data_usage(&state).unwrap();
        let tasks_u = usage.iter().find(|u| u.id == "tasks").unwrap();
        assert!(tasks_u.has_db && tasks_u.size_bytes > 0);
        let calc_u = usage.iter().find(|u| u.id == "calculator").unwrap();
        assert!(calc_u.has_state_json && calc_u.size_bytes > 0);
        let kv_u = usage.iter().find(|u| u.id == "com.example.demo").unwrap();
        assert_eq!(kv_u.kv_entries, 1);

        // 2. Generic export refuses raw Vault export without password
        let vault_exp = export_plugin_data_impl(
            &state,
            "vault",
            "json",
            &base.join("vault.json").to_string_lossy(),
        );
        assert!(vault_exp.is_err());

        // 3. Export tasks as JSON & RFC-4180 CSV
        let tasks_json = base.join("tasks.json");
        let res_j =
            export_plugin_data_impl(&state, "tasks", "json", &tasks_json.to_string_lossy())
                .unwrap();
        assert_eq!(res_j.record_count, 1);
        let parsed_j: serde_json::Value =
            serde_json::from_str(&fs::read_to_string(&tasks_json).unwrap()).unwrap();
        assert_eq!(parsed_j["pluginId"], "tasks");
        assert_eq!(parsed_j["tables"]["tasks"][0]["title"], "Hello, \"World\"");

        let tasks_csv = base.join("tasks.csv");
        let res_c =
            export_plugin_data_impl(&state, "tasks", "csv", &tasks_csv.to_string_lossy()).unwrap();
        assert_eq!(res_c.record_count, 1);
        let csv_raw = fs::read_to_string(&tasks_csv).unwrap();
        assert!(csv_raw.contains("\"Hello, \"\"World\"\"\""));

        // 4. Export calculator as CSV (sheets + history)
        let calc_csv = base.join("calc.csv");
        let res_calc =
            export_plugin_data_impl(&state, "calculator", "csv", &calc_csv.to_string_lossy())
                .unwrap();
        assert_eq!(res_calc.record_count, 2);
        let calc_raw = fs::read_to_string(&calc_csv).unwrap();
        assert!(calc_raw.contains("sheet,s1,Budget,2+2,10"));
        assert!(calc_raw.contains("history,h1,2+2,4,11"));

        // 5. Vault clear requires exact WIPE VAULT confirmation
        assert!(clear_plugin_data_impl(&state, "vault", None).is_err());
        assert!(clear_plugin_data_impl(&state, "vault", Some("wrong")).is_err());

        // 6. Clear open SQLite plugin ("tasks") and KV plugin ("com.example.demo") cleanly on Windows
        clear_plugin_data_impl(&state, "tasks", None).unwrap();
        assert!(!ModuleDbRegistry::db_path(&state, "tasks").exists());
        clear_plugin_data_impl(&state, "com.example.demo", None).unwrap();

        let usage_after = collect_plugin_data_usage(&state).unwrap();
        assert!(usage_after.iter().all(|u| u.id != "tasks" && u.id != "com.example.demo"));
        assert!(usage_after.iter().any(|u| u.id == "calculator"));

        drop(state);
        let _ = fs::remove_dir_all(&base);
    }
}
