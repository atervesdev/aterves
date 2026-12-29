use std::fs;
use std::io::Write;
use std::process::Command;

use tauri::{AppHandle, Emitter, State};

use crate::core::db::{now_unix, AppState};
use crate::modules::explorer::{
    build_item_dto, get_workspace_root, safe_join_rel, WorkspaceItemDto,
};
use crate::core::media_core::JobProgressEvent;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

fn validate_filename(filename: &str) -> Result<String, String> {
    let clean = filename.trim();
    if clean.is_empty()
        || clean.contains('/')
        || clean.contains('\\')
        || clean == "."
        || clean == ".."
    {
        return Err("Invalid filename".into());
    }
    Ok(clean.to_string())
}

fn decode_base64(input: &str) -> Result<Vec<u8>, String> {
    let cleaned: Vec<u8> = input
        .bytes()
        .filter(|b| !b.is_ascii_whitespace())
        .collect();
    if cleaned.len() % 4 != 0 {
        return Err("Invalid base64 length".into());
    }
    let val = |c: u8| -> Result<u8, String> {
        match c {
            b'A'..=b'Z' => Ok(c - b'A'),
            b'a'..=b'z' => Ok(c - b'a' + 26),
            b'0'..=b'9' => Ok(c - b'0' + 52),
            b'+' => Ok(62),
            b'/' => Ok(63),
            _ => Err(format!("Invalid base64 character: {}", c as char)),
        }
    };

    let mut out = Vec::with_capacity((cleaned.len() / 4) * 3);
    for chunk in cleaned.chunks(4) {
        let a = val(chunk[0])?;
        let b = val(chunk[1])?;
        out.push((a << 2) | (b >> 4));
        if chunk[2] != b'=' {
            let c = val(chunk[2])?;
            out.push((b << 4) | (c >> 2));
            if chunk[3] != b'=' {
                let d = val(chunk[3])?;
                out.push((c << 6) | d);
            }
        }
    }
    Ok(out)
}

#[tauri::command]
pub fn create_file_with_content(
    state: State<'_, AppState>,
    workspace_id: String,
    rel_dir: String,
    filename: String,
    content: String,
) -> Result<WorkspaceItemDto, String> {
    let clean = validate_filename(&filename)?;
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let root = get_workspace_root(&conn, &workspace_id)?;
    let dir_path = safe_join_rel(&root, &rel_dir)?;
    let file_path = dir_path.join(&clean);

    if file_path.exists() {
        return Err("File already exists".into());
    }

    let mut file = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&file_path)
        .map_err(|e| format!("failed to create file: {e}"))?;

    file.write_all(content.as_bytes())
        .map_err(|e| format!("failed to write file content: {e}"))?;

    build_item_dto(&conn, &workspace_id, &rel_dir, &file_path, 0)
}

#[tauri::command]
pub fn save_clipboard_image(
    state: State<'_, AppState>,
    workspace_id: String,
    rel_dir: String,
    filename: String,
    base64_data: String,
) -> Result<WorkspaceItemDto, String> {
    let clean = validate_filename(&filename)?;
    let raw_b64 = match base64_data.find(",") {
        Some(idx) if base64_data[..idx].contains("base64") => &base64_data[idx + 1..],
        _ => base64_data.as_str(),
    };
    let bytes = decode_base64(raw_b64)?;

    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let root = get_workspace_root(&conn, &workspace_id)?;
    let dir_path = safe_join_rel(&root, &rel_dir)?;
    let file_path = dir_path.join(&clean);

    if file_path.exists() {
        return Err("File already exists".into());
    }

    fs::write(&file_path, &bytes).map_err(|e| format!("failed to write image: {e}"))?;
    build_item_dto(&conn, &workspace_id, &rel_dir, &file_path, 0)
}

#[tauri::command]
pub fn download_url_to_file(
    app: AppHandle,
    state: State<'_, AppState>,
    workspace_id: String,
    rel_dir: String,
    url: String,
    filename: String,
) -> Result<WorkspaceItemDto, String> {
    let clean_url = url.trim();
    if !clean_url.starts_with("http://") && !clean_url.starts_with("https://") {
        return Err("Only http:// and https:// URLs are supported".into());
    }
    let clean_name = validate_filename(&filename)?;

    let (dir_path, file_path) = {
        let conn = state.db.lock().map_err(|e| e.to_string())?;
        let root = get_workspace_root(&conn, &workspace_id)?;
        let dir = safe_join_rel(&root, &rel_dir)?;
        let dest = dir.join(&clean_name);
        if dest.exists() {
            return Err("File already exists".into());
        }
        (dir, dest)
    };
    let _ = dir_path;

    let job_id = format!("dl-{}", now_unix());
    let dest_str = file_path.to_string_lossy().to_string();

    let _ = app.emit(
        "aterves://job-progress",
        JobProgressEvent {
            id: job_id.clone(),
            target_file: clean_name.clone(),
            output_path: dest_str.clone(),
            progress: 25,
            status: "running".into(),
            detail: Some("downloading...".into()),
        },
    );

    let mut cmd = Command::new("curl");
    cmd.args(["-fsSL", "--max-time", "60", "-o", &dest_str, clean_url]);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let out = match cmd.output() {
        Ok(o) => o,
        Err(e) => {
            let err_msg = format!("failed to run curl: {e}");
            let _ = app.emit(
                "aterves://job-progress",
                JobProgressEvent {
                    id: job_id,
                    target_file: clean_name,
                    output_path: dest_str,
                    progress: 0,
                    status: "error".into(),
                    detail: Some(err_msg.clone()),
                },
            );
            return Err(err_msg);
        }
    };

    if !out.status.success() {
        let _ = fs::remove_file(&file_path);
        let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
        let err_msg = if stderr.is_empty() {
            "Download failed".to_string()
        } else {
            stderr
        };
        let _ = app.emit(
            "aterves://job-progress",
            JobProgressEvent {
                id: job_id,
                target_file: clean_name,
                output_path: dest_str,
                progress: 0,
                status: "error".into(),
                detail: Some(err_msg.clone()),
            },
        );
        return Err(err_msg);
    }

    let _ = app.emit(
        "aterves://job-progress",
        JobProgressEvent {
            id: job_id,
            target_file: clean_name,
            output_path: dest_str,
            progress: 100,
            status: "done".into(),
            detail: Some("downloaded".into()),
        },
    );

    let conn = state.db.lock().map_err(|e| e.to_string())?;
    build_item_dto(&conn, &workspace_id, &rel_dir, &file_path, 0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validate_filename_rejects_traversal_and_empty() {
        assert_eq!(validate_filename("  note.md  ").unwrap(), "note.md");
        assert!(validate_filename("").is_err());
        assert!(validate_filename(".").is_err());
        assert!(validate_filename("..").is_err());
        assert!(validate_filename("a/b.txt").is_err());
        assert!(validate_filename(r"a\b.txt").is_err());
    }

    #[test]
    fn decode_base64_handles_crlf_and_padding() {
        assert_eq!(decode_base64("aGVsbG8=").unwrap(), b"hello");
        assert_eq!(decode_base64("aGVs\r\nbG8=\r\n").unwrap(), b"hello");
        assert_eq!(decode_base64("YWJj").unwrap(), b"abc");
        assert!(decode_base64("abc").is_err());
        assert!(decode_base64("!!!=").is_err());
    }
}
