use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::core::db::{
    new_id, normalize_win_path, now_unix, resolve_stored_path, to_stored_relative_path, AppState,
};

const VPN_MODULE_ID: &str = "vpn";

fn init_vpn_schema(conn: &Connection) -> Result<(), String> {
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

fn with_vpn_db<T>(
    state: &AppState,
    f: impl FnOnce(&Connection) -> Result<T, String>,
) -> Result<T, String> {
    state
        .module_dbs
        .with_db(state, VPN_MODULE_ID, init_vpn_schema, f)
}

fn with_vpn_db_if_exists<T>(
    state: &AppState,
    f: impl FnOnce(&Connection) -> Result<T, String>,
) -> Result<Option<T>, String> {
    state
        .module_dbs
        .with_db_if_exists(state, VPN_MODULE_ID, init_vpn_schema, f)
}

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

// ============================================================================
// DTOs
// ============================================================================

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

// ============================================================================
// WireGuard Config Parser & Validation
// ============================================================================

#[derive(Debug, Default)]
struct ParsedWgConfig {
    private_key: String,
    address: String,
    dns: String,
    public_key: String,
    has_preshared_key: bool,
    endpoint: String,
    allowed_ips: String,
}

fn parse_wg_config(raw: &str) -> Result<ParsedWgConfig, String> {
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

fn sanitize_tunnel_name(raw: &str) -> String {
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
        "atelier-wg".to_string()
    } else {
        trimmed
    }
}

fn unique_tunnel_name(conn: &Connection, base: &str) -> String {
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

fn detect_provider_guess(name: &str, endpoint: &str) -> String {
    let hay = format!("{} {}", name, endpoint).to_ascii_lowercase();
    if hay.contains("oci") || hay.contains("oracle") {
        "oracle".to_string()
    } else if hay.contains("proton") {
        "proton".to_string()
    } else if hay.contains("mullvad") {
        "mullvad".to_string()
    } else if hay.contains("warp") || hay.contains("cloudflare") || hay.contains("engage.cloudflareclient") {
        "warp".to_string()
    } else {
        "custom".to_string()
    }
}

fn extract_endpoint_host(endpoint: &str) -> String {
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

// ============================================================================
// WireGuard Binary Resolution
// ============================================================================

fn get_pref(conn: &Connection, key: &str) -> Option<String> {
    conn.query_row(
        "SELECT value FROM preferences WHERE key = ?1",
        params![key],
        |r| r.get::<_, String>(0),
    )
    .optional()
    .ok()
    .flatten()
    .map(|s| s.trim().to_string())
    .filter(|s| !s.is_empty())
}

fn find_in_path(exe_name: &str) -> Option<String> {
    #[cfg(target_os = "windows")]
    {
        let mut cmd = Command::new("where.exe");
        cmd.arg(exe_name).creation_flags(CREATE_NO_WINDOW);
        if let Ok(out) = cmd.output() {
            if out.status.success() {
                let text = String::from_utf8_lossy(&out.stdout);
                if let Some(line) = text.lines().next() {
                    let trimmed = line.trim();
                    if !trimmed.is_empty() && Path::new(trimmed).is_file() {
                        return Some(trimmed.to_string());
                    }
                }
            }
        }
    }
    None
}

fn resolve_wireguard_binaries(conn: &Connection) -> (bool, String, bool, String) {
    let mut wg_gui: Option<String> = None;

    if let Some(custom) = get_pref(conn, "wireguardPath") {
        if Path::new(&custom).is_file() {
            wg_gui = Some(custom);
        }
    }

    if wg_gui.is_none() {
        let candidates = [
            r"C:\Program Files\WireGuard\wireguard.exe",
            r"C:\Program Files (x86)\WireGuard\wireguard.exe",
        ];
        for c in candidates {
            if Path::new(c).is_file() {
                wg_gui = Some(c.to_string());
                break;
            }
        }
    }

    if wg_gui.is_none() {
        wg_gui = find_in_path("wireguard.exe");
    }

    let mut wg_cli: Option<String> = None;
    if let Some(ref gui_path) = wg_gui {
        if let Some(parent) = Path::new(gui_path).parent() {
            let sibling = parent.join("wg.exe");
            if sibling.is_file() {
                wg_cli = Some(normalize_win_path(&sibling));
            }
        }
    }
    if wg_cli.is_none() {
        let candidates = [
            r"C:\Program Files\WireGuard\wg.exe",
            r"C:\Program Files (x86)\WireGuard\wg.exe",
        ];
        for c in candidates {
            if Path::new(c).is_file() {
                wg_cli = Some(c.to_string());
                break;
            }
        }
    }
    if wg_cli.is_none() {
        wg_cli = find_in_path("wg.exe");
    }

    (
        wg_gui.is_some(),
        wg_gui.unwrap_or_default(),
        wg_cli.is_some(),
        wg_cli.unwrap_or_default(),
    )
}

// ============================================================================
// Windows Service Control & Native Adapter Telemetry
// ============================================================================

fn service_name_for_tunnel(tunnel_name: &str) -> String {
    format!("WireGuardTunnel${tunnel_name}")
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum ServiceState {
    Running,
    Starting,
    Stopping,
    Stopped,
    NotInstalled,
}

impl ServiceState {
    fn as_str(self) -> &'static str {
        match self {
            ServiceState::Running => "running",
            ServiceState::Starting => "starting",
            ServiceState::Stopping => "stopping",
            ServiceState::Stopped => "stopped",
            ServiceState::NotInstalled => "not_installed",
        }
    }
}

fn query_tunnel_service_state(tunnel_name: &str) -> ServiceState {
    #[cfg(target_os = "windows")]
    {
        let svc = service_name_for_tunnel(tunnel_name);
        let mut cmd = Command::new("sc.exe");
        cmd.args(["query", &svc]).creation_flags(CREATE_NO_WINDOW);
        let Ok(out) = cmd.output() else {
            return ServiceState::NotInstalled;
        };
        if !out.status.success() {
            return ServiceState::NotInstalled;
        }
        let text = String::from_utf8_lossy(&out.stdout).to_ascii_uppercase();
        if text.contains("RUNNING") {
            ServiceState::Running
        } else if text.contains("START_PENDING") {
            ServiceState::Starting
        } else if text.contains("STOP_PENDING") {
            ServiceState::Stopping
        } else if text.contains("STOPPED") || text.contains("STATE") {
            ServiceState::Stopped
        } else {
            ServiceState::NotInstalled
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = tunnel_name;
        ServiceState::NotInstalled
    }
}

enum ScActionOutcome {
    Ok,
    AccessDenied,
    Failed(String),
}

fn run_sc_non_elevated(action: &str, tunnel_name: &str) -> ScActionOutcome {
    #[cfg(target_os = "windows")]
    {
        let svc = service_name_for_tunnel(tunnel_name);
        let mut cmd = Command::new("sc.exe");
        cmd.args([action, &svc]).creation_flags(CREATE_NO_WINDOW);
        match cmd.output() {
            Ok(out) if out.status.success() => ScActionOutcome::Ok,
            Ok(out) => {
                let combined = format!(
                    "{}\n{}",
                    String::from_utf8_lossy(&out.stdout),
                    String::from_utf8_lossy(&out.stderr)
                );
                let code = out.status.code().unwrap_or(-1);
                // Windows ERROR_ACCESS_DENIED = 5
                if code == 5 || combined.contains("FAILED 5:") || combined.to_ascii_lowercase().contains("access is denied") {
                    ScActionOutcome::AccessDenied
                } else if code == 1056 || combined.contains("FAILED 1056:") {
                    // Already running
                    ScActionOutcome::Ok
                } else if code == 1062 || combined.contains("FAILED 1062:") {
                    // Already stopped
                    ScActionOutcome::Ok
                } else {
                    ScActionOutcome::Failed(combined.trim().to_string())
                }
            }
            Err(e) => ScActionOutcome::Failed(format!("failed to execute sc.exe: {e}")),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (action, tunnel_name);
        ScActionOutcome::Failed("WireGuard Windows service control is only supported on Windows".to_string())
    }
}

#[cfg(target_os = "windows")]
fn ps_single_quote(s: &str) -> String {
    format!("'{}'", s.replace('\'', "''"))
}

#[cfg(target_os = "windows")]
fn get_current_user_sid() -> Result<String, String> {
    let mut cmd = Command::new("powershell.exe");
    cmd.args([
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        "([System.Security.Principal.WindowsIdentity]::GetCurrent()).User.Value",
    ])
    .creation_flags(CREATE_NO_WINDOW);
    let out = cmd
        .output()
        .map_err(|e| format!("failed to query Windows user SID: {e}"))?;
    if !out.status.success() {
        return Err("failed to resolve Windows user SID".to_string());
    }
    let sid = String::from_utf8_lossy(&out.stdout).trim().to_string();
    if !sid.starts_with("S-1-") {
        return Err(format!("unexpected Windows SID format: {sid}"));
    }
    Ok(sid)
}

/// Runs a temporary PowerShell script elevated via UAC (`Start-Process -Verb RunAs -Wait`),
/// capturing exit code and any error message cleanly via a temp result file.
#[cfg(target_os = "windows")]
fn run_elevated_powershell(script_body: &str) -> Result<(), String> {
    let temp_dir = std::env::temp_dir();
    let tag = new_id();
    let script_path = temp_dir.join(format!("atelier-vpn-{tag}.ps1"));
    let err_path = temp_dir.join(format!("atelier-vpn-{tag}.err.txt"));

    let wrapped = format!(
        "$ErrorActionPreference = 'Stop'\r\ntry {{\r\n{script_body}\r\n}} catch {{\r\n  $_.Exception.Message | Set-Content -Encoding UTF8 -Path {}\r\n  exit 1\r\n}}\r\n",
        ps_single_quote(&normalize_win_path(&err_path))
    );

    fs::write(&script_path, wrapped)
        .map_err(|e| format!("failed to write elevated helper script: {e}"))?;

    let launcher = format!(
        "$p = Start-Process -FilePath 'powershell.exe' -Verb RunAs -PassThru -Wait -WindowStyle Hidden -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-File', {}); exit $p.ExitCode",
        ps_single_quote(&normalize_win_path(&script_path))
    );

    let mut cmd = Command::new("powershell.exe");
    cmd.args(["-NoProfile", "-NonInteractive", "-Command", &launcher])
        .creation_flags(CREATE_NO_WINDOW);

    let result = cmd.output();
    let err_detail = fs::read_to_string(&err_path).ok().map(|s| s.trim().to_string());

    let _ = fs::remove_file(&script_path);
    let _ = fs::remove_file(&err_path);

    let out = result.map_err(|e| format!("failed to launch elevated setup: {e}"))?;
    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
        if let Some(detail) = err_detail.filter(|s| !s.is_empty()) {
            return Err(detail);
        }
        if stderr.to_ascii_lowercase().contains("canceled") || stderr.to_ascii_lowercase().contains("cancelled") {
            return Err("Administrator authorization was cancelled (UAC prompt dismissed).".to_string());
        }
        return Err(if stderr.is_empty() {
            "Elevated WireGuard action failed or was cancelled.".to_string()
        } else {
            stderr
        });
    }

    Ok(())
}

#[cfg(target_os = "windows")]
fn elevated_install_and_authorize(
    wireguard_exe: &str,
    conf_path: &Path,
    tunnel_name: &str,
    keep_running: bool,
) -> Result<(), String> {
    let sid = get_current_user_sid()?;
    let svc = service_name_for_tunnel(tunnel_name);
    let conf_abs = normalize_win_path(conf_path);

    let post_state_cmd = if keep_running {
        format!("sc.exe start {} | Out-Null", ps_single_quote(&svc))
    } else {
        format!("sc.exe stop {} | Out-Null", ps_single_quote(&svc))
    };

    let script = format!(
        r#"
$wg = {wg}
$conf = {conf}
$svc = {svc}
$sid = {sid}

$exists = sc.exe query $svc 2>$null
if ($LASTEXITCODE -ne 0) {{
  $proc = Start-Process -FilePath $wg -ArgumentList @('/installtunnelservice', $conf) -Wait -PassThru -WindowStyle Hidden
  if ($proc.ExitCode -ne 0) {{
    throw "wireguard.exe /installtunnelservice failed with exit code $($proc.ExitCode)"
  }}
  $ready = $false
  for ($i = 0; $i -lt 20; $i++) {{
    Start-Sleep -Milliseconds 300
    sc.exe query $svc 2>$null | Out-Null
    if ($LASTEXITCODE -eq 0) {{ $ready = $true; break }}
  }}
  if (-not $ready) {{
    throw "Timed out waiting for Windows service $svc to register."
  }}
}}

sc.exe config $svc start= demand | Out-Null

$sddlLines = sc.exe sdshow $svc
$sddl = ($sddlLines | Where-Object {{ $_ -match '^D:' }} | Select-Object -First 1)
if ($sddl) {{
  $sddl = $sddl.Trim()
  $ace = "(A;;CCLCSWRPWPLO;;;$sid)"
  if ($sddl -notlike "*$sid*") {{
    $sIdx = $sddl.IndexOf('S:')
    if ($sIdx -gt 0) {{
      $newSddl = $sddl.Substring(0, $sIdx) + $ace + $sddl.Substring($sIdx)
    }} else {{
      $newSddl = $sddl + $ace
    }}
    sc.exe sdset $svc $newSddl | Out-Null
  }}
}}

{post_state}
"#,
        wg = ps_single_quote(wireguard_exe),
        conf = ps_single_quote(&conf_abs),
        svc = ps_single_quote(&svc),
        sid = ps_single_quote(&sid),
        post_state = post_state_cmd,
    );

    run_elevated_powershell(&script)
}

#[cfg(target_os = "windows")]
fn elevated_uninstall_service(wireguard_exe: &str, tunnel_name: &str) -> Result<(), String> {
    let svc = service_name_for_tunnel(tunnel_name);
    let script = format!(
        r#"
$wg = {wg}
$name = {name}
$svc = {svc}
sc.exe stop $svc 2>$null | Out-Null
Start-Sleep -Milliseconds 400
$proc = Start-Process -FilePath $wg -ArgumentList @('/uninstalltunnelservice', $name) -Wait -PassThru -WindowStyle Hidden
if ($proc.ExitCode -ne 0) {{
  sc.exe delete $svc 2>$null | Out-Null
}}
"#,
        wg = ps_single_quote(wireguard_exe),
        name = ps_single_quote(tunnel_name),
        svc = ps_single_quote(&svc),
    );
    run_elevated_powershell(&script)
}

#[cfg(target_os = "windows")]
fn elevated_stop_service(tunnel_name: &str) -> Result<(), String> {
    let svc = service_name_for_tunnel(tunnel_name);
    let script = format!("sc.exe stop {} | Out-Null", ps_single_quote(&svc));
    run_elevated_powershell(&script)
}

#[cfg(target_os = "windows")]
fn read_adapter_bytes(tunnel_name: &str) -> Option<(u64, u64)> {
    use windows_sys::Win32::Foundation::NO_ERROR;
    use windows_sys::Win32::NetworkManagement::IpHelper::{
        FreeMibTable, GetIfTable2, MIB_IF_TABLE2,
    };

    unsafe {
        let mut table_ptr: *mut MIB_IF_TABLE2 = std::ptr::null_mut();
        if GetIfTable2(&mut table_ptr) != NO_ERROR || table_ptr.is_null() {
            return None;
        }
        let count = (*table_ptr).NumEntries as usize;
        let rows = std::slice::from_raw_parts((*table_ptr).Table.as_ptr(), count);

        let target = tunnel_name.to_ascii_lowercase();
        let mut found: Option<(u64, u64)> = None;

        for row in rows {
            let alias_len = row
                .Alias
                .iter()
                .position(|&c| c == 0)
                .unwrap_or(row.Alias.len());
            let alias = String::from_utf16_lossy(&row.Alias[..alias_len]);
            if alias.trim().to_ascii_lowercase() == target {
                found = Some((row.InOctets, row.OutOctets));
                break;
            }
        }

        FreeMibTable(table_ptr as *const _);
        found
    }
}

#[cfg(not(target_os = "windows"))]
fn read_adapter_bytes(_tunnel_name: &str) -> Option<(u64, u64)> {
    None
}

// ============================================================================
// Database Helpers
// ============================================================================

struct RawProfileRow {
    id: String,
    name: String,
    tunnel_name: String,
    provider: String,
    region_label: String,
    endpoint: String,
    address: String,
    dns: String,
    allowed_ips: String,
    public_key: String,
    has_preshared_key: bool,
    config_path: String,
    note: String,
    #[allow(dead_code)]
    service_installed: bool,
    acl_granted: bool,
    last_connected_at: i64,
    created_at: i64,
    updated_at: i64,
}

fn fetch_all_profile_rows(conn: &Connection) -> Result<Vec<RawProfileRow>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, name, tunnel_name, provider, region_label, endpoint, address, dns,
                    allowed_ips, public_key, has_preshared_key, config_path, note,
                    service_installed, acl_granted, last_connected_at, created_at, updated_at
             FROM vpn_profiles
             ORDER BY last_connected_at DESC, updated_at DESC",
        )
        .map_err(|e| format!("failed to prepare vpn_profiles query: {e}"))?;

    let rows = stmt
        .query_map([], |r| {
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
        })
        .map_err(|e| format!("failed to query vpn_profiles: {e}"))?
        .filter_map(Result::ok)
        .collect();

    Ok(rows)
}

fn fetch_profile_row(conn: &Connection, id: &str) -> Result<RawProfileRow, String> {
    conn.query_row(
        "SELECT id, name, tunnel_name, provider, region_label, endpoint, address, dns,
                allowed_ips, public_key, has_preshared_key, config_path, note,
                service_installed, acl_granted, last_connected_at, created_at, updated_at
         FROM vpn_profiles
         WHERE id = ?1",
        params![id],
        |r| {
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
        },
    )
    .map_err(|_| "VPN profile not found".to_string())
}

fn enrich_profile(row: RawProfileRow) -> VpnProfileDto {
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

fn vpn_config_dir(state: &AppState) -> Result<PathBuf, String> {
    let dir = state.current_app_data_dir().join("vpn");
    fs::create_dir_all(&dir).map_err(|e| format!("failed to create VPN config directory: {e}"))?;
    Ok(dir)
}

fn build_runtime_status(state: &AppState) -> Result<VpnRuntimeStatusDto, String> {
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
                } else {
                    if let Some(prev_at) = rt.last_sample_at {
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
                }
                connected_since = rt.connected_since;
            }
        }
    } else if let Ok(mut rt) = state.vpn.lock() {
        rt.active_tunnel = None;
        rt.connected_since = None;
        rt.last_sample_at = None;
        rt.last_rx_bytes = 0;
        rt.last_tx_bytes = 0;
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

// ============================================================================
// Tauri Commands
// ============================================================================

#[tauri::command]
pub fn vpn_get_runtime_status(state: State<'_, AppState>) -> Result<VpnRuntimeStatusDto, String> {
    build_runtime_status(&state)
}

#[tauri::command]
pub fn vpn_import_config(
    state: State<'_, AppState>,
    req: VpnImportConfigReq,
) -> Result<VpnProfileDto, String> {
    let (raw_text, default_name) = if let Some(ref fp) = req.file_path {
        let p = PathBuf::from(fp);
        let content = fs::read_to_string(&p)
            .map_err(|e| format!("failed to read config file {}: {e}", p.display()))?;
        let stem = p
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("wireguard-vpn")
            .to_string();
        (content, stem)
    } else if let Some(ref raw) = req.raw_config {
        (raw.clone(), "wireguard-vpn".to_string())
    } else {
        return Err("Provide either a .conf file or raw WireGuard configuration text.".to_string());
    };

    let parsed = parse_wg_config(&raw_text)?;
    let display_name = req
        .name
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(&default_name)
        .to_string();

    let provider = req
        .provider
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string())
        .unwrap_or_else(|| detect_provider_guess(&display_name, &parsed.endpoint));

    let region_label = req
        .region_label
        .as_deref()
        .map(str::trim)
        .unwrap_or("")
        .to_string();
    let note = req.note.as_deref().map(str::trim).unwrap_or("").to_string();

    let vpn_dir = vpn_config_dir(&state)?;

    let row = with_vpn_db(&state, |conn| {
        let tunnel_name = unique_tunnel_name(conn, &display_name);
        let conf_abs = vpn_dir.join(format!("{tunnel_name}.conf"));
        fs::write(&conf_abs, raw_text.replace("\r\n", "\n"))
            .map_err(|e| format!("failed to save WireGuard config: {e}"))?;

        let stored_path = to_stored_relative_path(&conf_abs);
        let id = new_id();
        let now = now_unix();

        conn.execute(
            "INSERT INTO vpn_profiles (
                id, name, tunnel_name, provider, region_label, endpoint, address, dns,
                allowed_ips, public_key, has_preshared_key, config_path, note,
                service_installed, acl_granted, last_connected_at, created_at, updated_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, 0, 0, 0, ?14, ?14)",
            params![
                id,
                display_name,
                tunnel_name,
                provider,
                region_label,
                parsed.endpoint,
                parsed.address,
                parsed.dns,
                parsed.allowed_ips,
                parsed.public_key,
                if parsed.has_preshared_key { 1 } else { 0 },
                stored_path,
                note,
                now,
            ],
        )
        .map_err(|e| format!("failed to insert VPN profile: {e}"))?;

        fetch_profile_row(conn, &id)
    })?;

    Ok(enrich_profile(row))
}

