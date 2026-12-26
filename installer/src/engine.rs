use std::cmp::Ordering;
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use crate::windows_integration::{
    close_running_app, create_shortcut, desktop_shortcut_path, ensure_webview2_installed,
    is_webview2_installed, normalize_compare_path, remove_app_config_data, remove_shortcut,
    remove_uninstall_registry, schedule_self_delete, schedule_temp_file_delete,
    start_menu_shortcut_path, wait_for_pid_exit, write_uninstall_registry,
};

pub const PRODUCT_NAME: &str = env!("ATERVES_PRODUCT_NAME");
pub const APP_VERSION: &str = env!("ATERVES_VERSION");
pub const APP_IDENTIFIER: &str = env!("ATERVES_IDENTIFIER");
pub const APP_PUBLISHER: &str = env!("ATERVES_PUBLISHER");
pub const MAIN_BINARY_NAME: &str = "aterves.exe";
pub const UNINSTALLER_BINARY_NAME: &str = "uninstall.exe";
pub const LICENSE_TEXT: &str = include_str!(env!("ATERVES_LICENSE_PATH"));

const PAYLOAD_BYTES: &[u8] = include_bytes!(env!("ATERVES_PAYLOAD_PATH"));

fn estimated_kb() -> u64 {
    env!("ATERVES_ESTIMATED_KB").parse().unwrap_or(24_000)
}

#[derive(Debug, Clone)]
pub struct ExistingInstall {
    pub version: String,
    pub install_dir: Option<PathBuf>,
}

#[derive(Debug, Clone)]
pub struct InstallOptions {
    pub install_dir: PathBuf,
    pub create_desktop_shortcut: bool,
    pub is_update: bool,
    pub dry_run: bool,
}

#[derive(Debug, Clone)]
pub struct UninstallOptions {
    pub install_dir: PathBuf,
    pub remove_app_config: bool,
    pub dry_run: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct HeadlessUpdateOptions {
    pub install_dir: PathBuf,
    pub wait_pid: Option<u32>,
    pub relaunch: bool,
    pub cleanup_self: bool,
    pub result_file: Option<PathBuf>,
    pub previous_version: Option<String>,
    pub dry_run: bool,
}

#[derive(Debug, Clone)]
pub struct UninstallOutcome {
    /// If the running process IS the installed `uninstall.exe`, holds `(uninstaller_exe, install_dir)`
    /// so `main()` can schedule delayed self-cleanup right before the process exits.
    pub pending_self_delete: Option<(PathBuf, PathBuf)>,
}

#[derive(Debug, Clone)]
pub struct ProgressEvent {
    pub progress: f32,
    pub status: String,
}

/// Default per-user install location (`%LOCALAPPDATA%\Aterves`).
pub fn default_install_dir() -> PathBuf {
    if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
        if !local_app_data.trim().is_empty() {
            return PathBuf::from(local_app_data).join(PRODUCT_NAME);
        }
    }
    PathBuf::from("C:\\").join(PRODUCT_NAME)
}

/// Determine whether the setup binary was launched in uninstall mode.
pub fn is_uninstall_invocation(args: &[String], current_exe: Option<&Path>) -> bool {
    if args
        .iter()
        .any(|a| a.eq_ignore_ascii_case("--uninstall") || a.eq_ignore_ascii_case("/uninstall"))
    {
        return true;
    }
    if let Some(exe) = current_exe {
        if let Some(stem) = exe.file_stem().and_then(|s| s.to_str()) {
            if stem.to_ascii_lowercase().starts_with("uninstall") {
                return true;
            }
        }
    }
    false
}

/// Determine whether the setup binary was launched in headless quiet mode.
pub fn is_quiet_invocation(args: &[String]) -> bool {
    args.iter()
        .any(|a| a.eq_ignore_ascii_case("--quiet") || a.eq_ignore_ascii_case("/S"))
}

/// Determine whether the setup binary was launched explicitly in update mode.
pub fn is_update_invocation(args: &[String]) -> bool {
    args.iter()
        .any(|a| a.eq_ignore_ascii_case("--update") || a.eq_ignore_ascii_case("/update"))
}

