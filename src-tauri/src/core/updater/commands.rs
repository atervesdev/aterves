use std::cmp::Ordering;
use std::fs;
use std::sync::atomic::{AtomicBool, Ordering as AtomicOrdering};
use std::sync::Arc;

use tauri::{AppHandle, State};

use crate::core::db::AppState;

use super::downloader::download_and_stage_update;
use super::installer::spawn_headless_installer;
use super::releases::{check_cdn_release, save_manifest_cache};
use super::types::{
    is_dev_build, now_unix_secs, PostUpdateNotice, UpdateChannel, UpdatePhase, UpdaterStatusDto,
};
use super::verify::{compare_semver, sanitize_version_for_filename};
use super::{emit_state, LAST_RESULT_FILE, STAGED_RECORD_FILE};

#[tauri::command]
pub fn updater_get_status(state: State<'_, AppState>) -> Result<UpdaterStatusDto, String> {
    let guard = state.updater.lock().map_err(|e| e.to_string())?;
    Ok(guard.to_dto())
}

#[tauri::command]
pub fn updater_sync_settings(
    app: AppHandle,
    state: State<'_, AppState>,
    channel: Option<UpdateChannel>,
    apply_on_quit: Option<bool>,
) -> Result<UpdaterStatusDto, String> {
    let dto = {
        let mut guard = state.updater.lock().map_err(|e| e.to_string())?;
        if let Some(ch) = channel {
            if guard.channel != ch {
                guard.channel = ch;
                // Invalidate cached check state if user switched channels and no download is active.
                if matches!(guard.phase, UpdatePhase::Idle | UpdatePhase::Error) {
                    guard.error = None;
                }
            }
        }
        if let Some(flag) = apply_on_quit {
            guard.apply_on_quit = flag;
        }
        guard.to_dto()
    };
    emit_state(&app, &dto);
    Ok(dto)
}

#[tauri::command]
pub fn updater_consume_post_update_notice(
    state: State<'_, AppState>,
) -> Result<Option<PostUpdateNotice>, String> {
    let result_path = {
        let guard = state.updater.lock().map_err(|e| e.to_string())?;
        guard.updates_dir.join(LAST_RESULT_FILE)
    };
    if !result_path.is_file() {
        return Ok(None);
    }
    let raw = fs::read_to_string(&result_path).ok();
    let _ = fs::remove_file(&result_path);
    let Some(text) = raw else {
        return Ok(None);
    };
    let parsed = serde_json::from_str::<PostUpdateNotice>(&text).ok();
    Ok(parsed)
}

#[tauri::command]
pub async fn updater_check_now(
    app: AppHandle,
    state: State<'_, AppState>,
    channel_override: Option<UpdateChannel>,
) -> Result<UpdaterStatusDto, String> {
    let (channel, cache, updates_dir, already_staged_version) = {
        let mut guard = state.updater.lock().map_err(|e| e.to_string())?;
        if matches!(
            guard.phase,
            UpdatePhase::Checking | UpdatePhase::Downloading | UpdatePhase::Applying
        ) {
            return Ok(guard.to_dto());
        }
        if let Some(ch) = channel_override {
            guard.channel = ch;
        }
        guard.phase = UpdatePhase::Checking;
        guard.error = None;
        let dto = guard.to_dto();
        emit_state(&app, &dto);
        (
            guard.channel,
            guard.manifest_cache.clone(),
            guard.updates_dir.clone(),
            guard.staged.as_ref().map(|s| s.manifest.version.clone()),
        )
    };

    let check_result = check_cdn_release(channel, cache).await;

    let dto = {
        let mut guard = state.updater.lock().map_err(|e| e.to_string())?;
        guard.last_checked_at = Some(now_unix_secs());

        match check_result {
            Ok((Some(candidate), next_cache)) => {
                save_manifest_cache(&updates_dir, &next_cache);
                guard.manifest_cache = next_cache;
                guard.error = None;

                // Keep Ready state if this exact version is already downloaded & verified on disk.
                let already_ready = already_staged_version
                    .as_deref()
                    .map(|v| compare_semver(v, &candidate.manifest.version) == Ordering::Equal)
                    .unwrap_or(false)
                    && guard.staged.is_some();

                guard.total_bytes = candidate.manifest.installer.size;
                guard.candidate = Some(candidate);
                if already_ready {
                    guard.downloaded_bytes = guard.total_bytes;
                    guard.phase = UpdatePhase::Ready;
                } else {
                    guard.downloaded_bytes = 0;
                    guard.staged = None;
                    guard.phase = UpdatePhase::Available;
                }
            }
            Ok((None, next_cache)) => {
                save_manifest_cache(&updates_dir, &next_cache);
                guard.manifest_cache = next_cache;
                guard.error = None;
                // Keep Ready state if user previously staged a newer build on another channel.
                if guard.staged.is_some() {
                    guard.phase = UpdatePhase::Ready;
                } else {
                    guard.candidate = None;
                    guard.downloaded_bytes = 0;
                    guard.total_bytes = 0;
                    guard.phase = UpdatePhase::Idle;
                }
            }
            Err(err) => {
                if guard.staged.is_some() {
                    guard.phase = UpdatePhase::Ready;
                    guard.error = Some(err);
                } else {
                    guard.phase = UpdatePhase::Error;
                    guard.error = Some(err);
                }
            }
        }
        guard.to_dto()
    };

    emit_state(&app, &dto);
    Ok(dto)
}

