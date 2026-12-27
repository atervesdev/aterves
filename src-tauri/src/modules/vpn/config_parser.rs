use rusqlite::{params, Connection, OptionalExtension};

use crate::core::db::new_id;

#[derive(Debug, Default)]
pub(super) struct ParsedWgConfig {
    pub(super) private_key: String,
    pub(super) address: String,
    pub(super) dns: String,
    pub(super) public_key: String,
    pub(super) has_preshared_key: bool,
    pub(super) endpoint: String,
    pub(super) allowed_ips: String,
}

pub(super) fn parse_wg_config(raw: &str) -> Result<ParsedWgConfig, String> {
    let mut parsed = ParsedWgConfig::default();
    let mut section = String::new();

    for line in raw.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') || trimmed.starts_with(';') {
            continue;
        }
        if trimmed.starts_with('[') && trimmed.ends_with(']') {
            section = trimmed[1..trimmed.len() - 1].trim().to_ascii_lowercase();
            continue;
        }
        let Some((k_raw, v_raw)) = trimmed.split_once('=') else {
            continue;
        };
        let key = k_raw.trim().to_ascii_lowercase();
        let val = v_raw.trim().to_string();
        if val.is_empty() {
            continue;
        }

        match (section.as_str(), key.as_str()) {
            ("interface", "privatekey") => parsed.private_key = val,
            ("interface", "address") => {
                if parsed.address.is_empty() {
                    parsed.address = val;
                } else {
                    parsed.address.push_str(", ");
                    parsed.address.push_str(&val);
                }
            }
            ("interface", "dns") => {
                if parsed.dns.is_empty() {
                    parsed.dns = val;
                } else {
                    parsed.dns.push_str(", ");
                    parsed.dns.push_str(&val);
                }
            }
            ("peer", "publickey") if parsed.public_key.is_empty() => parsed.public_key = val,
            ("peer", "presharedkey") => parsed.has_preshared_key = true,
            ("peer", "endpoint") if parsed.endpoint.is_empty() => parsed.endpoint = val,
            ("peer", "allowedips") if parsed.allowed_ips.is_empty() => parsed.allowed_ips = val,
            _ => {}
        }
    }

    if parsed.private_key.is_empty() {
        return Err("Invalid WireGuard config: missing [Interface] PrivateKey".to_string());
    }
    if parsed.public_key.is_empty() {
        return Err("Invalid WireGuard config: missing [Peer] PublicKey".to_string());
    }
    if parsed.allowed_ips.is_empty() {
        parsed.allowed_ips = "0.0.0.0/0".to_string();
    }

    Ok(parsed)
}

pub(super) fn sanitize_tunnel_name(raw: &str) -> String {
    let mut out = String::new();
    for ch in raw.chars() {
        if ch.is_ascii_alphanumeric() || ch == '-' || ch == '_' {
            out.push(ch);
        } else if ch.is_whitespace() || ch == '.' {
            if !out.ends_with('-') && !out.is_empty() {
                out.push('-');
            }
        }
        if out.len() >= 26 {
            break;
        }
    }
    let trimmed = out.trim_matches(['-', '_']).to_string();
    if trimmed.is_empty() {
        "aterves-wg".to_string()
    } else {
        trimmed
    }
}

pub(super) fn unique_tunnel_name(conn: &Connection, base: &str) -> String {
    let sanitized = sanitize_tunnel_name(base);
    let exists = |candidate: &str| -> bool {
        conn.query_row(
            "SELECT 1 FROM vpn_profiles WHERE LOWER(tunnel_name) = LOWER(?1)",
            params![candidate],
            |_| Ok(()),
        )
        .optional()
        .ok()
        .flatten()
        .is_some()
    };

    if !exists(&sanitized) {
        return sanitized;
    }
    for i in 2..999 {
        let suffix = format!("-{i}");
        let prefix_len = 32usize.saturating_sub(suffix.len());
        let candidate = format!(
            "{}{}",
            &sanitized[..sanitized.len().min(prefix_len)],
            suffix
        );
        if !exists(&candidate) {
            return candidate;
        }
    }
    format!("wg-{}", &new_id()[..8])
}

pub(super) fn detect_provider_guess(name: &str, endpoint: &str) -> String {
    let hay = format!("{} {}", name, endpoint).to_ascii_lowercase();
    if hay.contains("oci") || hay.contains("oracle") {
        "oracle".to_string()
    } else if hay.contains("proton") {
        "proton".to_string()
    } else if hay.contains("mullvad") {
        "mullvad".to_string()
    } else if hay.contains("warp")
        || hay.contains("cloudflare")
        || hay.contains("engage.cloudflareclient")
    {
        "warp".to_string()
    } else {
        "custom".to_string()
    }
}

pub(super) fn extract_endpoint_host(endpoint: &str) -> String {
    let trimmed = endpoint.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    if let Some(rest) = trimmed.strip_prefix('[') {
        if let Some((host, _)) = rest.split_once(']') {
            return host.to_string();
        }
    }
    if let Some((host, _port)) = trimmed.rsplit_once(':') {
        return host.trim().to_string();
    }
    trimmed.to_string()
}
