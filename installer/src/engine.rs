use std::cmp::Ordering;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::thread;
use std::time::{Duration, Instant};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

pub const PRODUCT_NAME: &str = env!("ATERVES_PRODUCT_NAME");
pub const APP_VERSION: &str = env!("ATERVES_VERSION");
pub const MAIN_BINARY_NAME: &str = "aterves.exe";
pub const LICENSE_TEXT: &str = include_str!(env!("ATERVES_LICENSE_PATH"));

const PAYLOAD_BYTES: &[u8] = include_bytes!(env!("ATERVES_PAYLOAD_PATH"));

fn estimated_bytes() -> u64 {
    let kb: u64 = env!("ATERVES_ESTIMATED_KB").parse().unwrap_or(28_000);
    kb.saturating_mul(1024).max(8 * 1024 * 1024)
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
pub struct ProgressEvent {
    pub progress: f32,
    pub status: String,
}

/// Default per-user install location matching Tauri's NSIS `currentUser` mode.
pub fn default_install_dir() -> PathBuf {
    if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
        if !local_app_data.trim().is_empty() {
            return PathBuf::from(local_app_data).join(PRODUCT_NAME);
        }
    }
    PathBuf::from("C:\\").join(PRODUCT_NAME)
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

/// Compare simple dot-separated semver strings (ignoring pre-release suffixes).
pub fn compare_versions(new_ver: &str, existing_ver: &str) -> Ordering {
    let parse = |v: &str| -> Vec<u64> {
        v.trim()
            .trim_start_matches('v')
            .split(['-', '+'])
            .next()
            .unwrap_or("")
            .split('.')
            .map(|p| p.parse::<u64>().unwrap_or(0))
            .collect()
    };
    let a = parse(new_ver);
    let b = parse(existing_ver);
    let max_len = a.len().max(b.len());
    for i in 0..max_len {
        let av = *a.get(i).unwrap_or(&0);
        let bv = *b.get(i).unwrap_or(&0);
        match av.cmp(&bv) {
            Ordering::Equal => continue,
            ord => return ord,
        }
    }
    Ordering::Equal
}

/// Build the raw NSIS command line arguments.
///
/// Important NSIS rule: `/D=<path>` MUST be the final argument and MUST NOT be quoted,
/// even when the directory path contains spaces.
pub fn build_nsis_raw_args(
    install_dir: &Path,
    create_desktop_shortcut: bool,
    is_update: bool,
) -> String {
    let mut parts = vec!["/S".to_string()];
    if !create_desktop_shortcut {
        parts.push("/NS".to_string());
    }
    if is_update {
        parts.push("/UPDATE".to_string());
    }

    let raw_dir = install_dir.to_string_lossy();
    let trimmed = raw_dir.trim().trim_matches('"');
    let clean_dir = if trimmed.len() > 3 && trimmed.ends_with('\\') {
        trimmed.trim_end_matches('\\')
    } else {
        trimmed
    };
    parts.push(format!("/D={clean_dir}"));
    parts.join(" ")
}

/// RAII guard that removes the extracted temporary NSIS payload when dropped.
struct TempPayloadGuard {
    path: PathBuf,
}

impl TempPayloadGuard {
    fn write_payload() -> Result<Self, String> {
        let filename = format!("aterves-setup-{}.exe", std::process::id());
        let path = std::env::temp_dir().join(filename);
        fs::write(&path, PAYLOAD_BYTES)
            .map_err(|e| format!("Could not extract installer payload: {e}"))?;
        Ok(Self { path })
    }
}

impl Drop for TempPayloadGuard {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.path);
    }
}

/// Recursively compute total bytes in a directory (best-effort, skips unreadable entries).
fn dir_size_bytes(path: &Path, depth: u8) -> u64 {
    if depth > 6 || !path.exists() {
        return 0;
    }
    let Ok(entries) = fs::read_dir(path) else {
        return 0;
    };
    let mut total = 0u64;
    for entry in entries.flatten() {
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        if meta.is_file() {
            total = total.saturating_add(meta.len());
        } else if meta.is_dir() {
            total = total.saturating_add(dir_size_bytes(&entry.path(), depth + 1));
        }
    }
    total
}

