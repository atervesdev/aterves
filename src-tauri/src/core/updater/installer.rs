use std::cmp::Ordering;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

use tauri::{AppHandle, Manager};

use crate::core::db::AppState;

use super::types::{current_app_version, is_dev_build, StagedUpdateRecord, UpdatePhase};
use super::verify::{
    compare_semver, configured_public_key, verify_file_sha256_and_size, verify_manifest_signature,
};
use super::{LAST_RESULT_FILE, STAGED_RECORD_FILE};

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;
#[cfg(windows)]
const DETACHED_PROCESS: u32 = 0x0000_0008;

fn resolve_target_install_dir() -> Result<PathBuf, String> {
    let exe = std::env::current_exe()
        .map_err(|e| format!("Could not resolve running executable path: {e}"))?;
    exe.parent()
        .map(|p| p.to_path_buf())
        .ok_or_else(|| "Could not determine Aterves install directory".to_string())
}

pub(super) fn spawn_headless_installer(
    staged: &StagedUpdateRecord,
    updates_dir: &Path,
    relaunch: bool,
) -> Result<(), String> {
    let pubkey = configured_public_key()
        .ok_or_else(|| "Update signing key is not configured in this build".to_string())?;
    verify_manifest_signature(&staged.manifest, &pubkey)?;

    let current = current_app_version();
    if compare_semver(&staged.manifest.version, &current) != Ordering::Greater {
        return Err(format!(
            "Refusing non-upgrade version {} over current {}",
            staged.manifest.version, current
        ));
    }

    let staged_exe = PathBuf::from(&staged.staged_path);
    verify_file_sha256_and_size(
        &staged_exe,
        &staged.manifest.installer.sha256,
        staged.manifest.installer.size,
    )?;

    let install_dir = resolve_target_install_dir()?;
    let result_file = updates_dir.join(LAST_RESULT_FILE);
    let pid = std::process::id().to_string();

    let mut cmd = Command::new(&staged_exe);
    cmd.arg("--update")
        .arg("--quiet")
        .arg("--wait-pid")
        .arg(&pid)
        .arg("--install-dir")
        .arg(&install_dir)
        .arg("--previous-version")
        .arg(&current)
        .arg("--cleanup-self")
        .arg("--result-file")
        .arg(&result_file);

    if relaunch {
        cmd.arg("--relaunch");
    }

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(CREATE_NO_WINDOW | DETACHED_PROCESS);
    }

    cmd.spawn()
        .map_err(|e| format!("Failed to launch headless updater: {e}"))?;

    Ok(())
}

/// Called from `tauri::RunEvent::Exit` to silently apply a ready update on quit when enabled.
pub fn maybe_spawn_on_quit(app: &AppHandle) {
    if is_dev_build() {
        return;
    }
    let Some(state) = app.try_state::<AppState>() else {
        return;
    };

    let (staged, updates_dir) = {
        let Ok(mut guard) = state.updater.lock() else {
            return;
        };
        if !guard.apply_on_quit || guard.handoff_spawned || guard.phase != UpdatePhase::Ready {
            return;
        }
        let Some(staged) = guard.staged.clone() else {
            return;
        };
        guard.handoff_spawned = true;
        (staged, guard.updates_dir.clone())
    };

    let _ = fs::remove_file(updates_dir.join(STAGED_RECORD_FILE));
    let _ = spawn_headless_installer(&staged, &updates_dir, false);
}
