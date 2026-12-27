use std::fs;
use std::path::PathBuf;
use std::time::Instant;

use rusqlite::{params, Connection};

use crate::core::db::{now_unix, AppState};

use super::binaries::resolve_wireguard_binaries;
use super::dto::{VpnProfileDto, VpnRuntimeStatusDto};
use super::win_service::{query_tunnel_service_state, read_adapter_bytes, ServiceState};

const VPN_MODULE_ID: &str = "vpn";

pub(super) fn init_vpn_schema(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS vpn_profiles (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            tunnel_name TEXT NOT NULL UNIQUE,
            provider TEXT NOT NULL DEFAULT 'custom',
            region_label TEXT NOT NULL DEFAULT '',
            endpoint TEXT NOT NULL DEFAULT '',
            address TEXT NOT NULL DEFAULT '',
            dns TEXT NOT NULL DEFAULT '',
            allowed_ips TEXT NOT NULL DEFAULT '0.0.0.0/0',
            public_key TEXT NOT NULL DEFAULT '',
            has_preshared_key INTEGER NOT NULL DEFAULT 0,
            config_path TEXT NOT NULL DEFAULT '',
            note TEXT NOT NULL DEFAULT '',
            service_installed INTEGER NOT NULL DEFAULT 0,
            acl_granted INTEGER NOT NULL DEFAULT 0,
            last_connected_at INTEGER NOT NULL DEFAULT 0,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_vpn_profiles_updated ON vpn_profiles(updated_at DESC);",
    )
    .map_err(|e| format!("failed to initialize vpn plugin.db schema: {e}"))
}

pub(super) fn with_vpn_db<T>(
    state: &AppState,
    f: impl FnOnce(&Connection) -> Result<T, String>,
) -> Result<T, String> {
    state
        .module_dbs
        .with_db(state, VPN_MODULE_ID, init_vpn_schema, f)
}

pub(super) fn with_vpn_db_if_exists<T>(
    state: &AppState,
    f: impl FnOnce(&Connection) -> Result<T, String>,
) -> Result<Option<T>, String> {
    state
        .module_dbs
        .with_db_if_exists(state, VPN_MODULE_ID, init_vpn_schema, f)
}

pub(super) struct RawProfileRow {
    pub(super) id: String,
    pub(super) name: String,
    pub(super) tunnel_name: String,
    pub(super) provider: String,
    pub(super) region_label: String,
    pub(super) endpoint: String,
    pub(super) address: String,
    pub(super) dns: String,
    pub(super) allowed_ips: String,
    pub(super) public_key: String,
    pub(super) has_preshared_key: bool,
    pub(super) config_path: String,
    pub(super) note: String,
    #[allow(dead_code)]
    pub(super) service_installed: bool,
    pub(super) acl_granted: bool,
    pub(super) last_connected_at: i64,
    pub(super) created_at: i64,
    pub(super) updated_at: i64,
}

fn map_profile_row(r: &rusqlite::Row<'_>) -> rusqlite::Result<RawProfileRow> {
    Ok(RawProfileRow {
        id: r.get(0)?,
        name: r.get(1)?,
        tunnel_name: r.get(2)?,
        provider: r.get(3)?,
        region_label: r.get(4)?,
        endpoint: r.get(5)?,
        address: r.get(6)?,
        dns: r.get(7)?,
        allowed_ips: r.get(8)?,
        public_key: r.get(9)?,
        has_preshared_key: r.get::<_, i64>(10)? != 0,
        config_path: r.get(11)?,
        note: r.get(12)?,
        service_installed: r.get::<_, i64>(13)? != 0,
        acl_granted: r.get::<_, i64>(14)? != 0,
        last_connected_at: r.get(15)?,
        created_at: r.get(16)?,
        updated_at: r.get(17)?,
    })
}

const PROFILE_SELECT_COLS: &str =
    "id, name, tunnel_name, provider, region_label, endpoint, address, dns,
     allowed_ips, public_key, has_preshared_key, config_path, note,
     service_installed, acl_granted, last_connected_at, created_at, updated_at";

pub(super) fn fetch_all_profile_rows(conn: &Connection) -> Result<Vec<RawProfileRow>, String> {
    let sql = format!(
        "SELECT {PROFILE_SELECT_COLS} FROM vpn_profiles ORDER BY last_connected_at DESC, updated_at DESC"
    );
    let mut stmt = conn
        .prepare(&sql)
        .map_err(|e| format!("failed to prepare vpn_profiles query: {e}"))?;

    let rows = stmt
        .query_map([], map_profile_row)
        .map_err(|e| format!("failed to query vpn_profiles: {e}"))?
        .filter_map(Result::ok)
        .collect();

    Ok(rows)
}

pub(super) fn fetch_profile_row(conn: &Connection, id: &str) -> Result<RawProfileRow, String> {
    let sql = format!("SELECT {PROFILE_SELECT_COLS} FROM vpn_profiles WHERE id = ?1");
    conn.query_row(&sql, params![id], map_profile_row)
        .map_err(|_| "VPN profile not found".to_string())
}

