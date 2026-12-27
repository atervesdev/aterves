use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

use rusqlite::{params, Connection, OptionalExtension};
use tauri::{AppHandle, Manager};

use crate::core::db::{
    canonicalize_dir, get_active_root_dir, require_active_root_dir, AppState,
};
use crate::core::fs_ops::{move_path_cross_device, unique_numbered_path_in_dir};
use crate::core::watcher::start_watching_many_non_recursive;

use super::dto::{
    OsIntakeSnapshotDto, OsIntakeSourceDto, OsIntakeSweepResultDto, SortedItemDto,
};
use super::helpers::{
    classify_library_bucket, is_file_settled, is_ignored_entry, resolve_bucket_root,
};

const OS_INTAKE_PREF_KEY: &str = "libraryOsIntake";

struct OsIntakeSourceSpec {
    id: &'static str,
    label: &'static str,
    jp_label: &'static str,
    target_hint: &'static str,
    allowed_buckets: &'static [&'static str],
}

/// Safe OS drop zones that may optionally flow into `<AtervesRoot>\Library`.
/// NOTE: `Documents` is intentionally NEVER listed here so Windows/app/game data stays safe.
const OS_INTAKE_SPECS: &[OsIntakeSourceSpec] = &[
    OsIntakeSourceSpec {
        id: "downloads",
        label: "Downloads",
        jp_label: "ダウンロード",
        target_hint: "Documents · Pictures · Audio · Videos (skips installers & archives)",
        allowed_buckets: &["documents", "pictures", "audio", "videos"],
    },
    OsIntakeSourceSpec {
        id: "screenshots",
        label: "Screenshots",
        jp_label: "スクリーンショット",
        target_hint: "Pictures · Videos",
        allowed_buckets: &["pictures", "videos"],
    },
    OsIntakeSourceSpec {
        id: "pictures",
        label: "Pictures",
        jp_label: "ピクチャ",
        target_hint: "Pictures (loose files only)",
        allowed_buckets: &["pictures"],
    },
    OsIntakeSourceSpec {
        id: "captures",
        label: "Captures",
        jp_label: "キャプチャ",
        target_hint: "Videos · Pictures",
        allowed_buckets: &["videos", "pictures"],
    },
    OsIntakeSourceSpec {
        id: "videos",
        label: "Videos",
        jp_label: "ビデオ",
        target_hint: "Videos (loose files only)",
        allowed_buckets: &["videos"],
    },
    OsIntakeSourceSpec {
        id: "music",
        label: "Music",
        jp_label: "ミュージック",
        target_hint: "Audio (loose files only)",
        allowed_buckets: &["audio"],
    },
    OsIntakeSourceSpec {
        id: "desktop",
        label: "Desktop",
        jp_label: "デスクトップ",
        target_hint: "Loose media & docs only (skips shortcuts, apps & folders)",
        allowed_buckets: &["documents", "pictures", "audio", "videos"],
    },
];

fn normalize_intake_mode(raw: &str) -> &'static str {
    match raw.trim().to_lowercase().as_str() {
        "auto" => "auto",
        "manual" => "manual",
        _ => "off",
    }
}

fn user_profile_dir() -> Option<PathBuf> {
    std::env::var("USERPROFILE").ok().map(PathBuf::from)
}

fn resolve_os_intake_path(app: &AppHandle, source_id: &str) -> Option<PathBuf> {
    let profile = user_profile_dir();
    match source_id {
        "downloads" => app
            .path()
            .download_dir()
            .ok()
            .or_else(|| profile.map(|p| p.join("Downloads"))),
        "screenshots" => {
            let pics = app
                .path()
                .picture_dir()
                .ok()
                .or_else(|| profile.map(|p| p.join("Pictures")))?;
            Some(pics.join("Screenshots"))
        }
        "pictures" => app
            .path()
            .picture_dir()
            .ok()
            .or_else(|| profile.map(|p| p.join("Pictures"))),
        "captures" => {
            let vids = app
                .path()
                .video_dir()
                .ok()
                .or_else(|| profile.map(|p| p.join("Videos")))?;
            Some(vids.join("Captures"))
        }
        "videos" => app
            .path()
            .video_dir()
            .ok()
            .or_else(|| profile.map(|p| p.join("Videos"))),
        "music" => app
            .path()
            .audio_dir()
            .ok()
            .or_else(|| profile.map(|p| p.join("Music"))),
        "desktop" => app
            .path()
            .desktop_dir()
            .ok()
            .or_else(|| profile.map(|p| p.join("Desktop"))),
        _ => None,
    }
}

fn is_path_inside_aterves_root(dir: &Path) -> bool {
    let Some(root) = get_active_root_dir() else {
        return false;
    };
    let root_lower = canonicalize_dir(&root)
        .to_string_lossy()
        .trim_end_matches(['\\', '/'])
        .to_lowercase();
    let cand_lower = canonicalize_dir(dir)
        .to_string_lossy()
        .trim_end_matches(['\\', '/'])
        .to_lowercase();
    cand_lower == root_lower || cand_lower.starts_with(&format!("{root_lower}\\"))
}

