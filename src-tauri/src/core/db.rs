use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock, RwLock};
use std::time::Instant;

use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use uuid::Uuid;
use zeroize::Zeroizing;

use super::module_db::ModuleDbRegistry;
use super::plugin_registry::PluginRegistryRuntimeState;
use super::updater::UpdaterRuntimeState;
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

#[cfg(test)]
pub(crate) fn lock_active_root_for_test() -> std::sync::MutexGuard<'static, ()> {
    static TEST_ROOT_MUTEX: OnceLock<Mutex<()>> = OnceLock::new();
    TEST_ROOT_MUTEX
        .get_or_init(|| Mutex::new(()))
        .lock()
        .unwrap_or_else(|e| e.into_inner())
}

pub fn require_active_root_dir() -> Result<PathBuf, String> {
    get_active_root_dir().ok_or_else(|| "Aterves root folder is not configured yet".to_string())
}

/// Resolves a path stored in SQLite (which may be root-relative like `Workspaces/foo` or `.aterves/...`,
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

/// Converts an absolute path inside the active Aterves root into a portable forward-slash relative path.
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
        root.join(".aterves"),
        root.join("Library").join("Documents"),
        root.join("Library").join("Pictures"),
        root.join("Library").join("Audio"),
        root.join("Library").join("Videos"),
        root.join("Workspaces"),
    ];
    for d in &dirs {
        fs::create_dir_all(d)
            .map_err(|e| format!("failed to create Aterves directory {}: {e}", d.display()))?;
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
    pub module_dbs: ModuleDbRegistry,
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
    pub updater: Arc<Mutex<UpdaterRuntimeState>>,
    pub plugin_registry: Arc<Mutex<PluginRegistryRuntimeState>>,
}

impl AppState {
    pub fn init(bootstrap_dir: PathBuf) -> Result<Self, String> {
        fs::create_dir_all(&bootstrap_dir)
            .map_err(|e| format!("failed to create bootstrap dir: {e}"))?;
        let updater = Arc::new(Mutex::new(UpdaterRuntimeState::init(&bootstrap_dir)));
        let plugin_registry = Arc::new(Mutex::new(PluginRegistryRuntimeState::default()));

        if let Some(cfg) = read_bootstrap_config(&bootstrap_dir) {
            let candidate = PathBuf::from(&cfg.root_dir);
            if candidate.is_dir() {
                let root = canonicalize_dir(&candidate);
                ensure_root_layout(&root)?;
                let app_data_dir = root.join(".aterves");
                let db_path = app_data_dir.join("aterves.db");
                let conn = Connection::open(&db_path)
                    .map_err(|e| format!("failed to open SQLite database: {e}"))?;
                init_connection(&conn)?;
                set_active_root_dir(Some(root.clone()));

                return Ok(Self {
                    db: Mutex::new(conn),
                    module_dbs: ModuleDbRegistry::default(),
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
                    updater,
                    plugin_registry,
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
            module_dbs: ModuleDbRegistry::default(),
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
            updater,
            plugin_registry,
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

    pub fn configured_root_hint(&self) -> Option<String> {
        read_bootstrap_config(&self.bootstrap_dir).map(|c| c.root_dir)
    }

    pub fn configure_root(&self, raw_root: &str) -> Result<PathBuf, String> {
        let trimmed = raw_root.trim();
        if trimmed.is_empty() {
            return Err("Aterves root path cannot be empty".into());
        }
        let target = PathBuf::from(trimmed);
        fs::create_dir_all(&target)
            .map_err(|e| format!("failed to create Aterves root folder: {e}"))?;
        let root = canonicalize_dir(&target);
        ensure_root_layout(&root)?;

        let app_data_dir = root.join(".aterves");
        let target_db = app_data_dir.join("aterves.db");

        let new_conn = Connection::open(&target_db)
            .map_err(|e| format!("failed to open SQLite database in Aterves root: {e}"))?;
        init_connection(&new_conn)?;

        set_active_root_dir(Some(root.clone()));

        // Lock & wipe any in-memory vault key and release isolated plugin DB handles when switching roots
        if let Ok(mut v) = self.vault.lock() {
            v.reset_all();
        }
        self.module_dbs.reset_all();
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
        // Ensure no isolated plugin DB handle opened concurrently against the previous root survives the swap
        self.module_dbs.reset_all();

        let existing_roots = read_bootstrap_config(&self.bootstrap_dir).map(|c| c.roots).unwrap_or_default();
        write_bootstrap_roots(&self.bootstrap_dir, &root, &existing_roots)?;
        Ok(root)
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
                auto_tag_enabled INTEGER NOT NULL DEFAULT -1,
                organization_mode TEXT NOT NULL DEFAULT 'folder',
                auto_sort_enabled INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS files (
                id TEXT PRIMARY KEY,
                workspace_id TEXT NOT NULL,
                rel_path TEXT NOT NULL,
                tags_json TEXT NOT NULL DEFAULT '[]',
                note TEXT NOT NULL DEFAULT '',
                media_json TEXT,
                ai_tag_status TEXT NOT NULL DEFAULT 'none',
                ai_tag_error TEXT NOT NULL DEFAULT '',
                ai_tag_attempts INTEGER NOT NULL DEFAULT 0,
                ai_tag_updated_at INTEGER NOT NULL DEFAULT 0,
                virtual_folder TEXT NOT NULL DEFAULT '',
                fs_id TEXT NOT NULL DEFAULT '',
                size_bytes INTEGER NOT NULL DEFAULT -1,
                quick_hash TEXT NOT NULL DEFAULT '',
                missing_since INTEGER NOT NULL DEFAULT 0,
                updated_at INTEGER NOT NULL,
                UNIQUE(workspace_id, rel_path),
                FOREIGN KEY(workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_files_workspace ON files(workspace_id);
            CREATE INDEX IF NOT EXISTS idx_files_fs_id ON files(workspace_id, fs_id);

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
                deleted_at INTEGER NOT NULL,
                source_kind TEXT NOT NULL DEFAULT 'workspace',
                moodboard_id TEXT NOT NULL DEFAULT '',
                moodboard_name TEXT NOT NULL DEFAULT '',
                moodboard_item_json TEXT,
                library_bucket TEXT NOT NULL DEFAULT ''
            );

            CREATE INDEX IF NOT EXISTS idx_ashtray_workspace ON ashtray(workspace_id);

            CREATE TABLE IF NOT EXISTS counters (
                name TEXT PRIMARY KEY,
                value INTEGER NOT NULL
            );

            -- Optional plugin tables (embedded_youtube, focus_sessions, expense_wallets, expenses,
            -- expense_budgets, tasks, color_palettes, bookmarks, vpn_profiles, vault_*) live in
            -- their own isolated SQLite databases under `.aterves/plugin_data/<plugin_id>/plugin.db`.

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
                tool_calls_json TEXT NOT NULL DEFAULT '[]',
                tool_call_id TEXT NOT NULL DEFAULT '',
                tool_name TEXT NOT NULL DEFAULT '',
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
        .map_err(|e| format!("failed to initialize SQLite schema: {e}"))?;

        // Crash / abrupt-close recovery: reset any in-flight AI auto-tag items back to 'none'
        let _ = conn.execute(
            "UPDATE files SET ai_tag_status = 'none' WHERE ai_tag_status = 'running'",
            [],
        );

        Ok(())
}

pub fn new_id() -> String {
    Uuid::now_v7().to_string()
}

pub fn now_unix() -> i64 {
    chrono::Utc::now().timestamp()
}