#[tauri::command]
pub async fn updater_download_update(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<UpdaterStatusDto, String> {
    let (candidate, updates_dir, cancel_flag) = {
        let mut guard = state.updater.lock().map_err(|e| e.to_string())?;
        if guard.phase == UpdatePhase::Ready || guard.phase == UpdatePhase::Downloading {
            return Ok(guard.to_dto());
        }
        let candidate = guard
            .candidate
            .clone()
            .ok_or_else(|| "No update is currently available to download".to_string())?;
        let cancel_flag = Arc::new(AtomicBool::new(false));
        guard.download_cancel = Some(Arc::clone(&cancel_flag));
        guard.phase = UpdatePhase::Downloading;
        guard.downloaded_bytes = 0;
        guard.total_bytes = candidate.manifest.installer.size;
        guard.error = None;
        let dto = guard.to_dto();
        emit_state(&app, &dto);
        (candidate, guard.updates_dir.clone(), cancel_flag)
    };

    let safe_ver = sanitize_version_for_filename(&candidate.manifest.version);
    let final_path = updates_dir.join(format!("aterves-setup-{safe_ver}.exe"));
    let part_path = updates_dir.join(format!("aterves-setup-{safe_ver}.exe.part"));

    let download_result = download_and_stage_update(
        &app,
        &state,
        &candidate,
        &updates_dir,
        &part_path,
        &final_path,
        &cancel_flag,
    )
    .await;

    let dto = {
        let mut guard = state.updater.lock().map_err(|e| e.to_string())?;
        guard.download_cancel = None;
        match download_result {
            Ok(record) => {
                guard.downloaded_bytes = record.manifest.installer.size;
                guard.total_bytes = record.manifest.installer.size;
                guard.staged = Some(record);
                guard.phase = UpdatePhase::Ready;
                guard.error = None;
            }
            Err((true, _)) => {
                // User cancelled download — return cleanly to Available state.
                guard.downloaded_bytes = 0;
                guard.phase = if guard.candidate.is_some() {
                    UpdatePhase::Available
                } else {
                    UpdatePhase::Idle
                };
                guard.error = None;
            }
            Err((false, err)) => {
                let _ = fs::remove_file(&part_path);
                guard.downloaded_bytes = 0;
                guard.phase = UpdatePhase::Error;
                guard.error = Some(err);
            }
        }
        guard.to_dto()
    };

    emit_state(&app, &dto);
    Ok(dto)
}

#[tauri::command]
pub fn updater_cancel_download(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<UpdaterStatusDto, String> {
    let dto = {
        let guard = state.updater.lock().map_err(|e| e.to_string())?;
        if let Some(ref flag) = guard.download_cancel {
            flag.store(true, AtomicOrdering::Relaxed);
        }
        guard.to_dto()
    };
    emit_state(&app, &dto);
    Ok(dto)
}

#[tauri::command]
pub fn updater_apply_now(
    app: AppHandle,
    state: State<'_, AppState>,
    relaunch: Option<bool>,
) -> Result<(), String> {
    if is_dev_build() {
        return Err(
            "Self-update installation is disabled in development builds (build a release installer to test).".into(),
        );
    }

    let relaunch = relaunch.unwrap_or(true);

    let (staged, updates_dir) = {
        let mut guard = state.updater.lock().map_err(|e| e.to_string())?;
        let staged = guard
            .staged
            .clone()
            .ok_or_else(|| "No verified update is staged and ready to install".to_string())?;
        guard.phase = UpdatePhase::Applying;
        guard.handoff_spawned = true;
        guard.error = None;
        let dto = guard.to_dto();
        emit_state(&app, &dto);
        (staged, guard.updates_dir.clone())
    };

    if let Err(err) = spawn_headless_installer(&staged, &updates_dir, relaunch) {
        if let Ok(mut guard) = state.updater.lock() {
            guard.handoff_spawned = false;
            guard.phase = UpdatePhase::Error;
            guard.error = Some(err.clone());
            let dto = guard.to_dto();
            emit_state(&app, &dto);
        }
        return Err(err);
    }

    // Clear persisted staged pointer so the next launch starts clean.
    let _ = fs::remove_file(updates_dir.join(STAGED_RECORD_FILE));

    app.exit(0);
    Ok(())
}