fn parse_arg_value(args: &[String], flag: &str) -> Option<String> {
    let prefix = format!("{flag}=");
    for (idx, arg) in args.iter().enumerate() {
        if arg.eq_ignore_ascii_case(flag) {
            if let Some(next) = args.get(idx + 1) {
                let trimmed = next.trim();
                if !trimmed.is_empty() {
                    return Some(trimmed.to_string());
                }
            }
        } else if arg.len() > prefix.len()
            && arg[..prefix.len()].eq_ignore_ascii_case(&prefix)
        {
            let rest = arg[prefix.len()..].trim();
            if !rest.is_empty() {
                return Some(rest.to_string());
            }
        }
    }
    None
}

/// Parse CLI arguments for a headless `--update --quiet` invocation.
pub fn parse_headless_update_options(
    args: &[String],
    existing: Option<&ExistingInstall>,
    dry_run: bool,
) -> HeadlessUpdateOptions {
    let install_dir = parse_arg_value(args, "--install-dir")
        .map(PathBuf::from)
        .or_else(|| existing.and_then(|e| e.install_dir.clone()))
        .unwrap_or_else(default_install_dir);

    let wait_pid = parse_arg_value(args, "--wait-pid").and_then(|s| s.parse::<u32>().ok());
    let relaunch = args.iter().any(|a| a.eq_ignore_ascii_case("--relaunch"));
    let cleanup_self = args.iter().any(|a| a.eq_ignore_ascii_case("--cleanup-self"));
    let result_file = parse_arg_value(args, "--result-file").map(PathBuf::from);
    let previous_version = parse_arg_value(args, "--previous-version")
        .or_else(|| existing.map(|e| e.version.clone()));

    HeadlessUpdateOptions {
        install_dir,
        wait_pid,
        relaunch,
        cleanup_self,
        result_file,
        previous_version,
        dry_run,
    }
}

/// Resolve the install directory to target when uninstalling.
pub fn resolve_uninstall_dir(
    existing: Option<&ExistingInstall>,
    current_exe: Option<&Path>,
) -> PathBuf {
    if let Some(dir) = existing.and_then(|e| e.install_dir.clone()) {
        return dir;
    }
    if let Some(exe) = current_exe {
        if let Some(stem) = exe.file_stem().and_then(|s| s.to_str()) {
            if stem.to_ascii_lowercase().starts_with("uninstall") {
                if let Some(parent) = exe.parent() {
                    return parent.to_path_buf();
                }
            }
        }
    }
    default_install_dir()
}

/// Detect an existing Aterves installation via Windows Uninstall registry.
#[cfg(windows)]
pub fn detect_existing_install() -> Option<ExistingInstall> {
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let key_path = format!(
        r"Software\Microsoft\Windows\CurrentVersion\Uninstall\{}",
        PRODUCT_NAME
    );
    let key = hkcu.open_subkey(key_path).ok()?;
    let version: String = key.get_value("DisplayVersion").ok()?;
    let raw_loc: Option<String> = key.get_value("InstallLocation").ok();
    let install_dir = raw_loc
        .map(|s| s.trim().trim_matches('"').trim_end_matches('\\').to_string())
        .filter(|s| !s.is_empty())
        .map(PathBuf::from);

    Some(ExistingInstall {
        version,
        install_dir,
    })
}

#[cfg(not(windows))]
pub fn detect_existing_install() -> Option<ExistingInstall> {
    None
}