#[tauri::command]
pub fn vpn_read_config(
    state: State<'_, AppState>,
    id: String,
) -> Result<VpnRawConfigDto, String> {
    let row = with_vpn_db(&state, |conn| fetch_profile_row(conn, &id))?;
    let abs = resolve_stored_path(&row.config_path);
    let raw_config = fs::read_to_string(&abs)
        .map_err(|e| format!("failed to read WireGuard config {}: {e}", abs.display()))?;
    Ok(VpnRawConfigDto {
        id: row.id,
        tunnel_name: row.tunnel_name,
        raw_config,
    })
}

#[tauri::command]
pub fn vpn_update_profile(
    state: State<'_, AppState>,
    req: VpnUpdateProfileReq,
) -> Result<VpnProfileDto, String> {
    let row = with_vpn_db(&state, |conn| {
        let existing = fetch_profile_row(conn, &req.id)?;

        let name = req
            .name
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or(&existing.name)
            .to_string();
        let provider = req
            .provider
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or(&existing.provider)
            .to_string();
        let region_label = req
            .region_label
            .as_deref()
            .map(str::trim)
            .unwrap_or(&existing.region_label)
            .to_string();
        let note = req
            .note
            .as_deref()
            .map(str::trim)
            .unwrap_or(&existing.note)
            .to_string();

        let mut endpoint = existing.endpoint.clone();
        let mut address = existing.address.clone();
        let mut dns = existing.dns.clone();
        let mut allowed_ips = existing.allowed_ips.clone();
        let mut public_key = existing.public_key.clone();
        let mut has_preshared_key = existing.has_preshared_key;

        if let Some(ref raw) = req.raw_config {
            let parsed = parse_wg_config(raw)?;
            let abs = resolve_stored_path(&existing.config_path);
            if let Some(parent) = abs.parent() {
                let _ = fs::create_dir_all(parent);
            }
            fs::write(&abs, raw.replace("\r\n", "\n"))
                .map_err(|e| format!("failed to update WireGuard config file: {e}"))?;
            endpoint = parsed.endpoint;
            address = parsed.address;
            dns = parsed.dns;
            allowed_ips = parsed.allowed_ips;
            public_key = parsed.public_key;
            has_preshared_key = parsed.has_preshared_key;
        }

        let now = now_unix();
        conn.execute(
            "UPDATE vpn_profiles
             SET name = ?1, provider = ?2, region_label = ?3, note = ?4,
                 endpoint = ?5, address = ?6, dns = ?7, allowed_ips = ?8,
                 public_key = ?9, has_preshared_key = ?10, updated_at = ?11
             WHERE id = ?12",
            params![
                name,
                provider,
                region_label,
                note,
                endpoint,
                address,
                dns,
                allowed_ips,
                public_key,
                if has_preshared_key { 1 } else { 0 },
                now,
                req.id,
            ],
        )
        .map_err(|e| format!("failed to update VPN profile: {e}"))?;

        fetch_profile_row(conn, &req.id)
    })?;

    Ok(enrich_profile(row))
}

