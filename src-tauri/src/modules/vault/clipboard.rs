use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;

use zeroize::Zeroizing;

static CLIPBOARD_GENERATION: AtomicU64 = AtomicU64::new(0);

// ============================================================================
// Secure Clipboard (Windows Clipboard History & Cloud Sync Exclusion)
// ============================================================================

#[cfg(windows)]
mod win_clipboard {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use std::ptr;

    use windows_sys::Win32::Foundation::HGLOBAL;
    use windows_sys::Win32::System::DataExchange::{
        CloseClipboard, EmptyClipboard, GetClipboardData, OpenClipboard, RegisterClipboardFormatW,
        SetClipboardData,
    };
    use windows_sys::Win32::System::Memory::{GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE};

    const CF_UNICODETEXT: u32 = 13;

    fn to_wide_null(s: &str) -> Vec<u16> {
        OsStr::new(s).encode_wide().chain(std::iter::once(0)).collect()
    }

    unsafe fn alloc_and_copy(bytes: &[u8]) -> Result<HGLOBAL, String> {
        let hmem = GlobalAlloc(GMEM_MOVEABLE, bytes.len());
        if hmem.is_null() {
            return Err("GlobalAlloc failed".into());
        }
        let ptr = GlobalLock(hmem);
        if ptr.is_null() {
            return Err("GlobalLock failed".into());
        }
        ptr::copy_nonoverlapping(bytes.as_ptr(), ptr as *mut u8, bytes.len());
        GlobalUnlock(hmem);
        Ok(hmem)
    }

    unsafe fn set_dword_format(name: &str, value: u32) {
        let wide = to_wide_null(name);
        let fmt = RegisterClipboardFormatW(wide.as_ptr());
        if fmt != 0 {
            if let Ok(hmem) = alloc_and_copy(&value.to_le_bytes()) {
                let _ = SetClipboardData(fmt, hmem);
            }
        }
    }

    pub fn write_secret(text: &str) -> Result<(), String> {
        unsafe {
            // Brief retry in case another app holds the clipboard momentarily
            let mut opened = false;
            for _ in 0..5 {
                if OpenClipboard(ptr::null_mut()) != 0 {
                    opened = true;
                    break;
                }
                std::thread::sleep(std::time::Duration::from_millis(15));
            }
            if !opened {
                return Err("Could not open Windows clipboard".into());
            }

            let res = (|| -> Result<(), String> {
                if EmptyClipboard() == 0 {
                    return Err("EmptyClipboard failed".into());
                }
                let wide = to_wide_null(text);
                let byte_slice = std::slice::from_raw_parts(
                    wide.as_ptr() as *const u8,
                    wide.len() * std::mem::size_of::<u16>(),
                );
                let hmem = alloc_and_copy(byte_slice)?;
                if SetClipboardData(CF_UNICODETEXT, hmem).is_null() {
                    return Err("SetClipboardData failed".into());
                }

                // Prevent Windows Win+V Clipboard History, Cloud Sync, and third-party monitors
                set_dword_format("ExcludeClipboardContentFromMonitorProcessing", 1);
                set_dword_format("CanIncludeInClipboardHistory", 0);
                set_dword_format("CanUploadClipboardDataToCloud", 0);
                Ok(())
            })();

            CloseClipboard();
            res
        }
    }

    pub fn clear_if_matches(expected: &str) {
        unsafe {
            if OpenClipboard(ptr::null_mut()) == 0 {
                return;
            }
            let matches = (|| -> bool {
                let handle = GetClipboardData(CF_UNICODETEXT);
                if handle.is_null() {
                    return false;
                }
                let ptr = GlobalLock(handle) as *const u16;
                if ptr.is_null() {
                    return false;
                }
                let mut len = 0usize;
                while *ptr.add(len) != 0 && len < 1_000_000 {
                    len += 1;
                }
                let slice = std::slice::from_raw_parts(ptr, len);
                let current = String::from_utf16_lossy(slice);
                GlobalUnlock(handle);
                current == expected
            })();

            if matches {
                let _ = EmptyClipboard();
            }
            CloseClipboard();
        }
    }
}

#[cfg(not(windows))]
mod win_clipboard {
    pub fn write_secret(_text: &str) -> Result<(), String> {
        Err("Native secure clipboard is only available on Windows".into())
    }
    pub fn clear_if_matches(_expected: &str) {}
}

pub(super) fn copy_secret_with_clear(secret: String, clear_secs: i64) -> Result<i64, String> {
    win_clipboard::write_secret(&secret)?;

    let gen_id = CLIPBOARD_GENERATION.fetch_add(1, Ordering::SeqCst) + 1;
    if clear_secs > 0 {
        let secret_copy = Zeroizing::new(secret);
        let delay = Duration::from_secs(clear_secs as u64);
        std::thread::spawn(move || {
            std::thread::sleep(delay);
            if CLIPBOARD_GENERATION.load(Ordering::SeqCst) == gen_id {
                win_clipboard::clear_if_matches(&secret_copy);
            }
        });
    }

    Ok(clear_secs)
}