/// Compare SemVer 2.0 version strings, including pre-release precedence
/// (e.g., `0.1.0-alpha.1 < 0.1.0-alpha.2 < 0.1.0-alpha.10 < 0.1.0-beta.1 < 0.1.0`).
pub fn compare_versions(new_ver: &str, existing_ver: &str) -> Ordering {
    fn parse_semver(raw: &str) -> (Vec<u64>, Option<Vec<&str>>) {
        let trimmed = raw.trim().trim_start_matches(['v', 'V']);
        let without_build = trimmed.split('+').next().unwrap_or("");
        let (core, pre) = match without_build.split_once('-') {
            Some((c, p)) if !p.is_empty() => (c, Some(p.split('.').collect())),
            Some((c, _)) => (c, None),
            None => (without_build, None),
        };
        let nums = core
            .split('.')
            .map(|p| p.parse::<u64>().unwrap_or(0))
            .collect();
        (nums, pre)
    }

    let (a_core, a_pre) = parse_semver(new_ver);
    let (b_core, b_pre) = parse_semver(existing_ver);
    let max_len = a_core.len().max(b_core.len());
    for i in 0..max_len {
        let av = *a_core.get(i).unwrap_or(&0);
        let bv = *b_core.get(i).unwrap_or(&0);
        match av.cmp(&bv) {
            Ordering::Equal => continue,
            ord => return ord,
        }
    }

    match (a_pre, b_pre) {
        (None, None) => Ordering::Equal,
        (None, Some(_)) => Ordering::Greater,
        (Some(_), None) => Ordering::Less,
        (Some(ap), Some(bp)) => {
            for (ai, bi) in ap.iter().zip(bp.iter()) {
                let ord = match (ai.parse::<u64>(), bi.parse::<u64>()) {
                    (Ok(an), Ok(bn)) => an.cmp(&bn),
                    (Ok(_), Err(_)) => Ordering::Less,
                    (Err(_), Ok(_)) => Ordering::Greater,
                    (Err(_), Err(_)) => ai.cmp(bi),
                };
                if ord != Ordering::Equal {
                    return ord;
                }
            }
            ap.len().cmp(&bp.len())
        }
    }
}

/// Atomically write the embedded `aterves.exe` payload into `target_path` with rollback on failure.
fn write_binary_atomic(target_path: &Path, bytes: &[u8]) -> Result<(), String> {
    let tmp_path = target_path.with_extension("exe.tmp");
    let bak_path = target_path.with_extension("exe.old");

    let _ = fs::remove_file(&tmp_path);
    let _ = fs::remove_file(&bak_path);

    {
        let mut f = File::create(&tmp_path)
            .map_err(|e| format!("Could not create {}: {e}", tmp_path.display()))?;
        f.write_all(bytes)
            .map_err(|e| format!("Could not write {}: {e}", tmp_path.display()))?;
        f.sync_all()
            .map_err(|e| format!("Could not flush {}: {e}", tmp_path.display()))?;
    }

    let had_existing = target_path.exists();
    if had_existing {
        let mut last_err = None;
        for attempt in 0..10 {
            match fs::rename(target_path, &bak_path) {
                Ok(()) => {
                    last_err = None;
                    break;
                }
                Err(e) => {
                    last_err = Some(e);
                    if attempt < 9 {
                        thread::sleep(Duration::from_millis(250));
                    }
                }
            }
        }
        if let Some(e) = last_err {
            let _ = fs::remove_file(&tmp_path);
            return Err(format!(
                "Could not replace {} (close Aterves and retry): {e}",
                target_path.display()
            ));
        }
    }

    if let Err(e) = fs::rename(&tmp_path, target_path) {
        let _ = fs::remove_file(&tmp_path);
        if had_existing {
            let _ = fs::rename(&bak_path, target_path);
        }
        return Err(format!("Could not finalize {}: {e}", target_path.display()));
    }

    if had_existing {
        let _ = fs::remove_file(&bak_path);
    }

    Ok(())
}

/// Copy the currently running setup binary into `<install_dir>\uninstall.exe`.
fn install_self_uninstaller(install_dir: &Path) -> Result<(), String> {
    let current_exe = std::env::current_exe()
        .map_err(|e| format!("Could not determine installer executable path: {e}"))?;
    let dest = install_dir.join(UNINSTALLER_BINARY_NAME);

    // Avoid copying over ourselves if launched from the existing uninstall.exe path.
    if normalize_compare_path(&current_exe) == normalize_compare_path(&dest) {
        return Ok(());
    }

    let tmp_dest = dest.with_extension("exe.tmp");
    let _ = fs::remove_file(&tmp_dest);
    fs::copy(&current_exe, &tmp_dest)
        .map_err(|e| format!("Could not install uninstaller at {}: {e}", dest.display()))?;

    if dest.exists() {
        let _ = fs::remove_file(&dest);
    }
    fs::rename(&tmp_dest, &dest).map_err(|e| {
        let _ = fs::remove_file(&tmp_dest);
        format!("Could not finalize uninstaller {}: {e}", dest.display())
    })?;

    Ok(())
}

