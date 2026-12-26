//! Core auto-updater service for Aterves (Windows headless update flow).
//!
//! Security & integrity guarantees:
//! - Release checks query GitHub Releases (`atervesdev/aterves`) over HTTPS with `If-None-Match` ETag caching.
//! - Every update manifest (`aterves-update.json`) MUST carry a valid RFC 8032 Ed25519 signature over its
//!   canonical payload (`aterves-update-v1\n<version>\n<channel>\n<filename>\n<size>\n<sha256>`), verified
//!   against the public key embedded at build time (`src-tauri/updater-public.key`).
//! - Candidate versions MUST be strictly greater than the running SemVer 2.0 version (blocks downgrades).
//! - Download URLs and every HTTP redirect hop are restricted to trusted GitHub HTTPS origins.
//! - Streamed downloads verify exact byte count + SHA-256 into `%LOCALAPPDATA%\com.aterves.workspace\updates\`
//!   before atomic rename, and re-verify SHA-256 + Ed25519 signature right before spawning the headless installer.

use std::cmp::Ordering;
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering as AtomicOrdering};
use std::sync::Arc;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use base64::engine::general_purpose::STANDARD as BASE64_STD;
use base64::Engine;
use ed25519_dalek::{Signature, VerifyingKey};
use futures_util::StreamExt;
use reqwest::header::{ACCEPT, ETAG, IF_NONE_MATCH, USER_AGENT};
use reqwest::{redirect, Client, StatusCode, Url};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Emitter, Manager, State};

use crate::core::db::AppState;

pub const UPDATER_STATE_EVENT: &str = "aterves://updater-state";

const GITHUB_RELEASES_API: &str =
    "https://api.github.com/repos/atervesdev/aterves/releases?per_page=15";
const MANIFEST_ASSET_NAME: &str = "aterves-update.json";
const LEGACY_INSTALLER_ASSET_NAME: &str = "aterves-setup.exe";
const STAGED_RECORD_FILE: &str = "staged-update.json";
const LAST_RESULT_FILE: &str = "last-update-result.json";
const MAX_INSTALLER_BYTES: u64 = 256 * 1024 * 1024; // 256 MiB hard ceiling
const MAX_MANIFEST_BYTES: usize = 256 * 1024; // 256 KiB hard ceiling

const EMBEDDED_PUBLIC_KEY_RAW: &str = include_str!("../../updater-public.key");

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;
#[cfg(windows)]
const DETACHED_PROCESS: u32 = 0x0000_0008;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum UpdateChannel {
    Stable,
    Prerelease,
}

