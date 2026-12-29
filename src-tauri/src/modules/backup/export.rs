use std::collections::BTreeMap;
use std::fs::{self, File};
use std::io::Write;
use std::path::Path;

use rusqlite::params;
use tauri::{AppHandle, Manager};
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipWriter};

use crate::core::db::{now_unix, AppState};
use crate::core::plugin_host::is_valid_plugin_id;

use super::dto::{
    is_safe_sql_ident, BackupBundle, BackupCountsDto, BackupExportResultDto,
    PluginDataBackupEntry, PluginKvBackupEntry, PluginTableBackupEntry,
};

fn collect_generic_plugin_backups(
    state: &AppState,
) -> Result<(Vec<PluginDataBackupEntry>, usize), String> {
    let mut by_plugin: BTreeMap<String, PluginDataBackupEntry> = BTreeMap::new();
    let mut total_records = 0usize;

    // 1. Collect plugin_kv rows from main DB (skipping E2EE vault)
    {
        let conn = state.db.lock().map_err(|e| e.to_string())?;
        if let Ok(mut stmt) = conn.prepare(
            "SELECT plugin_id, key, value_json, updated_at FROM plugin_kv ORDER BY plugin_id, key",
        ) {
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

pub(crate) fn export_workspace_backup_impl(
    state: &AppState,
    workspace_id: Option<String>,
    dest_path: String,
    format: Option<String>,
) -> Result<BackupExportResultDto, String> {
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
        let json_pretty = serde_json::to_string_pretty(&bundle)
            .map_err(|e| format!("JSON serialize error: {e}"))?;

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
        export_workspace_backup_impl(&state, workspace_id, dest_path, format)
    })
    .await
    .map_err(|e| format!("backup export task failed: {e}"))?
}