/// Execute native installation (or dry-run preview) synchronously. Intended for a worker thread.
pub fn run_install<F>(opts: &InstallOptions, mut on_progress: F) -> Result<(), String>
where
    F: FnMut(ProgressEvent),
{
    if opts.dry_run {
        let stages = [
            (0.10, "Checking WebView2 Runtime…"),
            (0.28, "Preparing install directory…"),
            (0.54, "Installing Aterves executable…"),
            (0.76, "Creating shortcuts…"),
            (0.92, "Registering in Windows Apps…"),
            (1.00, "Preview complete"),
        ];
        for (p, label) in stages {
            on_progress(ProgressEvent {
                progress: p,
                status: label.to_string(),
            });
            thread::sleep(Duration::from_millis(320));
        }
        return Ok(());
    }

    // 1. Ensure WebView2 Runtime is available (auto-download & install if missing).
    on_progress(ProgressEvent {
        progress: 0.08,
        status: "Checking WebView2 Runtime…".to_string(),
    });
    if !is_webview2_installed() {
        ensure_webview2_installed(|frac, msg| {
            on_progress(ProgressEvent {
                progress: 0.08 + frac * 0.40,
                status: msg,
            });
        })?;
    }

    // 2. Gracefully close running Aterves instances inside the target install directory.
    on_progress(ProgressEvent {
        progress: 0.50,
        status: if opts.is_update {
            "Closing running Aterves instances…".to_string()
        } else {
            "Preparing installation folder…".to_string()
        },
    });
    close_running_app(&opts.install_dir, MAIN_BINARY_NAME)?;

    // 3. Ensure install directory exists.
    fs::create_dir_all(&opts.install_dir).map_err(|e| {
        format!(
            "Could not create install folder {}: {e}",
            opts.install_dir.display()
        )
    })?;

    // 4. Write aterves.exe atomically.
    on_progress(ProgressEvent {
        progress: 0.62,
        status: if opts.is_update {
            "Updating Aterves binary…".to_string()
        } else {
            "Installing Aterves binary…".to_string()
        },
    });
    let main_exe_path = opts.install_dir.join(MAIN_BINARY_NAME);
    write_binary_atomic(&main_exe_path, PAYLOAD_BYTES)?;

    // 5. Install self-contained uninstaller (`uninstall.exe`).
    on_progress(ProgressEvent {
        progress: 0.78,
        status: "Installing uninstaller…".to_string(),
    });
    install_self_uninstaller(&opts.install_dir)?;

    // 6. Create Start Menu and optional Desktop shortcuts via native COM.
    on_progress(ProgressEvent {
        progress: 0.88,
        status: "Creating shortcuts…".to_string(),
    });
    let description = "Aterves — Architectural Desktop Workspace";
    if let Some(start_link) = start_menu_shortcut_path(PRODUCT_NAME) {
        create_shortcut(&main_exe_path, &start_link, &opts.install_dir, description)?;
    }
    if opts.create_desktop_shortcut {
        if let Some(desktop_link) = desktop_shortcut_path(PRODUCT_NAME) {
            create_shortcut(&main_exe_path, &desktop_link, &opts.install_dir, description)?;
        }
    }

    // 7. Register in Windows Add/Remove Programs (HKCU Uninstall).
    on_progress(ProgressEvent {
        progress: 0.95,
        status: "Registering desktop integration…".to_string(),
    });
    write_uninstall_registry(
        &opts.install_dir,
        PRODUCT_NAME,
        APP_VERSION,
        APP_PUBLISHER,
        MAIN_BINARY_NAME,
        UNINSTALLER_BINARY_NAME,
        estimated_kb(),
    )?;

    on_progress(ProgressEvent {
        progress: 1.0,
        status: if opts.is_update {
            "Update complete".to_string()
        } else {
            "Installation complete".to_string()
        },
    });
    Ok(())
}

