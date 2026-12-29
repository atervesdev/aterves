use std::path::{Component, Path, PathBuf};
use std::sync::{Arc, Condvar, Mutex};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

use notify::event::{ModifyKind, RenameMode};
use notify::{Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use tauri::{AppHandle, Emitter, Manager};

use crate::core::db::AppState;
use crate::core::file_identity::apply_watcher_renames;

struct DebounceState {
    pending: bool,
    first_event: Option<Instant>,
    last_event: Option<Instant>,
    stopped: bool,
}

struct Debouncer {
    state: Arc<(Mutex<DebounceState>, Condvar)>,
    thread: Option<JoinHandle<()>>,
}

impl Debouncer {
    fn new<F>(debounce: Duration, max_wait: Duration, mut on_fire: F) -> Self
    where
        F: FnMut() + Send + 'static,
    {
        let shared = Arc::new((
            Mutex::new(DebounceState {
                pending: false,
                first_event: None,
                last_event: None,
                stopped: false,
            }),
            Condvar::new(),
        ));

        let shared_thread = Arc::clone(&shared);
        let handle = thread::spawn(move || {
            let (lock, cvar) = &*shared_thread;
            let mut guard = match lock.lock() {
                Ok(g) => g,
                Err(poisoned) => poisoned.into_inner(),
            };

            loop {
                while !guard.pending && !guard.stopped {
                    guard = match cvar.wait(guard) {
                        Ok(g) => g,
                        Err(poisoned) => poisoned.into_inner(),
                    };
                }

                if guard.stopped {
                    break;
                }

                let now = Instant::now();
                let quiet_deadline = guard
                    .last_event
                    .map(|t| t + debounce)
                    .unwrap_or(now);
                let max_deadline = guard
                    .first_event
                    .map(|t| t + max_wait)
                    .unwrap_or(now);
                let target = quiet_deadline.min(max_deadline);

                if now >= target {
                    guard.pending = false;
                    guard.first_event = None;
                    guard.last_event = None;
                    drop(guard);

                    on_fire();

                    guard = match lock.lock() {
                        Ok(g) => g,
                        Err(poisoned) => poisoned.into_inner(),
                    };
                } else {
                    let wait_for = target.saturating_duration_since(now);
                    let (next_guard, _) = match cvar.wait_timeout(guard, wait_for) {
                        Ok(res) => res,
                        Err(poisoned) => poisoned.into_inner(),
                    };
                    guard = next_guard;
                }
            }
        });

        Self {
            state: shared,
            thread: Some(handle),
        }
    }

    fn trigger_handle(&self) -> Arc<(Mutex<DebounceState>, Condvar)> {
        Arc::clone(&self.state)
    }
}

fn trigger_debouncer(shared: &(Mutex<DebounceState>, Condvar)) {
    let (lock, cvar) = shared;
    let mut guard = match lock.lock() {
        Ok(g) => g,
        Err(poisoned) => poisoned.into_inner(),
    };
    if guard.stopped {
        return;
    }
    let now = Instant::now();
    if !guard.pending {
        guard.first_event = Some(now);
    }
    guard.pending = true;
    guard.last_event = Some(now);
    cvar.notify_one();
}

impl Drop for Debouncer {
    fn drop(&mut self) {
        let (lock, cvar) = &*self.state;
        if let Ok(mut guard) = lock.lock() {
            guard.stopped = true;
            guard.pending = false;
            cvar.notify_all();
        }
        if let Some(handle) = self.thread.take() {
            let _ = handle.join();
        }
    }
}

pub struct WatcherHandle {
    // Drop `_watcher` before `_debouncer` so OS callbacks stop before shutting down the thread
    _watcher: RecommendedWatcher,
    _debouncer: Debouncer,
}

fn is_noisy_path(path: &Path) -> bool {
    for comp in path.components() {
        if let Component::Normal(part) = comp {
            let name = part.to_string_lossy();
            let lower = name.to_lowercase();
            if matches!(
                lower.as_str(),
                ".git"
                    | "node_modules"
                    | "target"
                    | ".aterves"
                    | "__pycache__"
                    | ".next"
                    | ".nuxt"
                    | ".venv"
                    | "venv"
                    | ".cache"
            ) {
                return true;
            }
        }
    }

    if let Some(fname) = path.file_name().map(|n| n.to_string_lossy().to_lowercase()) {
        if fname.starts_with(".aterves_batch_")
            || fname.starts_with(".aterves_tmp_rename_")
            || fname.starts_with("~$")
            || fname == "thumbs.db"
            || fname == "desktop.ini"
            || fname.ends_with(".tmp")
            || fname.ends_with(".part")
            || fname.ends_with(".crdownload")
            || fname.ends_with(".opdownload")
            || fname.ends_with(".download")
        {
            return true;
        }
    }

    false
}

/// Watches a workspace directory recursively with trailing-edge debounce + max-wait ceiling,
/// filtering noisy build/temp paths, safely tracking live OS rename/move pairs in SQLite,
/// and recovering cleanly from OS watcher buffer overflows.
pub fn start_watching(
    app: AppHandle,
    workspace_id: String,
    path: &str,
) -> Result<WatcherHandle, String> {
    let watched = path.to_string();
    let watched_for_emit = watched.clone();
    let workspace_root = PathBuf::from(&watched);
    let app_for_emit = app.clone();
    let ws_id_for_emit = workspace_id;

    let queued_renames: Arc<Mutex<Vec<(PathBuf, PathBuf)>>> = Arc::new(Mutex::new(Vec::new()));
    let queued_for_debouncer = Arc::clone(&queued_renames);
    let pending_from: Arc<Mutex<Option<(PathBuf, Instant)>>> = Arc::new(Mutex::new(None));

    // Trailing debounce: wait 450ms of quiet before applying queued renames & emitting, with a 2000ms
    // ceiling during long continuous copies so the UI refreshes gently without ever flooding.
    let debouncer = Debouncer::new(
        Duration::from_millis(450),
        Duration::from_millis(2000),
        move || {
            let pairs: Vec<(PathBuf, PathBuf)> = queued_for_debouncer
                .lock()
                .map(|mut g| std::mem::take(&mut *g))
                .unwrap_or_default();

            if !pairs.is_empty() {
                let summary_opt = {
                    let state = app_for_emit.state::<AppState>();
                    let res = state.db.lock().ok().map(|mut conn| {
                        apply_watcher_renames(
                            &mut conn,
                            &ws_id_for_emit,
                            &workspace_root,
                            pairs,
                        )
                    });
                    res
                };
                if let Some(summary) = summary_opt {
                    if !summary.relinked.is_empty() || !summary.conflicts.is_empty() {
                        let _ = app_for_emit.emit("aterves://files-reconciled", &summary);
                    }
                }
            }

            let _ = app_for_emit.emit("aterves://workspace-changed", &watched_for_emit);
        },
    );
    let trigger = debouncer.trigger_handle();

    let mut watcher = notify::recommended_watcher(move |res: Result<Event, notify::Error>| {
        match res {
            Ok(event) => {
                // Capture OS-level rename pairs without doing any DB/disk I/O on the callback thread
                if let EventKind::Modify(ModifyKind::Name(mode)) = event.kind {
                    match mode {
                        RenameMode::Both if event.paths.len() >= 2 => {
                            let old_p = event.paths[0].clone();
                            let new_p = event.paths[1].clone();
                            if !is_noisy_path(&old_p) && !is_noisy_path(&new_p) {
                                if let Ok(mut q) = queued_renames.lock() {
                                    q.push((old_p, new_p));
                                }
                            }
                        }
                        RenameMode::From if !event.paths.is_empty() => {
                            let old_p = event.paths[0].clone();
                            if !is_noisy_path(&old_p) {
                                if let Ok(mut pf) = pending_from.lock() {
                                    *pf = Some((old_p, Instant::now()));
                                }
                            }
                        }
                        RenameMode::To if !event.paths.is_empty() => {
                            let new_p = event.paths[0].clone();
                            let maybe_old = pending_from.lock().ok().and_then(|mut pf| {
                                let taken = pf.take()?;
                                if taken.1.elapsed() <= Duration::from_millis(750) {
                                    Some(taken.0)
                                } else {
                                    None
                                }
                            });
                            if let Some(old_p) = maybe_old {
                                if !is_noisy_path(&old_p) && !is_noisy_path(&new_p) {
                                    if let Ok(mut q) = queued_renames.lock() {
                                        q.push((old_p, new_p));
                                    }
                                }
                            }
                        }
                        _ => {}
                    }
                }

                let relevant = matches!(
                    event.kind,
                    EventKind::Create(_)
                        | EventKind::Remove(_)
                        | EventKind::Modify(ModifyKind::Name(_))
                        | EventKind::Modify(ModifyKind::Data(_))
                        | EventKind::Any
                );
                if !relevant {
                    return;
                }
                if !event.paths.is_empty() && event.paths.iter().all(|p| is_noisy_path(p)) {
                    return;
                }
                trigger_debouncer(&trigger);
            }
            Err(_) => {
                // On Windows, huge external copies can overflow ReadDirectoryChangesW's buffer.
                // Schedule a single debounced rescan instead of silently dropping the update.
                trigger_debouncer(&trigger);
            }
        }
    })
    .map_err(|e| format!("failed to initialize watcher: {e}"))?;

    watcher
        .watch(Path::new(path), RecursiveMode::Recursive)
        .map_err(|e| format!("failed to watch directory: {e}"))?;

    Ok(WatcherHandle {
        _watcher: watcher,
        _debouncer: debouncer,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn is_noisy_path_filters_temp_and_build_artifacts() {
        assert!(is_noisy_path(Path::new("C:/ws/.git/index")));
        assert!(is_noisy_path(Path::new("C:/ws/node_modules/pkg/index.js")));
        assert!(is_noisy_path(Path::new("C:/ws/.aterves/aterves.db-wal")));
        assert!(is_noisy_path(Path::new("C:/ws/.aterves_batch_abc_0")));
        assert!(is_noisy_path(Path::new("C:/ws/~$draft.docx")));
        assert!(is_noisy_path(Path::new("C:/ws/file.crdownload")));
        assert!(!is_noisy_path(Path::new("C:/ws/docs/企画書.md")));
        assert!(!is_noisy_path(Path::new("C:/ws/src/App.tsx")));
    }
}

/// Watches multiple directories non-recursively (used for OS Intake drop zones)
/// and emits a trailing-debounced Tauri event whenever files are created, renamed, or written.
pub fn start_watching_many_non_recursive(
    app: AppHandle,
    paths: &[PathBuf],
    event_name: &'static str,
) -> Result<Option<WatcherHandle>, String> {
    let valid: Vec<PathBuf> = paths.iter().filter(|p| p.is_dir()).cloned().collect();
    if valid.is_empty() {
        return Ok(None);
    }

    let app_for_emit = app.clone();
    let debouncer = Debouncer::new(
        Duration::from_millis(650),
        Duration::from_millis(2500),
        move || {
            let _ = app_for_emit.emit(event_name, ());
        },
    );
    let trigger = debouncer.trigger_handle();

    let mut watcher = notify::recommended_watcher(move |res: Result<Event, notify::Error>| {
        match res {
            Ok(event) => {
                let relevant = matches!(
                    event.kind,
                    EventKind::Create(_)
                        | EventKind::Modify(notify::event::ModifyKind::Name(_))
                        | EventKind::Modify(notify::event::ModifyKind::Data(_))
                );
                if !relevant {
                    return;
                }
                if !event.paths.is_empty() && event.paths.iter().all(|p| is_noisy_path(p)) {
                    return;
                }
                trigger_debouncer(&trigger);
            }
            Err(_) => {
                trigger_debouncer(&trigger);
            }
        }
    })
    .map_err(|e| format!("failed to initialize intake watcher: {e}"))?;

    let mut watched_any = false;
    for dir in &valid {
        if watcher.watch(dir, RecursiveMode::NonRecursive).is_ok() {
            watched_any = true;
        }
    }

    if !watched_any {
        return Ok(None);
    }

    Ok(Some(WatcherHandle {
        _watcher: watcher,
        _debouncer: debouncer,
    }))
}

/// Watches a Library tree recursively and emits one debounced refresh event for filesystem changes.
pub fn start_library_watching(app: AppHandle, path: &str) -> Result<WatcherHandle, String> {
    let app_for_emit = app.clone();
    let debouncer = Debouncer::new(
        Duration::from_millis(450),
        Duration::from_millis(2000),
        move || {
            let _ = app_for_emit.emit("aterves://library-changed", ());
        },
    );
    let trigger = debouncer.trigger_handle();
    let mut watcher = notify::recommended_watcher(move |res: Result<Event, notify::Error>| {
        match res {
            Ok(event) => {
                let relevant = matches!(event.kind,
                    EventKind::Create(_) | EventKind::Remove(_) |
                    EventKind::Modify(ModifyKind::Name(_)) | EventKind::Modify(ModifyKind::Data(_)) |
                    EventKind::Any);
                if relevant && (event.paths.is_empty() || event.paths.iter().any(|p| !is_noisy_path(p))) {
                    trigger_debouncer(&trigger);
                }
            }
            Err(_) => trigger_debouncer(&trigger),
        }
    }).map_err(|e| format!("failed to initialize Library watcher: {e}"))?;
    watcher.watch(Path::new(path), RecursiveMode::Recursive)
        .map_err(|e| format!("failed to watch Library directory: {e}"))?;
    Ok(WatcherHandle { _watcher: watcher, _debouncer: debouncer })
}
