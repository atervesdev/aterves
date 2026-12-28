//! Core auto-updater service for Aterves (Windows headless update flow).
//!
//! Security & integrity guarantees:
//! - Release checks query signed manifests on Cloudflare R2 (`https://cdn.aterves.kurzagin.com/updates/`)
//!   over HTTPS with disk-persisted `If-None-Match` ETag caching.
//! - Every update manifest (`stable.json` / `prerelease.json`) MUST carry a valid RFC 8032 Ed25519 signature over its
//!   canonical payload (`aterves-update-v1\n<version>\n<channel>\n<filename>\n<size>\n<sha256>`), verified
//!   against the public key embedded at build time (`src-tauri/updater-public.key`).
//! - Candidate versions MUST be strictly greater than the running SemVer 2.0 version (blocks downgrades).
//! - Download URLs and every HTTP redirect hop are restricted to `https://cdn.aterves.kurzagin.com`.
//! - Streamed downloads verify exact byte count + SHA-256 into `%LOCALAPPDATA%\com.aterves.workspace\updates\`
//!   before atomic rename, and re-verify SHA-256 + Ed25519 signature right before spawning the headless installer.

mod commands;
mod downloader;
mod installer;
mod releases;
mod types;
mod verify;

#[cfg(test)]
mod tests;

use tauri::{AppHandle, Emitter};

pub const UPDATER_STATE_EVENT: &str = "aterves://updater-state";

pub(super) const MANIFEST_CACHE_FILE: &str = "manifest-cache.json";
pub(super) const STAGED_RECORD_FILE: &str = "staged-update.json";
pub(super) const LAST_RESULT_FILE: &str = "last-update-result.json";
pub(super) const MAX_INSTALLER_BYTES: u64 = 256 * 1024 * 1024; // 256 MiB hard ceiling
pub(super) const MAX_MANIFEST_BYTES: usize = 256 * 1024; // 256 KiB hard ceiling

pub(super) fn emit_state(app: &AppHandle, dto: &UpdaterStatusDto) {
    let _ = app.emit(UPDATER_STATE_EVENT, dto);
}

pub use commands::*;
pub use installer::*;
pub use types::*;
pub use verify::*;
pub(crate) use verify::hex_encode_lower;
