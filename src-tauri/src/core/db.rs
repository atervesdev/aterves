use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use rusqlite::Connection;
use tokio::sync::Notify;
use uuid::Uuid;

use super::watcher::WatcherHandle;

pub struct AppState {
    pub db: Mutex<Connection>,
    pub watcher: Mutex<Option<WatcherHandle>>,
    pub app_data_dir: PathBuf,
    pub ai_cancellations: Mutex<HashMap<String, Arc<Notify>>>,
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
                workspace_id TEXT NOT NULL DEFAULT '',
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
                deleted_at INTEGER NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_ashtray_workspace ON ashtray(workspace_id);

            CREATE TABLE IF NOT EXISTS counters (
                name TEXT PRIMARY KEY,
                value INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS embedded_youtube (
                id TEXT PRIMARY KEY,
                workspace_id TEXT NOT NULL DEFAULT '',
                video_id TEXT NOT NULL,
                url TEXT NOT NULL,
                title TEXT NOT NULL DEFAULT '',
                note TEXT NOT NULL DEFAULT '',
                created_at INTEGER NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_youtube_workspace ON embedded_youtube(workspace_id);

            CREATE TABLE IF NOT EXISTS moodboards (
                id TEXT PRIMARY KEY,
                workspace_id TEXT NOT NULL DEFAULT '',
                name TEXT NOT NULL,
                pan_x REAL NOT NULL DEFAULT 0.0,
                pan_y REAL NOT NULL DEFAULT 0.0,
                zoom REAL NOT NULL DEFAULT 1.0,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_moodboards_workspace ON moodboards(workspace_id);

            CREATE TABLE IF NOT EXISTS moodboard_items (
                id TEXT PRIMARY KEY,
                board_id TEXT NOT NULL,
                workspace_id TEXT NOT NULL DEFAULT '',
                kind TEXT NOT NULL,
                title TEXT NOT NULL DEFAULT '',
                content TEXT NOT NULL DEFAULT '',
                asset_path TEXT NOT NULL DEFAULT '',
                ext TEXT NOT NULL DEFAULT '',
                size_bytes INTEGER NOT NULL DEFAULT 0,
                x REAL NOT NULL DEFAULT 0.0,
                y REAL NOT NULL DEFAULT 0.0,
                width REAL NOT NULL DEFAULT 260.0,
                height REAL NOT NULL DEFAULT 180.0,
                z_index INTEGER NOT NULL DEFAULT 1,
                meta_json TEXT NOT NULL DEFAULT '{}',
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL,
                FOREIGN KEY(board_id) REFERENCES moodboards(id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_moodboard_items_board ON moodboard_items(board_id);
            CREATE INDEX IF NOT EXISTS idx_moodboard_items_workspace ON moodboard_items(workspace_id);

            CREATE TABLE IF NOT EXISTS notes (
                id TEXT PRIMARY KEY,
                workspace_id TEXT NOT NULL DEFAULT '',
                title TEXT NOT NULL DEFAULT '',
                content TEXT NOT NULL DEFAULT '',
                pinned INTEGER NOT NULL DEFAULT 0,
                color TEXT NOT NULL DEFAULT 'paper',
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_notes_workspace ON notes(workspace_id);

            CREATE TABLE IF NOT EXISTS ai_chats (
                id TEXT PRIMARY KEY,
                workspace_id TEXT NOT NULL,
                title TEXT NOT NULL DEFAULT 'New Chat',
                model TEXT NOT NULL DEFAULT '',
                system_prompt TEXT NOT NULL DEFAULT '',
                params_json TEXT NOT NULL DEFAULT '{}',
                pinned INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL,
                FOREIGN KEY(workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_ai_chats_workspace ON ai_chats(workspace_id);

            CREATE TABLE IF NOT EXISTS ai_messages (
                id TEXT PRIMARY KEY,
                chat_id TEXT NOT NULL,
                role TEXT NOT NULL,
                content TEXT NOT NULL DEFAULT '',
                reasoning TEXT NOT NULL DEFAULT '',
                attachments_json TEXT NOT NULL DEFAULT '[]',
                model TEXT NOT NULL DEFAULT '',
                usage_json TEXT NOT NULL DEFAULT '{}',
                created_at INTEGER NOT NULL,
                FOREIGN KEY(chat_id) REFERENCES ai_chats(id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_ai_messages_chat ON ai_messages(chat_id, created_at);

            CREATE TABLE IF NOT EXISTS virtual_folders (
                id TEXT PRIMARY KEY,
                workspace_id TEXT NOT NULL,
                path TEXT NOT NULL,
                created_at INTEGER NOT NULL,
                UNIQUE(workspace_id, path),
                FOREIGN KEY(workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_virtual_folders_workspace ON virtual_folders(workspace_id);

            CREATE TABLE IF NOT EXISTS focus_sessions (
                id TEXT PRIMARY KEY,
                workspace_id TEXT NOT NULL DEFAULT '',
                mode TEXT NOT NULL DEFAULT 'focus',
                label TEXT NOT NULL DEFAULT '',
                duration_sec INTEGER NOT NULL DEFAULT 1500,
                completed_sec INTEGER NOT NULL DEFAULT 0,
                completed INTEGER NOT NULL DEFAULT 1,
                started_at INTEGER NOT NULL,
                ended_at INTEGER NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_focus_sessions_ended ON focus_sessions(ended_at DESC);
            CREATE INDEX IF NOT EXISTS idx_focus_sessions_ws ON focus_sessions(workspace_id);

            CREATE TABLE IF NOT EXISTS expense_wallets (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                wallet_type TEXT NOT NULL DEFAULT 'cash',
                currency TEXT NOT NULL DEFAULT 'IDR',
                initial_balance REAL NOT NULL DEFAULT 0.0,
                note TEXT NOT NULL DEFAULT '',
                archived INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS expenses (
                id TEXT PRIMARY KEY,
                workspace_id TEXT NOT NULL DEFAULT '',
                wallet_id TEXT NOT NULL DEFAULT '',
                transfer_to_wallet_id TEXT NOT NULL DEFAULT '',
                kind TEXT NOT NULL DEFAULT 'expense',
                amount REAL NOT NULL DEFAULT 0.0,
                currency TEXT NOT NULL DEFAULT 'USD',
                category TEXT NOT NULL DEFAULT 'Other',
                title TEXT NOT NULL DEFAULT '',
                vendor TEXT NOT NULL DEFAULT '',
                date TEXT NOT NULL,
                payment_method TEXT NOT NULL DEFAULT 'Card',
                recurring TEXT NOT NULL DEFAULT 'none',
                tags_json TEXT NOT NULL DEFAULT '[]',
                note TEXT NOT NULL DEFAULT '',
                receipt_path TEXT NOT NULL DEFAULT '',
                receipt_workspace_id TEXT NOT NULL DEFAULT '',
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(date DESC);
            CREATE INDEX IF NOT EXISTS idx_expenses_workspace ON expenses(workspace_id);

            CREATE TABLE IF NOT EXISTS expense_budgets (
                id TEXT PRIMARY KEY,
                scope TEXT NOT NULL DEFAULT 'all',
                month TEXT NOT NULL DEFAULT 'default',
                category TEXT NOT NULL DEFAULT '__total__',
                amount REAL NOT NULL DEFAULT 0.0,
                currency TEXT NOT NULL DEFAULT 'USD',
                updated_at INTEGER NOT NULL,
                UNIQUE(scope, month, category)
            );

            CREATE TABLE IF NOT EXISTS tasks (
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
            );

            CREATE INDEX IF NOT EXISTS idx_tasks_workspace ON tasks(workspace_id, status, position);

            CREATE TABLE IF NOT EXISTS color_palettes (
                id TEXT PRIMARY KEY,
                workspace_id TEXT NOT NULL DEFAULT '',
                name TEXT NOT NULL DEFAULT '',
                source_file TEXT NOT NULL DEFAULT '',
                swatches_json TEXT NOT NULL DEFAULT '[]',
                note TEXT NOT NULL DEFAULT '',
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_color_palettes_ws ON color_palettes(workspace_id);

            CREATE TABLE IF NOT EXISTS bookmarks (
                id TEXT PRIMARY KEY,
                workspace_id TEXT NOT NULL DEFAULT '',
                url TEXT NOT NULL,
                title TEXT NOT NULL DEFAULT '',
                description TEXT NOT NULL DEFAULT '',
                site_name TEXT NOT NULL DEFAULT '',
                image_url TEXT NOT NULL DEFAULT '',
                favicon_url TEXT NOT NULL DEFAULT '',
                category TEXT NOT NULL DEFAULT 'article',
                tags_json TEXT NOT NULL DEFAULT '[]',
                note TEXT NOT NULL DEFAULT '',
                snapshot_md TEXT NOT NULL DEFAULT '',
                pinned INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_bookmarks_ws ON bookmarks(workspace_id, pinned DESC, created_at DESC);

            CREATE TABLE IF NOT EXISTS clipboard_history (
                id TEXT PRIMARY KEY,
                workspace_id TEXT NOT NULL DEFAULT '',
                kind TEXT NOT NULL DEFAULT 'text',
                content TEXT NOT NULL DEFAULT '',
                preview TEXT NOT NULL DEFAULT '',
                image_path TEXT NOT NULL DEFAULT '',
                pinned INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_clipboard_history_created ON clipboard_history(pinned DESC, created_at DESC);

            CREATE TABLE IF NOT EXISTS pdf_text_cache (
                file_path TEXT PRIMARY KEY,
                mtime INTEGER NOT NULL DEFAULT 0,
                page_count INTEGER NOT NULL DEFAULT 0,
                text_content TEXT NOT NULL DEFAULT '',
                updated_at INTEGER NOT NULL
            );
            ",
        )
        .map_err(|e| format!("failed to migrate SQLite schema: {e}"))?;

        ensure_column(
            &conn,
            "ashtray",
            "source_kind",
            "TEXT NOT NULL DEFAULT 'workspace'",
        )?;
        ensure_column(
            &conn,
            "ashtray",
            "moodboard_id",
            "TEXT NOT NULL DEFAULT ''",
        )?;
        ensure_column(
            &conn,
            "ashtray",
            "moodboard_name",
            "TEXT NOT NULL DEFAULT ''",
        )?;
        ensure_column(&conn, "ashtray", "moodboard_item_json", "TEXT")?;
        ensure_column(
            &conn,
            "ai_messages",
            "tool_calls_json",
            "TEXT NOT NULL DEFAULT '[]'",
        )?;
        ensure_column(
            &conn,
            "ai_messages",
            "tool_call_id",
            "TEXT NOT NULL DEFAULT ''",
        )?;
        ensure_column(
            &conn,
            "ai_messages",
            "tool_name",
            "TEXT NOT NULL DEFAULT ''",
        )?;
        ensure_column(
            &conn,
            "notes",
            "color",
            "TEXT NOT NULL DEFAULT 'paper'",
        )?;
        ensure_column(
            &conn,
            "expenses",
            "wallet_id",
            "TEXT NOT NULL DEFAULT ''",
        )?;
        ensure_column(
            &conn,
            "expenses",
            "transfer_to_wallet_id",
            "TEXT NOT NULL DEFAULT ''",
        )?;
        ensure_column(
            &conn,
            "files",
            "ai_tag_status",
            "TEXT NOT NULL DEFAULT 'none'",
        )?;
        ensure_column(
            &conn,
            "files",
            "ai_tag_error",
            "TEXT NOT NULL DEFAULT ''",
        )?;
        ensure_column(
            &conn,
            "files",
            "ai_tag_attempts",
            "INTEGER NOT NULL DEFAULT 0",
        )?;
        ensure_column(
            &conn,
            "files",
            "ai_tag_updated_at",
            "INTEGER NOT NULL DEFAULT 0",
        )?;
        ensure_column(
            &conn,
            "workspaces",
            "auto_tag_enabled",
            "INTEGER NOT NULL DEFAULT -1",
        )?;
        ensure_column(
            &conn,
            "workspaces",
            "organization_mode",
            "TEXT NOT NULL DEFAULT 'folder'",
        )?;
        ensure_column(
            &conn,
            "files",
            "virtual_folder",
            "TEXT NOT NULL DEFAULT ''",
        )?;

        // Migrate shared user-level tables (ashtray, embedded_youtube, moodboards, moodboard_items, notes)
        // to drop workspace_id ON DELETE CASCADE so unwatching a workspace never wipes shared user data.
        migrate_shared_tables(&conn)?;

        // Crash / abrupt-close recovery: reset any in-flight AI auto-tag items back to 'none'
        let _ = conn.execute(
            "UPDATE files SET ai_tag_status = 'none' WHERE ai_tag_status = 'running'",
            [],
        );

        // Repair previously persisted mojibake folder size labels in ashtray
        let _ = conn.execute(
            "UPDATE ashtray SET size_label = ?1 WHERE size_label = ?2",
            rusqlite::params!["—", "\u{00e2}\u{20ac}\u{201d}"],
        );

        Ok(Self {
            db: Mutex::new(conn),
            watcher: Mutex::new(None),
            app_data_dir,
            ai_cancellations: Mutex::new(HashMap::new()),
        })
    }
}

fn table_references_workspaces(conn: &Connection, table: &str) -> bool {
    conn.query_row(
        "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?1",
        [table],
        |row| row.get::<_, String>(0),
    )
    .map(|sql| sql.contains("REFERENCES workspaces"))
    .unwrap_or(false)
}

fn migrate_shared_tables(conn: &Connection) -> Result<(), String> {
    let needs_ashtray = table_references_workspaces(conn, "ashtray");
    let needs_youtube = table_references_workspaces(conn, "embedded_youtube");
    let needs_moodboards = table_references_workspaces(conn, "moodboards");
    let needs_moodboard_items = table_references_workspaces(conn, "moodboard_items");
    let needs_notes = table_references_workspaces(conn, "notes");

    if !needs_ashtray
        && !needs_youtube
        && !needs_moodboards
        && !needs_moodboard_items
        && !needs_notes
    {
        return Ok(());
    }

    conn.execute_batch("PRAGMA foreign_keys = OFF;")
        .map_err(|e| format!("failed to disable foreign_keys for migration: {e}"))?;

    let migration_res: Result<(), String> = (|| {
        if needs_ashtray {
            conn.execute_batch(
                "
                CREATE TABLE ashtray_new (
                    id TEXT PRIMARY KEY,
                    file_id TEXT NOT NULL,
                    workspace_id TEXT NOT NULL DEFAULT '',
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
                    source_kind TEXT NOT NULL DEFAULT 'workspace',
                    moodboard_id TEXT NOT NULL DEFAULT '',
                    moodboard_name TEXT NOT NULL DEFAULT '',
                    moodboard_item_json TEXT
                );
                INSERT INTO ashtray_new (
                    id, file_id, workspace_id, original_rel_path, name, ext, category,
                    size_bytes, size_label, trash_path, tags_json, note, media_json, deleted_at,
                    source_kind, moodboard_id, moodboard_name, moodboard_item_json
                )
                SELECT
                    id, file_id, workspace_id, original_rel_path, name, ext, category,
                    size_bytes, size_label, trash_path, tags_json, note, media_json, deleted_at,
                    source_kind, moodboard_id, moodboard_name, moodboard_item_json
                FROM ashtray;
                DROP TABLE ashtray;
                ALTER TABLE ashtray_new RENAME TO ashtray;
                CREATE INDEX IF NOT EXISTS idx_ashtray_workspace ON ashtray(workspace_id);
                ",
            )
            .map_err(|e| format!("failed to migrate ashtray table: {e}"))?;
        }

        if needs_youtube {
            conn.execute_batch(
                "
                CREATE TABLE embedded_youtube_new (
                    id TEXT PRIMARY KEY,
                    workspace_id TEXT NOT NULL DEFAULT '',
                    video_id TEXT NOT NULL,
                    url TEXT NOT NULL,
                    title TEXT NOT NULL DEFAULT '',
                    note TEXT NOT NULL DEFAULT '',
                    created_at INTEGER NOT NULL
                );
                INSERT INTO embedded_youtube_new (id, workspace_id, video_id, url, title, note, created_at)
                SELECT id, workspace_id, video_id, url, title, note, created_at FROM embedded_youtube;
                DROP TABLE embedded_youtube;
                ALTER TABLE embedded_youtube_new RENAME TO embedded_youtube;
                CREATE INDEX IF NOT EXISTS idx_youtube_workspace ON embedded_youtube(workspace_id);
                ",
            )
            .map_err(|e| format!("failed to migrate embedded_youtube table: {e}"))?;
        }

        if needs_moodboards {
            conn.execute_batch(
                "
                CREATE TABLE moodboards_new (
                    id TEXT PRIMARY KEY,
                    workspace_id TEXT NOT NULL DEFAULT '',
                    name TEXT NOT NULL,
                    pan_x REAL NOT NULL DEFAULT 0.0,
                    pan_y REAL NOT NULL DEFAULT 0.0,
                    zoom REAL NOT NULL DEFAULT 1.0,
                    created_at INTEGER NOT NULL,
                    updated_at INTEGER NOT NULL
                );
                INSERT INTO moodboards_new (id, workspace_id, name, pan_x, pan_y, zoom, created_at, updated_at)
                SELECT id, workspace_id, name, pan_x, pan_y, zoom, created_at, updated_at FROM moodboards;
                DROP TABLE moodboards;
                ALTER TABLE moodboards_new RENAME TO moodboards;
                CREATE INDEX IF NOT EXISTS idx_moodboards_workspace ON moodboards(workspace_id);
                ",
            )
            .map_err(|e| format!("failed to migrate moodboards table: {e}"))?;
        }

        if needs_moodboard_items {
            conn.execute_batch(
                "
                CREATE TABLE moodboard_items_new (
                    id TEXT PRIMARY KEY,
                    board_id TEXT NOT NULL,
                    workspace_id TEXT NOT NULL DEFAULT '',
                    kind TEXT NOT NULL,
                    title TEXT NOT NULL DEFAULT '',
                    content TEXT NOT NULL DEFAULT '',
                    asset_path TEXT NOT NULL DEFAULT '',
                    ext TEXT NOT NULL DEFAULT '',
                    size_bytes INTEGER NOT NULL DEFAULT 0,
                    x REAL NOT NULL DEFAULT 0.0,
                    y REAL NOT NULL DEFAULT 0.0,
                    width REAL NOT NULL DEFAULT 260.0,
                    height REAL NOT NULL DEFAULT 180.0,
                    z_index INTEGER NOT NULL DEFAULT 1,
                    meta_json TEXT NOT NULL DEFAULT '{}',
                    created_at INTEGER NOT NULL,
                    updated_at INTEGER NOT NULL,
                    FOREIGN KEY(board_id) REFERENCES moodboards(id) ON DELETE CASCADE
                );
                INSERT INTO moodboard_items_new (
                    id, board_id, workspace_id, kind, title, content, asset_path, ext,
                    size_bytes, x, y, width, height, z_index, meta_json, created_at, updated_at
                )
                SELECT
                    id, board_id, workspace_id, kind, title, content, asset_path, ext,
                    size_bytes, x, y, width, height, z_index, meta_json, created_at, updated_at
                FROM moodboard_items;
                DROP TABLE moodboard_items;
                ALTER TABLE moodboard_items_new RENAME TO moodboard_items;
                CREATE INDEX IF NOT EXISTS idx_moodboard_items_board ON moodboard_items(board_id);
                CREATE INDEX IF NOT EXISTS idx_moodboard_items_workspace ON moodboard_items(workspace_id);
                ",
            )
            .map_err(|e| format!("failed to migrate moodboard_items table: {e}"))?;
        }

        if needs_notes {
            conn.execute_batch(
                "
                CREATE TABLE notes_new (
                    id TEXT PRIMARY KEY,
                    workspace_id TEXT NOT NULL DEFAULT '',
                    title TEXT NOT NULL DEFAULT '',
                    content TEXT NOT NULL DEFAULT '',
                    pinned INTEGER NOT NULL DEFAULT 0,
                    created_at INTEGER NOT NULL,
                    updated_at INTEGER NOT NULL
                );
                INSERT INTO notes_new (id, workspace_id, title, content, pinned, created_at, updated_at)
                SELECT id, workspace_id, title, content, pinned, created_at, updated_at FROM notes;
                DROP TABLE notes;
                ALTER TABLE notes_new RENAME TO notes;
                CREATE INDEX IF NOT EXISTS idx_notes_workspace ON notes(workspace_id);
                ",
            )
            .map_err(|e| format!("failed to migrate notes table: {e}"))?;
        }

        Ok(())
    })();

    let _ = conn.execute_batch("PRAGMA foreign_keys = ON;");
    migration_res
}

fn ensure_column(
    conn: &Connection,
    table: &str,
    column: &str,
    col_def: &str,
) -> Result<(), String> {
    let mut stmt = conn
        .prepare(&format!("PRAGMA table_info({table})"))
        .map_err(|e| format!("failed to inspect table {table}: {e}"))?;
    let existing: Vec<String> = stmt
        .query_map([], |row| row.get::<_, String>(1))
        .map_err(|e| format!("failed to read columns of {table}: {e}"))?
        .filter_map(Result::ok)
        .collect();
    drop(stmt);

    if !existing.iter().any(|c| c == column) {
        conn.execute(
            &format!("ALTER TABLE {table} ADD COLUMN {column} {col_def}"),
            [],
        )
        .map_err(|e| format!("failed to add column {table}.{column}: {e}"))?;
    }
    Ok(())
}

pub fn new_id() -> String {
    Uuid::now_v7().to_string()
}

pub fn now_unix() -> i64 {
    chrono::Utc::now().timestamp()
}