#[tauri::command]
pub fn vpn_delete_profile(
    state: State<'_, AppState>,
    id: String,
    uninstall_service: Option<bool>,
) -> Result<(), String> {
    let row = with_vpn_db(&state, |conn| fetch_profile_row(conn, &id))?;
    let (wg_found, wg_path) = {
        let conn = state.db.lock().map_err(|_| "DB lock poisoned".to_string())?;
        let (wg_found, wg_path, _, _) = resolve_wireguard_binaries(&conn);
        (wg_found, wg_path)
    };

    let should_uninstall = uninstall_service.unwrap_or(true);
    if should_uninstall && query_tunnel_service_state(&row.tunnel_name) != ServiceState::NotInstalled
    {
        #[cfg(target_os = "windows")]
        if wg_found {
            let _ = elevated_uninstall_service(&wg_path, &row.tunnel_name);
        }
        #[cfg(not(target_os = "windows"))]
        let _ = (wg_found, wg_path);
    }

    let abs = resolve_stored_path(&row.config_path);
    let _ = fs::remove_file(&abs);

    with_vpn_db(&state, |conn| {
        conn.execute("DELETE FROM vpn_profiles WHERE id = ?1", params![id])
            .map_err(|e| format!("failed to delete VPN profile: {e}"))?;
        Ok(())
    })?;

    Ok(())
}

