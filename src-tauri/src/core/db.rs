use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock, RwLock};
use std::time::Instant;

use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use uuid::Uuid;
use zeroize::Zeroizing;

use super::fs_ops::copy_path_recursive;
use super::watcher::WatcherHandle;
use tokio::sync::Notify;

static ACTIVE_ROOT_DIR: OnceLock<RwLock<Option<PathBuf>>> = OnceLock::new();

fn active_root_lock() -> &'static RwLock<Option<PathBuf>> {
    ACTIVE_ROOT_DIR.get_or_init(|| RwLock::new(None))
}

pub fn set_active_root_dir(root: Option<PathBuf>) {
    if let Ok(mut guard) = active_root_lock().write() {
        *guard = root;
    }
}

pub fn get_active_root_dir() -> Option<PathBuf> {
    active_root_lock().read().ok().and_then(|g| g.clone())
}

pub fn require_active_root_dir() -> Result<PathBuf, String> {
    get_active_root_dir().ok_or_else(|| "Atelier root folder is not configured yet".to_string())
}

/// Resolves a path stored in SQLite (which may be root-relative like `Workspaces/foo` or `.atelier/...`,
/// or a legacy absolute path) into a concrete filesystem path.
pub fn resolve_stored_path(stored: &str) -> PathBuf {
    let trimmed = stored.trim();
    if trimmed.is_empty() {
        return PathBuf::new();
    }
    let p = Path::new(trimmed);
    if p.is_absolute() {
        return p.to_path_buf();
    }
    if let Some(root) = get_active_root_dir() {
        let mut out = root;
        for part in trimmed.replace('\\', "/").split('/') {
            if !part.is_empty() && part != "." && part != ".." {
                out.push(part);
            }
        }
        return out;
    }
    p.to_path_buf()
}

/// Converts an absolute path inside the active Atelier root into a portable forward-slash relative path.
pub fn to_stored_relative_path(abs: &Path) -> String {
    if let Some(root) = get_active_root_dir() {
        if let Ok(rel) = abs.strip_prefix(&root) {
            return rel.to_string_lossy().replace('\\', "/");
        }
        // Fallback case-insensitive comparison on Windows
        let root_str = normalize_win_path(&root);
        let abs_str = normalize_win_path(abs);
        let root_lower = root_str.to_lowercase();
        let abs_lower = abs_str.to_lowercase();
        if abs_lower.starts_with(&root_lower) {
            let rest = &abs_str[root_str.len()..];
            let trimmed = rest.trim_start_matches(['\\', '/']);
            if !trimmed.is_empty() {
                return trimmed.replace('\\', "/");
            }
        }
    }
    normalize_win_path(abs)
}

