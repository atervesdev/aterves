//! HKCU Uninstall registry registration and removal.

use std::path::Path;

/// Current local date formatted as `YYYYMMDD` for Windows `InstallDate` registry value.
#[cfg(windows)]
fn current_install_date() -> String {
    use windows::Win32::System::SystemInformation::GetLocalTime;
    let st = unsafe { GetLocalTime() };
    format!("{:04}{:02}{:02}", st.wYear, st.wMonth, st.wDay)
}

/// Register the application under `HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall`.
#[cfg(windows)]
pub fn write_uninstall_registry(
    install_dir: &Path,
    product_name: &str,
    version: &str,
    publisher: &str,
    main_binary_name: &str,
    uninstaller_name: &str,
    estimated_kb: u64,
) -> Result<(), String> {
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let key_path = format!(
        r"Software\Microsoft\Windows\CurrentVersion\Uninstall\{product_name}"
    );
    let (key, _) = hkcu
        .create_subkey(&key_path)
        .map_err(|e| format!("Failed to open Windows Uninstall registry key: {e}"))?;

    let main_exe = install_dir.join(main_binary_name);
    let uninstaller_exe = install_dir.join(uninstaller_name);
    let uninstall_cmd = format!("\"{}\" --uninstall", uninstaller_exe.display());
    let quiet_uninstall_cmd = format!("\"{}\" --uninstall --quiet", uninstaller_exe.display());
    let display_icon = format!("{},0", main_exe.display());
    let install_loc = install_dir.to_string_lossy().to_string();

    key.set_value("DisplayName", &product_name)
        .map_err(|e| format!("Registry write error (DisplayName): {e}"))?;
    key.set_value("DisplayVersion", &version)
        .map_err(|e| format!("Registry write error (DisplayVersion): {e}"))?;
    key.set_value("Publisher", &publisher)
        .map_err(|e| format!("Registry write error (Publisher): {e}"))?;
    key.set_value("DisplayIcon", &display_icon)
        .map_err(|e| format!("Registry write error (DisplayIcon): {e}"))?;
    key.set_value("InstallLocation", &install_loc)
        .map_err(|e| format!("Registry write error (InstallLocation): {e}"))?;
    key.set_value("UninstallString", &uninstall_cmd)
        .map_err(|e| format!("Registry write error (UninstallString): {e}"))?;
    key.set_value("QuietUninstallString", &quiet_uninstall_cmd)
        .map_err(|e| format!("Registry write error (QuietUninstallString): {e}"))?;
    key.set_value("InstallDate", &current_install_date())
        .map_err(|e| format!("Registry write error (InstallDate): {e}"))?;
    key.set_value("EstimatedSize", &(estimated_kb.min(u32::MAX as u64) as u32))
        .map_err(|e| format!("Registry write error (EstimatedSize): {e}"))?;
    key.set_value("NoModify", &1u32)
        .map_err(|e| format!("Registry write error (NoModify): {e}"))?;
    key.set_value("NoRepair", &1u32)
        .map_err(|e| format!("Registry write error (NoRepair): {e}"))?;

    Ok(())
}

#[cfg(not(windows))]
pub fn write_uninstall_registry(
    _install_dir: &Path,
    _product_name: &str,
    _version: &str,
    _publisher: &str,
    _main_binary_name: &str,
    _uninstaller_name: &str,
    _estimated_kb: u64,
) -> Result<(), String> {
    Ok(())
}

/// Remove the application's entry from `HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall`.
#[cfg(windows)]
pub fn remove_uninstall_registry(product_name: &str) -> Result<(), String> {
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let key_path = format!(
        r"Software\Microsoft\Windows\CurrentVersion\Uninstall\{product_name}"
    );
    match hkcu.delete_subkey_all(&key_path) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(format!("Failed to remove Uninstall registry entry: {e}")),
    }
}

#[cfg(not(windows))]
pub fn remove_uninstall_registry(_product_name: &str) -> Result<(), String> {
    Ok(())
}