#[tauri::command]
pub fn vpn_authorize_profile(
    state: State<'_, AppState>,
    id: String,
) -> Result<VpnProfileDto, String> {
    let row = with_vpn_db(&state, |conn| fetch_profile_row(conn, &id))?;
    let (wg_found, wg_path) = {
        let conn = state.db.lock().map_err(|_| "DB lock poisoned".to_string())?;
        let (wg_found, wg_path, _, _) = resolve_wireguard_binaries(&conn);
        (wg_found, wg_path)
    };

    if !wg_found {
        return Err(
            "WireGuard for Windows is not installed. Install it via `winget install WireGuard.WireGuard` first."
                .to_string(),
        );
    }

    let conf_abs = resolve_stored_path(&row.config_path);
    if !conf_abs.is_file() {
        return Err(format!("Config file missing: {}", conf_abs.display()));
    }

    #[cfg(target_os = "windows")]
    {
        elevated_install_and_authorize(&wg_path, &conf_abs, &row.tunnel_name, false)?;
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (&wg_path, &conf_abs);
        return Err("Windows WireGuard service authorization is only supported on Windows".to_string());
    }

    let updated = with_vpn_db(&state, |conn| {
        conn.execute(
            "UPDATE vpn_profiles SET service_installed = 1, acl_granted = 1, updated_at = ?1 WHERE id = ?2",
            params![now_unix(), id],
        )
        .map_err(|e| format!("failed to update profile authorization state: {e}"))?;
        fetch_profile_row(conn, &id)
    })?;

    Ok(enrich_profile(updated))
}

