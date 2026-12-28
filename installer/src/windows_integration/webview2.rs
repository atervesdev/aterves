//! WebView2 Runtime detection and automatic Evergreen Bootstrapper download/install.

#[cfg(windows)]
use std::fs::{self, File};
#[cfg(windows)]
use std::io::Write;
#[cfg(windows)]
use std::path::{Path, PathBuf};
#[cfg(windows)]
use std::process::Command;
#[cfg(windows)]
use std::thread;
#[cfg(windows)]
use std::time::{Duration, Instant};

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
