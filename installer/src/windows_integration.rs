//! Native Windows OS integration for the Aterves installer & uninstaller.
//!
//! Handles:
//! - WebView2 Runtime detection & automatic Evergreen Bootstrapper download/install via WinHTTP
//! - Graceful shutdown & termination of running `aterves.exe` instances in the target directory
//! - Native COM `.lnk` shortcut creation (Start Menu & Desktop) via `IShellLinkW`
//! - Known-folder resolution via `SHGetKnownFolderPath`
//! - HKCU Uninstall registry read/write/remove
//! - Safe delayed self-deletion of `uninstall.exe` without ever deleting user files

use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::thread;
use std::time::{Duration, Instant};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[cfg(windows)]
const WEBVIEW2_CLIENT_GUID: &str = "{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";

/// Check whether the Microsoft Edge WebView2 Evergreen Runtime is installed.
#[cfg(windows)]
pub fn is_webview2_installed() -> bool {
    use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE};
    use winreg::RegKey;

    let subkeys = [
        (
            HKEY_LOCAL_MACHINE,
            format!(r"SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{WEBVIEW2_CLIENT_GUID}"),
        ),
        (
            HKEY_LOCAL_MACHINE,
            format!(r"SOFTWARE\Microsoft\EdgeUpdate\Clients\{WEBVIEW2_CLIENT_GUID}"),
        ),
        (
            HKEY_CURRENT_USER,
            format!(r"Software\Microsoft\EdgeUpdate\Clients\{WEBVIEW2_CLIENT_GUID}"),
        ),
    ];

    for (root, path) in subkeys {
        if let Ok(key) = RegKey::predef(root).open_subkey(&path) {
            if let Ok(pv) = key.get_value::<String, _>("pv") {
                let trimmed = pv.trim();
                if !trimmed.is_empty() && trimmed != "0.0.0.0" {
                    return true;
                }
            }
        }
    }
    false
}

#[cfg(not(windows))]
pub fn is_webview2_installed() -> bool {
    true
}

/// Download and silently install the Microsoft Edge WebView2 Evergreen Runtime if missing.
///
/// `on_progress` receives `(fraction_0_to_1, status_message)`.
#[cfg(windows)]
pub fn ensure_webview2_installed<F>(mut on_progress: F) -> Result<(), String>
where
    F: FnMut(f32, String),
{
    if is_webview2_installed() {
        return Ok(());
    }

    on_progress(0.05, "WebView2 Runtime missing — downloading…".to_string());

    let temp_path = std::env::temp_dir().join(format!(
        "aterves-webview2-bootstrapper-{}.exe",
        std::process::id()
    ));

    // RAII guard ensures the temporary bootstrapper is always deleted.
    struct TempFileGuard(PathBuf);
    impl Drop for TempFileGuard {
        fn drop(&mut self) {
            let _ = fs::remove_file(&self.0);
        }
    }
    let _guard = TempFileGuard(temp_path.clone());

    download_webview2_bootstrapper(&temp_path, |downloaded, total| {
        let frac = match total {
            Some(t) if t > 0 => (downloaded as f32 / t as f32).clamp(0.0, 1.0),
            _ => ((downloaded as f32) / (1_800_000.0)).clamp(0.0, 0.95),
        };
        let kb = downloaded / 1024;
        let label = match total {
            Some(t) if t > 0 => {
                format!("Downloading WebView2 Runtime ({kb} / {} KB)…", t / 1024)
            }
            _ => format!("Downloading WebView2 Runtime ({kb} KB)…"),
        };
        on_progress(0.05 + frac * 0.45, label);
    })?;

    on_progress(0.52, "Installing Microsoft Edge WebView2 Runtime…".to_string());

    let mut child = Command::new(&temp_path)
        .args(["/silent", "/install"])
        .spawn()
        .map_err(|e| format!("Failed to start WebView2 Runtime installer: {e}"))?;

    let started = Instant::now();
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) => {
                let elapsed = started.elapsed().as_secs_f32();
                let frac = (0.52 + (elapsed / 45.0).clamp(0.0, 0.44)).min(0.96);
                on_progress(frac, "Installing Microsoft Edge WebView2 Runtime…".to_string());
                thread::sleep(Duration::from_millis(250));
            }
            Err(e) => return Err(format!("Error monitoring WebView2 Runtime installer: {e}")),
        }
    };

    if is_webview2_installed() {
        on_progress(1.0, "WebView2 Runtime ready".to_string());
        return Ok(());
    }

    let code = status
        .code()
        .map(|c| c.to_string())
        .unwrap_or_else(|| "unknown".to_string());
    Err(format!(
        "Microsoft Edge WebView2 Runtime installation failed (exit code {code}). \
         Please check your internet connection or install WebView2 manually."
    ))
}

