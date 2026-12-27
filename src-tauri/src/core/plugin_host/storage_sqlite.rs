#[cfg(test)]
use std::fs;
#[cfg(test)]
use std::path::Path;

use rusqlite::config::DbConfig;
use rusqlite::limits::Limit;
use rusqlite::types::Value as SqlValue;
use rusqlite::{params_from_iter, Connection};
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::core::db::AppState;

use super::manifest::require_plugin_permission;

const MAX_DB_SQL_BYTES: usize = 64 * 1024; // 64 KiB
const MAX_DB_QUERY_ROWS: usize = 10_000;
const MAX_DB_TX_STATEMENTS: usize = 256;

// ============================================================================
// Per-Plugin Isolated SQLite (storage:sqlite -> .aterves/plugin_data/<id>/plugin.db)
// ============================================================================

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginDbStatement {
    pub sql: String,
    #[serde(default)]
    pub params: Vec<serde_json::Value>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginDbExecResult {
    pub rows_affected: usize,
    pub last_insert_rowid: i64,
}

/// Strips SQL comments and single/double-quoted literals to inspect top-level SQL keywords safely.
fn strip_sql_comments_and_literals(sql: &str) -> String {
    let bytes = sql.as_bytes();
    let len = bytes.len();
    let mut i = 0;
    let mut out = String::with_capacity(len);
    while i < len {
        // Line comment --
        if bytes[i] == b'-' && i + 1 < len && bytes[i + 1] == b'-' {
            out.push(' ');
            i += 2;
            while i < len && bytes[i] != b'\n' {
                i += 1;
            }
            continue;
        }
        // Block comment /* ... */
        if bytes[i] == b'/' && i + 1 < len && bytes[i + 1] == b'*' {
            out.push(' ');
            i += 2;
            while i + 1 < len && !(bytes[i] == b'*' && bytes[i + 1] == b'/') {
                i += 1;
            }
            i = (i + 2).min(len);
            continue;
        }
        // Single-quoted string literal
        if bytes[i] == b'\'' {
            out.push(' ');
            i += 1;
            while i < len {
                if bytes[i] == b'\'' {
                    i += 1;
                    if i < len && bytes[i] == b'\'' {
                        i += 1;
                        continue;
                    }
                    break;
                }
                i += 1;
            }
            continue;
        }
        out.push(bytes[i] as char);
        i += 1;
    }
    out
}

pub(crate) fn validate_plugin_sql(sql: &str) -> Result<&str, String> {
    let trimmed = sql.trim();
    if trimmed.is_empty() {
        return Err("SQL statement cannot be empty".to_string());
    }
    if trimmed.len() > MAX_DB_SQL_BYTES {
        return Err("SQL statement exceeds 64 KiB limit".to_string());
    }

    let cleaned = strip_sql_comments_and_literals(trimmed);
    let tokens: Vec<String> = cleaned
        .split(|c: char| !c.is_ascii_alphanumeric() && c != '_')
        .filter(|t| !t.is_empty())
        .map(|t| t.to_ascii_uppercase())
        .collect();

    if tokens.is_empty() {
        return Err("SQL statement contains no executable tokens".to_string());
    }

    for tok in &tokens {
        match tok.as_str() {
            "ATTACH" | "DETACH" | "PRAGMA" | "LOAD_EXTENSION" => {
                return Err(format!(
                    "SQL keyword '{tok}' is not permitted in plugin databases"
                ));
            }
            _ => {}
        }
    }
    if tokens.first().map(String::as_str) == Some("VACUUM")
        && tokens.iter().any(|t| t == "INTO")
    {
        return Err("VACUUM INTO is not permitted in plugin databases".to_string());
    }

    Ok(trimmed)
}

fn init_plugin_db_defensive(conn: &Connection) -> Result<(), String> {
    conn.set_db_config(DbConfig::SQLITE_DBCONFIG_DEFENSIVE, true)
        .map_err(|e| format!("Failed to enable defensive SQLite mode: {e}"))?;
    conn.set_limit(Limit::SQLITE_LIMIT_ATTACHED, 0);
    Ok(())
}

#[cfg(test)]
pub(super) fn open_plugin_sqlite(db_path: &Path) -> Result<Connection, String> {
    if let Some(parent) = db_path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create plugin data directory: {e}"))?;
    }
    let conn = Connection::open(db_path)
        .map_err(|e| format!("Failed to open plugin SQLite database: {e}"))?;
    crate::core::module_db::apply_base_pragmas(&conn)?;
    init_plugin_db_defensive(&conn)?;
    Ok(conn)
}

fn json_to_sql_value(v: &serde_json::Value) -> Result<SqlValue, String> {
    match v {
        serde_json::Value::Null => Ok(SqlValue::Null),
        serde_json::Value::Bool(b) => Ok(SqlValue::Integer(if *b { 1 } else { 0 })),
        serde_json::Value::Number(n) => {
            if let Some(i) = n.as_i64() {
                Ok(SqlValue::Integer(i))
            } else if let Some(u) = n.as_u64() {
                i64::try_from(u)
                    .map(SqlValue::Integer)
                    .or_else(|_| Ok(SqlValue::Real(u as f64)))
            } else if let Some(f) = n.as_f64() {
                Ok(SqlValue::Real(f))
            } else {
                Err("Unsupported numeric parameter value".to_string())
            }
        }
        serde_json::Value::String(s) => Ok(SqlValue::Text(s.clone())),
        serde_json::Value::Array(_) | serde_json::Value::Object(_) => {
            Ok(SqlValue::Text(v.to_string()))
        }
    }
}