pub fn normalize_win_path(p: &Path) -> String {
    let s = p.to_string_lossy().to_string();
    s.strip_prefix(r"\\?\").unwrap_or(&s).to_string()
}

pub fn canonicalize_dir(p: &Path) -> PathBuf {
    p.canonicalize()
        .ok()
        .map(|cp| PathBuf::from(normalize_win_path(&cp)))
        .unwrap_or_else(|| PathBuf::from(normalize_win_path(p)))
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BootstrapConfig {
    pub root_dir: String,
    #[serde(default)]
    pub roots: Vec<String>,
}

pub fn bootstrap_config_path(bootstrap_dir: &Path) -> PathBuf {
    bootstrap_dir.join("bootstrap.json")
}

pub fn read_bootstrap_config(bootstrap_dir: &Path) -> Option<BootstrapConfig> {
    let raw = fs::read_to_string(bootstrap_config_path(bootstrap_dir)).ok()?;
    let cfg: BootstrapConfig = serde_json::from_str(&raw).ok()?;
    if cfg.root_dir.trim().is_empty() {
        None
    } else {
        Some(cfg)
    }
}

pub fn write_bootstrap_roots(bootstrap_dir: &Path, active_root: &Path, roots: &[String]) -> Result<(), String> {
    fs::create_dir_all(bootstrap_dir).map_err(|e| format!("failed to create bootstrap dir: {e}"))?;
    let active = normalize_win_path(active_root);
    let mut unique = Vec::new();
    for root in roots.iter().map(|r| normalize_win_path(Path::new(r))) {
        if !unique.iter().any(|existing: &String| existing.eq_ignore_ascii_case(&root)) {
            unique.push(root);
        }
    }
    if !unique.iter().any(|r| r.eq_ignore_ascii_case(&active)) { unique.push(active.clone()); }
    let cfg = BootstrapConfig { root_dir: active, roots: unique };
    let json = serde_json::to_string_pretty(&cfg).map_err(|e| e.to_string())?;
    fs::write(bootstrap_config_path(bootstrap_dir), json).map_err(|e| format!("failed to write bootstrap.json: {e}"))?;
    Ok(())
}

pub fn ensure_root_layout(root: &Path) -> Result<(), String> {
    let dirs = [
        root.to_path_buf(),
        root.join(".atelier"),
        root.join("Library").join("Documents"),
        root.join("Library").join("Pictures"),
        root.join("Library").join("Audio"),
        root.join("Library").join("Videos"),
        root.join("Workspaces"),
    ];
    for d in &dirs {
        fs::create_dir_all(d)
            .map_err(|e| format!("failed to create Atelier directory {}: {e}", d.display()))?;
    }
    Ok(())
}

#[derive(Default)]
pub struct VaultRuntimeState {
    pub dek: Option<Zeroizing<[u8; 32]>>,
    pub unlocked_at: Option<Instant>,
    pub last_activity: Option<Instant>,
    pub failed_attempts: u32,
    pub lockout_until: Option<Instant>,
}

impl VaultRuntimeState {
    pub fn lock(&mut self) {
        self.dek = None;
        self.unlocked_at = None;
        self.last_activity = None;
    }

    pub fn reset_all(&mut self) {
        self.lock();
        self.failed_attempts = 0;
        self.lockout_until = None;
    }
}

#[derive(Default)]
pub struct VpnRuntimeState {
    pub active_tunnel: Option<String>,
    pub connected_since: Option<i64>,
    pub last_sample_at: Option<Instant>,
    pub last_rx_bytes: u64,
    pub last_tx_bytes: u64,
}

pub struct AppState {
    pub db: Mutex<Connection>,
    pub watcher: Mutex<Option<WatcherHandle>>,
    pub library_watcher: Mutex<Option<WatcherHandle>>,
    pub intake_watcher: Mutex<Option<WatcherHandle>>,
    pub bootstrap_dir: PathBuf,
    pub root_dir: Mutex<Option<PathBuf>>,
    pub app_data_dir: Mutex<PathBuf>,
    pub ai_cancellations: Mutex<HashMap<String, Arc<Notify>>>,
    pub file_op_cancellations: Mutex<HashMap<String, Arc<AtomicBool>>>,
    pub vault: Mutex<VaultRuntimeState>,
    pub vpn: Mutex<VpnRuntimeState>,
}

impl AppState {
    pub fn init(bootstrap_dir: PathBuf) -> Result<Self, String> {
        fs::create_dir_all(&bootstrap_dir)
            .map_err(|e| format!("failed to create bootstrap dir: {e}"))?;

        if let Some(cfg) = read_bootstrap_config(&bootstrap_dir) {
            let candidate = PathBuf::from(&cfg.root_dir);
            if candidate.is_dir() {
                let root = canonicalize_dir(&candidate);
                ensure_root_layout(&root)?;
                let app_data_dir = root.join(".atelier");
                let db_path = app_data_dir.join("atelier.db");
                let conn = Connection::open(&db_path)
                    .map_err(|e| format!("failed to open SQLite database: {e}"))?;
                init_connection(&conn)?;
                set_active_root_dir(Some(root.clone()));

                return Ok(Self {
                    db: Mutex::new(conn),
                    watcher: Mutex::new(None),
                    library_watcher: Mutex::new(None),
                    intake_watcher: Mutex::new(None),
                    bootstrap_dir,
                    root_dir: Mutex::new(Some(root)),
                    app_data_dir: Mutex::new(app_data_dir),
                    ai_cancellations: Mutex::new(HashMap::new()),
                    file_op_cancellations: Mutex::new(HashMap::new()),
                    vault: Mutex::new(VaultRuntimeState::default()),
                    vpn: Mutex::new(VpnRuntimeState::default()),
                });
            }
        }

        // Unbootstrapped (first launch or moved/missing root): keep ephemeral in-memory DB until user picks root
        let conn = Connection::open_in_memory()
            .map_err(|e| format!("failed to open ephemeral SQLite database: {e}"))?;
        init_connection(&conn)?;
        set_active_root_dir(None);

        Ok(Self {
            db: Mutex::new(conn),
            watcher: Mutex::new(None),
            library_watcher: Mutex::new(None),
            intake_watcher: Mutex::new(None),
            bootstrap_dir: bootstrap_dir.clone(),
            root_dir: Mutex::new(None),
            app_data_dir: Mutex::new(bootstrap_dir),
            ai_cancellations: Mutex::new(HashMap::new()),
            file_op_cancellations: Mutex::new(HashMap::new()),
            vault: Mutex::new(VaultRuntimeState::default()),
            vpn: Mutex::new(VpnRuntimeState::default()),
        })
    }

    pub fn register_file_op(&self, job_id: &str) -> Arc<AtomicBool> {
        let flag = Arc::new(AtomicBool::new(false));
        if let Ok(mut map) = self.file_op_cancellations.lock() {
            map.insert(job_id.to_string(), Arc::clone(&flag));
        }
        flag
    }

    pub fn finish_file_op(&self, job_id: &str) {
        if let Ok(mut map) = self.file_op_cancellations.lock() {
            map.remove(job_id);
        }
    }

    pub fn cancel_file_op(&self, job_id: &str) -> bool {
        if let Ok(map) = self.file_op_cancellations.lock() {
            if let Some(flag) = map.get(job_id) {
                flag.store(true, Ordering::Relaxed);
                return true;
            }
        }
        false
    }

    pub fn current_app_data_dir(&self) -> PathBuf {
        self.app_data_dir
            .lock()
            .map(|g| g.clone())
            .unwrap_or_else(|_| self.bootstrap_dir.clone())
    }

    pub fn current_root_dir(&self) -> Option<PathBuf> {
        self.root_dir.lock().ok().and_then(|g| g.clone())
    }

    pub fn has_legacy_appdata(&self) -> bool {
        self.bootstrap_dir.join("atelier.db").is_file()
    }

    pub fn configured_root_hint(&self) -> Option<String> {
        read_bootstrap_config(&self.bootstrap_dir).map(|c| c.root_dir)
    }

    pub fn configure_root(
        &self,
        raw_root: &str,
        migrate_legacy: bool,
    ) -> Result<PathBuf, String> {
        let trimmed = raw_root.trim();
        if trimmed.is_empty() {
            return Err("Atelier root path cannot be empty".into());
        }
        let target = PathBuf::from(trimmed);
        fs::create_dir_all(&target)
            .map_err(|e| format!("failed to create Atelier root folder: {e}"))?;
        let root = canonicalize_dir(&target);
        ensure_root_layout(&root)?;

        let app_data_dir = root.join(".atelier");
        let target_db = app_data_dir.join("atelier.db");
        let legacy_db = self.bootstrap_dir.join("atelier.db");
        let mut did_migrate_legacy = false;

        if migrate_legacy && !target_db.exists() && legacy_db.is_file() {
            // Checkpoint legacy WAL before copying so all committed transactions are inside atelier.db
            if let Ok(legacy_conn) = Connection::open(&legacy_db) {
                let _ = legacy_conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);");
            }
            fs::copy(&legacy_db, &target_db)
                .map_err(|e| format!("failed to copy legacy atelier.db: {e}"))?;

            for sub in ["moodboards", "ashtray", "clipboard_cache", "thumbs"] {
                let src_sub = self.bootstrap_dir.join(sub);
                let dst_sub = app_data_dir.join(sub);
                if src_sub.is_dir() && !dst_sub.exists() {
                    let _ = copy_path_recursive(&src_sub, &dst_sub);
                }
            }
            did_migrate_legacy = true;
        }

        let new_conn = Connection::open(&target_db)
            .map_err(|e| format!("failed to open SQLite database in Atelier root: {e}"))?;
        init_connection(&new_conn)?;

        // Update active root early so relative path conversion works during migration
        set_active_root_dir(Some(root.clone()));

        if did_migrate_legacy {
            rewrite_migrated_legacy_paths(&new_conn, &self.bootstrap_dir);
        }

        // Lock & wipe any in-memory vault key when switching roots
        if let Ok(mut v) = self.vault.lock() {
            v.reset_all();
        }
        // Stop any existing watchers
        if let Ok(mut w) = self.watcher.lock() {
            *w = None;
        }
        if let Ok(mut iw) = self.intake_watcher.lock() {
            *iw = None;
        }
        if let Ok(mut lw) = self.library_watcher.lock() {
            *lw = None;
        }
        // Swap DB connection and paths atomically
        {
            let mut db_guard = self.db.lock().map_err(|e| e.to_string())?;
            *db_guard = new_conn;
        }
        {
            let mut root_guard = self.root_dir.lock().map_err(|e| e.to_string())?;
            *root_guard = Some(root.clone());
        }
        {
            let mut data_guard = self.app_data_dir.lock().map_err(|e| e.to_string())?;
            *data_guard = app_data_dir;
        }

        let existing_roots = read_bootstrap_config(&self.bootstrap_dir).map(|c| c.roots).unwrap_or_default();
        write_bootstrap_roots(&self.bootstrap_dir, &root, &existing_roots)?;
        Ok(root)
    }
}

fn rewrite_migrated_legacy_paths(conn: &Connection, legacy_dir: &Path) {
    let legacy_norm = normalize_win_path(legacy_dir);
    let legacy_lower = legacy_norm.to_lowercase();

    let rewrite_str = |raw: &str| -> Option<String> {
        let norm = raw.strip_prefix(r"\\?\").unwrap_or(raw);
        let lower = norm.to_lowercase();
        if lower.starts_with(&legacy_lower) {
            let rest = norm[legacy_norm.len()..]
                .trim_start_matches(['\\', '/'])
                .replace('\\', "/");
            if !rest.is_empty() {
                return Some(format!(".atelier/{rest}"));
            }
        }
        None
    };

    if let Ok(mut stmt) = conn.prepare("SELECT id, asset_path FROM moodboard_items WHERE asset_path != ''") {
        let rows: Vec<(String, String)> = stmt
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
            .ok()
            .into_iter()
            .flatten()
            .filter_map(Result::ok)
            .collect();
        for (id, ap) in rows {
            if let Some(rel) = rewrite_str(&ap) {
                let _ = conn.execute(
                    "UPDATE moodboard_items SET asset_path = ?1 WHERE id = ?2",
                    params![rel, id],
                );
            }
        }
    }

    if let Ok(mut stmt) = conn.prepare("SELECT id, trash_path FROM ashtray WHERE trash_path != ''") {
        let rows: Vec<(String, String)> = stmt
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
            .ok()
            .into_iter()
            .flatten()
            .filter_map(Result::ok)
            .collect();
        for (id, tp) in rows {
            if let Some(rel) = rewrite_str(&tp) {
                let _ = conn.execute(
                    "UPDATE ashtray SET trash_path = ?1 WHERE id = ?2",
                    params![rel, id],
                );
            }
        }
    }

    if let Ok(mut stmt) = conn.prepare("SELECT id, image_path FROM clipboard_history WHERE image_path != ''") {
        let rows: Vec<(String, String)> = stmt
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
            .ok()
            .into_iter()
            .flatten()
            .filter_map(Result::ok)
            .collect();
        for (id, ip) in rows {
            if let Some(rel) = rewrite_str(&ip) {
                let _ = conn.execute(
                    "UPDATE clipboard_history SET image_path = ?1 WHERE id = ?2",
                    params![rel, id],
                );
            }
        }
    }
}

fn init_connection(conn: &Connection) -> Result<(), String> {

        conn.execute_batch(
            "
            PRAGMA journal_mode = WAL;
            PRAGMA synchronous = NORMAL;
            PRAGMA busy_timeout = 5000;
            PRAGMA temp_store = MEMORY;
            PRAGMA cache_size = -16000;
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

            CREATE TABLE IF NOT EXISTS note_history (
                id TEXT PRIMARY KEY,
                note_id TEXT NOT NULL,
                workspace_id TEXT NOT NULL DEFAULT '',
                title TEXT NOT NULL DEFAULT '',
                content TEXT NOT NULL DEFAULT '',
                pinned INTEGER NOT NULL DEFAULT 0,
                color TEXT NOT NULL DEFAULT 'paper',
                created_at INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_note_history_note ON note_history(note_id, created_at DESC);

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

            CREATE TABLE IF NOT EXISTS docx_text_cache (
                file_path TEXT PRIMARY KEY,
                mtime INTEGER NOT NULL DEFAULT 0,
                word_count INTEGER NOT NULL DEFAULT 0,
                text_content TEXT NOT NULL DEFAULT '',
                updated_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS vault_meta (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                vault_id TEXT NOT NULL,
                kdf_alg TEXT NOT NULL DEFAULT 'argon2id',
                kdf_mem_kib INTEGER NOT NULL DEFAULT 65536,
                kdf_iterations INTEGER NOT NULL DEFAULT 3,
                kdf_parallelism INTEGER NOT NULL DEFAULT 4,
                master_salt TEXT NOT NULL,
                wrapped_dek_nonce TEXT NOT NULL,
                wrapped_dek_ciphertext TEXT NOT NULL,
                auto_lock_minutes INTEGER NOT NULL DEFAULT 15,
                clipboard_clear_seconds INTEGER NOT NULL DEFAULT 25,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS vault_recovery_keys (
                id TEXT PRIMARY KEY,
                salt TEXT NOT NULL,
                nonce TEXT NOT NULL,
                wrapped_dek TEXT NOT NULL,
                created_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS vault_items (
                id TEXT PRIMARY KEY,
                item_type TEXT NOT NULL,
                workspace_id TEXT NOT NULL DEFAULT '',
                pinned INTEGER NOT NULL DEFAULT 0,
                blob_rel_path TEXT NOT NULL DEFAULT '',
                blob_size_bytes INTEGER NOT NULL DEFAULT 0,
                nonce TEXT NOT NULL,
                ciphertext TEXT NOT NULL,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_vault_items_type ON vault_items(item_type, pinned DESC, updated_at DESC);
            CREATE INDEX IF NOT EXISTS idx_vault_items_ws ON vault_items(workspace_id, pinned DESC, updated_at DESC);
            CREATE TABLE IF NOT EXISTS vault_item_history (
                id TEXT PRIMARY KEY,
                item_id TEXT NOT NULL,
                item_type TEXT NOT NULL,
                workspace_id TEXT NOT NULL DEFAULT '',
                pinned INTEGER NOT NULL DEFAULT 0,
                blob_size_bytes INTEGER NOT NULL DEFAULT 0,
                nonce TEXT NOT NULL,
                ciphertext TEXT NOT NULL,
                created_at INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_vault_item_history_item ON vault_item_history(item_id, created_at DESC);

            CREATE TABLE IF NOT EXISTS vault_folders (
                id TEXT PRIMARY KEY,
                nonce TEXT NOT NULL,
                ciphertext TEXT NOT NULL,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS vpn_profiles (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                tunnel_name TEXT NOT NULL UNIQUE,
                provider TEXT NOT NULL DEFAULT 'custom',
                region_label TEXT NOT NULL DEFAULT '',
                endpoint TEXT NOT NULL DEFAULT '',
                address TEXT NOT NULL DEFAULT '',
                dns TEXT NOT NULL DEFAULT '',
                allowed_ips TEXT NOT NULL DEFAULT '0.0.0.0/0',
                public_key TEXT NOT NULL DEFAULT '',
                has_preshared_key INTEGER NOT NULL DEFAULT 0,
                config_path TEXT NOT NULL DEFAULT '',
                note TEXT NOT NULL DEFAULT '',
                service_installed INTEGER NOT NULL DEFAULT 0,
                acl_granted INTEGER NOT NULL DEFAULT 0,
                last_connected_at INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_vpn_profiles_updated ON vpn_profiles(updated_at DESC);

            CREATE TABLE IF NOT EXISTS notifications (
                id TEXT PRIMARY KEY,
                level TEXT NOT NULL DEFAULT 'info',
                category TEXT NOT NULL DEFAULT 'system',
                source TEXT NOT NULL DEFAULT '',
                title TEXT NOT NULL,
                message TEXT NOT NULL DEFAULT '',
                detail TEXT NOT NULL DEFAULT '',
                workspace_id TEXT NOT NULL DEFAULT '',
                read INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_notifications_created ON notifications(created_at DESC);
            CREATE INDEX IF NOT EXISTS idx_notifications_level ON notifications(level, created_at DESC);

            CREATE TABLE IF NOT EXISTS plugin_kv (
                plugin_id TEXT NOT NULL,
                key TEXT NOT NULL,
                value_json TEXT NOT NULL,
                updated_at INTEGER NOT NULL,
                PRIMARY KEY (plugin_id, key)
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
            "workspaces",
            "auto_sort_enabled",
            "INTEGER NOT NULL DEFAULT 0",
        )?;
        ensure_column(
            &conn,
            "ashtray",
            "library_bucket",
            "TEXT NOT NULL DEFAULT ''",
        )?;
        ensure_column(
            &conn,
            "files",
            "virtual_folder",
            "TEXT NOT NULL DEFAULT ''",
        )?;
        ensure_column(
            &conn,
            "files",
            "fs_id",
            "TEXT NOT NULL DEFAULT ''",
        )?;
        ensure_column(
            &conn,
            "files",
            "size_bytes",
            "INTEGER NOT NULL DEFAULT -1",
        )?;
        ensure_column(
            &conn,
            "files",
            "quick_hash",
            "TEXT NOT NULL DEFAULT ''",
        )?;
        ensure_column(
            &conn,
            "files",
            "missing_since",
            "INTEGER NOT NULL DEFAULT 0",
        )?;
        let _ = conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_files_fs_id ON files(workspace_id, fs_id)",
            [],
        );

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

        Ok(())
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