#[cfg(not(windows))]
pub fn ensure_webview2_installed<F>(_on_progress: F) -> Result<(), String>
where
    F: FnMut(f32, String),
{
    Ok(())
}

/// Download Microsoft's official WebView2 Evergreen Bootstrapper using native WinHTTP.
#[cfg(windows)]
fn download_webview2_bootstrapper<F>(dest: &Path, mut on_chunk: F) -> Result<(), String>
where
    F: FnMut(u64, Option<u64>),
{
    use windows::core::{w, PCWSTR};
    use windows::Win32::Networking::WinHttp::{
        WinHttpCloseHandle, WinHttpConnect, WinHttpOpen, WinHttpOpenRequest,
        WinHttpQueryDataAvailable, WinHttpQueryHeaders, WinHttpReadData, WinHttpReceiveResponse,
        WinHttpSendRequest, WinHttpSetOption, WinHttpSetTimeouts, INTERNET_DEFAULT_HTTPS_PORT,
        WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, WINHTTP_ACCESS_TYPE_DEFAULT_PROXY,
        WINHTTP_FLAG_SECURE, WINHTTP_OPTION_REDIRECT_POLICY,
        WINHTTP_OPTION_REDIRECT_POLICY_ALWAYS, WINHTTP_QUERY_CONTENT_LENGTH,
        WINHTTP_QUERY_FLAG_NUMBER, WINHTTP_QUERY_STATUS_CODE,
    };

    struct WinHttpHandle(*mut core::ffi::c_void);
    impl Drop for WinHttpHandle {
        fn drop(&mut self) {
            if !self.0.is_null() {
                unsafe {
                    let _ = WinHttpCloseHandle(self.0);
                }
            }
        }
    }

    unsafe {
        let mut session = WinHttpOpen(
            w!("Aterves-Setup/1.0"),
            WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,
            PCWSTR::null(),
            PCWSTR::null(),
            0,
        );
        if session.is_null() {
            session = WinHttpOpen(
                w!("Aterves-Setup/1.0"),
                WINHTTP_ACCESS_TYPE_DEFAULT_PROXY,
                PCWSTR::null(),
                PCWSTR::null(),
                0,
            );
        }
        if session.is_null() {
            return Err("Could not initialize Windows HTTP client for WebView2 download.".into());
        }
        let session = WinHttpHandle(session);

        let _ = WinHttpSetTimeouts(session.0, 15_000, 15_000, 30_000, 60_000);

        let connect = WinHttpConnect(
            session.0,
            w!("go.microsoft.com"),
            INTERNET_DEFAULT_HTTPS_PORT,
            0,
        );
        if connect.is_null() {
            return Err(
                "Could not connect to Microsoft servers to download WebView2 Runtime. \
                 Please check your internet connection."
                    .into(),
            );
        }
        let connect = WinHttpHandle(connect);

        let request = WinHttpOpenRequest(
            connect.0,
            w!("GET"),
            w!("/fwlink/p/?LinkId=2124703"),
            PCWSTR::null(),
            PCWSTR::null(),
            std::ptr::null(),
            WINHTTP_FLAG_SECURE,
        );
        if request.is_null() {
            return Err("Failed to create HTTP request for WebView2 Runtime.".into());
        }
        let request = WinHttpHandle(request);

        let redirect_policy: u32 = WINHTTP_OPTION_REDIRECT_POLICY_ALWAYS;
        let _ = WinHttpSetOption(
            Some(request.0),
            WINHTTP_OPTION_REDIRECT_POLICY,
            Some(&redirect_policy.to_ne_bytes()),
        );

        WinHttpSendRequest(request.0, None, None, 0, 0, 0).map_err(|e| {
            format!(
                "Could not reach Microsoft WebView2 download server ({e}). \
                 Check your internet connection."
            )
        })?;

        WinHttpReceiveResponse(request.0, std::ptr::null_mut()).map_err(|e| {
            format!("Did not receive a valid response when downloading WebView2 Runtime ({e}).")
        })?;

        // Verify HTTP status code is 2xx.
        let mut status_code: u32 = 0;
        let mut status_len: u32 = std::mem::size_of::<u32>() as u32;
        WinHttpQueryHeaders(
            request.0,
            WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
            PCWSTR::null(),
            Some((&mut status_code as *mut u32).cast()),
            &mut status_len,
            std::ptr::null_mut(),
        )
        .map_err(|e| format!("Failed to read HTTP status for WebView2 download ({e})."))?;

        if !(200..300).contains(&status_code) {
            return Err(format!(
                "WebView2 Runtime download failed with HTTP status {status_code}."
            ));
        }

        // Read optional Content-Length header.
        let mut cl_buf = [0u16; 32];
        let mut cl_bytes = (cl_buf.len() * std::mem::size_of::<u16>()) as u32;
        let total_size = if WinHttpQueryHeaders(
            request.0,
            WINHTTP_QUERY_CONTENT_LENGTH,
            PCWSTR::null(),
            Some(cl_buf.as_mut_ptr().cast()),
            &mut cl_bytes,
            std::ptr::null_mut(),
        )
        .is_ok()
        {
            let units = (cl_bytes as usize) / std::mem::size_of::<u16>();
            String::from_utf16_lossy(&cl_buf[..units])
                .trim_matches('\0')
                .trim()
                .parse::<u64>()
                .ok()
        } else {
            None
        };

        let mut file = File::create(dest)
            .map_err(|e| format!("Failed to create temporary WebView2 installer file: {e}"))?;

        let mut downloaded: u64 = 0;
        let mut chunk = vec![0u8; 32 * 1024];

        loop {
            let mut available: u32 = 0;
            WinHttpQueryDataAvailable(request.0, &mut available)
                .map_err(|e| format!("Network error while downloading WebView2 Runtime: {e}"))?;
            if available == 0 {
                break;
            }

            let to_read = (available as usize).min(chunk.len()) as u32;
            let mut read: u32 = 0;
            WinHttpReadData(
                request.0,
                chunk.as_mut_ptr().cast(),
                to_read,
                &mut read,
            )
            .map_err(|e| format!("Failed reading WebView2 Runtime download stream: {e}"))?;

            if read == 0 {
                break;
            }

            file.write_all(&chunk[..read as usize])
                .map_err(|e| format!("Failed writing WebView2 Runtime installer to disk: {e}"))?;
            downloaded += read as u64;
            on_chunk(downloaded, total_size);
        }

        file.flush()
            .map_err(|e| format!("Failed flushing WebView2 Runtime installer to disk: {e}"))?;

        if downloaded < 64 * 1024 {
            return Err("Downloaded WebView2 Runtime bootstrapper appears incomplete.".into());
        }
    }

    Ok(())
}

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

