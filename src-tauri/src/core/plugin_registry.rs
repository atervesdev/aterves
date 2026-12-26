//! Signed Official Plugin Registry client (`atervesdev/plugins`) for Aterves.
//!
//! Fetches `registry.json` over HTTPS (ETag-cached), strictly verifies Ed25519 signatures
//! for both the overall catalog and each individual `.aterves-plugin` archive against the
//! embedded `src-tauri/plugins-public.key`, enforces `apiVersion` and `minAppVersion`
//! compatibility, verifies SHA-256 + exact byte size on download, and performs an atomic
//! in-place swap so plugins install and update with zero app restart.

use std::cmp::Ordering;
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::Write;
use std::path::PathBuf;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use base64::engine::general_purpose::STANDARD as BASE64_STD;
use base64::Engine;
use ed25519_dalek::{Signature, VerifyingKey};
use futures_util::StreamExt;
use reqwest::header::{ACCEPT, ETAG, IF_NONE_MATCH, USER_AGENT};
use reqwest::{redirect, Client, StatusCode, Url};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tauri::State;

use super::db::AppState;
use super::plugin_host::{
    install_archive_atomic, is_valid_plugin_id, list_installed_plugins, InstalledPluginDto,
    SUPPORTED_PLUGIN_API_VERSION,
};
use super::updater::{
    compare_semver, current_app_version, hex_encode_lower, parse_public_key_b64,
    validate_trusted_url,
};

const DEFAULT_REGISTRY_URL: &str =
    "https://github.com/atervesdev/plugins/releases/latest/download/registry.json";
const MAX_REGISTRY_BYTES: usize = 2 * 1024 * 1024; // 2 MiB
const MAX_PLUGIN_ARCHIVE_BYTES: u64 = 32 * 1024 * 1024; // 32 MiB

const EMBEDDED_PLUGINS_PUBLIC_KEY_RAW: &str = include_str!("../../plugins-public.key");

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RegistryPluginEntry {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub jp_name: String,
    pub version: String,
    pub api_version: u32,
    #[serde(default)]
    pub min_app_version: String,
    #[serde(default = "default_category")]
    pub category: String,
    #[serde(default)]
    pub icon: Option<String>,
    #[serde(default)]
    pub author: String,
    #[serde(default)]
    pub license: String,
    #[serde(default)]
    pub homepage: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub permissions: Vec<String>,
    #[serde(default)]
    pub starter: bool,
    pub download_url: String,
    pub size: u64,
    pub sha256: String,
    pub signature: String,
}

