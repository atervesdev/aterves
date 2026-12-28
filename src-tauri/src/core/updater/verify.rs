use std::cmp::Ordering;
use std::fs::{self, File};
use std::io::Read;
use std::path::Path;

use base64::engine::general_purpose::STANDARD as BASE64_STD;
use base64::Engine;
use ed25519_dalek::{Signature, VerifyingKey};
use reqwest::Url;
use sha2::{Digest, Sha256};

use super::types::ReleaseManifest;
use super::MAX_INSTALLER_BYTES;

const EMBEDDED_PUBLIC_KEY_RAW: &str = include_str!("../../../updater-public.key");

/// Resolve and parse the Ed25519 verifying key baked into the binary (or debug env override).
pub(super) fn configured_public_key() -> Option<VerifyingKey> {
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

/// Accepts only versioned `aterves-setup-<version>.exe` installer filenames.
pub(super) fn is_valid_installer_filename(name: &str) -> bool {
    let trimmed = name.trim();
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

/// Validate that an updater manifest/download/redirect URL uses HTTPS and belongs to Aterves's R2 CDN.
pub fn validate_trusted_updater_url(url: &Url, allow_local: bool) -> Result<(), String> {
    let scheme = url.scheme();
    let host = url
        .host_str()
        .ok_or_else(|| "URL is missing a host".to_string())?
        .to_ascii_lowercase();

    if allow_local
        && (host == "127.0.0.1" || host == "localhost")
        && (scheme == "http" || scheme == "https")
    {
        return Ok(());
    }

    if scheme != "https" {
        return Err(format!("Refusing non-HTTPS update URL ({scheme})"));
    }

    if host != "cdn.aterves.kurzagin.com" {
        return Err(format!("Refusing untrusted update host: {host}"));
    }

    Ok(())
}

/// Validate that a download or redirect URL uses HTTPS and belongs to a trusted GitHub origin.
/// (Retained for `plugin_registry`, which still downloads signed plugin archives from GitHub Releases.)
pub fn validate_trusted_url(url: &Url, allow_local: bool) -> Result<(), String> {
    let scheme = url.scheme();
    let host = url
        .host_str()
        .ok_or_else(|| "URL is missing a host".to_string())?
        .to_ascii_lowercase();

    if allow_local
        && (host == "127.0.0.1" || host == "localhost")
        && (scheme == "http" || scheme == "https")
    {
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

pub(super) fn sanitize_version_for_filename(version: &str) -> String {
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
