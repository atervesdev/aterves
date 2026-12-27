#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;
use std::path::Path;
#[cfg(target_os = "windows")]
use std::process::Command;

use rusqlite::{params, Connection, OptionalExtension};

use crate::core::db::{normalize_win_path, AppState};

#[cfg(target_os = "windows")]
use super::win_service::CREATE_NO_WINDOW;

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
    #[cfg(not(target_os = "windows"))]
    let _ = exe_name;
    None
}

pub(super) fn resolve_wireguard_binaries(conn: &Connection) -> (bool, String, bool, String) {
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

pub(super) fn resolve_wireguard_gui(state: &AppState) -> Result<(bool, String), String> {
    let conn = state.db.lock().map_err(|_| "DB lock poisoned".to_string())?;
    let (wg_found, wg_path, _, _) = resolve_wireguard_binaries(&conn);
    Ok((wg_found, wg_path))
}

pub(super) fn resolve_wireguard_cli(state: &AppState) -> Result<(bool, String), String> {
    let conn = state.db.lock().map_err(|_| "DB lock poisoned".to_string())?;
    let (_, _, wg_found, wg_path) = resolve_wireguard_binaries(&conn);
    Ok((wg_found, wg_path))
}