fn convert_json_params(params: &[serde_json::Value]) -> Result<Vec<SqlValue>, String> {
    params.iter().map(json_to_sql_value).collect()
}

pub(super) fn execute_plugin_db_statement(
    conn: &Connection,
    sql: &str,
    params: &[serde_json::Value],
) -> Result<PluginDbExecResult, String> {
    let valid_sql = validate_plugin_sql(sql)?;
    let bound = convert_json_params(params)?;
    let mut stmt = conn
        .prepare(valid_sql)
        .map_err(|e| format!("Plugin SQL prepare error: {e}"))?;
    let rows_affected = stmt
        .execute(params_from_iter(bound.iter()))
        .map_err(|e| format!("Plugin SQL execute error: {e}"))?;
    Ok(PluginDbExecResult {
        rows_affected,
        last_insert_rowid: conn.last_insert_rowid(),
    })
}

pub(super) fn query_plugin_db_rows(
    conn: &Connection,
    sql: &str,
    params: &[serde_json::Value],
) -> Result<Vec<serde_json::Map<String, serde_json::Value>>, String> {
    let valid_sql = validate_plugin_sql(sql)?;
    let bound = convert_json_params(params)?;
    let mut stmt = conn
        .prepare(valid_sql)
        .map_err(|e| format!("Plugin SQL prepare error: {e}"))?;
    let col_names: Vec<String> = stmt.column_names().iter().map(|s| s.to_string()).collect();

    let mut rows = stmt
        .query(params_from_iter(bound.iter()))
        .map_err(|e| format!("Plugin SQL query error: {e}"))?;

    let mut out = Vec::new();
    while let Some(row) = rows
        .next()
        .map_err(|e| format!("Plugin SQL row read error: {e}"))?
    {
        if out.len() >= MAX_DB_QUERY_ROWS {
            return Err(format!(
                "Plugin SQL query exceeded maximum row limit ({MAX_DB_QUERY_ROWS})"
            ));
        }
        let mut map = serde_json::Map::with_capacity(col_names.len());
        for (idx, name) in col_names.iter().enumerate() {
            let val = match row.get_ref(idx).map_err(|e| e.to_string())? {
                rusqlite::types::ValueRef::Null => serde_json::Value::Null,
                rusqlite::types::ValueRef::Integer(i) => serde_json::json!(i),
                rusqlite::types::ValueRef::Real(f) => serde_json::json!(f),
                rusqlite::types::ValueRef::Text(t) => {
                    serde_json::Value::String(String::from_utf8_lossy(t).into_owned())
                }
                rusqlite::types::ValueRef::Blob(b) => {
                    serde_json::Value::Array(b.iter().map(|byte| serde_json::json!(*byte)).collect())
                }
            };
            map.insert(name.clone(), val);
        }
        out.push(map);
    }
    Ok(out)
}

pub(super) fn run_plugin_db_transaction(
    conn: &Connection,
    statements: &[PluginDbStatement],
) -> Result<Vec<PluginDbExecResult>, String> {
    if statements.len() > MAX_DB_TX_STATEMENTS {
        return Err(format!(
            "Plugin SQL transaction exceeds limit ({MAX_DB_TX_STATEMENTS} statements)"
        ));
    }
    conn.execute_batch("BEGIN IMMEDIATE;")
        .map_err(|e| format!("Failed to begin plugin SQL transaction: {e}"))?;

    let mut results = Vec::with_capacity(statements.len());
    for st in statements {
        match execute_plugin_db_statement(conn, &st.sql, &st.params) {
            Ok(res) => results.push(res),
            Err(e) => {
                let _ = conn.execute_batch("ROLLBACK;");
                return Err(e);
            }
        }
    }

    conn.execute_batch("COMMIT;")
        .map_err(|e| format!("Failed to commit plugin SQL transaction: {e}"))?;
    Ok(results)
}

#[tauri::command]
pub fn plugin_db_execute(
    state: State<'_, AppState>,
    plugin_id: String,
    sql: String,
    params: Option<Vec<serde_json::Value>>,
) -> Result<PluginDbExecResult, String> {
    require_plugin_permission(&plugin_id, "storage:sqlite")?;
    state
        .module_dbs
        .with_db(&state, &plugin_id, init_plugin_db_defensive, |conn| {
            execute_plugin_db_statement(conn, &sql, params.as_deref().unwrap_or(&[]))
        })
}

#[tauri::command]
pub fn plugin_db_query(
    state: State<'_, AppState>,
    plugin_id: String,
    sql: String,
    params: Option<Vec<serde_json::Value>>,
) -> Result<Vec<serde_json::Map<String, serde_json::Value>>, String> {
    require_plugin_permission(&plugin_id, "storage:sqlite")?;
    state
        .module_dbs
        .with_db(&state, &plugin_id, init_plugin_db_defensive, |conn| {
            query_plugin_db_rows(conn, &sql, params.as_deref().unwrap_or(&[]))
        })
}

#[tauri::command]
pub fn plugin_db_transaction(
    state: State<'_, AppState>,
    plugin_id: String,
    statements: Vec<PluginDbStatement>,
) -> Result<Vec<PluginDbExecResult>, String> {
    require_plugin_permission(&plugin_id, "storage:sqlite")?;
    state
        .module_dbs
        .with_db(&state, &plugin_id, init_plugin_db_defensive, |conn| {
            run_plugin_db_transaction(conn, &statements)
        })
}
