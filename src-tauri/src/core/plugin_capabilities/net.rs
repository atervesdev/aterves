use std::net::IpAddr;
use std::time::Duration;

use futures_util::StreamExt;
use reqwest::header::CONTENT_TYPE;
use reqwest::{redirect, Url};
use serde::Serialize;

use crate::core::plugin_host::require_plugin_permission;

const MAX_NET_FETCH_BYTES: usize = 4 * 1024 * 1024; // 4 MiB

// ============================================================================
// 1. Bounded Network Fetch (`net:fetch`)
// ============================================================================

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginNetFetchResponse {
    pub status: u16,
    pub final_url: String,
    pub content_type: String,
    pub body: String,
}

fn is_disallowed_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => {
            v4.is_loopback()
                || v4.is_private()
                || v4.is_link_local()
                || v4.is_broadcast()
                || v4.is_unspecified()
                || v4.is_multicast()
                || (v4.octets()[0] == 100 && (v4.octets()[1] & 0b1100_0000) == 64) // CGNAT 100.64/10
        }
        IpAddr::V6(v6) => {
            if let Some(mapped) = v6.to_ipv4_mapped() {
                return is_disallowed_ip(IpAddr::V4(mapped));
            }
            let seg0 = v6.segments()[0];
            v6.is_loopback()
                || v6.is_unspecified()
                || v6.is_multicast()
                || (seg0 & 0xfe00) == 0xfc00 // unique local fc00::/7
                || (seg0 & 0xffc0) == 0xfe80 // link-local fe80::/10
        }
    }
}

pub(crate) fn validate_plugin_fetch_url(url: &Url) -> Result<(), String> {
    let scheme = url.scheme();
    if scheme != "https" && scheme != "http" {
        return Err("Only http:// and https:// URLs are permitted".to_string());
    }
    if !url.username().is_empty() || url.password().is_some() {
        return Err("Embedded credentials in URLs are not permitted".to_string());
    }
    let host = url
        .host_str()
        .ok_or_else(|| "URL must include a valid host".to_string())?
        .trim_end_matches('.')
        .to_ascii_lowercase();
    if host.is_empty()
        || host == "localhost"
        || host.ends_with(".localhost")
        || host.ends_with(".local")
        || host.ends_with(".internal")
    {
        return Err("Fetching local or private hosts is not permitted".to_string());
    }
    let bare_host = host.trim_start_matches('[').trim_end_matches(']');
    if let Ok(ip) = bare_host.parse::<IpAddr>() {
        if is_disallowed_ip(ip) {
            return Err(
                "Fetching private, loopback, or link-local IPs is not permitted".to_string(),
            );
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn plugin_net_fetch_text(
    plugin_id: String,
    url: String,
    timeout_ms: Option<u64>,
) -> Result<PluginNetFetchResponse, String> {
    require_plugin_permission(&plugin_id, "net:fetch")?;
    let parsed = Url::parse(url.trim()).map_err(|e| format!("Invalid URL: {e}"))?;
    validate_plugin_fetch_url(&parsed)?;

    let timeout = Duration::from_millis(timeout_ms.unwrap_or(12_000).clamp(1_000, 30_000));
    let policy = redirect::Policy::custom(|attempt| {
        if attempt.previous().len() >= 5 {
            return attempt.error("Too many HTTP redirects");
        }
        if let Err(reason) = validate_plugin_fetch_url(attempt.url()) {
            return attempt.error(reason);
        }
        attempt.follow()
    });

    let client = reqwest::Client::builder()
        .timeout(timeout)
        .redirect(policy)
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AtervesStudio/1.0")
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))?;

    let resp = client
        .get(parsed)
        .send()
        .await
        .map_err(|e| format!("Network request failed: {e}"))?;

    let status = resp.status().as_u16();
    let final_url = resp.url().to_string();
    let content_type = resp
        .headers()
        .get(CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_string();

    let mut buf = Vec::new();
    let mut stream = resp.bytes_stream();
    while let Some(chunk_res) = stream.next().await {
        let chunk = chunk_res.map_err(|e| format!("Failed reading response body: {e}"))?;
        if buf.len().saturating_add(chunk.len()) > MAX_NET_FETCH_BYTES {
            let remaining = MAX_NET_FETCH_BYTES.saturating_sub(buf.len());
            buf.extend_from_slice(&chunk[..remaining]);
            break;
        }
        buf.extend_from_slice(&chunk);
    }

    Ok(PluginNetFetchResponse {
        status,
        final_url,
        content_type,
        body: String::from_utf8_lossy(&buf).into_owned(),
    })
}
