#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;
#[cfg(target_os = "windows")]
use std::path::Path;
#[cfg(target_os = "windows")]
use std::process::Command;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[tauri::command]
pub fn open_with_default(path: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        Command::new("cmd")
            .args(["/C", "start", "", &path])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("failed to open file: {e}"))?;
        return Ok(());
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = path;
        Err("Unsupported platform".into())
    }
}

#[cfg(target_os = "windows")]
fn resolve_default_browser_exe() -> Option<String> {
    use winreg::enums::{HKEY_CLASSES_ROOT, HKEY_CURRENT_USER};
    use winreg::RegKey;

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let user_choice = hkcu
        .open_subkey(
            r"Software\Microsoft\Windows\Shell\Associations\UrlAssociations\https\UserChoice",
        )
        .ok()?;
    let prog_id: String = user_choice.get_value("ProgId").ok()?;

    let hkcr = RegKey::predef(HKEY_CLASSES_ROOT);
    let cmd_key = hkcr
        .open_subkey(format!(r"{prog_id}\shell\open\command"))
        .ok()?;
    let cmd_line: String = cmd_key.get_value("").ok()?;
    let trimmed = cmd_line.trim();

    if let Some(rest) = trimmed.strip_prefix('"') {
        let end = rest.find('"')?;
        Some(rest[..end].to_string())
    } else {
        trimmed.split_whitespace().next().map(|s| s.to_string())
    }
}

#[tauri::command]
pub fn open_in_browser(path: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let normalized = path.replace('\\', "/");
        let encoded = normalized
            .replace('%', "%25")
            .replace(' ', "%20")
            .replace('#', "%23");
        let file_url = if encoded.starts_with('/') {
            format!("file://{encoded}")
        } else {
            format!("file:///{encoded}")
        };

        if let Some(browser_exe) = resolve_default_browser_exe() {
            if Command::new(&browser_exe).arg(&file_url).spawn().is_ok() {
                return Ok(());
            }
        }

        // Fallback to Windows shell open
        Command::new("cmd")
            .args(["/C", "start", "", &file_url])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("failed to open in browser: {e}"))?;
        return Ok(());
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = path;
        Err("Unsupported platform".into())
    }
}

#[tauri::command]
pub fn reveal_in_explorer(path: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let p = Path::new(&path);
        if p.is_file() {
            Command::new("explorer")
                .arg(format!("/select,{path}"))
                .spawn()
                .map_err(|e| format!("failed to reveal in explorer: {e}"))?;
        } else {
            Command::new("explorer")
                .arg(&path)
                .spawn()
                .map_err(|e| format!("failed to open explorer: {e}"))?;
        }
        return Ok(());
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = path;
        Err("Unsupported platform".into())
    }
}

#[tauri::command]
pub fn open_in_terminal(path: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let p = Path::new(&path);
        let dir = if p.is_file() {
            p.parent().unwrap_or(p)
        } else {
            p
        };
        let dir_str = dir.to_string_lossy().to_string();

        // Prefer Windows Terminal (wt.exe), fallback to PowerShell
        if Command::new("wt.exe")
            .args(["-d", &dir_str])
            .spawn()
            .is_ok()
        {
            return Ok(());
        }

        Command::new("cmd")
            .args([
                "/C",
                "start",
                "powershell.exe",
                "-NoExit",
                "-Command",
                &format!("Set-Location -LiteralPath '{}'", dir_str.replace('\'', "''")),
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("failed to open terminal: {e}"))?;
        return Ok(());
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = path;
        Err("Unsupported platform".into())
    }
}
