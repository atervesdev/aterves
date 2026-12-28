use std::fs;
use std::io::Write;
#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::time::Duration;

use rusqlite::params;
use tauri::{AppHandle, Manager, State};

use crate::core::db::{
    new_id, now_unix, resolve_stored_path, to_stored_relative_path, AppState,
};

use super::binaries::{resolve_wireguard_cli, resolve_wireguard_gui};
use super::config_parser::{detect_provider_guess, parse_wg_config, unique_tunnel_name};
use super::db::{
    build_runtime_status, enrich_profile, fetch_all_profile_rows, fetch_profile_row,
    reset_runtime_tunnel, vpn_config_dir, with_vpn_db, with_vpn_db_if_exists, RawProfileRow,
};
use super::dto::{
    VpnImportConfigReq, VpnKeypairDto, VpnProfileDto, VpnRawConfigDto, VpnRuntimeStatusDto,
    VpnUpdateProfileReq,
};
#[cfg(target_os = "windows")]
use super::win_service::{
    elevated_install_and_authorize, elevated_stop_service, elevated_uninstall_service,
    CREATE_NO_WINDOW,
};
use super::win_service::{
    query_tunnel_service_state, run_sc_non_elevated, ScActionOutcome, ServiceState,
};

#[tauri::command]
pub async fn vpn_get_runtime_status(app: AppHandle) -> Result<VpnRuntimeStatusDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        build_runtime_status(&state)
    })
    .await
    .map_err(|e| format!("vpn status task failed: {e}"))?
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

    let region_label = req.region_label.as_deref().map(str::trim).unwrap_or("").to_string();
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
    let (wg_found, wg_path) = resolve_wireguard_gui(&state)?;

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
    })
}

#[tauri::command]
pub fn vpn_authorize_profile(
    state: State<'_, AppState>,
    id: String,
) -> Result<VpnProfileDto, String> {
    let row = with_vpn_db(&state, |conn| fetch_profile_row(conn, &id))?;
    let (wg_found, wg_path) = resolve_wireguard_gui(&state)?;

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
    elevated_install_and_authorize(&wg_path, &conf_abs, &row.tunnel_name, false)?;
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (&wg_path, &conf_abs);
        return Err(
            "Windows WireGuard service authorization is only supported on Windows".to_string(),
        );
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
    let (wg_found, wg_path) = resolve_wireguard_gui(&state)?;

    if !wg_found {
        return Err("WireGuard for Windows is not installed.".to_string());
    }

    #[cfg(target_os = "windows")]
    elevated_uninstall_service(&wg_path, &row.tunnel_name)?;
    #[cfg(not(target_os = "windows"))]
    let _ = &wg_path;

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
        Ok((fetch_profile_row(conn, &id)?, fetch_all_profile_rows(conn)?))
    })?;
    let (wg_found, wg_path) = resolve_wireguard_gui(&state)?;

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

    // Stop any other running Aterves-managed WireGuard tunnel so routes don't conflict
    for other in &all_rows {
        if other.id == target.id {
            continue;
        }
        let st = query_tunnel_service_state(&other.tunnel_name);
        if st == ServiceState::Running || st == ServiceState::Starting {
            match run_sc_non_elevated("stop", &other.tunnel_name) {
                ScActionOutcome::Ok | ScActionOutcome::Failed(_) => {}
                ScActionOutcome::AccessDenied => {
                    #[cfg(target_os = "windows")]
                    let _ = elevated_stop_service(&other.tunnel_name);
                }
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
            let _ = (&wg_path, &conf_abs);
            return Err("WireGuard service control is only supported on Windows".to_string());
        }
    } else if current_state != ServiceState::Running {
        match run_sc_non_elevated("start", &target.tunnel_name) {
            ScActionOutcome::Ok => {}
            ScActionOutcome::AccessDenied => {
                // One-time elevated ACL grant + start so future toggles need zero UAC
                #[cfg(target_os = "windows")]
                {
                    elevated_install_and_authorize(&wg_path, &conf_abs, &target.tunnel_name, true)?;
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

    reset_runtime_tunnel(&state, Some((target.tunnel_name, now)));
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

    reset_runtime_tunnel(&state, None);
    build_runtime_status(&state)
}

#[tauri::command]
pub fn vpn_generate_keypair(state: State<'_, AppState>) -> Result<VpnKeypairDto, String> {
    let (wg_found, wg_path) = resolve_wireguard_cli(&state)?;

    if !wg_found {
        return Err(
            "wg.exe not found. Install WireGuard for Windows to generate Curve25519 keypairs."
                .to_string(),
        );
    }

    let run_wg = |arg: &str, stdin_data: Option<&str>| -> Result<String, String> {
        let mut cmd = Command::new(&wg_path);
        cmd.arg(arg).stdout(Stdio::piped()).stderr(Stdio::piped());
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
    fs::copy(&src, &dest_path).map_err(|e| format!("failed to export WireGuard config: {e}"))?;
    Ok(())
}