/// Execute native uninstallation synchronously.
///
/// Guarantees:
/// - NEVER removes any files or folders inside a user's Aterves root directory.
/// - NEVER recursively deletes `install_dir`; only removes `aterves.exe` and `uninstall.exe`
///   (and deletes `install_dir` itself only if it becomes completely empty).
/// - Removes `%LOCALAPPDATA%\<identifier>` only if `opts.remove_app_config` is explicitly enabled.
pub fn run_uninstall<F>(
    opts: &UninstallOptions,
    mut on_progress: F,
) -> Result<UninstallOutcome, String>
where
    F: FnMut(ProgressEvent),
{
    if opts.dry_run {
        let stages = [
            (0.18, "Checking running Aterves instances…"),
            (0.42, "Removing shortcuts (preview)…"),
            (0.68, "Removing Windows registry entry (preview)…"),
            (0.88, "Removing Aterves executable (preview)…"),
            (1.00, "Uninstall preview complete"),
        ];
        for (p, label) in stages {
            on_progress(ProgressEvent {
                progress: p,
                status: label.to_string(),
            });
            thread::sleep(Duration::from_millis(320));
        }
        return Ok(UninstallOutcome {
            pending_self_delete: None,
        });
    }

    // 1. Close running Aterves instances in install_dir.
    on_progress(ProgressEvent {
        progress: 0.15,
        status: "Closing running Aterves instances…".to_string(),
    });
    close_running_app(&opts.install_dir, MAIN_BINARY_NAME)?;

    // 2. Remove Start Menu & Desktop shortcuts.
    on_progress(ProgressEvent {
        progress: 0.35,
        status: "Removing shortcuts…".to_string(),
    });
    if let Some(start_link) = start_menu_shortcut_path(PRODUCT_NAME) {
        remove_shortcut(&start_link);
    }
    if let Some(desktop_link) = desktop_shortcut_path(PRODUCT_NAME) {
        remove_shortcut(&desktop_link);
    }

    // 3. Remove HKCU Uninstall registry entry.
    on_progress(ProgressEvent {
        progress: 0.55,
        status: "Removing Windows registration…".to_string(),
    });
    remove_uninstall_registry(PRODUCT_NAME)?;

    // 4. Delete only Aterves' own executable & staging files inside install_dir.
    on_progress(ProgressEvent {
        progress: 0.72,
        status: "Removing Aterves executable…".to_string(),
    });
    let main_exe = opts.install_dir.join(MAIN_BINARY_NAME);
    if main_exe.exists() {
        fs::remove_file(&main_exe)
            .map_err(|e| format!("Could not remove {}: {e}", main_exe.display()))?;
    }
    let _ = fs::remove_file(main_exe.with_extension("exe.tmp"));
    let _ = fs::remove_file(main_exe.with_extension("exe.old"));

    // 5. Optionally remove local app config/cache (`%LOCALAPPDATA%\com.aterves.workspace`).
    // Never touches user files/folders inside any configured Aterves root.
    if opts.remove_app_config {
        on_progress(ProgressEvent {
            progress: 0.85,
            status: "Removing app configuration & cache…".to_string(),
        });
        remove_app_config_data(APP_IDENTIFIER)?;
    }

    // 6. Clean up uninstall.exe (either immediately or scheduled after process exit).
    on_progress(ProgressEvent {
        progress: 0.95,
        status: "Finalizing removal…".to_string(),
    });
    let uninstaller_exe = opts.install_dir.join(UNINSTALLER_BINARY_NAME);
    let current_exe = std::env::current_exe().ok();
    let running_as_installed_uninstaller = current_exe
        .as_deref()
        .map(|cur| normalize_compare_path(cur) == normalize_compare_path(&uninstaller_exe))
        .unwrap_or(false);

    let pending_self_delete = if running_as_installed_uninstaller {
        Some((uninstaller_exe, opts.install_dir.clone()))
    } else {
        if uninstaller_exe.exists() {
            let _ = fs::remove_file(&uninstaller_exe);
        }
        // Only removes install_dir if it is completely empty (safe: never deletes user files).
        let _ = fs::remove_dir(&opts.install_dir);
        None
    };

    on_progress(ProgressEvent {
        progress: 1.0,
        status: "Aterves has been removed".to_string(),
    });
    Ok(UninstallOutcome {
        pending_self_delete,
    })
}

