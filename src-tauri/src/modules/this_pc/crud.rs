use std::fs::{self, OpenOptions};
use std::path::PathBuf;

use crate::core::db::{normalize_win_path, now_unix};
use crate::core::fs_ops::sanitize_filename;

use super::discovery::{is_drive_root, normalize_input_dir_path};
use super::dto::{PcBatchOpResultDto, PcBatchRenameEntry, PcBatchRenameResultDto};

#[cfg(target_os = "windows")]
fn send_to_windows_recycle_bin(paths: &[PathBuf]) -> Result<(), String> {
    use windows_sys::Win32::UI::Shell::{
        SHFileOperationW, FOF_ALLOWUNDO, FOF_NOCONFIRMATION, FOF_NOERRORUI, FOF_SILENT, FO_DELETE,
        SHFILEOPSTRUCTW,
    };

    let mut wide: Vec<u16> = Vec::new();
    for p in paths {
        let norm = normalize_win_path(p);
        wide.extend(norm.encode_utf16());
        wide.push(0);
    }
    wide.push(0); // double null terminator required by SHFileOperationW

    let mut op = SHFILEOPSTRUCTW {
        hwnd: std::ptr::null_mut(),
        wFunc: FO_DELETE,
        pFrom: wide.as_ptr(),
        pTo: std::ptr::null(),
        fFlags: (FOF_ALLOWUNDO | FOF_NOCONFIRMATION | FOF_SILENT | FOF_NOERRORUI) as u16,
        fAnyOperationsAborted: 0,
        hNameMappings: std::ptr::null_mut(),
        lpszProgressTitle: std::ptr::null(),
    };

    let code = unsafe { SHFileOperationW(&mut op) };
    if code != 0 {
        return Err(format!("Recycle Bin operation failed (code {code})"));
    }
    if op.fAnyOperationsAborted != 0 {
        return Err("Recycle Bin operation was aborted".into());
    }
    Ok(())
}

#[cfg(not(target_os = "windows"))]
fn send_to_windows_recycle_bin(_paths: &[PathBuf]) -> Result<(), String> {
    Err("Windows Recycle Bin is only supported on Windows".into())
}

#[tauri::command]
pub fn create_pc_folder(parent_path: String, name: String) -> Result<String, String> {
    let parent = normalize_input_dir_path(&parent_path);
    if !parent.is_dir() {
        return Err("Parent folder does not exist".into());
    }
    let clean = sanitize_filename(&name)?;
    let target = parent.join(&clean);
    if target.exists() {
        return Err("A file or folder with that name already exists".into());
    }
    fs::create_dir_all(&target).map_err(|e| format!("Failed to create folder: {e}"))?;
    Ok(normalize_win_path(&target))
}

#[tauri::command]
pub fn create_pc_file(parent_path: String, name: String) -> Result<String, String> {
    let parent = normalize_input_dir_path(&parent_path);
    if !parent.is_dir() {
        return Err("Parent folder does not exist".into());
    }
    let clean = sanitize_filename(&name)?;
    let target = parent.join(&clean);
    if target.exists() {
        return Err("A file or folder with that name already exists".into());
    }
    OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&target)
        .map_err(|e| format!("Failed to create file: {e}"))?;
    Ok(normalize_win_path(&target))
}

#[tauri::command]
pub fn rename_pc_item(path: String, new_name: String) -> Result<String, String> {
    let src = normalize_input_dir_path(&path);
    if !src.exists() {
        return Err("Item does not exist".into());
    }
    if is_drive_root(&src) {
        return Err("Cannot rename a drive root".into());
    }
    let clean = sanitize_filename(&new_name)?;
    let parent = src
        .parent()
        .ok_or_else(|| "Invalid item path".to_string())?;
    let dst = parent.join(&clean);
    if dst.exists() && dst != src {
        return Err("An item with that name already exists".into());
    }
    fs::rename(&src, &dst).map_err(|e| format!("Rename failed: {e}"))?;
    Ok(normalize_win_path(&dst))
}

#[tauri::command]
pub async fn batch_rename_pc_items(
    entries: Vec<PcBatchRenameEntry>,
) -> Result<PcBatchRenameResultDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut errors = Vec::new();
        let mut staged: Vec<(PathBuf, PathBuf, PathBuf, String)> = Vec::new();
        let ts = now_unix();

        for (idx, entry) in entries.into_iter().enumerate() {
            let src = normalize_input_dir_path(&entry.old_path);
            if !src.exists() {
                errors.push(format!("Missing: {}", entry.old_path));
                continue;
            }
            if is_drive_root(&src) {
                errors.push(format!("Cannot rename drive root: {}", entry.old_path));
                continue;
            }
            let clean = match sanitize_filename(&entry.new_name) {
                Ok(n) => n,
                Err(e) => {
                    errors.push(format!("{}: {e}", entry.old_path));
                    continue;
                }
            };
            let Some(parent) = src.parent() else {
                errors.push(format!("Invalid path: {}", entry.old_path));
                continue;
            };
            let final_dst = parent.join(&clean);
            if final_dst == src {
                continue;
            }
            let temp_dst = parent.join(format!(".aterves_tmp_rename_{ts}_{idx}_{clean}"));
            if let Err(e) = fs::rename(&src, &temp_dst) {
                errors.push(format!("{}: {e}", entry.old_path));
                continue;
            }
            staged.push((src, temp_dst, final_dst, clean));
        }

        let mut renamed_count = 0usize;
        for (orig_src, temp_dst, final_dst, clean) in staged {
            if final_dst.exists() {
                let _ = fs::rename(&temp_dst, &orig_src);
                errors.push(format!("Target already exists: {clean}"));
                continue;
            }
            match fs::rename(&temp_dst, &final_dst) {
                Ok(()) => renamed_count += 1,
                Err(e) => {
                    let _ = fs::rename(&temp_dst, &orig_src);
                    errors.push(format!("{clean}: {e}"));
                }
            }
        }

        Ok(PcBatchRenameResultDto {
            renamed_count,
            errors,
        })
    })
    .await
    .map_err(|e| format!("PC batch rename task failed: {e}"))?
}

#[tauri::command]
pub async fn trash_pc_items(paths: Vec<String>) -> Result<PcBatchOpResultDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut valid = Vec::new();
        let mut errors = Vec::new();

        for raw in paths {
            let p = normalize_input_dir_path(&raw);
            if !p.exists() {
                continue;
            }
            if is_drive_root(&p) {
                errors.push(format!("Refused to delete drive root: {raw}"));
                continue;
            }
            valid.push(p);
        }

        if valid.is_empty() {
            return Ok(PcBatchOpResultDto {
                ok_count: 0,
                errors,
            });
        }

        let count = valid.len();
        send_to_windows_recycle_bin(&valid)?;
        Ok(PcBatchOpResultDto {
            ok_count: count,
            errors,
        })
    })
    .await
    .map_err(|e| format!("PC recycle bin task failed: {e}"))?
}
