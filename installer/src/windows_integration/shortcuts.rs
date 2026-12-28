//! Windows Known Folders and native COM `.lnk` shortcut creation/removal.

use std::fs;
use std::path::{Path, PathBuf};

/// Resolve a Windows Known Folder via `SHGetKnownFolderPath`.
#[cfg(windows)]
fn known_folder_path(folder_id: &windows::core::GUID) -> Option<PathBuf> {
    use windows::Win32::System::Com::CoTaskMemFree;
    use windows::Win32::UI::Shell::{SHGetKnownFolderPath, KF_FLAG_DEFAULT};

    unsafe {
        let pwstr = SHGetKnownFolderPath(folder_id, KF_FLAG_DEFAULT, None).ok()?;
        let path_str = pwstr.to_string().ok();
        CoTaskMemFree(Some(pwstr.0.cast()));
        path_str.filter(|s| !s.trim().is_empty()).map(PathBuf::from)
    }
}

/// Start Menu Programs shortcut path (e.g. `%APPDATA%\Microsoft\Windows\Start Menu\Programs\Aterves.lnk`).
pub fn start_menu_shortcut_path(product_name: &str) -> Option<PathBuf> {
    #[cfg(windows)]
    {
        use windows::Win32::UI::Shell::FOLDERID_Programs;
        if let Some(dir) = known_folder_path(&FOLDERID_Programs) {
            return Some(dir.join(format!("{product_name}.lnk")));
        }
    }
    std::env::var("APPDATA").ok().map(|appdata| {
        PathBuf::from(appdata)
            .join("Microsoft")
            .join("Windows")
            .join("Start Menu")
            .join("Programs")
            .join(format!("{product_name}.lnk"))
    })
}

/// Desktop shortcut path (respects OneDrive/redirected Desktop via `FOLDERID_Desktop`).
pub fn desktop_shortcut_path(product_name: &str) -> Option<PathBuf> {
    #[cfg(windows)]
    {
        use windows::Win32::UI::Shell::FOLDERID_Desktop;
        if let Some(dir) = known_folder_path(&FOLDERID_Desktop) {
            return Some(dir.join(format!("{product_name}.lnk")));
        }
    }
    std::env::var("USERPROFILE").ok().map(|home| {
        PathBuf::from(home)
            .join("Desktop")
            .join(format!("{product_name}.lnk"))
    })
}

/// Create a Windows `.lnk` shortcut using native COM `IShellLinkW` + `IPersistFile`.
#[cfg(windows)]
pub fn create_shortcut(
    target_exe: &Path,
    link_path: &Path,
    working_dir: &Path,
    description: &str,
) -> Result<(), String> {
    use windows::core::{Interface, HSTRING};
    use windows::Win32::Foundation::{RPC_E_CHANGED_MODE, S_FALSE, S_OK};
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoUninitialize, IPersistFile, CLSCTX_INPROC_SERVER,
        COINIT_APARTMENTTHREADED,
    };
    use windows::Win32::UI::Shell::{IShellLinkW, ShellLink};

    if let Some(parent) = link_path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create shortcut folder {}: {e}", parent.display()))?;
    }

    struct ComGuard(bool);
    impl Drop for ComGuard {
        fn drop(&mut self) {
            if self.0 {
                unsafe { CoUninitialize() };
            }
        }
    }

    unsafe {
        let hr = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let should_uninit = if hr == S_OK || hr == S_FALSE {
            true
        } else if hr == RPC_E_CHANGED_MODE {
            false
        } else {
            return Err(format!("Failed to initialize COM for shortcut creation: {hr:?}"));
        };
        let _com = ComGuard(should_uninit);

        let shell_link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)
            .map_err(|e| format!("Failed to create ShellLink COM object: {e}"))?;

        let target_h = HSTRING::from(target_exe);
        let work_h = HSTRING::from(working_dir);
        let desc_h = HSTRING::from(description);
        let link_h = HSTRING::from(link_path);

        shell_link
            .SetPath(&target_h)
            .map_err(|e| format!("Failed to set shortcut target: {e}"))?;
        shell_link
            .SetWorkingDirectory(&work_h)
            .map_err(|e| format!("Failed to set shortcut working directory: {e}"))?;
        shell_link
            .SetDescription(&desc_h)
            .map_err(|e| format!("Failed to set shortcut description: {e}"))?;
        shell_link
            .SetIconLocation(&target_h, 0)
            .map_err(|e| format!("Failed to set shortcut icon: {e}"))?;

        let persist: IPersistFile = shell_link
            .cast()
            .map_err(|e| format!("Failed to query IPersistFile: {e}"))?;
        persist
            .Save(&link_h, true)
            .map_err(|e| format!("Failed to save shortcut {}: {e}", link_path.display()))?;
    }

    Ok(())
}

#[cfg(not(windows))]
pub fn create_shortcut(
    _target_exe: &Path,
    _link_path: &Path,
    _working_dir: &Path,
    _description: &str,
) -> Result<(), String> {
    Ok(())
}

/// Remove a `.lnk` shortcut if it exists (best-effort).
pub fn remove_shortcut(link_path: &Path) {
    if link_path.exists() {
        let _ = fs::remove_file(link_path);
    }
}