pub(super) fn enrich_profile(row: RawProfileRow) -> VpnProfileDto {
    let svc_state = query_tunnel_service_state(&row.tunnel_name);
    let installed_now = svc_state != ServiceState::NotInstalled;
    let connected = svc_state == ServiceState::Running;
    VpnProfileDto {
        id: row.id,
        name: row.name,
        tunnel_name: row.tunnel_name,
        provider: row.provider,
        region_label: row.region_label,
        endpoint: row.endpoint,
        address: row.address,
        dns: row.dns,
        allowed_ips: row.allowed_ips,
        public_key: row.public_key,
        has_preshared_key: row.has_preshared_key,
        config_path: row.config_path,
        note: row.note,
        service_installed: installed_now,
        acl_granted: installed_now && row.acl_granted,
        service_state: svc_state.as_str().to_string(),
        connected,
        last_connected_at: row.last_connected_at,
        created_at: row.created_at,
        updated_at: row.updated_at,
    }
}

pub(super) fn vpn_config_dir(state: &AppState) -> Result<PathBuf, String> {
    let dir = state.current_app_data_dir().join("vpn");
    fs::create_dir_all(&dir).map_err(|e| format!("failed to create VPN config directory: {e}"))?;
    Ok(dir)
}

pub(super) fn reset_runtime_tunnel(state: &AppState, active: Option<(String, i64)>) {
    if let Ok(mut rt) = state.vpn.lock() {
        match active {
            Some((tunnel, since)) => {
                rt.active_tunnel = Some(tunnel);
                rt.connected_since = Some(since);
            }
            None => {
                rt.active_tunnel = None;
                rt.connected_since = None;
            }
        }
        rt.last_sample_at = None;
        rt.last_rx_bytes = 0;
        rt.last_tx_bytes = 0;
    }
}

pub(super) fn build_runtime_status(state: &AppState) -> Result<VpnRuntimeStatusDto, String> {
    let (wireguard_found, wireguard_path, wg_found, wg_path) = {
        let conn = state.db.lock().map_err(|_| "DB lock poisoned".to_string())?;
        resolve_wireguard_binaries(&conn)
    };
    let rows = with_vpn_db_if_exists(state, fetch_all_profile_rows)?.unwrap_or_default();

    let profiles: Vec<VpnProfileDto> = rows.into_iter().map(enrich_profile).collect();

    let active_profile = profiles
        .iter()
        .find(|p| {
            p.service_state == "running"
                || p.service_state == "starting"
                || p.service_state == "stopping"
        })
        .cloned();

    let mut connection_state = "disconnected".to_string();
    let mut active_profile_id = None;
    let mut active_profile_name = None;
    let mut active_tunnel_name = None;
    let mut active_region_label = None;
    let mut connected_since = None;
    let mut rx_bytes = 0u64;
    let mut tx_bytes = 0u64;
    let mut rx_bytes_per_sec = 0u64;
    let mut tx_bytes_per_sec = 0u64;

    if let Some(active) = active_profile {
        active_profile_id = Some(active.id.clone());
        active_profile_name = Some(active.name.clone());
        active_tunnel_name = Some(active.tunnel_name.clone());
        active_region_label = Some(active.region_label.clone());
        connection_state = match active.service_state.as_str() {
            "running" => "connected".to_string(),
            "starting" => "connecting".to_string(),
            "stopping" => "disconnecting".to_string(),
            _ => "disconnected".to_string(),
        };

        if active.service_state == "running" {
            let (cur_rx, cur_tx) = read_adapter_bytes(&active.tunnel_name).unwrap_or((0, 0));
            rx_bytes = cur_rx;
            tx_bytes = cur_tx;

            if let Ok(mut rt) = state.vpn.lock() {
                let now = Instant::now();
                let same_tunnel = rt.active_tunnel.as_deref() == Some(active.tunnel_name.as_str());
                if !same_tunnel {
                    rt.active_tunnel = Some(active.tunnel_name.clone());
                    rt.connected_since = Some(if active.last_connected_at > 0 {
                        active.last_connected_at
                    } else {
                        now_unix()
                    });
                    rt.last_sample_at = Some(now);
                    rt.last_rx_bytes = cur_rx;
                    rt.last_tx_bytes = cur_tx;
                } else if let Some(prev_at) = rt.last_sample_at {
                    let dt = now.duration_since(prev_at).as_secs_f64();
                    if dt >= 0.25 {
                        let drx = cur_rx.saturating_sub(rt.last_rx_bytes);
                        let dtx = cur_tx.saturating_sub(rt.last_tx_bytes);
                        rx_bytes_per_sec = (drx as f64 / dt) as u64;
                        tx_bytes_per_sec = (dtx as f64 / dt) as u64;
                        rt.last_sample_at = Some(now);
                        rt.last_rx_bytes = cur_rx;
                        rt.last_tx_bytes = cur_tx;
                    }
                } else {
                    rt.last_sample_at = Some(now);
                    rt.last_rx_bytes = cur_rx;
                    rt.last_tx_bytes = cur_tx;
                }
                connected_since = rt.connected_since;
            }
        }
    } else {
        reset_runtime_tunnel(state, None);
    }

    Ok(VpnRuntimeStatusDto {
        wireguard_found,
        wireguard_path,
        wg_found,
        wg_path,
        active_profile_id,
        active_profile_name,
        active_tunnel_name,
        active_region_label,
        connection_state,
        connected_since,
        rx_bytes,
        tx_bytes,
        rx_bytes_per_sec,
        tx_bytes_per_sec,
        profiles,
    })
}
