//! Safe app-config cleanup and delayed self-deletion helpers.

use std::fs;
use std::path::{Path, PathBuf};
#[cfg(windows)]
use std::process::Command;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

use super::normalize_compare_path;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// Resolve Tauri's `app_local_data_dir` (`%LOCALAPPDATA%\<identifier>`).
///
/// This directory holds `bootstrap.json` and local app config/cache — NOT the user's
/// configured Aterves root folders (`Workspaces/`, `Library/`, `.aterves/`).
pub fn app_local_data_dir(identifier: &str) -> Option<PathBuf> {
    let local_app_data = std::env::var("LOCALAPPDATA").ok()?;
    if local_app_data.trim().is_empty() {
        return None;
    }
    Some(PathBuf::from(local_app_data).join(identifier))
}

/// Safely remove the local app config/cache directory (`%LOCALAPPDATA%\<identifier>`),
/// verifying that no configured Aterves root folder lives inside it.
pub fn remove_app_config_data(identifier: &str) -> Result<(), String> {
    let Some(data_dir) = app_local_data_dir(identifier) else {
        return Ok(());
    };
    if !data_dir.exists() {
        return Ok(());
    }

    // Safety guard: inspect bootstrap.json to ensure no configured Aterves root lives
    // inside `data_dir` before removing it. User files in any Aterves root must NEVER be deleted.
    let data_norm = normalize_compare_path(&data_dir);
    let bootstrap_path = data_dir.join("bootstrap.json");
    if let Ok(raw) = fs::read_to_string(&bootstrap_path) {
        if let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) {
            let mut candidate_roots: Vec<&str> = Vec::new();
            if let Some(r) = val.get("rootDir").and_then(|v| v.as_str()) {
                candidate_roots.push(r);
            }
            if let Some(arr) = val.get("roots").and_then(|v| v.as_array()) {
                for item in arr {
                    if let Some(s) = item.as_str() {
                        candidate_roots.push(s);
                    }
                }
            }
            for root_str in candidate_roots {
                let root_norm = normalize_compare_path(Path::new(root_str));
                if !root_norm.is_empty()
                    && (root_norm == data_norm || root_norm.starts_with(&format!("{data_norm}\\")))
                {
                    // Remove only bootstrap.json and keep the directory intact so the Aterves root is untouched.
                    let _ = fs::remove_file(&bootstrap_path);
                    return Ok(());
                }
            }
        }
    }

    // Extra safety: never remove if Workspaces/ or Library/ somehow exist inside data_dir.
    if data_dir.join("Workspaces").exists() || data_dir.join("Library").exists() {
        let _ = fs::remove_file(&bootstrap_path);
        return Ok(());
    }

    fs::remove_dir_all(&data_dir).map_err(|e| {
        format!(
            "Failed to remove app configuration directory {}: {e}",
            data_dir.display()
        )
    })
}

/// Schedule deletion of `uninstall.exe` after this process exits, and remove `install_dir`
/// **only if it is completely empty** (`rd` without `/S` — never removes user files or folders).
#[cfg(windows)]
pub fn schedule_self_delete(uninstaller_exe: &Path, install_dir: &Path) -> Result<(), String> {
    let exe_str = uninstaller_exe.to_string_lossy().replace('"', "");
    let dir_str = install_dir.to_string_lossy().replace('"', "");

    // Wait briefly so this process exits and releases its file lock, delete only uninstall.exe,
    // and invoke `rd` WITHOUT `/S` so `install_dir` is only removed if 100% empty.
    let script = format!(
        "ping -n 3 127.0.0.1 >nul & del /F /Q \"{exe_str}\" >nul 2>&1 & rd \"{dir_str}\" >nul 2>&1"
    );

    let mut cmd = Command::new("cmd.exe");
    cmd.creation_flags(CREATE_NO_WINDOW)
        .raw_arg(format!("/C \"{script}\""));

    cmd.spawn()
        .map_err(|e| format!("Failed to schedule uninstaller cleanup: {e}"))?;
    Ok(())
}

#[cfg(not(windows))]
pub fn schedule_self_delete(_uninstaller_exe: &Path, _install_dir: &Path) -> Result<(), String> {
    Ok(())
}

/// Schedule deletion of a single temporary setup executable after this process exits,
/// without touching its parent directory.
#[cfg(windows)]
pub fn schedule_temp_file_delete(exe_path: &Path) -> Result<(), String> {
    let exe_str = exe_path.to_string_lossy().replace('"', "");
    let script = format!("ping -n 3 127.0.0.1 >nul & del /F /Q \"{exe_str}\" >nul 2>&1");

    let mut cmd = Command::new("cmd.exe");
    cmd.creation_flags(CREATE_NO_WINDOW)
        .raw_arg(format!("/C \"{script}\""));

    cmd.spawn()
        .map_err(|e| format!("Failed to schedule temp installer cleanup: {e}"))?;
    Ok(())
}

#[cfg(not(windows))]
pub fn schedule_temp_file_delete(_exe_path: &Path) -> Result<(), String> {
    Ok(())
}