fn is_ignored_os_intake_file(name: &str) -> bool {
    if is_ignored_entry(name) {
        return true;
    }
    let lower = name.to_lowercase();
    lower.ends_with(".lnk")
        || lower.ends_with(".url")
        || lower.ends_with(".exe")
        || lower.ends_with(".msi")
        || lower.ends_with(".bat")
        || lower.ends_with(".cmd")
        || lower.ends_with(".ps1")
        || lower.ends_with(".appref-ms")
        || lower.ends_with(".opdownload")
        || lower.ends_with(".ini")
        || lower.starts_with("~$")
}

fn load_os_intake_modes(conn: &Connection) -> HashMap<String, String> {
    let raw: Option<String> = conn
        .query_row(
            "SELECT value FROM preferences WHERE key = ?1",
            params![OS_INTAKE_PREF_KEY],
            |row| row.get(0),
        )
        .optional()
        .ok()
        .flatten();

    let mut map: HashMap<String, String> = raw
        .and_then(|s| serde_json::from_str::<HashMap<String, String>>(&s).ok())
        .unwrap_or_default();

    // Ensure only valid spec keys & normalized values exist
    let mut clean = HashMap::new();
    for spec in OS_INTAKE_SPECS {
        let mode = map
            .remove(spec.id)
            .map(|m| normalize_intake_mode(&m).to_string())
            .unwrap_or_else(|| "off".to_string());
        clean.insert(spec.id.to_string(), mode);
    }
    clean
}

fn save_os_intake_modes(conn: &Connection, modes: &HashMap<String, String>) -> Result<(), String> {
    let json = serde_json::to_string(modes).map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO preferences(key, value) VALUES(?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![OS_INTAKE_PREF_KEY, json],
    )
    .map_err(|e| format!("failed to save OS intake preferences: {e}"))?;
    Ok(())
}

fn classify_intake_file(spec: &OsIntakeSourceSpec, path: &Path) -> Option<&'static str> {
    let meta = fs::symlink_metadata(path).ok()?;
    if meta.file_type().is_symlink() || !meta.is_file() {
        return None;
    }
    let name = path.file_name()?.to_string_lossy();
    if is_ignored_os_intake_file(&name) {
        return None;
    }
    let ext_lower = path
        .extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .unwrap_or_default();
    let bucket = classify_library_bucket(&ext_lower)?;
    if spec.allowed_buckets.contains(&bucket) {
        Some(bucket)
    } else {
        None
    }
}

fn count_pending_intake_files(spec: &OsIntakeSourceSpec, dir: &Path) -> usize {
    if !dir.is_dir() || is_path_inside_aterves_root(dir) {
        return 0;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return 0;
    };
    entries
        .filter_map(Result::ok)
        .filter(|e| classify_intake_file(spec, &e.path()).is_some())
        .count()
}

fn build_os_intake_snapshot(
    app: &AppHandle,
    modes: &HashMap<String, String>,
) -> OsIntakeSnapshotDto {
    let mut sources = Vec::with_capacity(OS_INTAKE_SPECS.len());
    let mut total_pending_enabled = 0usize;
    let mut auto_active_count = 0usize;

    for spec in OS_INTAKE_SPECS {
        let resolved = resolve_os_intake_path(app, spec.id);
        let exists = resolved.as_ref().map(|p| p.is_dir()).unwrap_or(false);
        let inside_aterves_root = resolved
            .as_ref()
            .map(|p| is_path_inside_aterves_root(p))
            .unwrap_or(false);
        let mode = modes
            .get(spec.id)
            .map(|s| normalize_intake_mode(s).to_string())
            .unwrap_or_else(|| "off".to_string());
        let pending_count = match (&resolved, exists, inside_aterves_root) {
            (Some(dir), true, false) => count_pending_intake_files(spec, dir),
            _ => 0,
        };
        if mode != "off" {
            total_pending_enabled += pending_count;
        }
        if mode == "auto" && exists && !inside_aterves_root {
            auto_active_count += 1;
        }

        sources.push(OsIntakeSourceDto {
            id: spec.id.to_string(),
            label: spec.label.to_string(),
            jp_label: spec.jp_label.to_string(),
            path: resolved
                .map(|p| p.to_string_lossy().to_string())
                .unwrap_or_default(),
            exists,
            mode,
            pending_count,
            target_hint: spec.target_hint.to_string(),
            inside_aterves_root,
        });
    }

    OsIntakeSnapshotDto {
        sources,
        total_pending_enabled,
        auto_active_count,
    }
}

fn sync_intake_watcher_inner(
    app: &AppHandle,
    state: &AppState,
    modes: &HashMap<String, String>,
) -> Result<(), String> {
    if get_active_root_dir().is_none() {
        if let Ok(mut guard) = state.intake_watcher.lock() {
            *guard = None;
        }
        return Ok(());
    }

    let mut dirs_to_watch = Vec::new();
    for spec in OS_INTAKE_SPECS {
        if modes.get(spec.id).map(|m| m.as_str()) == Some("auto") {
            if let Some(dir) = resolve_os_intake_path(app, spec.id) {
                if dir.is_dir() && !is_path_inside_aterves_root(&dir) {
                    dirs_to_watch.push(dir);
                }
            }
        }
    }

    let handle = start_watching_many_non_recursive(
        app.clone(),
        &dirs_to_watch,
        "aterves://os-intake-changed",
    )?;
    let mut guard = state.intake_watcher.lock().map_err(|e| e.to_string())?;
    *guard = handle;
    Ok(())
}