#[tauri::command]
pub fn vpn_uninstall_service(
    state: State<'_, AppState>,
    id: String,
) -> Result<VpnProfileDto, String> {
    let row = with_vpn_db(&state, |conn| fetch_profile_row(conn, &id))?;
    let (wg_found, wg_path) = {
        let conn = state.db.lock().map_err(|_| "DB lock poisoned".to_string())?;
        let (wg_found, wg_path, _, _) = resolve_wireguard_binaries(&conn);
        (wg_found, wg_path)
    };

    if !wg_found {
        return Err("WireGuard for Windows is not installed.".to_string());
    }

    #[cfg(target_os = "windows")]
    {
        elevated_uninstall_service(&wg_path, &row.tunnel_name)?;
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = &wg_path;
    }

    let updated = with_vpn_db(&state, |conn| {
        conn.execute(
            "UPDATE vpn_profiles SET service_installed = 0, acl_granted = 0, updated_at = ?1 WHERE id = ?2",
            params![now_unix(), id],
        )
        .map_err(|e| format!("failed to update profile state: {e}"))?;
        fetch_profile_row(conn, &id)
    })?;

    Ok(enrich_profile(updated))
}

#[tauri::command]
pub fn vpn_connect(
    state: State<'_, AppState>,
    id: String,
) -> Result<VpnRuntimeStatusDto, String> {
    let (target, all_rows) = with_vpn_db(&state, |conn| {
        let target = fetch_profile_row(conn, &id)?;
        let all_rows = fetch_all_profile_rows(conn)?;
        Ok((target, all_rows))
    })?;
    let (wg_found, wg_path) = {
        let conn = state.db.lock().map_err(|_| "DB lock poisoned".to_string())?;
        let (wg_found, wg_path, _, _) = resolve_wireguard_binaries(&conn);
        (wg_found, wg_path)
    };

    if !wg_found {
        return Err(
            "WireGuard for Windows is not installed. Install it via `winget install WireGuard.WireGuard` or set its path in Settings → External Tools."
                .to_string(),
        );
    }

    let conf_abs = resolve_stored_path(&target.config_path);
    if !conf_abs.is_file() {
        return Err(format!("Config file missing: {}", conf_abs.display()));
    }

    // Stop any other running Atelier-managed WireGuard tunnel so routes don't conflict
    for other in &all_rows {
        if other.id == target.id {
            continue;
        }
        let st = query_tunnel_service_state(&other.tunnel_name);
        if st == ServiceState::Running || st == ServiceState::Starting {
            match run_sc_non_elevated("stop", &other.tunnel_name) {
                ScActionOutcome::Ok => {}
                ScActionOutcome::AccessDenied => {
                    #[cfg(target_os = "windows")]
                    let _ = elevated_stop_service(&other.tunnel_name);
                }
                ScActionOutcome::Failed(_) => {}
            }
        }
    }

    let current_state = query_tunnel_service_state(&target.tunnel_name);
    let mut granted_now = false;

    if current_state == ServiceState::NotInstalled {
        #[cfg(target_os = "windows")]
        {
            elevated_install_and_authorize(&wg_path, &conf_abs, &target.tunnel_name, true)?;
            granted_now = true;
        }
        #[cfg(not(target_os = "windows"))]
        {
            return Err("WireGuard service control is only supported on Windows".to_string());
        }
    } else if current_state != ServiceState::Running {
        match run_sc_non_elevated("start", &target.tunnel_name) {
            ScActionOutcome::Ok => {}
            ScActionOutcome::AccessDenied => {
                // One-time elevated ACL grant + start so future toggles need zero UAC
                #[cfg(target_os = "windows")]
                {
                    elevated_install_and_authorize(
                        &wg_path,
                        &conf_abs,
                        &target.tunnel_name,
                        true,
                    )?;
                    granted_now = true;
                }
            }
            ScActionOutcome::Failed(msg) => {
                return Err(format!("Failed to start WireGuard tunnel: {msg}"));
            }
        }
    }

    // Wait briefly for Windows service to transition to RUNNING
    for _ in 0..16 {
        if query_tunnel_service_state(&target.tunnel_name) == ServiceState::Running {
            break;
        }
        std::thread::sleep(Duration::from_millis(250));
    }

    let now = now_unix();
    let _ = with_vpn_db(&state, |conn| {
        if granted_now {
            let _ = conn.execute(
                "UPDATE vpn_profiles SET service_installed = 1, acl_granted = 1, last_connected_at = ?1, updated_at = ?1 WHERE id = ?2",
                params![now, target.id],
            );
        } else {
            let _ = conn.execute(
                "UPDATE vpn_profiles SET service_installed = 1, last_connected_at = ?1 WHERE id = ?2",
                params![now, target.id],
            );
        }
        Ok(())
    });

    if let Ok(mut rt) = state.vpn.lock() {
        rt.active_tunnel = Some(target.tunnel_name.clone());
        rt.connected_since = Some(now);
        rt.last_sample_at = None;
        rt.last_rx_bytes = 0;
        rt.last_tx_bytes = 0;
    }

    build_runtime_status(&state)
}

