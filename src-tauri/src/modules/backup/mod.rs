use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::Path;

use rusqlite::params;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

use crate::core::db::{now_unix, AppState};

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
    pub embedded_youtube: Vec<serde_json::Value>,
    pub tasks: Vec<serde_json::Value>,
    pub color_palettes: Vec<serde_json::Value>,
    pub bookmarks: Vec<serde_json::Value>,
    pub focus_sessions: Vec<serde_json::Value>,
    pub expense_wallets: Vec<serde_json::Value>,
    pub expenses: Vec<serde_json::Value>,
    pub expense_budgets: Vec<serde_json::Value>,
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
    pub youtube: usize,
    pub tasks: usize,
    pub palettes: usize,
    pub bookmarks: usize,
    pub focus_sessions: usize,
    pub expenses: usize,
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

            // Read optional plugins from their isolated SQLite databases (skipping unused plugins cleanly)
            let embedded_youtube = crate::modules::youtube::with_youtube_db_if_exists(&state, |pconn| {
                if ws_ref.is_some() {
                    query_rows_as_json(pconn, "SELECT id, workspace_id, video_id, url, title, note, created_at FROM embedded_youtube WHERE workspace_id = ?1 OR workspace_id = ''", ws_ref)
                } else {
                    query_rows_as_json(pconn, "SELECT id, workspace_id, video_id, url, title, note, created_at FROM embedded_youtube", None)
                }
            })?
            .unwrap_or_default();

            let tasks = crate::modules::tasks::with_tasks_db_if_exists(&state, |pconn| {
                if ws_ref.is_some() {
                    query_rows_as_json(pconn, "SELECT id, workspace_id, title, description, status, priority, due_date, tags_json, position, created_at, updated_at FROM tasks WHERE workspace_id = ?1", ws_ref)
                } else {
                    query_rows_as_json(pconn, "SELECT id, workspace_id, title, description, status, priority, due_date, tags_json, position, created_at, updated_at FROM tasks", None)
                }
            })?
            .unwrap_or_default();

            let color_palettes = crate::modules::swatches::with_swatches_db_if_exists(&state, |pconn| {
                if ws_ref.is_some() {
                    query_rows_as_json(pconn, "SELECT id, workspace_id, name, source_file, swatches_json, note, created_at, updated_at FROM color_palettes WHERE workspace_id = ?1 OR workspace_id = ''", ws_ref)
                } else {
                    query_rows_as_json(pconn, "SELECT id, workspace_id, name, source_file, swatches_json, note, created_at, updated_at FROM color_palettes", None)
                }
            })?
            .unwrap_or_default();

            let bookmarks = crate::modules::bookmarks::with_bookmarks_db_if_exists(&state, |pconn| {
                if ws_ref.is_some() {
                    query_rows_as_json(pconn, "SELECT id, workspace_id, url, title, description, site_name, image_url, favicon_url, category, tags_json, note, snapshot_md, pinned, created_at, updated_at FROM bookmarks WHERE workspace_id = ?1 OR workspace_id = ''", ws_ref)
                } else {
                    query_rows_as_json(pconn, "SELECT id, workspace_id, url, title, description, site_name, image_url, favicon_url, category, tags_json, note, snapshot_md, pinned, created_at, updated_at FROM bookmarks", None)
                }
            })?
            .unwrap_or_default();

            let focus_sessions = crate::modules::focus::with_focus_db_if_exists(&state, |pconn| {
                if ws_ref.is_some() {
                    query_rows_as_json(pconn, "SELECT id, workspace_id, mode, label, duration_sec, completed_sec, completed, started_at, ended_at FROM focus_sessions WHERE workspace_id = ?1", ws_ref)
                } else {
                    query_rows_as_json(pconn, "SELECT id, workspace_id, mode, label, duration_sec, completed_sec, completed, started_at, ended_at FROM focus_sessions", None)
                }
            })?
            .unwrap_or_default();

            let (expense_wallets, expenses, expense_budgets) =
                crate::modules::expenses::with_expenses_db_if_exists(&state, |pconn| {
                    let wallets = query_rows_as_json(pconn, "SELECT id, name, wallet_type, currency, initial_balance, note, archived, created_at, updated_at FROM expense_wallets", None)?;
                    let exp = if ws_ref.is_some() {
                        query_rows_as_json(pconn, "SELECT id, workspace_id, wallet_id, transfer_to_wallet_id, kind, amount, currency, category, title, vendor, date, payment_method, recurring, tags_json, note, receipt_path, receipt_workspace_id, created_at, updated_at FROM expenses WHERE workspace_id = ?1 OR workspace_id = ''", ws_ref)?
                    } else {
                        query_rows_as_json(pconn, "SELECT id, workspace_id, wallet_id, transfer_to_wallet_id, kind, amount, currency, category, title, vendor, date, payment_method, recurring, tags_json, note, receipt_path, receipt_workspace_id, created_at, updated_at FROM expenses", None)?
                    };
                    let budgets = query_rows_as_json(pconn, "SELECT id, scope, month, category, amount, currency, updated_at FROM expense_budgets", None)?;
                    Ok((wallets, exp, budgets))
                })?
                .unwrap_or_default();

            let counts = BackupCountsDto {
                workspaces: workspaces.len(),
                files: files.len(),
                notes: notes.len(),
                moodboards: moodboards.len(),
                moodboard_items: moodboard_items.len(),
                youtube: embedded_youtube.len(),
                tasks: tasks.len(),
                palettes: color_palettes.len(),
                bookmarks: bookmarks.len(),
                focus_sessions: focus_sessions.len(),
                expenses: expenses.len(),
            };

            let bundle = BackupBundle {
                schema_version: 2,
                exported_at: now_unix(),
                scope: ws_opt.unwrap_or_else(|| "all".into()),
                workspaces,
                files,
                virtual_folders,
                notes,
                moodboards,
                moodboard_items,
                embedded_youtube,
                tasks,
                color_palettes,
                bookmarks,
                focus_sessions,
                expense_wallets,
                expenses,
                expense_budgets,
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
            zip.start_file("atelier-backup.json", opts)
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
            .by_name("atelier-backup.json")
            .map_err(|_| "zip archive does not contain atelier-backup.json".to_string())?;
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

    // Commit core tables into atelier.db and release lock before restoring isolated plugin databases
    tx.commit()
        .map_err(|e| format!("failed to commit core backup import: {e}"))?;
    drop(conn);

    if !bundle.embedded_youtube.is_empty() {
        crate::modules::youtube::with_youtube_db(&state, |pconn| {
            pconn
                .execute_batch("BEGIN IMMEDIATE;")
                .map_err(|e| e.to_string())?;
            for yt in &bundle.embedded_youtube {
                if let Ok(n) = pconn.execute(
                    "INSERT OR IGNORE INTO embedded_youtube (id, workspace_id, video_id, url, title, note, created_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                    params![
                        s_val(yt, "id"),
                        s_val(yt, "workspace_id"),
                        s_val(yt, "video_id"),
                        s_val(yt, "url"),
                        s_val(yt, "title"),
                        s_val(yt, "note"),
                        i_val(yt, "created_at", now_unix())
                    ],
                ) {
                    counts.youtube += n;
                }
            }
            pconn.execute_batch("COMMIT;").map_err(|e| e.to_string())
        })?;
    }

    if !bundle.tasks.is_empty() {
        crate::modules::tasks::with_tasks_db(&state, |pconn| {
            pconn
                .execute_batch("BEGIN IMMEDIATE;")
                .map_err(|e| e.to_string())?;
            for t in &bundle.tasks {
                if let Ok(n) = pconn.execute(
                    "INSERT OR IGNORE INTO tasks (id, workspace_id, title, description, status, priority, due_date, tags_json, position, created_at, updated_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
                    params![
                        s_val(t, "id"),
                        s_val(t, "workspace_id"),
                        s_val(t, "title"),
                        s_val(t, "description"),
                        if s_val(t, "status").is_empty() { "todo".into() } else { s_val(t, "status") },
                        if s_val(t, "priority").is_empty() { "med".into() } else { s_val(t, "priority") },
                        s_val(t, "due_date"),
                        if s_val(t, "tags_json").is_empty() { "[]".into() } else { s_val(t, "tags_json") },
                        i_val(t, "position", 0),
                        i_val(t, "created_at", now_unix()),
                        i_val(t, "updated_at", now_unix())
                    ],
                ) {
                    counts.tasks += n;
                }
            }
            pconn.execute_batch("COMMIT;").map_err(|e| e.to_string())
        })?;
    }

    if !bundle.color_palettes.is_empty() {
        crate::modules::swatches::with_swatches_db(&state, |pconn| {
            pconn
                .execute_batch("BEGIN IMMEDIATE;")
                .map_err(|e| e.to_string())?;
            for p in &bundle.color_palettes {
                if let Ok(n) = pconn.execute(
                    "INSERT OR IGNORE INTO color_palettes (id, workspace_id, name, source_file, swatches_json, note, created_at, updated_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                    params![
                        s_val(p, "id"),
                        s_val(p, "workspace_id"),
                        s_val(p, "name"),
                        s_val(p, "source_file"),
                        if s_val(p, "swatches_json").is_empty() { "[]".into() } else { s_val(p, "swatches_json") },
                        s_val(p, "note"),
                        i_val(p, "created_at", now_unix()),
                        i_val(p, "updated_at", now_unix())
                    ],
                ) {
                    counts.palettes += n;
                }
            }
            pconn.execute_batch("COMMIT;").map_err(|e| e.to_string())
        })?;
    }

    if !bundle.bookmarks.is_empty() {
        crate::modules::bookmarks::with_bookmarks_db(&state, |pconn| {
            pconn
                .execute_batch("BEGIN IMMEDIATE;")
                .map_err(|e| e.to_string())?;
            for b in &bundle.bookmarks {
                if let Ok(n) = pconn.execute(
                    "INSERT OR IGNORE INTO bookmarks (id, workspace_id, url, title, description, site_name, image_url, favicon_url, category, tags_json, note, snapshot_md, pinned, created_at, updated_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)",
                    params![
                        s_val(b, "id"),
                        s_val(b, "workspace_id"),
                        s_val(b, "url"),
                        s_val(b, "title"),
                        s_val(b, "description"),
                        s_val(b, "site_name"),
                        s_val(b, "image_url"),
                        s_val(b, "favicon_url"),
                        if s_val(b, "category").is_empty() { "article".into() } else { s_val(b, "category") },
                        if s_val(b, "tags_json").is_empty() { "[]".into() } else { s_val(b, "tags_json") },
                        s_val(b, "note"),
                        s_val(b, "snapshot_md"),
                        i_val(b, "pinned", 0),
                        i_val(b, "created_at", now_unix()),
                        i_val(b, "updated_at", now_unix())
                    ],
                ) {
                    counts.bookmarks += n;
                }
            }
            pconn.execute_batch("COMMIT;").map_err(|e| e.to_string())
        })?;
    }

    if !bundle.focus_sessions.is_empty() {
        crate::modules::focus::with_focus_db(&state, |pconn| {
            pconn
                .execute_batch("BEGIN IMMEDIATE;")
                .map_err(|e| e.to_string())?;
            for fs_row in &bundle.focus_sessions {
                if let Ok(n) = pconn.execute(
                    "INSERT OR IGNORE INTO focus_sessions (id, workspace_id, mode, label, duration_sec, completed_sec, completed, started_at, ended_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                    params![
                        s_val(fs_row, "id"),
                        s_val(fs_row, "workspace_id"),
                        s_val(fs_row, "mode"),
                        s_val(fs_row, "label"),
                        i_val(fs_row, "duration_sec", 1500),
                        i_val(fs_row, "completed_sec", 0),
                        i_val(fs_row, "completed", 1),
                        i_val(fs_row, "started_at", now_unix()),
                        i_val(fs_row, "ended_at", now_unix())
                    ],
                ) {
                    counts.focus_sessions += n;
                }
            }
            pconn.execute_batch("COMMIT;").map_err(|e| e.to_string())
        })?;
    }

    if !bundle.expense_wallets.is_empty()
        || !bundle.expenses.is_empty()
        || !bundle.expense_budgets.is_empty()
    {
        crate::modules::expenses::with_expenses_db(&state, |pconn| {
            pconn
                .execute_batch("BEGIN IMMEDIATE;")
                .map_err(|e| e.to_string())?;
            for ew in &bundle.expense_wallets {
                let _ = pconn.execute(
                    "INSERT OR IGNORE INTO expense_wallets (id, name, wallet_type, currency, initial_balance, note, archived, created_at, updated_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                    params![
                        s_val(ew, "id"),
                        s_val(ew, "name"),
                        s_val(ew, "wallet_type"),
                        s_val(ew, "currency"),
                        f_val(ew, "initial_balance", 0.0),
                        s_val(ew, "note"),
                        i_val(ew, "archived", 0),
                        i_val(ew, "created_at", now_unix()),
                        i_val(ew, "updated_at", now_unix())
                    ],
                );
            }

            for ex in &bundle.expenses {
                if let Ok(n) = pconn.execute(
                    "INSERT OR IGNORE INTO expenses (id, workspace_id, wallet_id, transfer_to_wallet_id, kind, amount, currency, category, title, vendor, date, payment_method, recurring, tags_json, note, receipt_path, receipt_workspace_id, created_at, updated_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19)",
                    params![
                        s_val(ex, "id"),
                        s_val(ex, "workspace_id"),
                        s_val(ex, "wallet_id"),
                        s_val(ex, "transfer_to_wallet_id"),
                        s_val(ex, "kind"),
                        f_val(ex, "amount", 0.0),
                        s_val(ex, "currency"),
                        s_val(ex, "category"),
                        s_val(ex, "title"),
                        s_val(ex, "vendor"),
                        s_val(ex, "date"),
                        s_val(ex, "payment_method"),
                        s_val(ex, "recurring"),
                        if s_val(ex, "tags_json").is_empty() { "[]".into() } else { s_val(ex, "tags_json") },
                        s_val(ex, "note"),
                        s_val(ex, "receipt_path"),
                        s_val(ex, "receipt_workspace_id"),
                        i_val(ex, "created_at", now_unix()),
                        i_val(ex, "updated_at", now_unix())
                    ],
                ) {
                    counts.expenses += n;
                }
            }

            for eb in &bundle.expense_budgets {
                let _ = pconn.execute(
                    "INSERT OR IGNORE INTO expense_budgets (id, scope, month, category, amount, currency, updated_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                    params![
                        s_val(eb, "id"),
                        s_val(eb, "scope"),
                        s_val(eb, "month"),
                        s_val(eb, "category"),
                        f_val(eb, "amount", 0.0),
                        s_val(eb, "currency"),
                        i_val(eb, "updated_at", now_unix())
                    ],
                );
            }
            pconn.execute_batch("COMMIT;").map_err(|e| e.to_string())
        })?;
    }

    Ok(counts)
}
