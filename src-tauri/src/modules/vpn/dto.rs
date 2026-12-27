use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VpnProfileDto {
    pub id: String,
    pub name: String,
    pub tunnel_name: String,
    pub provider: String,
    pub region_label: String,
    pub endpoint: String,
    pub address: String,
    pub dns: String,
    pub allowed_ips: String,
    pub public_key: String,
    pub has_preshared_key: bool,
    pub config_path: String,
    pub note: String,
    pub service_installed: bool,
    pub acl_granted: bool,
    pub service_state: String, // "running" | "starting" | "stopping" | "stopped" | "not_installed"
    pub connected: bool,
    pub last_connected_at: i64,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VpnRuntimeStatusDto {
    pub wireguard_found: bool,
    pub wireguard_path: String,
    pub wg_found: bool,
    pub wg_path: String,
    pub active_profile_id: Option<String>,
    pub active_profile_name: Option<String>,
    pub active_tunnel_name: Option<String>,
    pub active_region_label: Option<String>,
    pub connection_state: String, // "disconnected" | "connecting" | "connected" | "disconnecting"
    pub connected_since: Option<i64>,
    pub rx_bytes: u64,
    pub tx_bytes: u64,
    pub rx_bytes_per_sec: u64,
    pub tx_bytes_per_sec: u64,
    pub profiles: Vec<VpnProfileDto>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VpnImportConfigReq {
    pub file_path: Option<String>,
    pub raw_config: Option<String>,
    pub name: Option<String>,
    pub provider: Option<String>,
    pub region_label: Option<String>,
    pub note: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VpnUpdateProfileReq {
    pub id: String,
    pub name: Option<String>,
    pub provider: Option<String>,
    pub region_label: Option<String>,
    pub note: Option<String>,
    pub raw_config: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VpnRawConfigDto {
    pub id: String,
    pub tunnel_name: String,
    pub raw_config: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VpnIpInfoDto {
    pub ip: String,
    pub country: String,
    pub country_code: String,
    pub city: String,
    pub isp: String,
    pub latency_ms: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VpnPingResultDto {
    pub host: String,
    pub reachable: bool,
    pub latency_ms: Option<u64>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VpnKeypairDto {
    pub private_key: String,
    pub public_key: String,
    pub preshared_key: String,
}
