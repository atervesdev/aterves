use std::cmp::Ordering;
use std::time::Duration;

use reqwest::header::{ACCEPT, ETAG, IF_NONE_MATCH, USER_AGENT};
use reqwest::{redirect, Client, StatusCode, Url};

use super::types::{
    current_app_version, CandidateUpdate, GitHubAsset, GitHubRelease, ReleaseManifest,
    UpdateChannel,
};
use super::verify::{
    compare_semver, configured_public_key, is_valid_installer_filename, validate_trusted_url,
    verify_manifest_signature,
};
use super::{MANIFEST_ASSET_NAME, MAX_MANIFEST_BYTES};

const GITHUB_RELEASES_API: &str =
    "https://api.github.com/repos/atervesdev/aterves/releases?per_page=15";

pub(super) fn api_endpoint_url() -> String {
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

pub(super) fn allow_localhost_urls() -> bool {
    cfg!(debug_assertions)
        && std::env::var("ATERVES_UPDATE_API_URL")
            .ok()
            .map(|v| !v.trim().is_empty())
            .unwrap_or(false)
}

pub(super) fn build_http_client(timeout_secs: u64) -> Result<Client, String> {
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

pub(super) fn select_best_github_release<'a>(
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

pub(super) async fn check_github_release(
    channel: UpdateChannel,
    etag: Option<String>,
    cached_json: Option<String>,
) -> Result<(Option<CandidateUpdate>, Option<String>, Option<String>), String> {
    let pubkey = configured_public_key().ok_or_else(|| {
        "Update verification key is not configured in this build (run `bun run release:keygen` before building a release).".to_string()
    })?;

    let client = build_http_client(30)?;
    let api_url_str = api_endpoint_url();
    let api_url = Url::parse(&api_url_str).map_err(|e| format!("Invalid update API URL: {e}"))?;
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
        let body = cached_json
            .ok_or_else(|| "Received 304 Not Modified without cached release list".to_string())?;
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
        return Err("GitHub API rate limit reached — automatic check will retry later.".into());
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
