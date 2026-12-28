use std::cmp::Ordering;
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering as AtomicOrdering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use futures_util::StreamExt;
use reqwest::header::USER_AGENT;
use reqwest::Url;
use sha2::{Digest, Sha256};
use tauri::AppHandle;

use crate::core::db::AppState;

use super::releases::{allow_localhost_urls, build_http_client};
use super::types::{current_app_version, now_unix_secs, CandidateUpdate, StagedUpdateRecord};
use super::verify::{
    compare_semver, configured_public_key, hex_encode_lower, validate_trusted_updater_url,
    verify_file_sha256_and_size, verify_manifest_signature,
};
use super::{emit_state, MAX_INSTALLER_BYTES, STAGED_RECORD_FILE};

pub(super) fn cleanup_stale_files(updates_dir: &Path, current_version: &str) {
    let Ok(entries) = fs::read_dir(updates_dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        if name.ends_with(".part") || name.ends_with(".tmp") {
            let _ = fs::remove_file(&path);
            continue;
        }
        if let Some(rest) = name.strip_prefix("aterves-setup-") {
            if let Some(ver) = rest.strip_suffix(".exe") {
                if compare_semver(ver, current_version) != Ordering::Greater {
                    let _ = fs::remove_file(&path);
                }
            }
        }
    }
}

pub(super) fn load_valid_staged_record(
    updates_dir: &Path,
    current_version: &str,
) -> Option<StagedUpdateRecord> {
    let record_path = updates_dir.join(STAGED_RECORD_FILE);
    let raw = fs::read_to_string(&record_path).ok()?;
    let record: StagedUpdateRecord = serde_json::from_str(&raw).ok()?;

    if compare_semver(&record.manifest.version, current_version) != Ordering::Greater {
        let _ = fs::remove_file(&record_path);
        let _ = fs::remove_file(&record.staged_path);
        return None;
    }

    let pubkey = configured_public_key()?;
    if verify_manifest_signature(&record.manifest, &pubkey).is_err() {
        let _ = fs::remove_file(&record_path);
        let _ = fs::remove_file(&record.staged_path);
        return None;
    }

    let staged_path = PathBuf::from(&record.staged_path);
    if verify_file_sha256_and_size(
        &staged_path,
        &record.manifest.installer.sha256,
        record.manifest.installer.size,
    )
    .is_err()
    {
        let _ = fs::remove_file(&record_path);
        let _ = fs::remove_file(&staged_path);
        return None;
    }

    Some(record)
}

pub(super) fn save_staged_record(
    updates_dir: &Path,
    record: &StagedUpdateRecord,
) -> Result<(), String> {
    fs::create_dir_all(updates_dir)
        .map_err(|e| format!("Failed to create updates directory: {e}"))?;
    let record_path = updates_dir.join(STAGED_RECORD_FILE);
    let tmp_path = updates_dir.join("staged-update.json.tmp");
    let json = serde_json::to_string_pretty(record)
        .map_err(|e| format!("Failed to serialize staged update metadata: {e}"))?;
    fs::write(&tmp_path, json)
        .map_err(|e| format!("Failed to write staged update metadata: {e}"))?;
    fs::rename(&tmp_path, &record_path)
        .map_err(|e| format!("Failed to finalize staged update metadata: {e}"))?;
    Ok(())
}

pub(super) async fn download_and_stage_update(
    app: &AppHandle,
    state: &AppState,
    candidate: &CandidateUpdate,
    updates_dir: &Path,
    part_path: &Path,
    final_path: &Path,
    cancel_flag: &Arc<AtomicBool>,
) -> Result<StagedUpdateRecord, (bool, String)> {
    let pubkey = configured_public_key().ok_or_else(|| {
        (
            false,
            "Update verification key is not configured in this build".to_string(),
        )
    })?;
    verify_manifest_signature(&candidate.manifest, &pubkey).map_err(|e| (false, e))?;

    let url = Url::parse(&candidate.download_url)
        .map_err(|e| (false, format!("Invalid download URL: {e}")))?;
    validate_trusted_updater_url(&url, allow_localhost_urls()).map_err(|e| (false, e))?;

    fs::create_dir_all(updates_dir)
        .map_err(|e| (false, format!("Failed to create updates folder: {e}")))?;
    let _ = fs::remove_file(part_path);

    let client = build_http_client(300).map_err(|e| (false, e))?;
    let resp = client
        .get(url)
        .header(USER_AGENT, format!("Aterves/{}", current_app_version()))
        .send()
        .await
        .map_err(|e| (false, format!("Failed to download installer: {e}")))?;

    if !resp.status().is_success() {
        return Err((
            false,
            format!(
                "Installer download failed with HTTP {}",
                resp.status().as_u16()
            ),
        ));
    }

    let expected_size = candidate.manifest.installer.size;
    let mut file = File::create(part_path)
        .map_err(|e| (false, format!("Could not create temp update file: {e}")))?;
    let mut hasher = Sha256::new();
    let mut downloaded: u64 = 0;
    let mut last_emit = Instant::now();
    let mut stream = resp.bytes_stream();

    while let Some(chunk_res) = stream.next().await {
        if cancel_flag.load(AtomicOrdering::Relaxed) {
            let _ = fs::remove_file(part_path);
            return Err((true, "Download cancelled".to_string()));
        }
        let chunk = chunk_res
            .map_err(|e| (false, format!("Network error during update download: {e}")))?;
        downloaded = downloaded.saturating_add(chunk.len() as u64);
        if downloaded > expected_size || downloaded > MAX_INSTALLER_BYTES {
            let _ = fs::remove_file(part_path);
            return Err((
                false,
                "Downloaded installer exceeded signed manifest size".to_string(),
            ));
        }
        file.write_all(&chunk)
            .map_err(|e| (false, format!("Disk write error during update download: {e}")))?;
        hasher.update(&chunk);

        if last_emit.elapsed() >= Duration::from_millis(150) {
            last_emit = Instant::now();
            if let Ok(mut guard) = state.updater.lock() {
                guard.downloaded_bytes = downloaded;
                let dto = guard.to_dto();
                emit_state(app, &dto);
            }
        }
    }

    file.sync_all()
        .map_err(|e| (false, format!("Failed flushing downloaded installer: {e}")))?;
    drop(file);

    if downloaded != expected_size {
        let _ = fs::remove_file(part_path);
        return Err((
            false,
            format!(
                "Incomplete installer download (expected {expected_size} bytes, got {downloaded} bytes)"
            ),
        ));
    }

    let actual_sha = hex_encode_lower(&hasher.finalize());
    let expected_sha = candidate
        .manifest
        .installer
        .sha256
        .trim()
        .to_ascii_lowercase();
    if actual_sha != expected_sha {
        let _ = fs::remove_file(part_path);
        return Err((
            false,
            "SHA-256 verification failed for downloaded installer".to_string(),
        ));
    }

    if final_path.exists() {
        let _ = fs::remove_file(final_path);
    }
    fs::rename(part_path, final_path)
        .map_err(|e| (false, format!("Could not finalize staged installer: {e}")))?;

    let record = StagedUpdateRecord {
        manifest: candidate.manifest.clone(),
        download_url: candidate.download_url.clone(),
        release_url: candidate.release_url.clone(),
        staged_path: final_path.to_string_lossy().to_string(),
        downloaded_at: now_unix_secs(),
    };
    save_staged_record(updates_dir, &record).map_err(|e| (false, e))?;
    Ok(record)
}
