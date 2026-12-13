use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;

use rusqlite::{params, Connection};

use super::watcher::WatcherHandle;

pub struct AppState {
    pub db: Mutex<Connection>,
    pub watcher: Mutex<Option<WatcherHandle>>,
    pub app_data_dir: PathBuf,
}

impl AppState {
    pub fn init(app_data_dir: PathBuf) -> Result<Self, String> {
        fs::create_dir_all(&app_data_dir)
            .map_err(|e| format!("failed to create app data dir: {e}"))?;

        let db_path = app_data_dir.join("atelier.db");
        let conn = Connection::open(&db_path)
            .map_err(|e| format!("failed to open SQLite database: {e}"))?;

        conn.execute_batch(
            "
            PRAGMA journal_mode = WAL;
            PRAGMA foreign_keys = ON;

            CREATE TABLE IF NOT EXISTS preferences (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS workspaces (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                jp_label TEXT NOT NULL DEFAULT '',
                path TEXT NOT NULL UNIQUE,
                memo TEXT NOT NULL DEFAULT '',
                created_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS files (
                id TEXT PRIMARY KEY,
                workspace_id TEXT NOT NULL,
                rel_path TEXT NOT NULL,
                tags_json TEXT NOT NULL DEFAULT '[]',
                note TEXT NOT NULL DEFAULT '',
                media_json TEXT,
                updated_at INTEGER NOT NULL,
                UNIQUE(workspace_id, rel_path),
                FOREIGN KEY(workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_files_workspace ON files(workspace_id);

            CREATE TABLE IF NOT EXISTS ashtray (
                id TEXT PRIMARY KEY,
                file_id TEXT NOT NULL,
                workspace_id TEXT NOT NULL,
                original_rel_path TEXT NOT NULL,
                name TEXT NOT NULL,
                ext TEXT NOT NULL,
                category TEXT NOT NULL,
                size_bytes INTEGER NOT NULL,
                size_label TEXT NOT NULL,
                trash_path TEXT NOT NULL,
                tags_json TEXT NOT NULL DEFAULT '[]',
                note TEXT NOT NULL DEFAULT '',
                media_json TEXT,
                deleted_at INTEGER NOT NULL,
                FOREIGN KEY(workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_ashtray_workspace ON ashtray(workspace_id);

            CREATE TABLE IF NOT EXISTS counters (
                name TEXT PRIMARY KEY,
                value INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS embedded_youtube (
                id TEXT PRIMARY KEY,
                workspace_id TEXT NOT NULL,
                video_id TEXT NOT NULL,
                url TEXT NOT NULL,
                title TEXT NOT NULL DEFAULT '',
                note TEXT NOT NULL DEFAULT '',
                created_at INTEGER NOT NULL,
                FOREIGN KEY(workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_youtube_workspace ON embedded_youtube(workspace_id);
            ",
        )
        .map_err(|e| format!("failed to migrate SQLite schema: {e}"))?;

        Ok(Self {
            db: Mutex::new(conn),
            watcher: Mutex::new(None),
            app_data_dir,
        })
    }
}

pub fn next_sequence_id(conn: &Connection, counter_name: &str, prefix: &str) -> Result<String, String> {
    conn.execute(
        "INSERT INTO counters(name, value) VALUES(?1, 1)
         ON CONFLICT(name) DO UPDATE SET value = value + 1",
        params![counter_name],
    )
    .map_err(|e| format!("counter increment failed: {e}"))?;

    let val: i64 = conn
        .query_row(
            "SELECT value FROM counters WHERE name = ?1",
            params![counter_name],
            |row| row.get(0),
        )
        .map_err(|e| format!("counter read failed: {e}"))?;

    Ok(format!("{prefix}-{val:04}"))
}

pub fn now_unix() -> i64 {
    chrono::Utc::now().timestamp()
}