/// Execute installation (or dry-run preview) synchronously. Intended to be called from a worker thread.
pub fn run_install<F>(opts: &InstallOptions, mut on_progress: F) -> Result<(), String>
where
    F: FnMut(ProgressEvent),
{
    if opts.dry_run {
        let stages = [
            (0.08, "Preparing workspace preview…"),
            (0.24, "Extracting setup package…"),
            (0.46, "Installing Aterves files…"),
            (0.72, "Registering desktop integration…"),
            (0.90, "Creating shortcuts…"),
            (1.00, "Preview complete"),
        ];
        for (p, label) in stages {
            on_progress(ProgressEvent {
                progress: p,
                status: label.to_string(),
            });
            thread::sleep(Duration::from_millis(380));
        }
        return Ok(());
    }

    on_progress(ProgressEvent {
        progress: 0.08,
        status: "Extracting setup payload…".to_string(),
    });

    let payload = TempPayloadGuard::write_payload()?;
    let raw_args = build_nsis_raw_args(
        &opts.install_dir,
        opts.create_desktop_shortcut,
        opts.is_update,
    );

    on_progress(ProgressEvent {
        progress: 0.16,
        status: if opts.is_update {
            "Updating Aterves…".to_string()
        } else {
            "Installing Aterves…".to_string()
        },
    });

    let mut cmd = Command::new(&payload.path);
    #[cfg(windows)]
    {
        cmd.raw_arg(&raw_args);
    }
    #[cfg(not(windows))]
    {
        for tok in raw_args.split_whitespace() {
            cmd.arg(tok);
        }
    }

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Failed to start installer engine: {e}"))?;

    let expected = estimated_bytes() as f32;
    let started = Instant::now();
    let mut last_progress = 0.16_f32;

    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) => {
                let bytes = dir_size_bytes(&opts.install_dir, 0) as f32;
                let disk_ratio = (bytes / expected).clamp(0.0, 1.0);
                let elapsed_ratio = (started.elapsed().as_secs_f32() / 10.0).clamp(0.0, 0.72);
                let next = (0.16 + 0.76 * disk_ratio.max(elapsed_ratio * 0.85)).clamp(last_progress, 0.92);
                last_progress = next;

                let label = if next < 0.45 {
                    if opts.is_update {
                        "Updating Aterves files…"
                    } else {
                        "Installing Aterves files…"
                    }
                } else if next < 0.78 {
                    "Configuring application…"
                } else {
                    "Creating shortcuts & finishing…"
                };

                on_progress(ProgressEvent {
                    progress: next,
                    status: label.to_string(),
                });
                thread::sleep(Duration::from_millis(120));
            }
            Err(e) => return Err(format!("Error monitoring installer: {e}")),
        }
    };

    if !status.success() {
        let code = status
            .code()
            .map(|c| c.to_string())
            .unwrap_or_else(|| "unknown".to_string());
        return Err(format!("NSIS exited with status code {code}."));
    }

    on_progress(ProgressEvent {
        progress: 1.0,
        status: "Installation complete".to_string(),
    });
    Ok(())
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
    fn nsis_args_keep_d_unquoted_and_last_with_spaces() {
        let dir = Path::new(r"C:\Users\Test User\AppData\Local\Aterves");
        let args = build_nsis_raw_args(dir, true, false);
        assert_eq!(args, r"/S /D=C:\Users\Test User\AppData\Local\Aterves");
    }

    #[test]
    fn nsis_args_include_ns_and_update_before_d() {
        let dir = Path::new(r"D:\Apps\My Aterves\");
        let args = build_nsis_raw_args(dir, false, true);
        assert_eq!(args, r"/S /NS /UPDATE /D=D:\Apps\My Aterves");
    }

    #[test]
    fn nsis_args_preserve_drive_root_backslash() {
        let dir = Path::new(r"D:\");
        let args = build_nsis_raw_args(dir, true, false);
        assert_eq!(args, r"/S /D=D:\");
    }

    #[test]
    fn version_comparison_handles_upgrades_and_reinstalls() {
        assert_eq!(compare_versions("0.2.0", "0.1.0"), Ordering::Greater);
        assert_eq!(compare_versions("0.1.0", "0.1.0"), Ordering::Equal);
        assert_eq!(compare_versions("0.1.0", "0.2.0"), Ordering::Less);
        assert_eq!(compare_versions("v1.0.1", "1.0.0"), Ordering::Greater);
    }
}
