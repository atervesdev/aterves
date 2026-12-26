use std::collections::BTreeMap;
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::Path;

use rusqlite::{params, params_from_iter};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

use crate::core::db::{now_unix, AppState};
use crate::core::plugin_host::{is_valid_plugin_id, validate_plugin_sql};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginKvBackupEntry {
    pub key: String,
    pub value_json: String,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginTableBackupEntry {
    pub create_sql: String,
    pub rows: Vec<serde_json::Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginDataBackupEntry {
    pub plugin_id: String,
    #[serde(default)]
    pub kv: Vec<PluginKvBackupEntry>,
    #[serde(default)]
    pub tables: BTreeMap<String, PluginTableBackupEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupBundle {
    pub schema_version: u32,
    pub exported_at: i64,
    pub scope: String,
    pub workspaces: Vec<serde_json::Value>,
    pub files: Vec<serde_json::Value>,
    pub virtual_folders: Vec<serde_json::Value>,
    pub notes: Vec<serde_json::Value>,
    pub moodboards: Vec<serde_json::Value>,
    pub moodboard_items: Vec<serde_json::Value>,
    #[serde(default)]
    pub plugin_data: Vec<PluginDataBackupEntry>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupExportResultDto {
    pub path: String,
    pub format: String,
    pub size_bytes: u64,
    pub counts: BackupCountsDto,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct BackupCountsDto {
    pub workspaces: usize,
    pub files: usize,
    pub notes: usize,
    pub moodboards: usize,
    pub moodboard_items: usize,
    pub plugin_records: usize,
}

fn is_safe_sql_ident(ident: &str) -> bool {
    !ident.is_empty()
        && ident.len() <= 128
        && ident
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_')
        && !ident.starts_with("sqlite_")
}

fn collect_generic_plugin_backups(state: &AppState) -> Result<(Vec<PluginDataBackupEntry>, usize), String> {
    let mut by_plugin: BTreeMap<String, PluginDataBackupEntry> = BTreeMap::new();
    let mut total_records = 0usize;

    // 1. Collect plugin_kv rows from main DB (skipping E2EE vault)
    {
        let conn = state.db.lock().map_err(|e| e.to_string())?;
        if let Ok(mut stmt) =
            conn.prepare("SELECT plugin_id, key, value_json, updated_at FROM plugin_kv ORDER BY plugin_id, key")
        {
            if let Ok(rows) = stmt.query_map([], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    PluginKvBackupEntry {
                        key: row.get(1)?,
                        value_json: row.get(2)?,
                        updated_at: row.get(3)?,
                    },
                ))
            }) {
                for (pid, kv) in rows.flatten() {
                    if pid == "vault" || !is_valid_plugin_id(&pid) {
                        continue;
                    }
                    total_records += 1;
                    by_plugin
                        .entry(pid.clone())
                        .or_insert_with(|| PluginDataBackupEntry {
                            plugin_id: pid,
                            kv: Vec::new(),
                            tables: BTreeMap::new(),
                        })
                        .kv
                        .push(kv);
                }
            }
        };
    }

    // 2. Snapshot isolated per-plugin SQLite databases under .aterves/plugin_data/<id>/plugin.db
    // (skipping E2EE vault which uses encrypted export)
    if state.current_root_dir().is_some() {
        let plugin_data_root = state.current_app_data_dir().join("plugin_data");
        if let Ok(entries) = fs::read_dir(&plugin_data_root) {
            for entry in entries.flatten() {
                let p = entry.path();
                if !p.is_dir() {
                    continue;
                }
                let pid = entry.file_name().to_string_lossy().to_string();
                if pid == "vault" || !is_valid_plugin_id(&pid) {
                    continue;
                }
                let db_path = p.join("plugin.db");
                if !db_path.is_file() {
                    continue;
                }
                let tables_res = state.module_dbs.with_db_if_exists(
                    state,
                    &pid,
                    |_| Ok(()),
                    |pconn| {
                        let mut tables = BTreeMap::new();
                        let mut stmt = pconn
                            .prepare(
                                "SELECT name, sql FROM sqlite_master
                                 WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND sql IS NOT NULL
                                 ORDER BY name",
                            )
                            .map_err(|e| e.to_string())?;
                        let defs: Vec<(String, String)> = stmt
                            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
                            .map_err(|e| e.to_string())?
                            .flatten()
                            .collect();
                        for (tname, create_sql) in defs {
                            if !is_safe_sql_ident(&tname) {
                                continue;
                            }
                            let rows = query_rows_as_json(
                                pconn,
                                &format!("SELECT * FROM \"{tname}\""),
                                None,
                            )?;
                            tables.insert(tname, PluginTableBackupEntry { create_sql, rows });
                        }
                        Ok(tables)
                    },
                )?;

                if let Some(tables) = tables_res {
                    let row_sum: usize = tables.values().map(|t| t.rows.len()).sum();
                    if !tables.is_empty() {
                        total_records += row_sum;
                        let slot = by_plugin
                            .entry(pid.clone())
                            .or_insert_with(|| PluginDataBackupEntry {
                                plugin_id: pid,
                                kv: Vec::new(),
                                tables: BTreeMap::new(),
                            });
                        slot.tables = tables;
                    }
                }
            }
        }
    }

    Ok((by_plugin.into_values().collect(), total_records))
}

fn json_to_sql_param(v: &serde_json::Value) -> rusqlite::types::Value {
    match v {
        serde_json::Value::Null => rusqlite::types::Value::Null,
        serde_json::Value::Bool(b) => rusqlite::types::Value::Integer(if *b { 1 } else { 0 }),
        serde_json::Value::Number(n) => {
            if let Some(i) = n.as_i64() {
                rusqlite::types::Value::Integer(i)
            } else if let Some(f) = n.as_f64() {
                rusqlite::types::Value::Real(f)
            } else {
                rusqlite::types::Value::Null
            }
        }
        serde_json::Value::String(s) => rusqlite::types::Value::Text(s.clone()),
        other => rusqlite::types::Value::Text(other.to_string()),
    }
}

fn restore_generic_plugin_backups(
    state: &AppState,
    entries: &[PluginDataBackupEntry],
) -> Result<usize, String> {
    let mut restored = 0usize;

    for entry in entries {
        if entry.plugin_id == "vault" || !is_valid_plugin_id(&entry.plugin_id) {
            continue;
        }

        if !entry.kv.is_empty() {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            for kv in &entry.kv {
                if let Ok(n) = conn.execute(
                    "INSERT OR IGNORE INTO plugin_kv (plugin_id, key, value_json, updated_at)
                     VALUES (?1, ?2, ?3, ?4)",
                    params![&entry.plugin_id, &kv.key, &kv.value_json, kv.updated_at],
                ) {
                    restored += n;
                }
            }
        }

        if !entry.tables.is_empty() {
            let pid = entry.plugin_id.clone();
            let count = state.module_dbs.with_db(state, &pid, |_| Ok(()), |pconn| {
                let mut local_count = 0usize;
                pconn
                    .execute_batch("BEGIN IMMEDIATE;")
                    .map_err(|e| e.to_string())?;

                for (tname, tbl) in &entry.tables {
                    if !is_safe_sql_ident(tname) {
                        continue;
                    }
                    let create_sql = tbl
                        .create_sql
                        .replacen("CREATE TABLE ", "CREATE TABLE IF NOT EXISTS ", 1);
                    if validate_plugin_sql(&create_sql).is_ok() {
                        let _ = pconn.execute(&create_sql, []);
                    }

                    for row in &tbl.rows {
                        let Some(obj) = row.as_object() else {
                            continue;
                        };
                        let cols: Vec<&String> = obj
                            .keys()
                            .filter(|k| is_safe_sql_ident(k))
                            .collect();
                        if cols.is_empty() {
                            continue;
                        }
                        let col_list = cols
                            .iter()
                            .map(|c| format!("\"{c}\""))
                            .collect::<Vec<_>>()
                            .join(", ");
                        let placeholders = (1..=cols.len())
                            .map(|i| format!("?{i}"))
                            .collect::<Vec<_>>()
                            .join(", ");
                        let sql = format!(
                            "INSERT OR IGNORE INTO \"{tname}\" ({col_list}) VALUES ({placeholders})"
                        );
                        let vals: Vec<rusqlite::types::Value> = cols
                            .iter()
                            .map(|c| json_to_sql_param(&obj[*c]))
                            .collect();
                        if let Ok(n) = pconn.execute(&sql, params_from_iter(vals.iter())) {
                            local_count += n;
                        }
                    }
                }

                pconn.execute_batch("COMMIT;").map_err(|e| e.to_string())?;
                Ok(local_count)
            })?;
            restored += count;
        }
    }

    Ok(restored)
}

fn query_rows_as_json(
    conn: &rusqlite::Connection,
    sql: &str,
    ws_filter: Option<&str>,
) -> Result<Vec<serde_json::Value>, String> {
    let mut stmt = conn.prepare(sql).map_err(|e| format!("SQL error: {e}"))?;
    let col_names: Vec<String> = stmt.column_names().iter().map(|s| s.to_string()).collect();

    let mapper = |row: &rusqlite::Row<'_>| -> rusqlite::Result<serde_json::Value> {
        let mut map = serde_json::Map::new();
        for (idx, name) in col_names.iter().enumerate() {
            let val = match row.get_ref(idx)? {
                rusqlite::types::ValueRef::Null => serde_json::Value::Null,
                rusqlite::types::ValueRef::Integer(i) => serde_json::json!(i),
                rusqlite::types::ValueRef::Real(f) => serde_json::json!(f),
                rusqlite::types::ValueRef::Text(t) => {
                    serde_json::Value::String(String::from_utf8_lossy(t).to_string())
                }
                rusqlite::types::ValueRef::Blob(b) => serde_json::json!(b.len()),
            };
            map.insert(name.clone(), val);
        }
        Ok(serde_json::Value::Object(map))
    };

    let mut out = Vec::new();
    if let Some(ws) = ws_filter {
        let rows = stmt
            .query_map(params![ws], mapper)
            .map_err(|e| e.to_string())?;
        for r in rows.flatten() {
            out.push(r);
        }
    } else {
        let rows = stmt.query_map([], mapper).map_err(|e| e.to_string())?;
        for r in rows.flatten() {
            out.push(r);
        }
    }
    Ok(out)
}

#[tauri::command]
pub async fn export_workspace_backup(
    app: AppHandle,
    workspace_id: Option<String>,
    dest_path: String,
    format: Option<String>,
) -> Result<BackupExportResultDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let (counts, bundle) = {
            let ws_opt = workspace_id
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty());
            let ws_ref = ws_opt.as_deref();

            let (workspaces, files, virtual_folders, notes, moodboards, moodboard_items) = {
                let conn = state.db.lock().map_err(|e| e.to_string())?;

                let workspaces = if ws_ref.is_some() {
                    query_rows_as_json(&conn, "SELECT id, name, jp_label, path, memo, created_at, auto_tag_enabled, organization_mode FROM workspaces WHERE id = ?1", ws_ref)?
                } else {
                    query_rows_as_json(&conn, "SELECT id, name, jp_label, path, memo, created_at, auto_tag_enabled, organization_mode FROM workspaces", None)?
                };

                let files = if ws_ref.is_some() {
                    query_rows_as_json(&conn, "SELECT id, workspace_id, rel_path, tags_json, note, media_json, updated_at, virtual_folder FROM files WHERE workspace_id = ?1", ws_ref)?
                } else {
                    query_rows_as_json(&conn, "SELECT id, workspace_id, rel_path, tags_json, note, media_json, updated_at, virtual_folder FROM files", None)?
                };

                let virtual_folders = if ws_ref.is_some() {
                    query_rows_as_json(&conn, "SELECT id, workspace_id, path, created_at FROM virtual_folders WHERE workspace_id = ?1", ws_ref)?
                } else {
                    query_rows_as_json(&conn, "SELECT id, workspace_id, path, created_at FROM virtual_folders", None)?
                };

                let notes = if ws_ref.is_some() {
                    query_rows_as_json(&conn, "SELECT id, workspace_id, title, content, pinned, color, created_at, updated_at FROM notes WHERE workspace_id = ?1 OR workspace_id = ''", ws_ref)?
                } else {
                    query_rows_as_json(&conn, "SELECT id, workspace_id, title, content, pinned, color, created_at, updated_at FROM notes", None)?
                };

                let moodboards = if ws_ref.is_some() {
                    query_rows_as_json(&conn, "SELECT id, workspace_id, name, pan_x, pan_y, zoom, created_at, updated_at FROM moodboards WHERE workspace_id = ?1 OR workspace_id = ''", ws_ref)?
                } else {
                    query_rows_as_json(&conn, "SELECT id, workspace_id, name, pan_x, pan_y, zoom, created_at, updated_at FROM moodboards", None)?
                };

                let moodboard_items = if ws_ref.is_some() {
                    query_rows_as_json(&conn, "SELECT id, board_id, workspace_id, kind, title, content, asset_path, ext, size_bytes, x, y, width, height, z_index, meta_json, created_at, updated_at FROM moodboard_items WHERE workspace_id = ?1 OR workspace_id = ''", ws_ref)?
                } else {
                    query_rows_as_json(&conn, "SELECT id, board_id, workspace_id, kind, title, content, asset_path, ext, size_bytes, x, y, width, height, z_index, meta_json, created_at, updated_at FROM moodboard_items", None)?
                };

                (workspaces, files, virtual_folders, notes, moodboards, moodboard_items)
            };

            let (plugin_data, plugin_records) = collect_generic_plugin_backups(&state)?;

            let counts = BackupCountsDto {
                workspaces: workspaces.len(),
                files: files.len(),
                notes: notes.len(),
                moodboards: moodboards.len(),
                moodboard_items: moodboard_items.len(),
                plugin_records,
            };

            let bundle = BackupBundle {
                schema_version: 3,
                exported_at: now_unix(),
                scope: ws_opt.unwrap_or_else(|| "all".into()),
                workspaces,
                files,
                virtual_folders,
                notes,
                moodboards,
                moodboard_items,
                plugin_data,
            };
            (counts, bundle)
        };

        // Serialize and write backup file WITHOUT holding the DB lock
        let json_pretty =
            serde_json::to_string_pretty(&bundle).map_err(|e| format!("JSON serialize error: {e}"))?;

        let fmt = format
            .unwrap_or_else(|| {
                if dest_path.to_lowercase().ends_with(".zip") {
                    "zip".into()
                } else {
                    "json".into()
                }
            })
            .to_lowercase();

        let out_path = Path::new(&dest_path);
        if let Some(parent) = out_path.parent() {
            let _ = fs::create_dir_all(parent);
        }

        if fmt == "zip" {
            let file = File::create(out_path).map_err(|e| format!("failed to create zip: {e}"))?;
            let mut zip = ZipWriter::new(file);
            let opts = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
            zip.start_file("aterves-backup.json", opts)
                .map_err(|e| e.to_string())?;
            zip.write_all(json_pretty.as_bytes())
                .map_err(|e| e.to_string())?;
            zip.finish().map_err(|e| e.to_string())?;
        } else {
            fs::write(out_path, json_pretty.as_bytes())
                .map_err(|e| format!("failed to write backup file: {e}"))?;
        }

        let size_bytes = fs::metadata(out_path).map(|m| m.len()).unwrap_or(0);
        Ok(BackupExportResultDto {
            path: dest_path,
            format: fmt,
            size_bytes,
            counts,
        })
    })
    .await
    .map_err(|e| format!("backup export task failed: {e}"))?
}