#[tauri::command]
pub async fn get_os_intake_status(app: AppHandle) -> Result<OsIntakeSnapshotDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let modes = {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            load_os_intake_modes(&conn)
        };
        Ok(build_os_intake_snapshot(&app, &modes))
    })
    .await
    .map_err(|e| format!("OS intake status task failed: {e}"))?
}

#[tauri::command]
pub async fn set_os_intake_mode(
    app: AppHandle,
    source_id: String,
    mode: String,
) -> Result<OsIntakeSnapshotDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let clean_id = source_id.trim().to_lowercase();
        if !OS_INTAKE_SPECS.iter().any(|s| s.id == clean_id) {
            return Err(format!("Unsupported OS intake source: {source_id}"));
        }
        let clean_mode = normalize_intake_mode(&mode).to_string();

        let modes = {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            let mut modes = load_os_intake_modes(&conn);
            modes.insert(clean_id, clean_mode);
            save_os_intake_modes(&conn, &modes)?;
            modes
        };

        let _ = sync_intake_watcher_inner(&app, &state, &modes);
        Ok(build_os_intake_snapshot(&app, &modes))
    })
    .await
    .map_err(|e| format!("OS intake mode task failed: {e}"))?
}

#[tauri::command]
pub async fn sync_os_intake_watcher(app: AppHandle) -> Result<OsIntakeSnapshotDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let modes = {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            load_os_intake_modes(&conn)
        };
        let _ = sync_intake_watcher_inner(&app, &state, &modes);
        Ok(build_os_intake_snapshot(&app, &modes))
    })
    .await
    .map_err(|e| format!("OS intake sync task failed: {e}"))?
}

#[tauri::command]
pub async fn run_os_intake_sweep(
    app: AppHandle,
    source_id: Option<String>,
    only_settled: Option<bool>,
) -> Result<OsIntakeSweepResultDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let _ = require_active_root_dir()?;
        let require_settled = only_settled.unwrap_or(false);

        let modes = {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            load_os_intake_modes(&conn)
        };

        let target_specs: Vec<&OsIntakeSourceSpec> = if let Some(ref sid) = source_id {
            let clean = sid.trim().to_lowercase();
            let Some(spec) = OS_INTAKE_SPECS.iter().find(|s| s.id == clean) else {
                return Err(format!("Unsupported OS intake source: {sid}"));
            };
            vec![spec]
        } else {
            OS_INTAKE_SPECS
                .iter()
                .filter(|spec| {
                    let m = modes.get(spec.id).map(|s| s.as_str()).unwrap_or("off");
                    if require_settled {
                        m == "auto"
                    } else {
                        m == "auto" || m == "manual"
                    }
                })
                .collect()
        };

        let mut result = OsIntakeSweepResultDto {
            moved_count: 0,
            skipped_unsettled: 0,
            documents: 0,
            pictures: 0,
            audio: 0,
            videos: 0,
            items: Vec::new(),
            errors: Vec::new(),
        };

        for spec in target_specs {
            let Some(dir) = resolve_os_intake_path(&app, spec.id) else {
                continue;
            };
            if !dir.is_dir() || is_path_inside_aterves_root(&dir) {
                continue;
            }
            let Ok(entries) = fs::read_dir(&dir) else {
                continue;
            };

            for entry in entries.filter_map(Result::ok) {
                let path = entry.path();
                let Some(bucket) = classify_intake_file(spec, &path) else {
                    continue;
                };

                if require_settled && !is_file_settled(&path) {
                    result.skipped_unsettled += 1;
                    continue;
                }

                let name = entry.file_name().to_string_lossy().to_string();
                let Ok((_, bucket_root)) = resolve_bucket_root(bucket) else {
                    continue;
                };
                let (final_name, dest_full) = unique_numbered_path_in_dir(&bucket_root, &name);

                match move_path_cross_device(&path, &dest_full) {
                    Ok(()) => {
                        result.moved_count += 1;
                        match bucket {
                            "documents" => result.documents += 1,
                            "pictures" => result.pictures += 1,
                            "audio" => result.audio += 1,
                            "videos" => result.videos += 1,
                            _ => {}
                        }
                        result.items.push(SortedItemDto {
                            name,
                            final_name,
                            bucket: bucket.to_string(),
                        });
                    }
                    Err(err) => {
                        if require_settled {
                            result.skipped_unsettled += 1;
                        } else {
                            result.errors.push(format!("{name}: {err}"));
                        }
                    }
                }
            }
        }

        Ok(result)
    })
    .await
    .map_err(|e| format!("OS intake sweep task failed: {e}"))?
}
