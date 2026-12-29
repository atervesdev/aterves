use std::fs;
use std::path::{Path, PathBuf};
use std::sync::MutexGuard;

use rusqlite::params;

use super::paths::{lock_active_root_for_test, set_active_root_dir, to_stored_relative_path};
use super::state::{new_id, now_unix, AppState};

/// RAII test harness providing an isolated temporary `<AtervesRoot>` and bootstrapped `AppState`.
/// Holds `lock_active_root_for_test()` so parallel `cargo test` runs do not clobber the global
/// active root pointer.
pub(crate) struct TestEnv {
    _root_guard: MutexGuard<'static, ()>,
    pub base_dir: PathBuf,
    pub root_dir: PathBuf,
    pub state: AppState,
}

impl TestEnv {
    pub fn new(prefix: &str) -> Self {
        let root_guard = lock_active_root_for_test();
        let base_dir = std::env::temp_dir().join(format!(
            "aterves_{prefix}_{}_{}",
            std::process::id(),
            chrono::Utc::now().timestamp_nanos_opt().unwrap_or(0)
        ));
        let bootstrap_dir = base_dir.join("bootstrap");
        let root_dir = base_dir.join("root");
        fs::create_dir_all(&bootstrap_dir).expect("create test bootstrap dir");
        fs::create_dir_all(&root_dir).expect("create test root dir");

        let state = AppState::init(bootstrap_dir).expect("init test AppState");
        let canonical_root = state
            .configure_root(&root_dir.to_string_lossy())
            .expect("configure test root");

        Self {
            _root_guard: root_guard,
            base_dir,
            root_dir: canonical_root,
            state,
        }
    }

    /// Creates a managed workspace directory under `<AtervesRoot>/Workspaces/<name>` and inserts
    /// its row into `workspaces`. Returns `(workspace_id, workspace_dir)`.
    pub fn create_workspace(&self, name: &str, organization_mode: &str) -> (String, PathBuf) {
        let ws_dir = self.root_dir.join("Workspaces").join(name);
        fs::create_dir_all(&ws_dir).expect("create test workspace dir");
        let id = new_id();
        let stored_path = to_stored_relative_path(&ws_dir);
        let conn = self.state.db.lock().expect("lock test db");
        conn.execute(
            "INSERT INTO workspaces (id, name, jp_label, path, memo, auto_tag_enabled, organization_mode, auto_sort_enabled, created_at)
             VALUES (?1, ?2, '', ?3, '', -1, ?4, 0, ?5)",
            params![&id, name, &stored_path, organization_mode, now_unix()],
        )
        .expect("insert test workspace");
        (id, ws_dir)
    }

    /// Writes a file inside `ws_dir` at `rel_path` (creating parent dirs) and returns its absolute path.
    pub fn write_file(&self, ws_dir: &Path, rel_path: &str, contents: &[u8]) -> PathBuf {
        let full = ws_dir.join(rel_path);
        if let Some(parent) = full.parent() {
            fs::create_dir_all(parent).expect("create parent dirs");
        }
        fs::write(&full, contents).expect("write test file");
        full
    }

    /// Inserts a metadata row into `files` and returns its `file_id`.
    pub fn insert_file_record(
        &self,
        workspace_id: &str,
        rel_path: &str,
        tags_json: &str,
        note: &str,
        virtual_folder: &str,
    ) -> String {
        let id = new_id();
        let conn = self.state.db.lock().expect("lock test db");
        conn.execute(
            "INSERT INTO files (id, workspace_id, rel_path, tags_json, note, virtual_folder, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![&id, workspace_id, rel_path, tags_json, note, virtual_folder, now_unix()],
        )
        .expect("insert test file record");
        id
    }
}

impl Drop for TestEnv {
    fn drop(&mut self) {
        // Release SQLite handles before deleting temp files on Windows.
        self.state.module_dbs.reset_all();
        if let Ok(mut w) = self.state.watcher.lock() {
            *w = None;
        }
        if let Ok(mut lw) = self.state.library_watcher.lock() {
            *lw = None;
        }
        if let Ok(mut iw) = self.state.intake_watcher.lock() {
            *iw = None;
        }
        if let Ok(mut conn) = self.state.db.lock() {
            if let Ok(mem) = rusqlite::Connection::open_in_memory() {
                *conn = mem;
            }
        }
        set_active_root_dir(None);
        let _ = fs::remove_dir_all(&self.base_dir);
    }
}
