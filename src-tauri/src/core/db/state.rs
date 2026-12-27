use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Instant;

use rusqlite::Connection;
use tokio::sync::Notify;
use uuid::Uuid;
use zeroize::Zeroizing;

use crate::core::module_db::ModuleDbRegistry;
use crate::core::plugin_registry::PluginRegistryRuntimeState;
use crate::core::updater::UpdaterRuntimeState;
use crate::core::watcher::WatcherHandle;

use super::paths::{
    canonicalize_dir, ensure_root_layout, read_bootstrap_config, set_active_root_dir,
    write_bootstrap_roots,
};
use super::schema::init_connection;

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

        let existing_roots = read_bootstrap_config(&self.bootstrap_dir)
            .map(|c| c.roots)
            .unwrap_or_default();
        write_bootstrap_roots(&self.bootstrap_dir, &root, &existing_roots)?;
        Ok(root)
    }
}

pub fn new_id() -> String {
    Uuid::now_v7().to_string()
}

pub fn now_unix() -> i64 {
    chrono::Utc::now().timestamp()
}
