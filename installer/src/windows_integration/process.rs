//! Graceful shutdown, termination, and exit-waiting for running app instances.

use std::path::Path;
#[cfg(windows)]
use std::path::PathBuf;
#[cfg(windows)]
use std::thread;
use std::time::Duration;
#[cfg(windows)]
use std::time::Instant;

#[cfg(windows)]
use super::normalize_compare_path;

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