fn s_val(v: &serde_json::Value, key: &str) -> String {
    v.get(key)
        .and_then(|x| x.as_str())
        .unwrap_or("")
        .to_string()
}

fn i_val(v: &serde_json::Value, key: &str, default: i64) -> i64 {
    v.get(key).and_then(|x| x.as_i64()).unwrap_or(default)
}

fn f_val(v: &serde_json::Value, key: &str, default: f64) -> f64 {
    v.get(key).and_then(|x| x.as_f64()).unwrap_or(default)
}

#[tauri::command]
pub async fn import_workspace_backup(
    app: AppHandle,
    source_path: String,
) -> Result<BackupCountsDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        import_workspace_backup_sync(state, source_path)
    })
    .await
    .map_err(|e| format!("backup import task failed: {e}"))?
}

fn import_workspace_backup_sync(
    state: tauri::State<'_, AppState>,
    source_path: String,
) -> Result<BackupCountsDto, String> {
    let p = Path::new(&source_path);
    if !p.is_file() {
        return Err("backup file not found".into());
    }

    let json_text = if source_path.to_lowercase().ends_with(".zip") {
        let file = File::open(p).map_err(|e| format!("failed to open zip: {e}"))?;
        let mut archive = ZipArchive::new(file).map_err(|e| format!("invalid zip: {e}"))?;
        let mut entry = archive
            .by_name("aterves-backup.json")
            .map_err(|_| "zip archive does not contain aterves-backup.json".to_string())?;
        let mut buf = String::new();
        entry
            .read_to_string(&mut buf)
            .map_err(|e| format!("failed to read backup json: {e}"))?;
        buf
    } else {
        fs::read_to_string(p).map_err(|e| format!("failed to read backup file: {e}"))?
    };

    let bundle: BackupBundle =
        serde_json::from_str(&json_text).map_err(|e| format!("invalid backup JSON: {e}"))?;

    let mut conn = state.db.lock().map_err(|e| e.to_string())?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    let mut counts = BackupCountsDto::default();

    for w in &bundle.workspaces {
        if let Ok(n) = tx.execute(
            "INSERT OR IGNORE INTO workspaces (id, name, jp_label, path, memo, created_at, auto_tag_enabled, organization_mode)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![
                s_val(w, "id"),
                s_val(w, "name"),
                s_val(w, "jp_label"),
                s_val(w, "path"),
                s_val(w, "memo"),
                i_val(w, "created_at", now_unix()),
                i_val(w, "auto_tag_enabled", -1),
                if s_val(w, "organization_mode").is_empty() { "folder".into() } else { s_val(w, "organization_mode") }
            ],
        ) {
            counts.workspaces += n;
        }
    }

    for f in &bundle.files {
        let media = f.get("media_json").and_then(|x| x.as_str()).map(|s| s.to_string());
        if let Ok(n) = tx.execute(
            "INSERT OR IGNORE INTO files (id, workspace_id, rel_path, tags_json, note, media_json, updated_at, virtual_folder)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![
                s_val(f, "id"),
                s_val(f, "workspace_id"),
                s_val(f, "rel_path"),
                if s_val(f, "tags_json").is_empty() { "[]".into() } else { s_val(f, "tags_json") },
                s_val(f, "note"),
                media,
                i_val(f, "updated_at", now_unix()),
                s_val(f, "virtual_folder")
            ],
        ) {
            counts.files += n;
        }
    }

    for vf in &bundle.virtual_folders {
        let _ = tx.execute(
            "INSERT OR IGNORE INTO virtual_folders (id, workspace_id, path, created_at) VALUES (?1, ?2, ?3, ?4)",
            params![s_val(vf, "id"), s_val(vf, "workspace_id"), s_val(vf, "path"), i_val(vf, "created_at", now_unix())],
        );
    }

    for n_item in &bundle.notes {
        if let Ok(n) = tx.execute(
            "INSERT OR IGNORE INTO notes (id, workspace_id, title, content, pinned, color, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![
                s_val(n_item, "id"),
                s_val(n_item, "workspace_id"),
                s_val(n_item, "title"),
                s_val(n_item, "content"),
                i_val(n_item, "pinned", 0),
                if s_val(n_item, "color").is_empty() { "paper".into() } else { s_val(n_item, "color") },
                i_val(n_item, "created_at", now_unix()),
                i_val(n_item, "updated_at", now_unix())
            ],
        ) {
            counts.notes += n;
        }
    }

    for mb in &bundle.moodboards {
        if let Ok(n) = tx.execute(
            "INSERT OR IGNORE INTO moodboards (id, workspace_id, name, pan_x, pan_y, zoom, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![
                s_val(mb, "id"),
                s_val(mb, "workspace_id"),
                s_val(mb, "name"),
                f_val(mb, "pan_x", 0.0),
                f_val(mb, "pan_y", 0.0),
                f_val(mb, "zoom", 1.0),
                i_val(mb, "created_at", now_unix()),
                i_val(mb, "updated_at", now_unix())
            ],
        ) {
            counts.moodboards += n;
        }
    }

    for mi in &bundle.moodboard_items {
        if let Ok(n) = tx.execute(
            "INSERT OR IGNORE INTO moodboard_items (id, board_id, workspace_id, kind, title, content, asset_path, ext, size_bytes, x, y, width, height, z_index, meta_json, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17)",
            params![
                s_val(mi, "id"),
                s_val(mi, "board_id"),
                s_val(mi, "workspace_id"),
                s_val(mi, "kind"),
                s_val(mi, "title"),
                s_val(mi, "content"),
                s_val(mi, "asset_path"),
                s_val(mi, "ext"),
                i_val(mi, "size_bytes", 0),
                f_val(mi, "x", 0.0),
                f_val(mi, "y", 0.0),
                f_val(mi, "width", 260.0),
                f_val(mi, "height", 180.0),
                i_val(mi, "z_index", 1),
                if s_val(mi, "meta_json").is_empty() { "{}".into() } else { s_val(mi, "meta_json") },
                i_val(mi, "created_at", now_unix()),
                i_val(mi, "updated_at", now_unix())
            ],
        ) {
            counts.moodboard_items += n;
        }
    }

    // Commit core tables into aterves.db and release lock before restoring isolated plugin databases
    tx.commit()
        .map_err(|e| format!("failed to commit core backup import: {e}"))?;
    drop(conn);

    if !bundle.plugin_data.is_empty() {
        counts.plugin_records += restore_generic_plugin_backups(&state, &bundle.plugin_data)?;
    }

    Ok(counts)
}
