use std::path::Path;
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
