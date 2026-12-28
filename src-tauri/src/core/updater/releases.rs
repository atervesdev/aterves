use std::cmp::Ordering;
use std::fs;
use std::path::Path;
use std::time::Duration;

use ed25519_dalek::VerifyingKey;
use reqwest::header::{ACCEPT, ETAG, IF_NONE_MATCH, USER_AGENT};
use reqwest::{redirect, Client, StatusCode, Url};

use super::types::{
    current_app_version, CandidateUpdate, ManifestCache, ManifestCacheEntry, ReleaseManifest,
    UpdateChannel,
};
use super::verify::{
    compare_semver, configured_public_key, validate_trusted_updater_url,
    verify_manifest_signature,
};
use super::{MANIFEST_CACHE_FILE, MAX_MANIFEST_BYTES};

pub(super) const UPDATE_CDN_BASE_URL: &str = "https://cdn.aterves.kurzagin.com/updates";

pub(super) fn api_base_url() -> String {
    if cfg!(debug_assertions) {
        if let Ok(custom) = std::env::var("ATERVES_UPDATE_API_URL") {
            let trimmed = custom.trim().trim_end_matches('/');
            if !trimmed.is_empty() {
                return trimmed.to_string();
            }
        }
    }
    UPDATE_CDN_BASE_URL.to_string()
}

pub(super) fn allow_localhost_urls() -> bool {
    cfg!(debug_assertions)
        && std::env::var("ATERVES_UPDATE_API_URL")
            .ok()
            .map(|v| !v.trim().is_empty())
            .unwrap_or(false)
}

pub(super) fn load_manifest_cache(updates_dir: &Path) -> ManifestCache {
    let path = updates_dir.join(MANIFEST_CACHE_FILE);
    let Ok(raw) = fs::read_to_string(&path) else {
        return ManifestCache::default();
    };
    serde_json::from_str(&raw).unwrap_or_default()
}

pub(super) fn save_manifest_cache(updates_dir: &Path, cache: &ManifestCache) {
    let _ = fs::create_dir_all(updates_dir);
    let path = updates_dir.join(MANIFEST_CACHE_FILE);
    let tmp_path = updates_dir.join("manifest-cache.json.tmp");
    if let Ok(json) = serde_json::to_string_pretty(cache) {
        if fs::write(&tmp_path, json).is_ok() {
            let _ = fs::rename(&tmp_path, &path);
        }
    }
}

pub(super) fn build_http_client(timeout_secs: u64) -> Result<Client, String> {
    let allow_local = allow_localhost_urls();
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

fn channel_manifest_filename(channel: UpdateChannel) -> &'static str {
    match channel {
        UpdateChannel::Stable => "stable.json",
        UpdateChannel::Prerelease => "prerelease.json",
    }
}

pub(super) fn select_best_manifest(
    candidates: Vec<CandidateUpdate>,
    channel: UpdateChannel,
    current_version: &str,
) -> Option<CandidateUpdate> {
    let mut best: Option<CandidateUpdate> = None;

    for candidate in candidates {
        let is_prerelease = candidate.manifest.channel.eq_ignore_ascii_case("prerelease")
            || candidate.manifest.version.contains('-');
        if channel == UpdateChannel::Stable && is_prerelease {
            continue;
        }
        if compare_semver(&candidate.manifest.version, current_version) != Ordering::Greater {
            continue;
        }
        let is_newer = match &best {
            None => true,
            Some(prev) => {
                compare_semver(&candidate.manifest.version, &prev.manifest.version)
                    == Ordering::Greater
            }
        };
        if is_newer {
            best = Some(candidate);
        }
    }

    best
}

