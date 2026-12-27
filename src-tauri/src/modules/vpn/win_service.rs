#[cfg(target_os = "windows")]
use std::fs;
#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;
#[cfg(target_os = "windows")]
use std::path::Path;
#[cfg(target_os = "windows")]
use std::process::Command;

#[cfg(target_os = "windows")]
use crate::core::db::{new_id, normalize_win_path};

#[cfg(target_os = "windows")]
pub(super) const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[cfg(target_os = "windows")]
fn service_name_for_tunnel(tunnel_name: &str) -> String {
    format!("WireGuardTunnel${tunnel_name}")
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum ServiceState {
    Running,
    Starting,
    Stopping,
    Stopped,
    NotInstalled,
}

impl ServiceState {
    pub(super) fn as_str(self) -> &'static str {
        match self {
            ServiceState::Running => "running",
            ServiceState::Starting => "starting",
            ServiceState::Stopping => "stopping",
            ServiceState::Stopped => "stopped",
            ServiceState::NotInstalled => "not_installed",
        }
    }
}

pub(super) fn query_tunnel_service_state(tunnel_name: &str) -> ServiceState {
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

pub(super) enum ScActionOutcome {
    Ok,
    AccessDenied,
    Failed(String),
}

pub(super) fn run_sc_non_elevated(action: &str, tunnel_name: &str) -> ScActionOutcome {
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
                if code == 5
                    || combined.contains("FAILED 5:")
                    || combined.to_ascii_lowercase().contains("access is denied")
                {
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
        ScActionOutcome::Failed(
            "WireGuard Windows service control is only supported on Windows".to_string(),
        )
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
    let script_path = temp_dir.join(format!("aterves-vpn-{tag}.ps1"));
    let err_path = temp_dir.join(format!("aterves-vpn-{tag}.err.txt"));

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
    let err_detail = fs::read_to_string(&err_path)
        .ok()
        .map(|s| s.trim().to_string());

    let _ = fs::remove_file(&script_path);
    let _ = fs::remove_file(&err_path);

    let out = result.map_err(|e| format!("failed to launch elevated setup: {e}"))?;
    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
        if let Some(detail) = err_detail.filter(|s| !s.is_empty()) {
            return Err(detail);
        }
        if stderr.to_ascii_lowercase().contains("canceled")
            || stderr.to_ascii_lowercase().contains("cancelled")
        {
            return Err(
                "Administrator authorization was cancelled (UAC prompt dismissed).".to_string(),
            );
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
pub(super) fn elevated_install_and_authorize(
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
pub(super) fn elevated_uninstall_service(
    wireguard_exe: &str,
    tunnel_name: &str,
) -> Result<(), String> {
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
pub(super) fn elevated_stop_service(tunnel_name: &str) -> Result<(), String> {
    let svc = service_name_for_tunnel(tunnel_name);
    let script = format!("sc.exe stop {} | Out-Null", ps_single_quote(&svc));
    run_elevated_powershell(&script)
}

#[cfg(target_os = "windows")]
pub(super) fn read_adapter_bytes(tunnel_name: &str) -> Option<(u64, u64)> {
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
pub(super) fn read_adapter_bytes(_tunnel_name: &str) -> Option<(u64, u64)> {
    None
}