fn default_category() -> String {
    "studio".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginRegistryDocument {
    pub schema_version: u32,
    #[serde(default)]
    pub generated_at: String,
    pub registry_signature: String,
    pub plugins: Vec<RegistryPluginEntry>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CatalogInstallStatus {
    NotInstalled,
    Installed,
    UpdateAvailable,
    Incompatible,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogPluginItemDto {
    pub id: String,
    pub name: String,
    pub jp_name: String,
    pub version: String,
    pub installed_version: Option<String>,
    pub api_version: u32,
    pub min_app_version: String,
    pub category: String,
    pub icon: Option<String>,
    pub author: String,
    pub license: String,
    pub homepage: String,
    pub description: String,
    pub permissions: Vec<String>,
    pub starter: bool,
    pub size: u64,
    pub sha256: String,
    pub status: CatalogInstallStatus,
    pub incompatible_reason: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginCatalogResponseDto {
    pub signing_configured: bool,
    pub registry_url: String,
    pub fetched_at: u64,
    pub update_count: usize,
    pub plugins: Vec<CatalogPluginItemDto>,
}

#[derive(Default)]
pub struct PluginRegistryRuntimeState {
    pub last_etag: Option<String>,
    pub cached_doc: Option<PluginRegistryDocument>,
    pub fetched_at: u64,
}

fn now_unix_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn registry_url() -> String {
    if cfg!(debug_assertions) {
        if let Ok(custom) = std::env::var("ATERVES_PLUGIN_REGISTRY_URL") {
            let trimmed = custom.trim();
            if !trimmed.is_empty() {
                return trimmed.to_string();
            }
        }
    }
    DEFAULT_REGISTRY_URL.to_string()
}

fn allow_localhost_registry() -> bool {
    cfg!(debug_assertions)
        && std::env::var("ATERVES_PLUGIN_REGISTRY_URL")
            .ok()
            .map(|v| !v.trim().is_empty())
            .unwrap_or(false)
}

fn configured_plugins_public_key() -> Option<VerifyingKey> {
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
    validate_trusted_url(&url, allow_local)?;

    let sig = decode_ed25519_sig(&entry.signature)?;
    let msg = canonical_plugin_package_message(entry);
    verifying_key
        .verify_strict(msg.as_bytes(), &sig)
        .map_err(|_| format!("Ed25519 signature verification failed for plugin '{}'", entry.id))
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

fn build_catalog_items(
    doc: &PluginRegistryDocument,
    installed: &[InstalledPluginDto],
    app_version: &str,
) -> Vec<CatalogPluginItemDto> {
    let installed_map: HashMap<&str, &str> = installed
        .iter()
        .map(|i| (i.manifest.id.as_str(), i.manifest.version.as_str()))
        .collect();

    let mut items = Vec::with_capacity(doc.plugins.len());
    for entry in &doc.plugins {
        let installed_ver = installed_map.get(entry.id.as_str()).map(|s| s.to_string());
        let incompatible_reason = check_compatibility(entry, app_version);

        let status = if incompatible_reason.is_some() {
            CatalogInstallStatus::Incompatible
        } else if let Some(ref cur_ver) = installed_ver {
            if compare_semver(&entry.version, cur_ver) == Ordering::Greater {
                CatalogInstallStatus::UpdateAvailable
            } else {
                CatalogInstallStatus::Installed
            }
        } else {
            CatalogInstallStatus::NotInstalled
        };

        items.push(CatalogPluginItemDto {
            id: entry.id.clone(),
            name: entry.name.clone(),
            jp_name: entry.jp_name.clone(),
            version: entry.version.clone(),
            installed_version: installed_ver,
            api_version: entry.api_version,
            min_app_version: entry.min_app_version.clone(),
            category: entry.category.clone(),
            icon: entry.icon.clone(),
            author: entry.author.clone(),
            license: entry.license.clone(),
            homepage: entry.homepage.clone(),
            description: entry.description.clone(),
            permissions: entry.permissions.clone(),
            starter: entry.starter,
            size: entry.size,
            sha256: entry.sha256.clone(),
            status,
            incompatible_reason,
        });
    }
    items
}

fn build_http_client(timeout_secs: u64, allow_local: bool) -> Result<Client, String> {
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

async fn fetch_verified_registry_doc(
    state: &AppState,
    force_refresh: bool,
) -> Result<(PluginRegistryDocument, u64), String> {
    let pubkey = configured_plugins_public_key().ok_or_else(|| {
        "Plugin registry signing key is not configured in this build (run `bun run registry:keygen` inside `plugins/`).".to_string()
    })?;

    let (etag, cached_doc, cached_at) = {
        let guard = state
            .plugin_registry
            .lock()
            .map_err(|_| "Plugin registry state lock poisoned".to_string())?;
        (guard.last_etag.clone(), guard.cached_doc.clone(), guard.fetched_at)
    };

    // Short 60s in-memory cache when not force-refreshing to keep UI snappy.
    if !force_refresh {
        if let Some(doc) = cached_doc.clone() {
            if now_unix_secs().saturating_sub(cached_at) < 60 {
                return Ok((doc, cached_at));
            }
        }
    }

    let allow_local = allow_localhost_registry();
    let url_str = registry_url();
    let url = Url::parse(&url_str).map_err(|e| format!("Invalid plugin registry URL: {e}"))?;
    validate_trusted_url(&url, allow_local)?;

    let client = build_http_client(30, allow_local)?;
    let mut req = client
        .get(url)
        .header(USER_AGENT, format!("Aterves/{}", current_app_version()))
        .header(ACCEPT, "application/json");
    if let Some(ref tag) = etag {
        if !force_refresh {
            req = req.header(IF_NONE_MATCH, tag);
        }
    }

    let resp = req
        .send()
        .await
        .map_err(|e| format!("Could not reach Aterves Plugin Registry: {e}"))?;

    let now = now_unix_secs();
    let (doc, next_etag) = if resp.status() == StatusCode::NOT_MODIFIED {
        let cached = cached_doc
            .ok_or_else(|| "Received 304 Not Modified without cached plugin catalog".to_string())?;
        (cached, etag)
    } else if resp.status().is_success() {
        let new_etag = resp
            .headers()
            .get(ETAG)
            .and_then(|v| v.to_str().ok())
            .map(String::from);
        let bytes = resp
            .bytes()
            .await
            .map_err(|e| format!("Failed reading plugin registry: {e}"))?;
        if bytes.len() > MAX_REGISTRY_BYTES {
            return Err("Plugin registry exceeds maximum allowed size".to_string());
        }
        let parsed: PluginRegistryDocument = serde_json::from_slice(&bytes)
            .map_err(|e| format!("Invalid plugin registry.json format: {e}"))?;
        verify_registry_document(&parsed, &pubkey, allow_local)?;
        (parsed, new_etag)
    } else {
        return Err(format!(
            "Plugin registry returned HTTP {}",
            resp.status().as_u16()
        ));
    };

    if let Ok(mut guard) = state.plugin_registry.lock() {
        guard.last_etag = next_etag;
        guard.cached_doc = Some(doc.clone());
        guard.fetched_at = now;
    }

    Ok((doc, now))
}

#[tauri::command]
pub async fn plugin_registry_fetch(
    state: State<'_, AppState>,
    force_refresh: Option<bool>,
) -> Result<PluginCatalogResponseDto, String> {
    let signing_configured = configured_plugins_public_key().is_some();
    let reg_url = registry_url();

    if !signing_configured {
        return Ok(PluginCatalogResponseDto {
            signing_configured: false,
            registry_url: reg_url,
            fetched_at: 0,
            update_count: 0,
            plugins: Vec::new(),
        });
    }

    let (doc, fetched_at) =
        fetch_verified_registry_doc(&state, force_refresh.unwrap_or(false)).await?;
    let installed = list_installed_plugins()?;
    let app_ver = current_app_version();
    let plugins = build_catalog_items(&doc, &installed, &app_ver);
    let update_count = plugins
        .iter()
        .filter(|p| p.status == CatalogInstallStatus::UpdateAvailable)
        .count();

    Ok(PluginCatalogResponseDto {
        signing_configured: true,
        registry_url: reg_url,
        fetched_at,
        update_count,
        plugins,
    })
}

#[tauri::command]
pub async fn plugin_registry_install(
    state: State<'_, AppState>,
    plugin_id: String,
) -> Result<InstalledPluginDto, String> {
    if !is_valid_plugin_id(&plugin_id) {
        return Err(format!("Invalid plugin id '{plugin_id}'"));
    }

    let pubkey = configured_plugins_public_key().ok_or_else(|| {
        "Plugin registry signing key is not configured in this build.".to_string()
    })?;
    let allow_local = allow_localhost_registry();

    let (doc, _) = fetch_verified_registry_doc(&state, false).await?;
    let entry = doc
        .plugins
        .iter()
        .find(|p| p.id == plugin_id)
        .cloned()
        .ok_or_else(|| format!("Plugin '{plugin_id}' was not found in the official registry"))?;

    verify_plugin_entry(&entry, &pubkey, allow_local)?;

    let app_ver = current_app_version();
    if let Some(reason) = check_compatibility(&entry, &app_ver) {
        return Err(reason);
    }

    let url = Url::parse(&entry.download_url)
        .map_err(|e| format!("Invalid plugin download URL: {e}"))?;
    validate_trusted_url(&url, allow_local)?;

    let downloads_dir = state.bootstrap_dir.join("plugin-downloads");
    fs::create_dir_all(&downloads_dir)
        .map_err(|e| format!("Failed to create plugin download temp dir: {e}"))?;

    let safe_name = format!(
        "{}-{}-{}.aterves-plugin.part",
        entry.id,
        entry.version.replace('/', "_"),
        now_unix_secs()
    );
    let part_path: PathBuf = downloads_dir.join(&safe_name);

    struct TempGuard(PathBuf);
    impl Drop for TempGuard {
        fn drop(&mut self) {
            let _ = fs::remove_file(&self.0);
        }
    }
    let _guard = TempGuard(part_path.clone());

    let client = build_http_client(120, allow_local)?;
    let resp = client
        .get(url)
        .header(USER_AGENT, format!("Aterves/{app_ver}"))
        .send()
        .await
        .map_err(|e| format!("Failed downloading plugin '{}': {e}", entry.id))?;

    if !resp.status().is_success() {
        return Err(format!(
            "Plugin download failed with HTTP {}",
            resp.status().as_u16()
        ));
    }

    let mut file = File::create(&part_path)
        .map_err(|e| format!("Failed creating temporary plugin archive: {e}"))?;
    let mut hasher = Sha256::new();
    let mut downloaded: u64 = 0;
    let mut stream = resp.bytes_stream();

    while let Some(chunk_res) = stream.next().await {
        let chunk =
            chunk_res.map_err(|e| format!("Network error downloading plugin archive: {e}"))?;
        downloaded = downloaded.saturating_add(chunk.len() as u64);
        if downloaded > entry.size || downloaded > MAX_PLUGIN_ARCHIVE_BYTES {
            return Err("Downloaded plugin archive exceeded signed manifest size".to_string());
        }
        file.write_all(&chunk)
            .map_err(|e| format!("Disk error writing plugin archive: {e}"))?;
        hasher.update(&chunk);
    }

    file.sync_all()
        .map_err(|e| format!("Failed flushing plugin archive: {e}"))?;
    drop(file);

    if downloaded != entry.size {
        return Err(format!(
            "Incomplete plugin download (expected {} bytes, got {downloaded} bytes)",
            entry.size
        ));
    }

    let actual_sha = hex_encode_lower(&hasher.finalize());
    if actual_sha != entry.sha256.trim().to_ascii_lowercase() {
        return Err(format!(
            "SHA-256 verification failed for plugin '{}'",
            entry.id
        ));
    }

    // Close any open pooled SQLite connection briefly during code upgrade is NOT required
    // (plugin_data/ is untouched), so only swap the code directory atomically.
    install_archive_atomic(&part_path, Some(&entry.id), Some(&entry.version))
}

#[cfg(test)]
mod tests {
    use super::*;
    use ed25519_dalek::{Signer, SigningKey};

    fn make_signed_registry(seed: [u8; 32]) -> (VerifyingKey, PluginRegistryDocument) {
        let sk = SigningKey::from_bytes(&seed);
        let vk = sk.verifying_key();

        let mut entry = RegistryPluginEntry {
            id: "aterves.calculator".to_string(),
            name: "Calculator".to_string(),
            jp_name: "電卓".to_string(),
            version: "1.0.0".to_string(),
            api_version: 1,
            min_app_version: "0.1.0-alpha.1".to_string(),
            category: "studio".to_string(),
            icon: Some("calculator".to_string()),
            author: "Aterves".to_string(),
            license: "Apache-2.0".to_string(),
            homepage: "https://github.com/atervesdev/plugins".to_string(),
            description: "Studio calculator".to_string(),
            permissions: vec!["storage:kv".to_string()],
            starter: true,
            download_url: "https://github.com/atervesdev/plugins/releases/download/aterves.calculator-v1.0.0/aterves.calculator-1.0.0.aterves-plugin".to_string(),
            size: 12345,
            sha256: "a9e23eea3e60aa78f1cf1fe652527797225e01fc766222511defb52bd25d24b8".to_string(),
            signature: String::new(),
        };
        let pkg_msg = canonical_plugin_package_message(&entry);
        entry.signature = BASE64_STD.encode(sk.sign(pkg_msg.as_bytes()).to_bytes());

        let mut doc = PluginRegistryDocument {
            schema_version: 1,
            generated_at: "2026-12-26T00:00:00Z".to_string(),
            registry_signature: String::new(),
            plugins: vec![entry],
        };
        let reg_msg = canonical_registry_message(&doc);
        doc.registry_signature = BASE64_STD.encode(sk.sign(reg_msg.as_bytes()).to_bytes());

        (vk, doc)
    }

    #[test]
    fn registry_and_package_signatures_verify_and_reject_tampering() {
        let (vk, doc) = make_signed_registry([42u8; 32]);
        assert!(verify_registry_document(&doc, &vk, false).is_ok());

        // Tamper package sha256
        let mut tampered = doc.clone();
        tampered.plugins[0].sha256 =
            "0000000000000000000000000000000000000000000000000000000000000000".to_string();
        assert!(verify_registry_document(&tampered, &vk, false).is_err());

        // Wrong verifying key
        let wrong_vk = SigningKey::from_bytes(&[99u8; 32]).verifying_key();
        assert!(verify_registry_document(&doc, &wrong_vk, false).is_err());
    }

    #[test]
    fn compatibility_checks_min_app_version_and_api_version() {
        let (_vk, mut doc) = make_signed_registry([11u8; 32]);
        let entry = &mut doc.plugins[0];
        assert!(check_compatibility(entry, "0.1.0-alpha.1").is_none());
        assert!(check_compatibility(entry, "0.1.0").is_none());
        assert!(check_compatibility(entry, "0.2.0").is_none());

        entry.min_app_version = "0.1.0".to_string();
        assert!(check_compatibility(entry, "0.1.0-alpha.1").is_some());
        assert!(check_compatibility(entry, "0.1.0").is_none());

        entry.api_version = 2;
        assert!(check_compatibility(entry, "1.0.0").is_some());
    }

    #[test]
    fn nodejs_signed_registry_verifies_in_rust() {
        // Real test vector generated by `plugins/scripts/keygen.mjs` + `plugins/scripts/build-registry.mjs`
        // using an ephemeral throwaway keypair (never used in production).
        // Note: `apiVersion: 2` is frozen strictly for this Ed25519 signature test vector.
        let pubkey_b64 = "dW4pcSV1TvelfEQoTEUyZPB0aigeGf+9jj66M9cdgJg=";
        let vk = parse_public_key_b64(pubkey_b64).expect("valid Node.js Ed25519 pubkey");

        let raw_json = r#"{
  "schemaVersion": 1,
  "generatedAt": "2026-12-26T04:42:45.937Z",
  "registrySignature": "QXXEoMniNKrqcp2nx4Mk9EMEAnGONUeJcjV7aTUJ4ysV/08/6YBl/xmEwC9B5ABFRA+bYRGW2z0j8EFu/M/MAA==",
  "plugins": [
    {
      "id": "aterves.calculator",
      "name": "Calculator",
      "jpName": "電卓",
      "version": "1.0.0",
      "apiVersion": 2,
      "minAppVersion": "0.1.0",
      "category": "studio",
      "icon": "calculator",
      "author": "Aterves",
      "license": "Apache-2.0",
      "homepage": "https://github.com/atervesdev/plugins/tree/main/packages/calculator",
      "description": "Dual-mode studio calculator.",
      "permissions": ["storage:kv"],
      "starter": true,
      "downloadUrl": "https://github.com/atervesdev/plugins/releases/latest/download/aterves.calculator-1.0.0.aterves-plugin",
      "size": 29235,
      "sha256": "a5d68b45f41907383dc3ba5002c7ddb5fa7dc955a0ce547e9c869628d9ed2f09",
      "signature": "yBYR1QlCoEa5e8VDdWtFMBloGs0NxfdgKmQcMU8WNwrUi5G+fhx0iQsO/miagh0thofR1jp9h8qJkJI7SuHiAQ=="
    },
    {
      "id": "aterves.compare",
      "name": "Compare / Diff",
      "jpName": "差分比較",
      "version": "1.0.0",
      "apiVersion": 2,
      "minAppVersion": "0.1.0",
      "category": "editors",
      "icon": "git-compare",
      "author": "Aterves",
      "license": "Apache-2.0",
      "homepage": "https://github.com/atervesdev/plugins/tree/main/packages/compare",
      "description": "Side-by-side diff.",
      "permissions": ["fs:workspace-read"],
      "starter": false,
      "downloadUrl": "https://github.com/atervesdev/plugins/releases/latest/download/aterves.compare-1.0.0.aterves-plugin",
      "size": 7685,
      "sha256": "96bed2039e668dc0ca61b1473366e361ed744241f3d2e5a9e798470a597517d0",
      "signature": "FBzNx8xDuDAOoziDJF1YpXCxnYk1DvxRh3WUNTTZPUBj4aW7b0mMNDC0JwGLDIaY4qangP6tK0ECIDmYxpinCQ=="
    },
    {
      "id": "aterves.devtools",
      "name": "Dev Utility Belt",
      "jpName": "工具",
      "version": "1.0.0",
      "apiVersion": 2,
      "minAppVersion": "0.1.0",
      "category": "studio",
      "icon": "wrench",
      "author": "Aterves",
      "license": "Apache-2.0",
      "homepage": "https://github.com/atervesdev/plugins/tree/main/packages/devtools",
      "description": "Dev tools.",
      "permissions": ["storage:kv"],
      "starter": false,
      "downloadUrl": "https://github.com/atervesdev/plugins/releases/latest/download/aterves.devtools-1.0.0.aterves-plugin",
      "size": 23550,
      "sha256": "213212c75b11a07a553aa2e45dabc4b63de6ce40a47172625ed41fc3df6fe0fc",
      "signature": "sM9K827Fwf/3/xo98qw9J4VGsy2Vic8zTFl3MN9jV1YOge3nQ0eiXG1KSgXKVBYqAQ7mFxGO68AvkuAinmO6Cg=="
    },
    {
      "id": "aterves.expenses",
      "name": "Expense Ledger",
      "jpName": "出納帳",
      "version": "1.0.0",
      "apiVersion": 2,
      "minAppVersion": "0.1.0",
      "category": "studio",
      "icon": "wallet",
      "author": "Aterves",
      "license": "Apache-2.0",
      "homepage": "https://github.com/atervesdev/plugins/tree/main/packages/expenses",
      "description": "Expense ledger.",
      "permissions": ["storage:sqlite", "storage:kv", "dialogs:file-io"],
      "starter": true,
      "downloadUrl": "https://github.com/atervesdev/plugins/releases/latest/download/aterves.expenses-1.0.0.aterves-plugin",
      "size": 25159,
      "sha256": "9ac86c43561f5cbbd8e14b2792de89c551b7f3b9eb4ddbe8e018b27888dcb540",
      "signature": "rCm7gLb4sai3/rnmoWHFiWOV6CmnThpB3Qz/e+KPqU2r1n2N53S4Oup8LvdyrMwuLbsTlZz2yAxa5iIWW6drDQ=="
    },
    {
      "id": "aterves.focus",
      "name": "Focus Timer",
      "jpName": "集中",
      "version": "1.0.0",
      "apiVersion": 2,
      "minAppVersion": "0.1.0",
      "category": "studio",
      "icon": "timer",
      "author": "Aterves",
      "license": "Apache-2.0",
      "homepage": "https://github.com/atervesdev/plugins/tree/main/packages/focus",
      "description": "Focus timer.",
      "permissions": ["storage:sqlite", "storage:kv"],
      "starter": true,
      "downloadUrl": "https://github.com/atervesdev/plugins/releases/latest/download/aterves.focus-1.0.0.aterves-plugin",
      "size": 13377,
      "sha256": "d4c4c7d1d38a23e7b51c09d54bb60ebb7c9abd7ce7ce6b172cffc5499384ae8c",
      "signature": "oSaOGa1MAkyj+3fpuQsufveGPtLGSFTEJT4C014ydfDbaxF+N8C0gePnABpZbSMTJ8EVaD2hVZiRNxckq9g2Dg=="
    },
    {
      "id": "aterves.swatches",
      "name": "Swatch Vault",
      "jpName": "色彩",
      "version": "1.0.0",
      "apiVersion": 2,
      "minAppVersion": "0.1.0",
      "category": "studio",
      "icon": "palette",
      "author": "Aterves",
      "license": "Apache-2.0",
      "homepage": "https://github.com/atervesdev/plugins/tree/main/packages/swatches",
      "description": "Color palettes.",
      "permissions": ["storage:sqlite"],
      "starter": false,
      "downloadUrl": "https://github.com/atervesdev/plugins/releases/latest/download/aterves.swatches-1.0.0.aterves-plugin",
      "size": 9232,
      "sha256": "c440defe844fac25bc71033fbca3b10e7f886351ec8431e66ac7f9ced562b883",
      "signature": "dXZMRB1mRqtyl8mpV1h1uj7pYrx94u5itBZEoVdA6MGzWzrzbA+mNcVUlyhqcx1oBH64dhARHsd/s15Brp+yCA=="
    },
    {
      "id": "aterves.tasks",
      "name": "Tasks / Kanban",
      "jpName": "課題",
      "version": "1.0.0",
      "apiVersion": 2,
      "minAppVersion": "0.1.0",
      "category": "studio",
      "icon": "check-square",
      "author": "Aterves",
      "license": "Apache-2.0",
      "homepage": "https://github.com/atervesdev/plugins/tree/main/packages/tasks",
      "description": "Tasks board.",
      "permissions": ["storage:sqlite", "fs:workspace-read", "fs:workspace-write"],
      "starter": true,
      "downloadUrl": "https://github.com/atervesdev/plugins/releases/latest/download/aterves.tasks-1.0.0.aterves-plugin",
      "size": 11229,
      "sha256": "d1012726772071bb8fd9e79e9277df28cfcd3e68a6defca3ef536346c3aeb97f",
      "signature": "7rx5UPsLVZ+2KKP7QjlYOG+NnUeDMou/BgiRtV7V1rowmMKrql3I1MaPCiZEO2/fx3kggnJ8w3RCzUlcMYk4BA=="
    }
  ]
}"#;

        let doc: PluginRegistryDocument =
            serde_json::from_str(raw_json).expect("valid Node.js registry JSON");
        verify_registry_document(&doc, &vk, false)
            .expect("Node.js-signed registry.json + all 7 package signatures must verify in Rust");
    }
}