impl UpdateChannel {
    pub fn default_for_version(version: &str) -> Self {
        if version.contains('-') {
            Self::Prerelease
        } else {
            Self::Stable
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum UpdatePhase {
    Idle,
    Checking,
    Available,
    Downloading,
    Ready,
    Applying,
    Error,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallerArtifact {
    pub filename: String,
    pub size: u64,
    pub sha256: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReleaseManifest {
    pub schema_version: u32,
    pub version: String,
    #[serde(default)]
    pub tag: String,
    pub channel: String,
    #[serde(default)]
    pub published_at: String,
    #[serde(default)]
    pub notes: String,
    pub installer: InstallerArtifact,
    pub signature: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateReleaseInfo {
    pub version: String,
    pub tag: String,
    pub channel: String,
    pub published_at: String,
    pub notes: String,
    pub release_url: String,
    pub installer_size: u64,
    pub installer_sha256: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StagedUpdateRecord {
    pub manifest: ReleaseManifest,
    pub download_url: String,
    pub release_url: String,
    pub staged_path: String,
    pub downloaded_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PostUpdateNotice {
    pub ok: bool,
    pub version: String,
    pub previous_version: Option<String>,
    pub error: Option<String>,
    pub timestamp: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdaterStatusDto {
    pub current_version: String,
    pub channel: UpdateChannel,
    pub apply_on_quit: bool,
    pub is_dev_build: bool,
    pub signing_configured: bool,
    pub phase: UpdatePhase,
    pub release: Option<UpdateReleaseInfo>,
    pub downloaded_bytes: u64,
    pub total_bytes: u64,
    pub progress_percent: u8,
    pub last_checked_at: Option<u64>,
    pub error: Option<String>,
}

#[derive(Debug, Clone)]
struct CandidateUpdate {
    manifest: ReleaseManifest,
    download_url: String,
    release_url: String,
}

#[derive(Debug, Deserialize)]
struct GitHubRelease {
    tag_name: String,
    html_url: String,
    draft: bool,
    prerelease: bool,
    #[serde(default)]
    published_at: Option<String>,
    #[serde(default)]
    body: Option<String>,
    #[serde(default)]
    assets: Vec<GitHubAsset>,
}

#[derive(Debug, Deserialize)]
struct GitHubAsset {
    name: String,
    browser_download_url: String,
}

pub struct UpdaterRuntimeState {
    pub updates_dir: PathBuf,
    pub channel: UpdateChannel,
    pub apply_on_quit: bool,
    pub phase: UpdatePhase,
    candidate: Option<CandidateUpdate>,
    staged: Option<StagedUpdateRecord>,
    pub downloaded_bytes: u64,
    pub total_bytes: u64,
    pub last_checked_at: Option<u64>,
    pub error: Option<String>,
    last_etag: Option<String>,
    cached_releases_json: Option<String>,
    download_cancel: Option<Arc<AtomicBool>>,
    handoff_spawned: bool,
}

impl UpdaterRuntimeState {
    pub fn init(bootstrap_dir: &Path) -> Self {
        let updates_dir = bootstrap_dir.join("updates");
        let _ = fs::create_dir_all(&updates_dir);

        let current = current_app_version();
        let default_channel = UpdateChannel::default_for_version(&current);

        let mut state = Self {
            updates_dir: updates_dir.clone(),
            channel: default_channel,
            apply_on_quit: true,
            phase: UpdatePhase::Idle,
            candidate: None,
            staged: None,
            downloaded_bytes: 0,
            total_bytes: 0,
            last_checked_at: None,
            error: None,
            last_etag: None,
            cached_releases_json: None,
            download_cancel: None,
            handoff_spawned: false,
        };

        // Clean stray .part files and stale staged binaries from earlier/current versions.
        cleanup_stale_files(&updates_dir, &current);

        // Restore an already-downloaded, verified staged update if still newer than current version.
        if let Some(staged) = load_valid_staged_record(&updates_dir, &current) {
            state.total_bytes = staged.manifest.installer.size;
            state.downloaded_bytes = staged.manifest.installer.size;
            state.candidate = Some(CandidateUpdate {
                manifest: staged.manifest.clone(),
                download_url: staged.download_url.clone(),
                release_url: staged.release_url.clone(),
            });
            state.staged = Some(staged);
            state.phase = UpdatePhase::Ready;
        }

        state
    }

    pub fn to_dto(&self) -> UpdaterStatusDto {
        let release = self.candidate.as_ref().map(|c| UpdateReleaseInfo {
            version: c.manifest.version.clone(),
            tag: if c.manifest.tag.is_empty() {
                format!("v{}", c.manifest.version)
            } else {
                c.manifest.tag.clone()
            },
            channel: c.manifest.channel.clone(),
            published_at: c.manifest.published_at.clone(),
            notes: c.manifest.notes.clone(),
            release_url: c.release_url.clone(),
            installer_size: c.manifest.installer.size,
            installer_sha256: c.manifest.installer.sha256.clone(),
        });

        let progress_percent = if self.phase == UpdatePhase::Ready {
            100
        } else if self.total_bytes > 0 {
            ((self.downloaded_bytes.saturating_mul(100)) / self.total_bytes).min(100) as u8
        } else {
            0
        };

        UpdaterStatusDto {
            current_version: current_app_version(),
            channel: self.channel,
            apply_on_quit: self.apply_on_quit,
            is_dev_build: is_dev_build(),
            signing_configured: configured_public_key().is_some(),
            phase: self.phase,
            release,
            downloaded_bytes: self.downloaded_bytes,
            total_bytes: self.total_bytes,
            progress_percent,
            last_checked_at: self.last_checked_at,
            error: self.error.clone(),
        }
    }
}

pub fn current_app_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

pub fn is_dev_build() -> bool {
    if cfg!(debug_assertions) {
        return std::env::var("ATERVES_ALLOW_DEV_UPDATE").ok().as_deref() != Some("1");
    }
    false
}

fn now_unix_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn api_endpoint_url() -> String {
    if cfg!(debug_assertions) {
        if let Ok(custom) = std::env::var("ATERVES_UPDATE_API_URL") {
            let trimmed = custom.trim();
            if !trimmed.is_empty() {
                return trimmed.to_string();
            }
        }
    }
    GITHUB_RELEASES_API.to_string()
}

fn allow_localhost_urls() -> bool {
    cfg!(debug_assertions)
        && std::env::var("ATERVES_UPDATE_API_URL")
            .ok()
            .map(|v| !v.trim().is_empty())
            .unwrap_or(false)
}

/// Resolve and parse the Ed25519 verifying key baked into the binary (or debug env override).
fn configured_public_key() -> Option<VerifyingKey> {
    let raw = if cfg!(debug_assertions) {
        std::env::var("ATERVES_UPDATE_PUBKEY")
            .ok()
            .filter(|v| !v.trim().is_empty())
            .unwrap_or_else(|| EMBEDDED_PUBLIC_KEY_RAW.to_string())
    } else {
        EMBEDDED_PUBLIC_KEY_RAW.to_string()
    };

    let cleaned = raw
        .lines()
        .map(str::trim)
        .find(|line| !line.is_empty() && !line.starts_with('#'))
        .unwrap_or("");

    if cleaned.is_empty() || cleaned.starts_with("UNCONFIGURED") {
        return None;
    }

    parse_public_key_b64(cleaned).ok()
}

pub fn parse_public_key_b64(b64: &str) -> Result<VerifyingKey, String> {
    let decoded = BASE64_STD
        .decode(b64.trim())
        .map_err(|e| format!("Invalid Ed25519 public key base64: {e}"))?;
    let bytes: [u8; 32] = decoded
        .try_into()
        .map_err(|_| "Ed25519 public key must be exactly 32 bytes".to_string())?;
    VerifyingKey::from_bytes(&bytes).map_err(|e| format!("Invalid Ed25519 public key: {e}"))
}

/// Deterministic canonical string signed by `scripts/release-manifest.mjs`.
pub fn canonical_manifest_message(manifest: &ReleaseManifest) -> String {
    format!(
        "aterves-update-v1\n{}\n{}\n{}\n{}\n{}",
        manifest.version.trim(),
        manifest.channel.trim(),
        manifest.installer.filename.trim(),
        manifest.installer.size,
        manifest.installer.sha256.trim().to_ascii_lowercase(),
    )
}

/// Accepts `aterves-setup-<version>.exe` (preferred) or legacy `aterves-setup.exe`.
fn is_valid_installer_filename(name: &str) -> bool {
    let trimmed = name.trim();
    if trimmed.eq_ignore_ascii_case(LEGACY_INSTALLER_ASSET_NAME) {
        return true;
    }
    let lower = trimmed.to_ascii_lowercase();
    let Some(ver) = lower
        .strip_prefix("aterves-setup-")
        .and_then(|s| s.strip_suffix(".exe"))
    else {
        return false;
    };
    !ver.is_empty()
        && ver.len() <= 64
        && ver
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-' | b'_' | b'+'))
}

/// Validate manifest structure and strictly verify its Ed25519 signature.
pub fn verify_manifest_signature(
    manifest: &ReleaseManifest,
    verifying_key: &VerifyingKey,
) -> Result<(), String> {
    if manifest.schema_version != 1 {
        return Err(format!(
            "Unsupported update manifest schemaVersion: {}",
            manifest.schema_version
        ));
    }
    if manifest.version.trim().is_empty() {
        return Err("Update manifest is missing version".into());
    }
    if !is_valid_installer_filename(&manifest.installer.filename) {
        return Err(format!(
            "Unexpected installer filename in manifest: {}",
            manifest.installer.filename
        ));
    }
    if manifest.installer.size == 0 || manifest.installer.size > MAX_INSTALLER_BYTES {
        return Err(format!(
            "Invalid installer size in manifest: {} bytes",
            manifest.installer.size
        ));
    }
    let sha = manifest.installer.sha256.trim();
    if sha.len() != 64 || !sha.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err("Invalid SHA-256 digest format in update manifest".into());
    }

    let sig_decoded = BASE64_STD
        .decode(manifest.signature.trim())
        .map_err(|e| format!("Invalid Ed25519 signature encoding: {e}"))?;
    let sig_bytes: [u8; 64] = sig_decoded
        .try_into()
        .map_err(|_| "Ed25519 signature must be exactly 64 bytes".to_string())?;
    let signature = Signature::from_bytes(&sig_bytes);

    let msg = canonical_manifest_message(manifest);
    verifying_key
        .verify_strict(msg.as_bytes(), &signature)
        .map_err(|_| "Ed25519 signature verification failed for update manifest".to_string())
}

/// Validate that a download or redirect URL uses HTTPS and belongs to a trusted GitHub origin.
pub fn validate_trusted_url(url: &Url, allow_local: bool) -> Result<(), String> {
    let scheme = url.scheme();
    let host = url
        .host_str()
        .ok_or_else(|| "URL is missing a host".to_string())?
        .to_ascii_lowercase();

    if allow_local && (host == "127.0.0.1" || host == "localhost") && (scheme == "http" || scheme == "https") {
        return Ok(());
    }

    if scheme != "https" {
        return Err(format!("Refusing non-HTTPS update URL ({scheme})"));
    }

    let trusted = matches!(
        host.as_str(),
        "api.github.com"
            | "github.com"
            | "objects.githubusercontent.com"
            | "release-assets.githubusercontent.com"
            | "raw.githubusercontent.com"
    );

    if !trusted {
        return Err(format!("Refusing untrusted update host: {host}"));
    }

    Ok(())
}

/// Compare SemVer 2.0 versions including pre-release precedence
/// (`0.1.0-alpha.1 < 0.1.0-alpha.2 < 0.1.0-alpha.10 < 0.1.0-beta.1 < 0.1.0`).
pub fn compare_semver(new_ver: &str, existing_ver: &str) -> Ordering {
    fn parse(raw: &str) -> (Vec<u64>, Option<Vec<&str>>) {
        let trimmed = raw.trim().trim_start_matches(['v', 'V']);
        let without_build = trimmed.split('+').next().unwrap_or("");
        let (core, pre) = match without_build.split_once('-') {
            Some((c, p)) if !p.is_empty() => (c, Some(p.split('.').collect())),
            Some((c, _)) => (c, None),
            None => (without_build, None),
        };
        let nums = core
            .split('.')
            .map(|p| p.parse::<u64>().unwrap_or(0))
            .collect();
        (nums, pre)
    }

    let (a_core, a_pre) = parse(new_ver);
    let (b_core, b_pre) = parse(existing_ver);
    let max_len = a_core.len().max(b_core.len());
    for i in 0..max_len {
        let av = *a_core.get(i).unwrap_or(&0);
        let bv = *b_core.get(i).unwrap_or(&0);
        match av.cmp(&bv) {
            Ordering::Equal => continue,
            ord => return ord,
        }
    }

    match (a_pre, b_pre) {
        (None, None) => Ordering::Equal,
        (None, Some(_)) => Ordering::Greater,
        (Some(_), None) => Ordering::Less,
        (Some(ap), Some(bp)) => {
            for (ai, bi) in ap.iter().zip(bp.iter()) {
                let ord = match (ai.parse::<u64>(), bi.parse::<u64>()) {
                    (Ok(an), Ok(bn)) => an.cmp(&bn),
                    (Ok(_), Err(_)) => Ordering::Less,
                    (Err(_), Ok(_)) => Ordering::Greater,
                    (Err(_), Err(_)) => ai.cmp(bi),
                };
                if ord != Ordering::Equal {
                    return ord;
                }
            }
            ap.len().cmp(&bp.len())
        }
    }
}

fn sanitize_version_for_filename(version: &str) -> String {
    version
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect()
}

pub(crate) fn hex_encode_lower(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(bytes.len() * 2);
    for &b in bytes {
        out.push(HEX[(b >> 4) as usize] as char);
        out.push(HEX[(b & 0x0f) as usize] as char);
    }
    out
}

/// Verify an on-disk installer file against expected byte size and lowercase SHA-256 hex digest.
pub fn verify_file_sha256_and_size(
    path: &Path,
    expected_sha256: &str,
    expected_size: u64,
) -> Result<(), String> {
    let meta = fs::metadata(path)
        .map_err(|e| format!("Staged update binary is missing ({}): {e}", path.display()))?;
    if meta.len() != expected_size {
        return Err(format!(
            "Staged update size mismatch (expected {expected_size} bytes, got {} bytes)",
            meta.len()
        ));
    }

    let mut file = File::open(path)
        .map_err(|e| format!("Could not open staged update for verification: {e}"))?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 64 * 1024];
    loop {
        let n = file
            .read(&mut buf)
            .map_err(|e| format!("Failed reading staged update for verification: {e}"))?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    let actual_hex = hex_encode_lower(&hasher.finalize());
    let expected_hex = expected_sha256.trim().to_ascii_lowercase();
    if actual_hex != expected_hex {
        return Err("SHA-256 checksum mismatch for downloaded installer".into());
    }
    Ok(())
}

fn cleanup_stale_files(updates_dir: &Path, current_version: &str) {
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

fn load_valid_staged_record(updates_dir: &Path, current_version: &str) -> Option<StagedUpdateRecord> {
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

fn save_staged_record(updates_dir: &Path, record: &StagedUpdateRecord) -> Result<(), String> {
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

fn build_http_client(timeout_secs: u64) -> Result<Client, String> {
    let allow_local = allow_localhost_urls();
    let policy = redirect::Policy::custom(move |attempt| {
        if attempt.previous().len() >= 5 {
            return attempt.error("Too many HTTP redirects");
        }
        if let Err(reason) = validate_trusted_url(attempt.url(), allow_local) {
            return attempt.error(reason);
        }
        attempt.follow()
    });

    Client::builder()
        .timeout(Duration::from_secs(timeout_secs))
        .connect_timeout(Duration::from_secs(15))
        .redirect(policy)
        .build()
        .map_err(|e| format!("Failed to build HTTP client: {e}"))
}

fn emit_state(app: &AppHandle, dto: &UpdaterStatusDto) {
    let _ = app.emit(UPDATER_STATE_EVENT, dto);
}

fn select_best_github_release<'a>(
    releases: &'a [GitHubRelease],
    channel: UpdateChannel,
    current_version: &str,
) -> Option<(&'a GitHubRelease, &'a GitHubAsset, &'a GitHubAsset)> {
    let mut best: Option<(String, &GitHubRelease, &GitHubAsset, &GitHubAsset)> = None;

    for rel in releases {
        if rel.draft {
            continue;
        }
        if channel == UpdateChannel::Stable && rel.prerelease {
            continue;
        }
        let tag_ver = rel.tag_name.trim().trim_start_matches(['v', 'V']);
        let expected_versioned = format!("aterves-setup-{tag_ver}.exe");
        let manifest_asset = rel
            .assets
            .iter()
            .find(|a| a.name.eq_ignore_ascii_case(MANIFEST_ASSET_NAME));
        let installer_asset = rel
            .assets
            .iter()
            .find(|a| a.name.eq_ignore_ascii_case(&expected_versioned))
            .or_else(|| {
                rel.assets
                    .iter()
                    .find(|a| is_valid_installer_filename(&a.name))
            });

        let (Some(m_asset), Some(i_asset)) = (manifest_asset, installer_asset) else {
            continue;
        };

        if compare_semver(tag_ver, current_version) != Ordering::Greater {
            continue;
        }

        let is_newer = match &best {
            None => true,
            Some((best_ver, _, _, _)) => compare_semver(tag_ver, best_ver) == Ordering::Greater,
        };
        if is_newer {
            best = Some((tag_ver.to_string(), rel, m_asset, i_asset));
        }
    }

    best.map(|(_, rel, m, i)| (rel, m, i))
}

fn resolve_target_install_dir() -> Result<PathBuf, String> {
    let exe = std::env::current_exe()
        .map_err(|e| format!("Could not resolve running executable path: {e}"))?;
    exe.parent()
        .map(|p| p.to_path_buf())
        .ok_or_else(|| "Could not determine Aterves install directory".to_string())
}

fn spawn_headless_installer(
    staged: &StagedUpdateRecord,
    updates_dir: &Path,
    relaunch: bool,
) -> Result<(), String> {
    let pubkey = configured_public_key()
        .ok_or_else(|| "Update signing key is not configured in this build".to_string())?;
    verify_manifest_signature(&staged.manifest, &pubkey)?;

    let current = current_app_version();
    if compare_semver(&staged.manifest.version, &current) != Ordering::Greater {
        return Err(format!(
            "Refusing non-upgrade version {} over current {}",
            staged.manifest.version, current
        ));
    }

    let staged_exe = PathBuf::from(&staged.staged_path);
    verify_file_sha256_and_size(
        &staged_exe,
        &staged.manifest.installer.sha256,
        staged.manifest.installer.size,
    )?;

    let install_dir = resolve_target_install_dir()?;
    let result_file = updates_dir.join(LAST_RESULT_FILE);
    let pid = std::process::id().to_string();

    let mut cmd = Command::new(&staged_exe);
    cmd.arg("--update")
        .arg("--quiet")
        .arg("--wait-pid")
        .arg(&pid)
        .arg("--install-dir")
        .arg(&install_dir)
        .arg("--previous-version")
        .arg(&current)
        .arg("--cleanup-self")
        .arg("--result-file")
        .arg(&result_file);

    if relaunch {
        cmd.arg("--relaunch");
    }

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(CREATE_NO_WINDOW | DETACHED_PROCESS);
    }

    cmd.spawn()
        .map_err(|e| format!("Failed to launch headless updater: {e}"))?;

    Ok(())
}

/// Called from `tauri::RunEvent::Exit` to silently apply a ready update on quit when enabled.
pub fn maybe_spawn_on_quit(app: &AppHandle) {
    if is_dev_build() {
        return;
    }
    let Some(state) = app.try_state::<AppState>() else {
        return;
    };

    let (staged, updates_dir) = {
        let Ok(mut guard) = state.updater.lock() else {
            return;
        };
        if !guard.apply_on_quit || guard.handoff_spawned || guard.phase != UpdatePhase::Ready {
            return;
        }
        let Some(staged) = guard.staged.clone() else {
            return;
        };
        guard.handoff_spawned = true;
        (staged, guard.updates_dir.clone())
    };

    let _ = fs::remove_file(updates_dir.join(STAGED_RECORD_FILE));
    let _ = spawn_headless_installer(&staged, &updates_dir, false);
}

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
    let (channel, etag, cached_json, already_staged_version) = {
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
            guard.last_etag.clone(),
            guard.cached_releases_json.clone(),
            guard.staged.as_ref().map(|s| s.manifest.version.clone()),
        )
    };

    let check_result: Result<(Option<CandidateUpdate>, Option<String>, Option<String>), String> =
        async {
            let pubkey = configured_public_key().ok_or_else(|| {
                "Update verification key is not configured in this build (run `bun run release:keygen` before building a release).".to_string()
            })?;

            let client = build_http_client(30)?;
            let api_url_str = api_endpoint_url();
            let api_url =
                Url::parse(&api_url_str).map_err(|e| format!("Invalid update API URL: {e}"))?;
            validate_trusted_url(&api_url, allow_localhost_urls())?;

            let mut req = client
                .get(api_url)
                .header(USER_AGENT, format!("Aterves/{}", current_app_version()))
                .header(ACCEPT, "application/vnd.github+json");
            if let Some(ref tag) = etag {
                req = req.header(IF_NONE_MATCH, tag);
            }

            let resp = req
                .send()
                .await
                .map_err(|e| format!("Could not reach GitHub Releases: {e}"))?;

            let (releases_body, next_etag) = if resp.status() == StatusCode::NOT_MODIFIED {
                let body = cached_json.ok_or_else(|| {
                    "Received 304 Not Modified without cached release list".to_string()
                })?;
                (body, etag)
            } else if resp.status().is_success() {
                let new_etag = resp
                    .headers()
                    .get(ETAG)
                    .and_then(|v| v.to_str().ok())
                    .map(String::from);
                let body = resp
                    .text()
                    .await
                    .map_err(|e| format!("Failed reading GitHub Releases response: {e}"))?;
                (body, new_etag)
            } else if resp.status() == StatusCode::FORBIDDEN
                || resp.status() == StatusCode::TOO_MANY_REQUESTS
            {
                return Err(
                    "GitHub API rate limit reached — automatic check will retry later.".into(),
                );
            } else {
                return Err(format!(
                    "GitHub Releases returned HTTP {}",
                    resp.status().as_u16()
                ));
            };

            let releases: Vec<GitHubRelease> = serde_json::from_str(&releases_body)
                .map_err(|e| format!("Failed to parse GitHub Releases response: {e}"))?;

            let current = current_app_version();
            let Some((rel, manifest_asset, installer_asset)) =
                select_best_github_release(&releases, channel, &current)
            else {
                return Ok((None, next_etag, Some(releases_body)));
            };

            let manifest_url = Url::parse(&manifest_asset.browser_download_url)
                .map_err(|e| format!("Invalid manifest asset URL: {e}"))?;
            let installer_url = Url::parse(&installer_asset.browser_download_url)
                .map_err(|e| format!("Invalid installer asset URL: {e}"))?;
            validate_trusted_url(&manifest_url, allow_localhost_urls())?;
            validate_trusted_url(&installer_url, allow_localhost_urls())?;

            let manifest_resp = client
                .get(manifest_url)
                .header(USER_AGENT, format!("Aterves/{}", current_app_version()))
                .send()
                .await
                .map_err(|e| format!("Failed to download update manifest: {e}"))?;

            if !manifest_resp.status().is_success() {
                return Err(format!(
                    "Update manifest download failed (HTTP {})",
                    manifest_resp.status().as_u16()
                ));
            }

            let manifest_bytes = manifest_resp
                .bytes()
                .await
                .map_err(|e| format!("Failed reading update manifest: {e}"))?;
            if manifest_bytes.len() > MAX_MANIFEST_BYTES {
                return Err("Update manifest exceeds maximum allowed size".into());
            }

            let mut manifest: ReleaseManifest = serde_json::from_slice(&manifest_bytes)
                .map_err(|e| format!("Invalid aterves-update.json format: {e}"))?;

            // Strictly verify Ed25519 signature BEFORE accepting candidate.
            verify_manifest_signature(&manifest, &pubkey)?;

            // Ensure the signed manifest filename matches the GitHub Release asset we'll download.
            let download_asset = rel
                .assets
                .iter()
                .find(|a| a.name.eq_ignore_ascii_case(&manifest.installer.filename))
                .unwrap_or(installer_asset);
            if !download_asset
                .name
                .eq_ignore_ascii_case(&manifest.installer.filename)
            {
                return Err(format!(
                    "Release asset '{}' does not match signed manifest filename '{}'",
                    download_asset.name, manifest.installer.filename
                ));
            }

            // Enforce strict SemVer upgrade against manifest's signed version.
            if compare_semver(&manifest.version, &current) != Ordering::Greater {
                return Ok((None, next_etag, Some(releases_body)));
            }

            // Fill non-security presentation fields from GitHub Release if omitted in manifest.
            if manifest.tag.trim().is_empty() {
                manifest.tag = rel.tag_name.clone();
            }
            if manifest.published_at.trim().is_empty() {
                manifest.published_at = rel.published_at.clone().unwrap_or_default();
            }
            if manifest.notes.trim().is_empty() {
                manifest.notes = rel.body.clone().unwrap_or_default();
            }

            Ok((
                Some(CandidateUpdate {
                    manifest,
                    download_url: download_asset.browser_download_url.clone(),
                    release_url: rel.html_url.clone(),
                }),
                next_etag,
                Some(releases_body),
            ))
        }
        .await;

    let dto = {
        let mut guard = state.updater.lock().map_err(|e| e.to_string())?;
        guard.last_checked_at = Some(now_unix_secs());

        match check_result {
            Ok((Some(candidate), next_etag, next_cache)) => {
                guard.last_etag = next_etag;
                guard.cached_releases_json = next_cache;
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
            Ok((None, next_etag, next_cache)) => {
                guard.last_etag = next_etag;
                guard.cached_releases_json = next_cache;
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

    let download_result: Result<StagedUpdateRecord, (bool, String)> = async {
        let pubkey = configured_public_key().ok_or_else(|| {
            (
                false,
                "Update verification key is not configured in this build".to_string(),
            )
        })?;
        verify_manifest_signature(&candidate.manifest, &pubkey).map_err(|e| (false, e))?;

        let url = Url::parse(&candidate.download_url)
            .map_err(|e| (false, format!("Invalid download URL: {e}")))?;
        validate_trusted_url(&url, allow_localhost_urls()).map_err(|e| (false, e))?;

        fs::create_dir_all(&updates_dir)
            .map_err(|e| (false, format!("Failed to create updates folder: {e}")))?;
        let _ = fs::remove_file(&part_path);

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
        let mut file = File::create(&part_path)
            .map_err(|e| (false, format!("Could not create temp update file: {e}")))?;
        let mut hasher = Sha256::new();
        let mut downloaded: u64 = 0;
        let mut last_emit = Instant::now();
        let mut stream = resp.bytes_stream();

        while let Some(chunk_res) = stream.next().await {
            if cancel_flag.load(AtomicOrdering::Relaxed) {
                let _ = fs::remove_file(&part_path);
                return Err((true, "Download cancelled".to_string()));
            }
            let chunk = chunk_res
                .map_err(|e| (false, format!("Network error during update download: {e}")))?;
            downloaded = downloaded.saturating_add(chunk.len() as u64);
            if downloaded > expected_size || downloaded > MAX_INSTALLER_BYTES {
                let _ = fs::remove_file(&part_path);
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
                    emit_state(&app, &dto);
                }
            }
        }

        file.sync_all()
            .map_err(|e| (false, format!("Failed flushing downloaded installer: {e}")))?;
        drop(file);

        if downloaded != expected_size {
            let _ = fs::remove_file(&part_path);
            return Err((
                false,
                format!(
                    "Incomplete installer download (expected {expected_size} bytes, got {downloaded} bytes)"
                ),
            ));
        }

        let actual_sha = hex_encode_lower(&hasher.finalize());
        let expected_sha = candidate.manifest.installer.sha256.trim().to_ascii_lowercase();
        if actual_sha != expected_sha {
            let _ = fs::remove_file(&part_path);
            return Err((
                false,
                "SHA-256 verification failed for downloaded installer".to_string(),
            ));
        }

        if final_path.exists() {
            let _ = fs::remove_file(&final_path);
        }
        fs::rename(&part_path, &final_path)
            .map_err(|e| (false, format!("Could not finalize staged installer: {e}")))?;

        let record = StagedUpdateRecord {
            manifest: candidate.manifest.clone(),
            download_url: candidate.download_url.clone(),
            release_url: candidate.release_url.clone(),
            staged_path: final_path.to_string_lossy().to_string(),
            downloaded_at: now_unix_secs(),
        };
        save_staged_record(&updates_dir, &record).map_err(|e| (false, e))?;
        Ok(record)
    }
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

#[cfg(test)]
mod tests {
    use super::*;
    use ed25519_dalek::{Signer, SigningKey};

    fn sample_manifest(version: &str, channel: &str, sha256: &str, size: u64) -> ReleaseManifest {
        ReleaseManifest {
            schema_version: 1,
            version: version.to_string(),
            tag: format!("v{version}"),
            channel: channel.to_string(),
            published_at: "2026-12-26T00:00:00Z".to_string(),
            notes: "Bug fixes".to_string(),
            installer: InstallerArtifact {
                filename: format!("aterves-setup-{version}.exe"),
                size,
                sha256: sha256.to_string(),
            },
            signature: String::new(),
        }
    }

    #[test]
    fn semver_ordering_matches_prerelease_rules() {
        assert_eq!(compare_semver("0.1.0-alpha.2", "0.1.0-alpha.1"), Ordering::Greater);
        assert_eq!(compare_semver("0.1.0-alpha.10", "0.1.0-alpha.2"), Ordering::Greater);
        assert_eq!(compare_semver("0.1.0-beta.1", "0.1.0-alpha.99"), Ordering::Greater);
        assert_eq!(compare_semver("0.1.0", "0.1.0-alpha.1"), Ordering::Greater);
        assert_eq!(compare_semver("0.1.0-alpha.1", "0.1.0"), Ordering::Less);
        assert_eq!(compare_semver("v0.2.0", "0.1.9"), Ordering::Greater);
        assert_eq!(compare_semver("0.1.0+meta", "0.1.0"), Ordering::Equal);
    }

    #[test]
    fn ed25519_signature_accepts_valid_and_rejects_tampering() {
        let seed: [u8; 32] = [7u8; 32];
        let signing_key = SigningKey::from_bytes(&seed);
        let verifying_key = signing_key.verifying_key();
        let pubkey_b64 = BASE64_STD.encode(verifying_key.as_bytes());
        let parsed_key = parse_public_key_b64(&pubkey_b64).expect("valid pubkey");

        let sha = "a9e23eea3e60aa78f1cf1fe652527797225e01fc766222511defb52bd25d24b8";
        let mut manifest = sample_manifest("0.1.0-alpha.2", "prerelease", sha, 38_524_123);
        let msg = canonical_manifest_message(&manifest);
        let sig = signing_key.sign(msg.as_bytes());
        manifest.signature = BASE64_STD.encode(sig.to_bytes());

        assert!(verify_manifest_signature(&manifest, &parsed_key).is_ok());

        // Tamper with version
        let mut bad_version = manifest.clone();
        bad_version.version = "0.1.0-alpha.3".to_string();
        assert!(verify_manifest_signature(&bad_version, &parsed_key).is_err());

        // Tamper with sha256
        let mut bad_sha = manifest.clone();
        bad_sha.installer.sha256 =
            "0000000000000000000000000000000000000000000000000000000000000000".to_string();
        assert!(verify_manifest_signature(&bad_sha, &parsed_key).is_err());

        // Wrong verifying key
        let wrong_key = SigningKey::from_bytes(&[9u8; 32]).verifying_key();
        assert!(verify_manifest_signature(&manifest, &wrong_key).is_err());
    }

    #[test]
    fn nodejs_release_manifest_signature_verifies_in_rust() {
        // Vector produced by `scripts/release-keygen.mjs` + `scripts/release-manifest.mjs`
        let pubkey_b64 = "DgHgoad/UySPr/jOfryrZP0yBBWpAzBcUWlR3ewm1Rc=";
        let verifying_key = parse_public_key_b64(pubkey_b64).expect("valid Node.js SPKI key");

        let manifest_json = r#"{
            "schemaVersion": 1,
            "version": "0.1.0-alpha.2",
            "tag": "v0.1.0-alpha.2",
            "channel": "prerelease",
            "publishedAt": "2026-12-26T01:40:26.939Z",
            "notes": "Test release",
            "installer": {
                "filename": "aterves-setup.exe",
                "size": 33,
                "sha256": "c09cef3ae2a48fb93b5a7aa70f177800439377fadffff747c38f62b8226b4a4b"
            },
            "signature": "Tx2bttT44xqg7NlQaKu+TS9ChAr6dUazJeBVpI0r29G1pthr6AsGwxzGLsuwP5SZbn9HptkF3AR0rTi2KQ/kBQ=="
        }"#;

        let manifest: ReleaseManifest =
            serde_json::from_str(manifest_json).expect("valid manifest JSON");
        assert!(verify_manifest_signature(&manifest, &verifying_key).is_ok());
    }

    #[test]
    fn url_validation_restricts_to_github_https_origins() {
        assert!(validate_trusted_url(
            &Url::parse("https://github.com/atervesdev/aterves/releases/download/v0.1.0-alpha.2/aterves-setup.exe").unwrap(),
            false
        ).is_ok());
        assert!(validate_trusted_url(
            &Url::parse("https://objects.githubusercontent.com/github-production-release-asset/foo").unwrap(),
            false
        ).is_ok());
        assert!(validate_trusted_url(
            &Url::parse("http://github.com/atervesdev/aterves/releases/latest").unwrap(),
            false
        ).is_err());
        assert!(validate_trusted_url(
            &Url::parse("https://evil.example.com/aterves-setup.exe").unwrap(),
            false
        ).is_err());
        assert!(validate_trusted_url(
            &Url::parse("http://127.0.0.1:9999/releases").unwrap(),
            false
        ).is_err());
        assert!(validate_trusted_url(
            &Url::parse("http://127.0.0.1:9999/releases").unwrap(),
            true
        ).is_ok());
    }

    #[test]
    fn installer_filename_accepts_versioned_and_legacy_only() {
        assert!(is_valid_installer_filename("aterves-setup.exe"));
        assert!(is_valid_installer_filename("aterves-setup-0.1.0-alpha.2.exe"));
        assert!(is_valid_installer_filename("aterves-setup-1.2.3.exe"));
        assert!(!is_valid_installer_filename("aterves-setup-.exe"));
        assert!(!is_valid_installer_filename("../aterves-setup-1.0.0.exe"));
        assert!(!is_valid_installer_filename("aterves-setup-1.0.0/evil.exe"));
        assert!(!is_valid_installer_filename("malware.exe"));
    }

    #[test]
    fn release_selection_respects_channel_and_draft_flags() {
        let make_rel = |tag: &str, prerelease: bool, draft: bool| {
            let ver = tag.trim_start_matches(['v', 'V']);
            let installer_name = format!("aterves-setup-{ver}.exe");
            GitHubRelease {
                tag_name: tag.to_string(),
                html_url: format!("https://github.com/atervesdev/aterves/releases/tag/{tag}"),
                draft,
                prerelease,
                published_at: Some("2026-12-26T00:00:00Z".to_string()),
                body: Some("Notes".to_string()),
                assets: vec![
                    GitHubAsset {
                        name: MANIFEST_ASSET_NAME.to_string(),
                        browser_download_url: format!(
                            "https://github.com/atervesdev/aterves/releases/download/{tag}/{MANIFEST_ASSET_NAME}"
                        ),
                    },
                    GitHubAsset {
                        name: installer_name.clone(),
                        browser_download_url: format!(
                            "https://github.com/atervesdev/aterves/releases/download/{tag}/{installer_name}"
                        ),
                    },
                ],
            }
        };

        let releases = vec![
            make_rel("v0.2.0-alpha.1", true, true),  // draft — ignored
            make_rel("v0.1.0-alpha.3", true, false), // prerelease
            make_rel("v0.1.0-alpha.2", true, false), // older prerelease
            make_rel("v0.1.0", false, false),        // stable
        ];

        // Stable channel from 0.1.0-alpha.1 picks 0.1.0
        let stable_pick = select_best_github_release(&releases, UpdateChannel::Stable, "0.1.0-alpha.1");
        assert_eq!(stable_pick.unwrap().0.tag_name, "v0.1.0");

        // Prerelease channel from 0.1.0-alpha.1 also picks 0.1.0 since 0.1.0 > 0.1.0-alpha.3
        let pre_pick = select_best_github_release(&releases, UpdateChannel::Prerelease, "0.1.0-alpha.1");
        assert_eq!(pre_pick.unwrap().0.tag_name, "v0.1.0");

        // Prerelease channel without 0.1.0 picks 0.1.0-alpha.3 over 0.1.0-alpha.2
        let pre_only = vec![
            make_rel("v0.1.0-alpha.2", true, false),
            make_rel("v0.1.0-alpha.3", true, false),
        ];
        assert_eq!(
            select_best_github_release(&pre_only, UpdateChannel::Prerelease, "0.1.0-alpha.1")
                .unwrap()
                .0
                .tag_name,
            "v0.1.0-alpha.3"
        );
        assert!(
            select_best_github_release(&pre_only, UpdateChannel::Stable, "0.1.0-alpha.1").is_none()
        );
    }

    #[test]
    fn file_sha256_and_size_verification_works() {
        let dir = std::env::temp_dir().join(format!(
            "aterves-updater-test-{}",
            std::process::id()
        ));
        let _ = fs::create_dir_all(&dir);
        let file_path = dir.join("payload.bin");
        let content = b"aterves-auto-update-test-bytes";
        fs::write(&file_path, content).unwrap();

        let mut hasher = Sha256::new();
        hasher.update(content);
        let expected_sha = hex_encode_lower(&hasher.finalize());

        assert!(verify_file_sha256_and_size(&file_path, &expected_sha, content.len() as u64).is_ok());
        assert!(verify_file_sha256_and_size(&file_path, &expected_sha, content.len() as u64 + 1).is_err());
        assert!(verify_file_sha256_and_size(
            &file_path,
            "0000000000000000000000000000000000000000000000000000000000000000",
            content.len() as u64
        )
        .is_err());

        let _ = fs::remove_dir_all(&dir);
    }
}
