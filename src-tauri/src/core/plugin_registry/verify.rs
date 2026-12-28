use std::cmp::Ordering;

use base64::engine::general_purpose::STANDARD as BASE64_STD;
use base64::Engine;
use ed25519_dalek::{Signature, VerifyingKey};
use reqwest::Url;

use crate::core::plugin_host::{is_valid_plugin_id, SUPPORTED_PLUGIN_API_VERSION};
use crate::core::updater::{compare_semver, parse_public_key_b64, validate_trusted_updater_url};

use super::types::{PluginRegistryDocument, RegistryPluginEntry, MAX_PLUGIN_ARCHIVE_BYTES};

const EMBEDDED_PLUGINS_PUBLIC_KEY_RAW: &str = include_str!("../../../plugins-public.key");

pub(super) fn configured_plugins_public_key() -> Option<VerifyingKey> {
    let raw = if cfg!(debug_assertions) {
        std::env::var("ATERVES_PLUGINS_PUBKEY")
            .ok()
            .filter(|v| !v.trim().is_empty())
            .unwrap_or_else(|| EMBEDDED_PLUGINS_PUBLIC_KEY_RAW.to_string())
    } else {
        EMBEDDED_PLUGINS_PUBLIC_KEY_RAW.to_string()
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

/// Deterministic per-package payload signed by `plugins/scripts/build-registry.mjs`.
pub fn canonical_plugin_package_message(entry: &RegistryPluginEntry) -> String {
    format!(
        "aterves-plugin-v1\n{}\n{}\n{}\n{}\n{}\n{}",
        entry.id.trim(),
        entry.version.trim(),
        entry.api_version,
        entry.min_app_version.trim(),
        entry.size,
        entry.sha256.trim().to_ascii_lowercase(),
    )
}

/// Deterministic catalog payload covering all listed packages sorted by id.
pub fn canonical_registry_message(doc: &PluginRegistryDocument) -> String {
    let mut lines: Vec<String> = doc
        .plugins
        .iter()
        .map(|p| {
            format!(
                "{}:{}:{}",
                p.id.trim(),
                p.version.trim(),
                p.sha256.trim().to_ascii_lowercase()
            )
        })
        .collect();
    lines.sort();

    let mut out = format!("aterves-plugin-registry-v1\n{}", doc.schema_version);
    for line in lines {
        out.push('\n');
        out.push_str(&line);
    }
    out
}

fn decode_ed25519_sig(b64: &str) -> Result<Signature, String> {
    let decoded = BASE64_STD
        .decode(b64.trim())
        .map_err(|e| format!("Invalid Ed25519 signature base64: {e}"))?;
    let bytes: [u8; 64] = decoded
        .try_into()
        .map_err(|_| "Ed25519 signature must be 64 bytes".to_string())?;
    Ok(Signature::from_bytes(&bytes))
}

pub fn verify_plugin_entry(
    entry: &RegistryPluginEntry,
    verifying_key: &VerifyingKey,
    allow_local: bool,
) -> Result<(), String> {
    if !is_valid_plugin_id(&entry.id) {
        return Err(format!("Invalid plugin id in registry: '{}'", entry.id));
    }
    if entry.version.trim().is_empty() {
        return Err(format!("Plugin '{}' has empty version", entry.id));
    }
    if entry.size == 0 || entry.size > MAX_PLUGIN_ARCHIVE_BYTES {
        return Err(format!(
            "Plugin '{}' has invalid archive size ({} bytes)",
            entry.id, entry.size
        ));
    }
    let sha = entry.sha256.trim();
    if sha.len() != 64 || !sha.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err(format!("Plugin '{}' has invalid SHA-256 digest", entry.id));
    }

    let url = Url::parse(&entry.download_url)
        .map_err(|e| format!("Plugin '{}' has invalid download URL: {e}", entry.id))?;
    validate_trusted_updater_url(&url, allow_local)?;

    let sig = decode_ed25519_sig(&entry.signature)?;
    let msg = canonical_plugin_package_message(entry);
    verifying_key.verify_strict(msg.as_bytes(), &sig).map_err(|_| {
        format!(
            "Ed25519 signature verification failed for plugin '{}'",
            entry.id
        )
    })
}

pub fn verify_registry_document(
    doc: &PluginRegistryDocument,
    verifying_key: &VerifyingKey,
    allow_local: bool,
) -> Result<(), String> {
    if doc.schema_version != 1 {
        return Err(format!(
            "Unsupported plugin registry schemaVersion: {}",
            doc.schema_version
        ));
    }
    let reg_sig = decode_ed25519_sig(&doc.registry_signature)?;
    let reg_msg = canonical_registry_message(doc);
    verifying_key
        .verify_strict(reg_msg.as_bytes(), &reg_sig)
        .map_err(|_| "Ed25519 signature verification failed for plugin registry".to_string())?;

    for entry in &doc.plugins {
        verify_plugin_entry(entry, verifying_key, allow_local)?;
    }
    Ok(())
}

pub fn check_compatibility(entry: &RegistryPluginEntry, app_version: &str) -> Option<String> {
    if entry.api_version != SUPPORTED_PLUGIN_API_VERSION {
        return Some(format!(
            "Requires Plugin API v{} (this build supports v{SUPPORTED_PLUGIN_API_VERSION})",
            entry.api_version
        ));
    }
    let min_ver = entry.min_app_version.trim();
    if !min_ver.is_empty() && compare_semver(app_version, min_ver) == Ordering::Less {
        return Some(format!(
            "Requires Aterves v{min_ver} or newer (current: v{app_version})"
        ));
    }
    None
}
