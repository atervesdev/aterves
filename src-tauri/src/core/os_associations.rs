use std::path::Path;
use std::sync::{Mutex, OnceLock};

use serde::Serialize;
use tauri::{AppHandle, Emitter};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExternalOpenPayload {
    pub kind: String, // "uri" | "file"
    pub scheme: Option<String>,
    pub ext: Option<String>,
    pub value: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OsAssociationStatus {
    pub magnet_registered: bool,
    pub torrent_registered: bool,
    pub supported: bool,
}

fn pending_queue() -> &'static Mutex<Vec<ExternalOpenPayload>> {
    static QUEUE: OnceLock<Mutex<Vec<ExternalOpenPayload>>> = OnceLock::new();
    QUEUE.get_or_init(|| Mutex::new(Vec::new()))
}

pub fn parse_external_open_arg(raw: &str) -> Option<ExternalOpenPayload> {
    let trimmed = raw.trim().trim_matches('"');
    if trimmed.is_empty() {
        return None;
    }
    let lower = trimmed.to_ascii_lowercase();
    if lower.starts_with("magnet:") {
        return Some(ExternalOpenPayload {
            kind: "uri".to_string(),
            scheme: Some("magnet".to_string()),
            ext: None,
            value: trimmed.to_string(),
        });
    }
    if lower.ends_with(".torrent") && Path::new(trimmed).is_file() {
        return Some(ExternalOpenPayload {
            kind: "file".to_string(),
            scheme: None,
            ext: Some(".torrent".to_string()),
            value: trimmed.to_string(),
        });
    }
    None
}

pub fn queue_startup_external_opens() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let Ok(mut q) = pending_queue().lock() else {
        return;
    };
    for arg in args {
        if let Some(payload) = parse_external_open_arg(&arg) {
            q.push(payload);
        }
    }
}

#[allow(dead_code)]
pub fn emit_or_queue_external_open(app: &AppHandle, payload: ExternalOpenPayload) {
    let _ = app.emit("aterves://external-open", payload.clone());
    if let Ok(mut q) = pending_queue().lock() {
        // Keep queued only if frontend hasn't drained yet; frontend deduplicates by value.
        if !q.is_empty() {
            q.push(payload);
        }
    }
}

#[tauri::command]
pub fn consume_pending_external_opens() -> Vec<ExternalOpenPayload> {
    let Ok(mut q) = pending_queue().lock() else {
        return Vec::new();
    };
    q.drain(..).collect()
}

#[cfg(target_os = "windows")]
mod win_impl {
    use std::env;
    use winreg::enums::{HKEY_CURRENT_USER, KEY_READ};
    use winreg::RegKey;

    fn current_exe_command() -> Result<String, String> {
        let exe = env::current_exe().map_err(|e| format!("Failed to resolve exe path: {e}"))?;
        Ok(format!("\"{}\" \"%1\"", exe.display()))
    }

    pub fn is_magnet_registered() -> bool {
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let Ok(key) = hkcu.open_subkey_with_flags(r"Software\Classes\magnet\shell\open\command", KEY_READ) else {
            return false;
        };
        let Ok(cmd): Result<String, _> = key.get_value("") else {
            return false;
        };
        cmd.to_ascii_lowercase().contains("aterves")
    }

    pub fn is_torrent_registered() -> bool {
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let Ok(ext) = hkcu.open_subkey_with_flags(r"Software\Classes\.torrent", KEY_READ) else {
            return false;
        };
        let Ok(prog_id): Result<String, _> = ext.get_value("") else {
            return false;
        };
        prog_id == "Aterves.TorrentFile"
    }

    pub fn register_magnet() -> Result<(), String> {
        let cmd = current_exe_command()?;
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let (key, _) = hkcu
            .create_subkey(r"Software\Classes\magnet")
            .map_err(|e| format!("Registry error: {e}"))?;
        key.set_value("", &"URL:Magnet Protocol")
            .map_err(|e| format!("Registry error: {e}"))?;
        key.set_value("URL Protocol", &"")
            .map_err(|e| format!("Registry error: {e}"))?;
        let (cmd_key, _) = hkcu
            .create_subkey(r"Software\Classes\magnet\shell\open\command")
            .map_err(|e| format!("Registry error: {e}"))?;
        cmd_key
            .set_value("", &cmd)
            .map_err(|e| format!("Registry error: {e}"))?;
        Ok(())
    }

    pub fn unregister_magnet() -> Result<(), String> {
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let _ = hkcu.delete_subkey_all(r"Software\Classes\magnet");
        Ok(())
    }

    pub fn register_torrent() -> Result<(), String> {
        let cmd = current_exe_command()?;
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let (ext, _) = hkcu
            .create_subkey(r"Software\Classes\.torrent")
            .map_err(|e| format!("Registry error: {e}"))?;
        ext.set_value("", &"Aterves.TorrentFile")
            .map_err(|e| format!("Registry error: {e}"))?;
        let (prog, _) = hkcu
            .create_subkey(r"Software\Classes\Aterves.TorrentFile")
            .map_err(|e| format!("Registry error: {e}"))?;
        prog.set_value("", &"Torrent File")
            .map_err(|e| format!("Registry error: {e}"))?;
        let (cmd_key, _) = hkcu
            .create_subkey(r"Software\Classes\Aterves.TorrentFile\shell\open\command")
            .map_err(|e| format!("Registry error: {e}"))?;
        cmd_key
            .set_value("", &cmd)
            .map_err(|e| format!("Registry error: {e}"))?;
        Ok(())
    }

    pub fn unregister_torrent() -> Result<(), String> {
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let _ = hkcu.delete_subkey_all(r"Software\Classes\Aterves.TorrentFile");
        if is_torrent_registered() {
            let _ = hkcu.delete_subkey_all(r"Software\Classes\.torrent");
        }
        Ok(())
    }
}

#[tauri::command]
pub fn get_os_association_status() -> OsAssociationStatus {
    #[cfg(target_os = "windows")]
    {
        OsAssociationStatus {
            magnet_registered: win_impl::is_magnet_registered(),
            torrent_registered: win_impl::is_torrent_registered(),
            supported: true,
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        OsAssociationStatus {
            magnet_registered: false,
            torrent_registered: false,
            supported: false,
        }
    }
}

#[tauri::command]
pub fn set_magnet_association(enabled: bool) -> Result<OsAssociationStatus, String> {
    #[cfg(target_os = "windows")]
    {
        if enabled {
            win_impl::register_magnet()?;
        } else {
            win_impl::unregister_magnet()?;
        }
        Ok(get_os_association_status())
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = enabled;
        Err("OS protocol registration is currently supported on Windows only".to_string())
    }
}

#[tauri::command]
pub fn set_torrent_association(enabled: bool) -> Result<OsAssociationStatus, String> {
    #[cfg(target_os = "windows")]
    {
        if enabled {
            win_impl::register_torrent()?;
        } else {
            win_impl::unregister_torrent()?;
        }
        Ok(get_os_association_status())
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = enabled;
        Err("OS file association is currently supported on Windows only".to_string())
    }
}