/// Schedule post-exit self-cleanup for `uninstall.exe` (called right before the process terminates).
pub fn finalize_self_delete(uninstaller_exe: &Path, install_dir: &Path) {
    let _ = schedule_self_delete(uninstaller_exe, install_dir);
}

fn write_update_result_file(
    result_file: &Path,
    ok: bool,
    previous_version: Option<&str>,
    error: Option<&str>,
) {
    if let Some(parent) = result_file.parent() {
        let _ = fs::create_dir_all(parent);
    }
    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let payload = serde_json::json!({
        "ok": ok,
        "version": APP_VERSION,
        "previousVersion": previous_version,
        "error": error,
        "timestamp": timestamp,
    });
    if let Ok(text) = serde_json::to_string_pretty(&payload) {
        let tmp = result_file.with_extension("json.tmp");
        if fs::write(&tmp, &text).is_ok() {
            let _ = fs::rename(&tmp, result_file);
        } else {
            let _ = fs::write(result_file, &text);
        }
    }
}

/// Run a completely headless in-place update (`--update --quiet`).
///
/// - Waits cleanly for `--wait-pid` (if provided) before updating.
/// - Preserves the user's existing Desktop shortcut choice (refreshes only if already present).
/// - Writes a structured JSON outcome to `--result-file` (if provided) so Aterves can show
///   a post-update confirmation toast or error diagnostic on next start.
/// - On failure after atomic rollback, still relaunches the previous `aterves.exe` when
///   `--relaunch` is set so the user is never left stranded.
/// - Schedules self-deletion of the temporary staged installer when `--cleanup-self` is set.
pub fn run_headless_update(opts: &HeadlessUpdateOptions) -> bool {
    if let Some(pid) = opts.wait_pid {
        wait_for_pid_exit(pid, Duration::from_secs(10));
    }

    let keep_desktop_shortcut = desktop_shortcut_path(PRODUCT_NAME)
        .map(|p| p.exists())
        .unwrap_or(false);

    let install_opts = InstallOptions {
        install_dir: opts.install_dir.clone(),
        create_desktop_shortcut: keep_desktop_shortcut,
        is_update: true,
        dry_run: opts.dry_run,
    };

    let result = run_install(&install_opts, |_| {});
    let ok = result.is_ok();

    if let Some(ref result_file) = opts.result_file {
        write_update_result_file(
            result_file,
            ok,
            opts.previous_version.as_deref(),
            result.as_ref().err().map(String::as_str),
        );
    }

    if opts.relaunch && !opts.dry_run {
        let _ = launch_app(&opts.install_dir);
    }

    if opts.cleanup_self && !opts.dry_run {
        if let Ok(current_exe) = std::env::current_exe() {
            let installed_uninstaller = opts.install_dir.join(UNINSTALLER_BINARY_NAME);
            if normalize_compare_path(&current_exe) != normalize_compare_path(&installed_uninstaller)
            {
                let _ = schedule_temp_file_delete(&current_exe);
            }
        }
    }

    ok
}