/// Gracefully close (and if needed terminate) any running instances of `exe_name`
/// located inside `install_dir` so files can be safely updated or removed.
#[cfg(windows)]
pub fn close_running_app(install_dir: &Path, exe_name: &str) -> Result<usize, String> {
    use windows::core::{BOOL, PWSTR};
    use windows::Win32::Foundation::{CloseHandle, HANDLE, HWND, LPARAM, WAIT_OBJECT_0, WPARAM};
    use windows::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
        TH32CS_SNAPPROCESS,
    };
    use windows::Win32::System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, TerminateProcess, WaitForSingleObject,
        PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SYNCHRONIZE,
        PROCESS_TERMINATE,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetWindowThreadProcessId, PostMessageW, WM_CLOSE,
    };

    struct HandleGuard(HANDLE);
    impl Drop for HandleGuard {
        fn drop(&mut self) {
            if !self.0.is_invalid() {
                unsafe {
                    let _ = CloseHandle(self.0);
                }
            }
        }
    }

    let target_exe_norm = normalize_compare_path(&install_dir.join(exe_name));
    let mut matching_pids: Vec<u32> = Vec::new();

    unsafe {
        let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0)
            .map_err(|e| format!("Failed to inspect running processes: {e}"))?;
        let _snap_guard = HandleGuard(snapshot);

        let mut entry = PROCESSENTRY32W {
            dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
            ..Default::default()
        };

        if Process32FirstW(snapshot, &mut entry).is_ok() {
            loop {
                let nul_pos = entry
                    .szExeFile
                    .iter()
                    .position(|&c| c == 0)
                    .unwrap_or(entry.szExeFile.len());
                let name = String::from_utf16_lossy(&entry.szExeFile[..nul_pos]);

                if name.eq_ignore_ascii_case(exe_name) {
                    if let Ok(proc_handle) = OpenProcess(
                        PROCESS_QUERY_LIMITED_INFORMATION,
                        false,
                        entry.th32ProcessID,
                    ) {
                        let _pg = HandleGuard(proc_handle);
                        let mut buf = vec![0u16; 1024];
                        let mut len = buf.len() as u32;
                        if QueryFullProcessImageNameW(
                            proc_handle,
                            PROCESS_NAME_WIN32,
                            PWSTR(buf.as_mut_ptr()),
                            &mut len,
                        )
                        .is_ok()
                        {
                            let proc_path = PathBuf::from(String::from_utf16_lossy(
                                &buf[..len as usize],
                            ));
                            if normalize_compare_path(&proc_path) == target_exe_norm {
                                matching_pids.push(entry.th32ProcessID);
                            }
                        }
                    }
                }

                if Process32NextW(snapshot, &mut entry).is_err() {
                    break;
                }
            }
        }
    }

    if matching_pids.is_empty() {
        return Ok(0);
    }

    // Ask matching top-level windows to close gracefully first.
    unsafe extern "system" fn enum_windows_cb(hwnd: HWND, lparam: LPARAM) -> BOOL {
        let pids = &*(lparam.0 as *const Vec<u32>);
        let mut window_pid: u32 = 0;
        GetWindowThreadProcessId(hwnd, Some(&mut window_pid));
        if pids.contains(&window_pid) {
            let _ = PostMessageW(Some(hwnd), WM_CLOSE, WPARAM(0), LPARAM(0));
        }
        BOOL(1)
    }

    unsafe {
        let _ = EnumWindows(
            Some(enum_windows_cb),
            LPARAM(&matching_pids as *const Vec<u32> as isize),
        );
    }

    // Wait up to 3 seconds for graceful shutdown, then force-terminate stragglers.
    let deadline = Instant::now() + Duration::from_secs(3);
    for &pid in &matching_pids {
        unsafe {
            let Ok(handle) = OpenProcess(PROCESS_SYNCHRONIZE | PROCESS_TERMINATE, false, pid)
            else {
                continue;
            };
            let _hg = HandleGuard(handle);

            let remaining_ms = deadline
                .saturating_duration_since(Instant::now())
                .as_millis() as u32;
            let wait_res = WaitForSingleObject(handle, remaining_ms.max(50));
            if wait_res != WAIT_OBJECT_0 {
                let _ = TerminateProcess(handle, 0);
                let _ = WaitForSingleObject(handle, 3_000);
            }
        }
    }

    // Brief grace period so Windows finishes releasing file handles on the binary.
    thread::sleep(Duration::from_millis(150));
    Ok(matching_pids.len())
}

