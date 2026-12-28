use std::cmp::Ordering;
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::Write;
use std::path::PathBuf;
use std::time::Duration;

use futures_util::StreamExt;
use reqwest::header::{ACCEPT, ETAG, IF_NONE_MATCH, USER_AGENT};
use reqwest::{redirect, Client, StatusCode, Url};
use sha2::{Digest, Sha256};
use tauri::State;

use crate::core::db::AppState;
use crate::core::plugin_host::{
    install_archive_atomic, is_valid_plugin_id, list_installed_plugins, InstalledPluginDto,
};
use crate::core::updater::{
    compare_semver, current_app_version, hex_encode_lower, validate_trusted_updater_url,
};

use super::types::{
    allow_localhost_registry, now_unix_secs, registry_url, CatalogInstallStatus,
    CatalogPluginItemDto, PluginCatalogResponseDto, PluginRegistryDocument,
    MAX_PLUGIN_ARCHIVE_BYTES, MAX_REGISTRY_BYTES,
};
use super::verify::{
    check_compatibility, configured_plugins_public_key, verify_plugin_entry,
    verify_registry_document,
};

fn build_catalog_items(
    doc: &PluginRegistryDocument,
    installed: &[InstalledPluginDto],
    app_version: &str,
) -> Vec<CatalogPluginItemDto> {
    let installed_map: HashMap<&str, &str> = installed
        .iter()
        .map(|i| (i.manifest.id.as_str(), i.manifest.version.as_str()))
        .collect();

    let added_ids: std::collections::HashSet<&str> = doc
        .changes
        .as_ref()
        .map(|c| c.added.iter().map(|s| s.as_str()).collect())
        .unwrap_or_default();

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
            updated_at: entry.updated_at.clone(),
            is_new: added_ids.contains(entry.id.as_str()),
            changelog: entry.changelog.clone(),
        });
    }
    items
}

fn build_http_client(timeout_secs: u64, allow_local: bool) -> Result<Client, String> {
    let policy = redirect::Policy::custom(move |attempt| {
        if attempt.previous().len() >= 5 {
            return attempt.error("Too many HTTP redirects");
        }
        if let Err(reason) = validate_trusted_updater_url(attempt.url(), allow_local) {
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
        (
            guard.last_etag.clone(),
            guard.cached_doc.clone(),
            guard.fetched_at,
        )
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
    validate_trusted_updater_url(&url, allow_local)?;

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
            generated_at: String::new(),
            fetched_at: 0,
            update_count: 0,
            changes: None,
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
        generated_at: doc.generated_at,
        fetched_at,
        update_count,
        changes: doc.changes,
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
    validate_trusted_updater_url(&url, allow_local)?;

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