async fn fetch_channel_manifest(
    client: &Client,
    pubkey: &VerifyingKey,
    base_url: &str,
    channel: UpdateChannel,
    cached: Option<&ManifestCacheEntry>,
) -> Result<(Option<CandidateUpdate>, Option<ManifestCacheEntry>), String> {
    let manifest_filename = channel_manifest_filename(channel);
    let url_str = format!("{base_url}/{manifest_filename}");
    let url = Url::parse(&url_str).map_err(|e| format!("Invalid update manifest URL: {e}"))?;
    validate_trusted_updater_url(&url, allow_localhost_urls())?;

    let mut req = client
        .get(url)
        .header(USER_AGENT, format!("Aterves/{}", current_app_version()))
        .header(ACCEPT, "application/json");
    if let Some(etag) = cached.and_then(|c| c.etag.as_deref()) {
        req = req.header(IF_NONE_MATCH, etag);
    }

    let resp = req
        .send()
        .await
        .map_err(|e| format!("Could not reach update server: {e}"))?;

    let (body, next_entry) = if resp.status() == StatusCode::NOT_MODIFIED {
        let prev = cached
            .ok_or_else(|| "Received 304 Not Modified without cached update manifest".to_string())?;
        (prev.body.clone(), prev.clone())
    } else if resp.status() == StatusCode::NOT_FOUND {
        return Ok((None, None));
    } else if resp.status().is_success() {
        let new_etag = resp
            .headers()
            .get(ETAG)
            .and_then(|v| v.to_str().ok())
            .map(String::from);
        let bytes = resp
            .bytes()
            .await
            .map_err(|e| format!("Failed reading update manifest: {e}"))?;
        if bytes.len() > MAX_MANIFEST_BYTES {
            return Err("Update manifest exceeds maximum allowed size".into());
        }
        let body = String::from_utf8(bytes.to_vec())
            .map_err(|e| format!("Update manifest is not valid UTF-8: {e}"))?;
        let entry = ManifestCacheEntry {
            etag: new_etag,
            body: body.clone(),
        };
        (body, entry)
    } else {
        return Err(format!(
            "Update server returned HTTP {} for {}",
            resp.status().as_u16(),
            manifest_filename
        ));
    };

    let mut manifest: ReleaseManifest = serde_json::from_str(&body)
        .map_err(|e| format!("Invalid {manifest_filename} format: {e}"))?;

    // Strictly verify Ed25519 signature BEFORE accepting candidate.
    verify_manifest_signature(&manifest, pubkey)?;

    if manifest.tag.trim().is_empty() {
        manifest.tag = format!("v{}", manifest.version);
    }

    let download_url_str = format!("{base_url}/{}", manifest.installer.filename.trim());
    let download_url = Url::parse(&download_url_str)
        .map_err(|e| format!("Invalid installer download URL: {e}"))?;
    validate_trusted_updater_url(&download_url, allow_localhost_urls())?;

    Ok((
        Some(CandidateUpdate {
            manifest,
            download_url: download_url.to_string(),
            release_url: String::new(),
        }),
        Some(next_entry),
    ))
}

pub(super) async fn check_cdn_release(
    channel: UpdateChannel,
    mut cache: ManifestCache,
) -> Result<(Option<CandidateUpdate>, ManifestCache), String> {
    let pubkey = configured_public_key().ok_or_else(|| {
        "Update verification key is not configured in this build (run `bun run release:keygen` before building a release).".to_string()
    })?;

    let client = build_http_client(30)?;
    let base_url = api_base_url();

    let channels_to_check: &[UpdateChannel] = match channel {
        UpdateChannel::Stable => &[UpdateChannel::Stable],
        UpdateChannel::Prerelease => &[UpdateChannel::Stable, UpdateChannel::Prerelease],
    };

    let mut candidates = Vec::new();
    let mut first_error: Option<String> = None;
    let mut any_channel_ok = false;

    for &ch in channels_to_check {
        let prev = cache.get(ch).cloned();
        match fetch_channel_manifest(&client, &pubkey, &base_url, ch, prev.as_ref()).await {
            Ok((candidate, next_entry)) => {
                any_channel_ok = true;
                cache.set(ch, next_entry);
                if let Some(c) = candidate {
                    candidates.push(c);
                }
            }
            Err(err) => {
                if first_error.is_none() {
                    first_error = Some(err);
                }
            }
        }
    }

    if !any_channel_ok {
        if let Some(err) = first_error {
            return Err(err);
        }
    }

    let current = current_app_version();
    let best = select_best_manifest(candidates, channel, &current);
    Ok((best, cache))
}