/// Launch the installed Aterves executable detached.
pub fn launch_app(install_dir: &Path) -> Result<(), String> {
    let exe_path = install_dir.join(MAIN_BINARY_NAME);
    if !exe_path.exists() {
        return Err(format!("Could not find {}", exe_path.display()));
    }
    Command::new(&exe_path)
        .current_dir(install_dir)
        .spawn()
        .map_err(|e| format!("Failed to launch Aterves: {e}"))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn version_comparison_handles_upgrades_and_reinstalls() {
        assert_eq!(compare_versions("0.2.0", "0.1.0"), Ordering::Greater);
        assert_eq!(compare_versions("0.1.0", "0.1.0"), Ordering::Equal);
        assert_eq!(compare_versions("0.1.0", "0.2.0"), Ordering::Less);
        assert_eq!(compare_versions("v1.0.1", "1.0.0"), Ordering::Greater);
        // SemVer 2.0 pre-release precedence
        assert_eq!(
            compare_versions("0.1.0-alpha.2", "0.1.0-alpha.1"),
            Ordering::Greater
        );
        assert_eq!(
            compare_versions("0.1.0-alpha.10", "0.1.0-alpha.2"),
            Ordering::Greater
        );
        assert_eq!(
            compare_versions("0.1.0-beta.1", "0.1.0-alpha.9"),
            Ordering::Greater
        );
        assert_eq!(
            compare_versions("0.1.0", "0.1.0-alpha.1"),
            Ordering::Greater
        );
        assert_eq!(
            compare_versions("0.1.0-alpha.1", "0.1.0"),
            Ordering::Less
        );
        assert_eq!(
            compare_versions("v0.1.0-alpha.1+build.42", "0.1.0-alpha.1"),
            Ordering::Equal
        );
    }

    #[test]
    fn headless_update_cli_parsing_supports_space_and_equals_flags() {
        let existing = ExistingInstall {
            version: "0.1.0-alpha.1".to_string(),
            install_dir: Some(PathBuf::from(r"C:\Users\Test\AppData\Local\Aterves")),
        };
        let args: Vec<String> = vec![
            "--update",
            "--quiet",
            "--relaunch",
            "--cleanup-self",
            "--wait-pid",
            "4242",
            "--install-dir=D:\\Apps\\Aterves",
            "--result-file",
            r"C:\Temp\result.json",
        ]
        .into_iter()
        .map(String::from)
        .collect();

        assert!(is_update_invocation(&args));
        assert!(is_quiet_invocation(&args));
        let opts = parse_headless_update_options(&args, Some(&existing), false);
        assert_eq!(opts.install_dir, PathBuf::from(r"D:\Apps\Aterves"));
        assert_eq!(opts.wait_pid, Some(4242));
        assert!(opts.relaunch);
        assert!(opts.cleanup_self);
        assert_eq!(opts.result_file, Some(PathBuf::from(r"C:\Temp\result.json")));
        assert_eq!(opts.previous_version.as_deref(), Some("0.1.0-alpha.1"));
    }

    #[test]
    fn uninstall_invocation_detects_flag_and_exe_name() {
        let setup_exe = Path::new(r"C:\Downloads\aterves-setup.exe");
        let uninstall_exe = Path::new(r"C:\Users\Test\AppData\Local\Aterves\uninstall.exe");

        assert!(!is_uninstall_invocation(&[], Some(setup_exe)));
        assert!(is_uninstall_invocation(
            &["--uninstall".to_string()],
            Some(setup_exe)
        ));
        assert!(is_uninstall_invocation(&[], Some(uninstall_exe)));
    }

    #[test]
    fn resolve_uninstall_dir_prefers_registry_then_uninstaller_parent() {
        let existing = ExistingInstall {
            version: "0.1.0".to_string(),
            install_dir: Some(PathBuf::from(r"D:\Apps\Aterves")),
        };
        let uninstall_exe = Path::new(r"C:\Users\Test\AppData\Local\Aterves\uninstall.exe");

        assert_eq!(
            resolve_uninstall_dir(Some(&existing), Some(uninstall_exe)),
            PathBuf::from(r"D:\Apps\Aterves")
        );
        assert_eq!(
            resolve_uninstall_dir(None, Some(uninstall_exe)),
            PathBuf::from(r"C:\Users\Test\AppData\Local\Aterves")
        );
    }

    #[test]
    fn normalize_compare_path_handles_slashes_and_verbatim_prefix() {
        assert_eq!(
            normalize_compare_path(Path::new(r"\\?\C:\Users\Test\Aterves\")),
            r"c:\users\test\aterves"
        );
        assert_eq!(
            normalize_compare_path(Path::new("C:/Users/Test/Aterves")),
            r"c:\users\test\aterves"
        );
    }
}
