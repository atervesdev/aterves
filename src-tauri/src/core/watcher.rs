use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

use notify::{Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use tauri::{AppHandle, Emitter};

pub struct WatcherHandle {
    _watcher: RecommendedWatcher,
}

fn current_millis() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

pub fn start_watching(app: AppHandle, path: &str) -> Result<WatcherHandle, String> {
    let last_emit = Arc::new(AtomicU64::new(0));
    let watched = path.to_string();
    let watched_for_cb = watched.clone();

    let mut watcher = notify::recommended_watcher(move |res: Result<Event, notify::Error>| {
        if let Ok(event) = res {
            let relevant = matches!(
                event.kind,
                EventKind::Create(_)
                    | EventKind::Remove(_)
                    | EventKind::Modify(notify::event::ModifyKind::Name(_))
                    | EventKind::Modify(notify::event::ModifyKind::Data(_))
            );
            if !relevant {
                return;
            }
            let now = current_millis();
            let prev = last_emit.load(Ordering::Relaxed);
            if now.saturating_sub(prev) >= 220 {
                last_emit.store(now, Ordering::Relaxed);
                let _ = app.emit("atelier://workspace-changed", &watched_for_cb);
            }
        }
    })
    .map_err(|e| format!("failed to initialize watcher: {e}"))?;

    watcher
        .watch(Path::new(path), RecursiveMode::Recursive)
        .map_err(|e| format!("failed to watch directory: {e}"))?;

    Ok(WatcherHandle {
        _watcher: watcher,
    })
}

/// Watches multiple directories non-recursively (used for OS Intake drop zones)
/// and emits a throttled Tauri event whenever files are created, renamed, or written.
pub fn start_watching_many_non_recursive(
    app: AppHandle,
    paths: &[PathBuf],
    event_name: &'static str,
) -> Result<Option<WatcherHandle>, String> {
    let valid: Vec<PathBuf> = paths.iter().filter(|p| p.is_dir()).cloned().collect();
    if valid.is_empty() {
        return Ok(None);
    }

    let last_emit = Arc::new(AtomicU64::new(0));
    let mut watcher = notify::recommended_watcher(move |res: Result<Event, notify::Error>| {
        if let Ok(event) = res {
            let relevant = matches!(
                event.kind,
                EventKind::Create(_)
                    | EventKind::Modify(notify::event::ModifyKind::Name(_))
                    | EventKind::Modify(notify::event::ModifyKind::Data(_))
            );
            if !relevant {
                return;
            }
            let now = current_millis();
            let prev = last_emit.load(Ordering::Relaxed);
            if now.saturating_sub(prev) >= 450 {
                last_emit.store(now, Ordering::Relaxed);
                let _ = app.emit(event_name, ());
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
    }))
}