#[cfg(not(windows))]
pub fn close_running_app(_install_dir: &Path, _exe_name: &str) -> Result<usize, String> {
    Ok(0)
}

/// Wait up to `timeout` for a specific process ID to exit cleanly (used during headless self-updates
/// so the launching `aterves.exe` finishes flushing SQLite and releasing file handles).
#[cfg(windows)]
pub fn wait_for_pid_exit(pid: u32, timeout: Duration) {
    use windows::Win32::Foundation::{CloseHandle, WAIT_OBJECT_0};
    use windows::Win32::System::Threading::{OpenProcess, WaitForSingleObject, PROCESS_SYNCHRONIZE};

    if pid == 0 || pid == std::process::id() {
        return;
    }

    unsafe {
        let Ok(handle) = OpenProcess(PROCESS_SYNCHRONIZE, false, pid) else {
            return;
        };
        let wait_ms = timeout.as_millis().min(u32::MAX as u128) as u32;
        let res = WaitForSingleObject(handle, wait_ms);
        let _ = CloseHandle(handle);
        if res == WAIT_OBJECT_0 {
            // Brief grace period so Windows & WebView2 child processes release file locks.
            thread::sleep(Duration::from_millis(200));
        }
    }
}

#[cfg(not(windows))]
pub fn wait_for_pid_exit(_pid: u32, _timeout: Duration) {}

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
