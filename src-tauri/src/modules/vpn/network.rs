#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;
use std::process::Command;
use std::time::{Duration, Instant};

use super::config_parser::extract_endpoint_host;
use super::dto::{VpnIpInfoDto, VpnPingResultDto};
#[cfg(target_os = "windows")]
use super::win_service::CREATE_NO_WINDOW;

#[tauri::command]
pub async fn vpn_check_ip() -> Result<VpnIpInfoDto, String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(6))
        .user_agent("Aterves-VPN/0.1")
        .build()
        .map_err(|e| format!("failed to build HTTP client: {e}"))?;

    let start = Instant::now();
    if let Ok(resp) = client.get("https://ipwho.is/").send().await {
        if resp.status().is_success() {
            if let Ok(json) = resp.json::<serde_json::Value>().await {
                if json.get("success").and_then(|v| v.as_bool()).unwrap_or(true) {
                    let ip = json
                        .get("ip")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string();
                    if !ip.is_empty() {
                        let country = json
                            .get("country")
                            .and_then(|v| v.as_str())
                            .unwrap_or("")
                            .to_string();
                        let country_code = json
                            .get("country_code")
                            .and_then(|v| v.as_str())
                            .unwrap_or("")
                            .to_string();
                        let city = json
                            .get("city")
                            .and_then(|v| v.as_str())
                            .unwrap_or("")
                            .to_string();
                        let isp = json
                            .get("connection")
                            .and_then(|c| c.get("isp").or_else(|| c.get("org")))
                            .and_then(|v| v.as_str())
                            .unwrap_or("")
                            .to_string();
                        return Ok(VpnIpInfoDto {
                            ip,
                            country,
                            country_code,
                            city,
                            isp,
                            latency_ms: start.elapsed().as_millis() as u64,
                        });
                    }
                }
            }
        }
    }

    // Fallback: ipify
    let start2 = Instant::now();
    let resp = client
        .get("https://api.ipify.org?format=json")
        .send()
        .await
        .map_err(|e| format!("failed to reach IP check endpoint: {e}"))?;
    let json = resp
        .json::<serde_json::Value>()
        .await
        .map_err(|e| format!("invalid IP response: {e}"))?;
    let ip = json
        .get("ip")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    if ip.is_empty() {
        return Err("Unable to determine public IP".to_string());
    }
    Ok(VpnIpInfoDto {
        ip,
        country: String::new(),
        country_code: String::new(),
        city: String::new(),
        isp: String::new(),
        latency_ms: start2.elapsed().as_millis() as u64,
    })
}

#[tauri::command]
pub async fn vpn_ping_endpoint(endpoint: String) -> Result<VpnPingResultDto, String> {
    let host = extract_endpoint_host(&endpoint);
    if host.is_empty() {
        return Err("Profile has no endpoint configured".to_string());
    }

    let host_clone = host.clone();
    tokio::task::spawn_blocking(move || {
        #[cfg(target_os = "windows")]
        let mut cmd = {
            let mut c = Command::new("ping.exe");
            c.args(["-n", "1", "-w", "1500", &host_clone])
                .creation_flags(CREATE_NO_WINDOW);
            c
        };
        #[cfg(not(target_os = "windows"))]
        let mut cmd = {
            let mut c = Command::new("ping");
            c.args(["-c", "1", "-W", "2", &host_clone]);
            c
        };

        let Ok(out) = cmd.output() else {
            return VpnPingResultDto {
                host: host_clone,
                reachable: false,
                latency_ms: None,
                error: Some("Failed to invoke ping".to_string()),
            };
        };

        let text = String::from_utf8_lossy(&out.stdout);
        // Parse "time=42ms" or "time<1ms"
        let lower = text.to_ascii_lowercase();
        let latency = if lower.contains("time<1ms") {
            Some(1)
        } else if let Some(idx) = lower.find("time=") {
            let rest = &lower[idx + 5..];
            let digits: String = rest.chars().take_while(|c| c.is_ascii_digit()).collect();
            digits.parse::<u64>().ok()
        } else {
            None
        };

        if out.status.success() || latency.is_some() {
            VpnPingResultDto {
                host: host_clone,
                reachable: true,
                latency_ms: latency,
                error: None,
            }
        } else {
            VpnPingResultDto {
                host: host_clone,
                reachable: false,
                latency_ms: None,
                error: Some(
                    "Host did not respond to ICMP ping (many VPN servers block ICMP)".to_string(),
                ),
            }
        }
    })
    .await
    .map_err(|e| format!("ping task failed: {e}"))
}
