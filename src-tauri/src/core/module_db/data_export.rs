use std::collections::{BTreeMap, HashMap};
use std::fs;
use std::path::PathBuf;

use rusqlite::{params, Connection};
use serde::Serialize;
use tauri::State;

use crate::core::db::{now_unix, AppState};

use super::json_state::read_builtin_plugin_state_json;
use super::registry::{apply_base_pragmas, is_valid_module_id, ModuleDbRegistry};

// ============================================================================
// Generic Plugin Data JSON/CSV Export
// ============================================================================

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginDataExportResultDto {
    pub path: String,
    pub format: String,
    pub record_count: usize,
    pub size_bytes: u64,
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
        return Err(
            "Vault data is encrypted. Use vault_export_data with your Master Password.".into(),
        );
    }
    let fmt = match format.trim().to_ascii_lowercase().as_str() {
        "json" => "json",
        "csv" => "csv",
        other => {
            return Err(format!(
                "Unsupported export format '{other}' (use 'json' or 'csv')"
            ))
        }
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
            Some(serde_json::from_str(&raw).unwrap_or_else(|_| serde_json::Value::String(raw)))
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
                let parsed =
                    serde_json::from_str(&v_str).unwrap_or(serde_json::Value::String(v_str));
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
            lines.push(
                cols.iter()
                    .map(|c| csv_escape(c))
                    .collect::<Vec<_>>()
                    .join(","),
            );
            if let Some(rows) = tables_map.get(tbl) {
                for row in rows {
                    let line = cols
                        .iter()
                        .map(|c| {
                            csv_escape(&row.get(c).map(sql_value_to_string).unwrap_or_default())
                        })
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
                    let ts = s
                        .get("updatedAt")
                        .map(sql_value_to_string)
                        .unwrap_or_default();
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
                    let expr = h
                        .get("expression")
                        .map(sql_value_to_string)
                        .unwrap_or_default();
                    let res = h.get("result").map(sql_value_to_string).unwrap_or_default();
                    let ts = h
                        .get("timestamp")
                        .map(sql_value_to_string)
                        .unwrap_or_default();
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
                lines.push(format!(
                    "{},{}",
                    csv_escape(k),
                    csv_escape(&sql_value_to_string(v))
                ));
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
            lines.push(format!("{},{},{}", csv_escape(&k), csv_escape(&v), ts));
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
pub fn export_plugin_data(
    state: State<'_, AppState>,
    plugin_id: String,
    format: String,
    dest_path: String,
) -> Result<PluginDataExportResultDto, String> {
    export_plugin_data_impl(&state, &plugin_id, &format, &dest_path)
}