#[tauri::command]
pub fn vpn_disconnect(
    state: State<'_, AppState>,
    id: Option<String>,
) -> Result<VpnRuntimeStatusDto, String> {
    let targets: Vec<RawProfileRow> = if let Some(ref specific_id) = id {
        vec![with_vpn_db(&state, |conn| fetch_profile_row(conn, specific_id))?]
    } else {
        with_vpn_db_if_exists(&state, fetch_all_profile_rows)?.unwrap_or_default()
    };

    for row in &targets {
        let st = query_tunnel_service_state(&row.tunnel_name);
        if st == ServiceState::Running || st == ServiceState::Starting {
            match run_sc_non_elevated("stop", &row.tunnel_name) {
                ScActionOutcome::Ok => {}
                ScActionOutcome::AccessDenied => {
                    #[cfg(target_os = "windows")]
                    elevated_stop_service(&row.tunnel_name)?;
                }
                ScActionOutcome::Failed(msg) => {
                    return Err(format!("Failed to stop WireGuard tunnel: {msg}"));
                }
            }

            for _ in 0..16 {
                if query_tunnel_service_state(&row.tunnel_name) == ServiceState::Stopped {
                    break;
                }
                std::thread::sleep(Duration::from_millis(200));
            }
        }
    }

    if let Ok(mut rt) = state.vpn.lock() {
        rt.active_tunnel = None;
        rt.connected_since = None;
        rt.last_sample_at = None;
        rt.last_rx_bytes = 0;
        rt.last_tx_bytes = 0;
    }

    build_runtime_status(&state)
}

