use std::fs::{self, File};
use std::io::Read;
use std::path::Path;

use rusqlite::{params, params_from_iter};
use tauri::{AppHandle, Manager};
use zip::ZipArchive;

use crate::core::db::{now_unix, AppState};
use crate::core::plugin_host::{is_valid_plugin_id, validate_plugin_sql};

use super::dto::{is_safe_sql_ident, BackupBundle, BackupCountsDto, PluginDataBackupEntry};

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
                        let cols: Vec<&String> =
                            obj.keys().filter(|k| is_safe_sql_ident(k)).collect();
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
        let media = f
            .get("media_json")
            .and_then(|x| x.as_str())
            .map(|s| s.to_string());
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
            params![
                s_val(vf, "id"),
                s_val(vf, "workspace_id"),
                s_val(vf, "path"),
                i_val(vf, "created_at", now_unix())
            ],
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
