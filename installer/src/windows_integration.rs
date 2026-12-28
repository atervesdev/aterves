//! Native Windows OS integration for the Aterves installer & uninstaller.
//!
//! Submodules:
//! - [`webview2`] — WebView2 Runtime detection & Evergreen Bootstrapper download/install
//! - [`process`] — Graceful shutdown & termination of running `aterves.exe` instances
//! - [`shortcuts`] — Native COM `.lnk` shortcut creation & Known Folder resolution
//! - [`registry`] — HKCU Uninstall registry read/write/remove
//! - [`cleanup`] — Safe app-config cleanup & delayed self-deletion helpers

use std::path::Path;

mod cleanup;
mod process;
mod registry;
mod shortcuts;
mod webview2;

pub use cleanup::{remove_app_config_data, schedule_self_delete, schedule_temp_file_delete};
pub use process::{close_running_app, wait_for_pid_exit};
pub use registry::{remove_uninstall_registry, write_uninstall_registry};
pub use shortcuts::{
    create_shortcut, desktop_shortcut_path, remove_shortcut, start_menu_shortcut_path,
};
pub use webview2::{ensure_webview2_installed, is_webview2_installed};

/// Normalize a Windows path for case-insensitive comparison (strips `\\?\` and trailing slashes).
pub fn normalize_compare_path(path: &Path) -> String {
    let raw = path.to_string_lossy();
    let stripped = raw.strip_prefix(r"\\?\").unwrap_or(&raw);
    let trimmed = if stripped.len() > 3 {
        stripped.trim_end_matches(['\\', '/'])
    } else {
        stripped
    };
    trimmed.replace('/', "\\").to_lowercase()
}