#[tauri::command]
pub async fn vpn_check_ip() -> Result<VpnIpInfoDto, String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(6))
        .user_agent("Atelier-VPN/0.1")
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
                error: Some("Host did not respond to ICMP ping (many VPN servers block ICMP)".to_string()),
            }
        }
    })
    .await
    .map_err(|e| format!("ping task failed: {e}"))
}

#[tauri::command]
pub fn vpn_generate_keypair(state: State<'_, AppState>) -> Result<VpnKeypairDto, String> {
    let (wg_found, wg_path) = {
        let conn = state.db.lock().map_err(|_| "DB lock poisoned".to_string())?;
        let (_, _, wg_found, wg_path) = resolve_wireguard_binaries(&conn);
        (wg_found, wg_path)
    };

    if !wg_found {
        return Err("wg.exe not found. Install WireGuard for Windows to generate Curve25519 keypairs.".to_string());
    }

    let run_wg = |arg: &str, stdin_data: Option<&str>| -> Result<String, String> {
        let mut cmd = Command::new(&wg_path);
        cmd.arg(arg)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        if stdin_data.is_some() {
            cmd.stdin(Stdio::piped());
        }
        #[cfg(target_os = "windows")]
        cmd.creation_flags(CREATE_NO_WINDOW);

        let mut child = cmd
            .spawn()
            .map_err(|e| format!("failed to run wg.exe {arg}: {e}"))?;
        if let Some(input) = stdin_data {
            if let Some(mut stdin) = child.stdin.take() {
                let _ = stdin.write_all(input.as_bytes());
            }
        }
        let out = child
            .wait_with_output()
            .map_err(|e| format!("wg.exe {arg} failed: {e}"))?;
        if !out.status.success() {
            return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
        }
        Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
    };

    let private_key = run_wg("genkey", None)?;
    let public_key = run_wg("pubkey", Some(&format!("{private_key}\n")))?;
    let preshared_key = run_wg("genpsk", None)?;

    Ok(VpnKeypairDto {
        private_key,
        public_key,
        preshared_key,
    })
}

#[tauri::command]
pub fn vpn_export_config(
    state: State<'_, AppState>,
    id: String,
    dest_path: String,
) -> Result<(), String> {
    let row = with_vpn_db(&state, |conn| fetch_profile_row(conn, &id))?;
    let src = resolve_stored_path(&row.config_path);
    fs::copy(&src, &dest_path)
        .map_err(|e| format!("failed to export WireGuard config: {e}"))?;
    Ok(())
}
