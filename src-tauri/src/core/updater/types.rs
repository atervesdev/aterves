use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

use super::downloader::{cleanup_stale_files, load_valid_staged_record};
use super::releases::load_manifest_cache;
use super::verify::configured_public_key;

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
pub(super) struct CandidateUpdate {
    pub(super) manifest: ReleaseManifest,
    pub(super) download_url: String,
    pub(super) release_url: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct ManifestCacheEntry {
    #[serde(default)]
    pub(super) etag: Option<String>,
    pub(super) body: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct ManifestCache {
    #[serde(default)]
    pub(super) stable: Option<ManifestCacheEntry>,
    #[serde(default)]
    pub(super) prerelease: Option<ManifestCacheEntry>,
}

impl ManifestCache {
    pub(super) fn get(&self, channel: UpdateChannel) -> Option<&ManifestCacheEntry> {
        match channel {
            UpdateChannel::Stable => self.stable.as_ref(),
            UpdateChannel::Prerelease => self.prerelease.as_ref(),
        }
    }

    pub(super) fn set(&mut self, channel: UpdateChannel, entry: Option<ManifestCacheEntry>) {
        match channel {
            UpdateChannel::Stable => self.stable = entry,
            UpdateChannel::Prerelease => self.prerelease = entry,
        }
    }
}

pub struct UpdaterRuntimeState {
    pub updates_dir: PathBuf,
    pub channel: UpdateChannel,
    pub apply_on_quit: bool,
    pub phase: UpdatePhase,
    pub(super) candidate: Option<CandidateUpdate>,
    pub(super) staged: Option<StagedUpdateRecord>,
    pub downloaded_bytes: u64,
    pub total_bytes: u64,
    pub last_checked_at: Option<u64>,
    pub error: Option<String>,
    pub(super) manifest_cache: ManifestCache,
    pub(super) download_cancel: Option<Arc<AtomicBool>>,
    pub(super) handoff_spawned: bool,
}

impl UpdaterRuntimeState {
    pub fn init(bootstrap_dir: &Path) -> Self {
        let updates_dir = bootstrap_dir.join("updates");
        let _ = fs::create_dir_all(&updates_dir);

        let current = current_app_version();
        let default_channel = UpdateChannel::default_for_version(&current);
        let manifest_cache = load_manifest_cache(&updates_dir);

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
            manifest_cache,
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

pub(super) fn now_unix_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}
