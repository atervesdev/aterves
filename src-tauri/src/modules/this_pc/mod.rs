use std::fs::{self, OpenOptions};
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, State};

use crate::core::db::{get_active_root_dir, normalize_win_path, now_unix, AppState};
use crate::core::fs_ops::{copy_path_with_progress, move_path_with_progress};
use crate::modules::explorer::{
    build_item_dto, classify_file, clean_virtual_path, format_modified, format_size,
    get_workspace_root, is_virtual_workspace, normalize_rel_path, safe_join_rel,
};
use crate::modules::library::{
    classify_library_bucket, resolve_bucket_root, unique_numbered_path_in_dir, MovedToLibraryDto,
};

const PINNED_FOLDERS_PREF_KEY: &str = "thisPcPinnedFolders";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DriveInfoDto {
    pub letter: String,
    pub path: String,
    pub label: String,
    pub drive_type: String, // "fixed" | "removable" | "network" | "optical" | "ram" | "unknown"
    pub total_bytes: u64,
    pub free_bytes: u64,
    pub used_bytes: u64,
    pub used_percent: f64,
    pub total_label: String,
    pub free_label: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QuickLocationDto {
    pub id: String,
    pub name: String,
    pub path: String,
    pub exists: bool,
    pub kind: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PinnedFolderDto {
    pub path: String,
    pub label: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PcOverviewDto {
    pub drives: Vec<DriveInfoDto>,
    pub quick_access: Vec<QuickLocationDto>,
    pub pinned_folders: Vec<PinnedFolderDto>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PcBatchRenameEntry {
    pub old_path: String,
    pub new_name: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PcBatchRenameResultDto {
    pub renamed_count: usize,
    pub errors: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TransferPcItemResultDto {
    pub status: String,
    pub dest_path: Option<String>,
    pub existing_name: Option<String>,
    pub suggested_name: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PcBreadcrumbDto {
    pub label: String,
    pub path: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PcEntryDto {
    pub name: String,
    pub ext: String,
    pub category: String,
    pub path: String,
    pub is_dir: bool,
    pub is_hidden: bool,
    pub size_bytes: u64,
    pub size_label: String,
    pub modified: String,
    pub modified_unix: i64,
    pub library_bucket: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PcDirectorySnapshotDto {
    pub path: String,
    pub parent_path: Option<String>,
    pub breadcrumbs: Vec<PcBreadcrumbDto>,
    pub items: Vec<PcEntryDto>,
    pub hidden_count: usize,
    pub skipped_unreadable: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TransferPcToWorkspaceResultDto {
    pub status: String, // "ok" | "conflict"
    pub rel_path: Option<String>,
    pub existing_name: Option<String>,
    pub suggested_name: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PcBatchOpResultDto {
    pub ok_count: usize,
    pub errors: Vec<String>,
}

fn format_drive_size(bytes: u64) -> String {
    const KB: f64 = 1024.0;
    const MB: f64 = KB * 1024.0;
    const GB: f64 = MB * 1024.0;
    const TB: f64 = GB * 1024.0;
    let b = bytes as f64;
    if b >= TB {
        format!("{:.2} TB", b / TB)
    } else if b >= GB {
        format!("{:.1} GB", b / GB)
    } else if b >= MB {
        format!("{:.1} MB", b / MB)
    } else {
        format_size(bytes, false)
    }
}

fn is_drive_root(p: &Path) -> bool {
    let norm = normalize_win_path(p);
    let trimmed = norm.trim().trim_end_matches(['\\', '/']);
    trimmed.len() == 2 && trimmed.as_bytes()[1] == b':'
}

fn sanitize_single_name(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed == "." || trimmed == ".." {
        return Err("Invalid name".into());
    }
    if trimmed.chars().any(|c| {
        matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|') || c.is_control()
    }) {
        return Err("Name contains invalid filename characters".into());
    }
    Ok(trimmed.to_string())
}

fn is_hidden_entry(name: &str, meta: &fs::Metadata) -> bool {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::fs::MetadataExt;
        const FILE_ATTRIBUTE_HIDDEN: u32 = 0x0000_0002;
        const FILE_ATTRIBUTE_SYSTEM: u32 = 0x0000_0004;
        let attrs = meta.file_attributes();
        if (attrs & (FILE_ATTRIBUTE_HIDDEN | FILE_ATTRIBUTE_SYSTEM)) != 0 {
            return true;
        }
    }
    let _ = meta;
    let lower = name.to_lowercase();
    name.starts_with('.') || lower == "desktop.ini" || lower == "thumbs.db"
}

#[cfg(target_os = "windows")]
fn enumerate_windows_drives() -> Vec<DriveInfoDto> {
    use windows_sys::Win32::Storage::FileSystem::{
        GetDiskFreeSpaceExW, GetDriveTypeW, GetLogicalDrives, GetVolumeInformationW,
    };

    const DRIVE_REMOVABLE: u32 = 2;
    const DRIVE_FIXED: u32 = 3;
    const DRIVE_REMOTE: u32 = 4;
    const DRIVE_CDROM: u32 = 5;
    const DRIVE_RAMDISK: u32 = 6;

    let mask = unsafe { GetLogicalDrives() };
    let mut drives = Vec::new();

    for bit in 0..26u32 {
        if (mask & (1 << bit)) == 0 {
            continue;
        }
        let letter_char = (b'A' + bit as u8) as char;
        let letter = format!("{letter_char}:");
        let root_str = format!("{letter_char}:\\");
        let wide_root: Vec<u16> = root_str.encode_utf16().chain(std::iter::once(0)).collect();

        let dtype_code = unsafe { GetDriveTypeW(wide_root.as_ptr()) };
        let drive_type = match dtype_code {
            DRIVE_FIXED => "fixed",
            DRIVE_REMOVABLE => "removable",
            DRIVE_REMOTE => "network",
            DRIVE_CDROM => "optical",
            DRIVE_RAMDISK => "ram",
            _ => "unknown",
        }
        .to_string();

        // Volume label
        let mut vol_buf = [0u16; 261];
        let mut serial: u32 = 0;
        let mut max_comp: u32 = 0;
        let mut fs_flags: u32 = 0;
        let vol_ok = unsafe {
            GetVolumeInformationW(
                wide_root.as_ptr(),
                vol_buf.as_mut_ptr(),
                vol_buf.len() as u32,
                &mut serial,
                &mut max_comp,
                &mut fs_flags,
                std::ptr::null_mut(),
                0,
            )
        };
        let label = if vol_ok != 0 {
            let len = vol_buf.iter().position(|&c| c == 0).unwrap_or(0);
            String::from_utf16_lossy(&vol_buf[..len]).trim().to_string()
        } else {
            String::new()
        };

        // Disk free / total bytes
        let mut avail: u64 = 0;
        let mut total: u64 = 0;
        let mut total_free: u64 = 0;
        let space_ok = unsafe {
            GetDiskFreeSpaceExW(
                wide_root.as_ptr(),
                &mut avail,
                &mut total,
                &mut total_free,
            )
        };
        let (total_bytes, free_bytes) = if space_ok != 0 {
            (total, avail)
        } else {
            (0, 0)
        };
        let used_bytes = total_bytes.saturating_sub(free_bytes);
        let used_percent = if total_bytes > 0 {
            ((used_bytes as f64 / total_bytes as f64) * 100.0).clamp(0.0, 100.0)
        } else {
            0.0
        };

        let display_label = if !label.is_empty() {
            label
        } else {
            match drive_type.as_str() {
                "removable" => "Removable Drive".to_string(),
                "network" => "Network Drive".to_string(),
                "optical" => "Optical Drive".to_string(),
                _ => "Local Disk".to_string(),
            }
        };

        drives.push(DriveInfoDto {
            letter,
            path: root_str,
            label: display_label,
            drive_type,
            total_bytes,
            free_bytes,
            used_bytes,
            used_percent,
            total_label: if total_bytes > 0 {
                format_drive_size(total_bytes)
            } else {
                "—".to_string()
            },
            free_label: if total_bytes > 0 {
                format_drive_size(free_bytes)
            } else {
                "—".to_string()
            },
        });
    }

    drives
}

#[cfg(not(target_os = "windows"))]
fn enumerate_windows_drives() -> Vec<DriveInfoDto> {
    vec![DriveInfoDto {
        letter: "/".to_string(),
        path: "/".to_string(),
        label: "Root".to_string(),
        drive_type: "fixed".to_string(),
        total_bytes: 0,
        free_bytes: 0,
        used_bytes: 0,
        used_percent: 0.0,
        total_label: "—".to_string(),
        free_label: "—".to_string(),
    }]
}

fn load_pinned_folders(conn: &Connection) -> Vec<PinnedFolderDto> {
    let raw: Option<String> = conn
        .query_row(
            "SELECT value FROM preferences WHERE key = ?1",
            params![PINNED_FOLDERS_PREF_KEY],
            |row| row.get(0),
        )
        .optional()
        .ok()
        .flatten();
    raw.and_then(|s| serde_json::from_str::<Vec<PinnedFolderDto>>(&s).ok())
        .unwrap_or_default()
}

fn save_pinned_folders(conn: &Connection, pins: &[PinnedFolderDto]) -> Result<(), String> {
    let json = serde_json::to_string(pins).map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO preferences(key, value) VALUES(?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![PINNED_FOLDERS_PREF_KEY, json],
    )
    .map_err(|e| format!("failed to save pinned folders: {e}"))?;
    Ok(())
}

fn build_quick_locations(app: &AppHandle) -> Vec<QuickLocationDto> {
    let profile = std::env::var("USERPROFILE").ok().map(PathBuf::from);
    let mut out = Vec::new();

    let push_opt = |out: &mut Vec<QuickLocationDto>, id: &str, name: &str, kind: &str, p: Option<PathBuf>| {
        if let Some(dir) = p {
            let norm = normalize_win_path(&dir);
            out.push(QuickLocationDto {
                id: id.to_string(),
                name: name.to_string(),
                exists: dir.is_dir(),
                path: norm,
                kind: kind.to_string(),
            });
        }
    };

    push_opt(
        &mut out,
        "desktop",
        "Desktop",
        "desktop",
        app.path()
            .desktop_dir()
            .ok()
            .or_else(|| profile.as_ref().map(|p| p.join("Desktop"))),
    );
    push_opt(
        &mut out,
        "documents",
        "Documents",
        "documents",
        app.path()
            .document_dir()
            .ok()
            .or_else(|| profile.as_ref().map(|p| p.join("Documents"))),
    );
    push_opt(
        &mut out,
        "downloads",
        "Downloads",
        "downloads",
        app.path()
            .download_dir()
            .ok()
            .or_else(|| profile.as_ref().map(|p| p.join("Downloads"))),
    );
    push_opt(
        &mut out,
        "pictures",
        "Pictures",
        "pictures",
        app.path()
            .picture_dir()
            .ok()
            .or_else(|| profile.as_ref().map(|p| p.join("Pictures"))),
    );
    push_opt(
        &mut out,
        "videos",
        "Videos",
        "videos",
        app.path()
            .video_dir()
            .ok()
            .or_else(|| profile.as_ref().map(|p| p.join("Videos"))),
    );
    push_opt(
        &mut out,
        "music",
        "Music",
        "music",
        app.path()
            .audio_dir()
            .ok()
            .or_else(|| profile.as_ref().map(|p| p.join("Music"))),
    );
    push_opt(&mut out, "home", "User Profile", "home", profile);
    push_opt(&mut out, "atelier", "Atelier Root", "atelier", get_active_root_dir());

    out
}

fn build_breadcrumbs(dir: &Path) -> Vec<PcBreadcrumbDto> {
    let norm = normalize_win_path(dir);
    let clean = norm.replace('/', "\\");
    let mut crumbs = Vec::new();

    if clean.len() >= 2 && clean.as_bytes()[1] == b':' {
        let drive_prefix = format!("{}\\", &clean[..2].to_uppercase());
        crumbs.push(PcBreadcrumbDto {
            label: clean[..2].to_uppercase(),
            path: drive_prefix.clone(),
        });
        let rest = clean[2..].trim_start_matches('\\');
        let mut acc = drive_prefix;
        for part in rest.split('\\').filter(|s| !s.is_empty()) {
            if !acc.ends_with('\\') {
                acc.push('\\');
            }
            acc.push_str(part);
            crumbs.push(PcBreadcrumbDto {
                label: part.to_string(),
                path: acc.clone(),
            });
        }
    } else if !clean.is_empty() {
        crumbs.push(PcBreadcrumbDto {
            label: clean.clone(),
            path: clean,
        });
    }

    crumbs
}

fn normalize_input_dir_path(raw: &str) -> PathBuf {
    let trimmed = raw.trim().trim_matches('"');
    if trimmed.len() == 2 && trimmed.as_bytes()[1] == b':' {
        return PathBuf::from(format!("{}\\", trimmed.to_uppercase()));
    }
    PathBuf::from(trimmed)
}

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
pub async fn list_pc_overview(app: AppHandle) -> Result<PcOverviewDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let drives = enumerate_windows_drives();
        let quick_access = build_quick_locations(&app);
        let pinned_folders = {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            load_pinned_folders(&conn)
        };
        Ok(PcOverviewDto {
            drives,
            quick_access,
            pinned_folders,
        })
    })
    .await
    .map_err(|e| format!("PC overview task failed: {e}"))?
}

#[tauri::command]
pub async fn list_pc_directory(
    path: String,
    show_hidden: Option<bool>,
) -> Result<PcDirectorySnapshotDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let target = normalize_input_dir_path(&path);
        if !target.exists() {
            return Err(format!("Folder does not exist: {}", target.display()));
        }
        if !target.is_dir() {
            return Err(format!("Path is not a directory: {}", target.display()));
        }

        let include_hidden = show_hidden.unwrap_or(false);
        let norm_path = normalize_win_path(&target);
        let parent_path = if is_drive_root(&target) {
            None
        } else {
            target.parent().map(normalize_win_path)
        };
        let breadcrumbs = build_breadcrumbs(&target);

        let read = fs::read_dir(&target).map_err(|e| format!("Cannot open folder: {e}"))?;
        let mut items = Vec::new();
        let mut hidden_count = 0usize;
        let mut skipped_unreadable = 0usize;

        for entry_res in read {
            let Ok(entry) = entry_res else {
                skipped_unreadable += 1;
                continue;
            };
            let p = entry.path();
            let name = entry.file_name().to_string_lossy().to_string();
            let Ok(meta) = fs::metadata(&p) else {
                skipped_unreadable += 1;
                continue;
            };

            let hidden = is_hidden_entry(&name, &meta);
            if hidden {
                hidden_count += 1;
                if !include_hidden {
                    continue;
                }
            }

            let is_dir = meta.is_dir();
            let ext_lower = if is_dir {
                "dir".to_string()
            } else {
                p.extension()
                    .map(|e| e.to_string_lossy().to_lowercase())
                    .unwrap_or_else(|| "file".to_string())
            };
            let category = classify_file(&ext_lower, is_dir).to_string();
            let size_bytes = if is_dir { 0 } else { meta.len() };
            let modified_unix = meta
                .modified()
                .ok()
                .and_then(|st| st.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_secs() as i64)
                .unwrap_or(0);
            let library_bucket = if is_dir {
                None
            } else {
                classify_library_bucket(&ext_lower).map(|b| b.to_string())
            };

            items.push(PcEntryDto {
                name,
                ext: ext_lower.to_uppercase(),
                category,
                path: normalize_win_path(&p),
                is_dir,
                is_hidden: hidden,
                size_bytes,
                size_label: format_size(size_bytes, is_dir),
                modified: format_modified(&meta),
                modified_unix,
                library_bucket,
            });
        }

        items.sort_by(|a, b| {
            b.is_dir
                .cmp(&a.is_dir)
                .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
        });

        Ok(PcDirectorySnapshotDto {
            path: norm_path,
            parent_path,
            breadcrumbs,
            items,
            hidden_count,
            skipped_unreadable,
        })
    })
    .await
    .map_err(|e| format!("PC directory listing task failed: {e}"))?
}

#[tauri::command]
pub fn create_pc_folder(parent_path: String, name: String) -> Result<String, String> {
    let parent = normalize_input_dir_path(&parent_path);
    if !parent.is_dir() {
        return Err("Parent folder does not exist".into());
    }
    let clean = sanitize_single_name(&name)?;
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
    let clean = sanitize_single_name(&name)?;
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
    let clean = sanitize_single_name(&new_name)?;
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
            let clean = match sanitize_single_name(&entry.new_name) {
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
            let temp_dst = parent.join(format!(".atelier_tmp_rename_{ts}_{idx}_{clean}"));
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
pub async fn transfer_path_to_pc_dir(
    app: AppHandle,
    source_path: String,
    dest_dir: String,
    copy_mode: bool,
    conflict_strategy: Option<String>,
) -> Result<TransferPcItemResultDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let dest = normalize_input_dir_path(&dest_dir);
        if !dest.is_dir() {
            return Err("Destination folder does not exist".into());
        }
        let src = normalize_input_dir_path(&source_path);
        if !src.exists() {
            return Err("Source item no longer exists on disk".into());
        }
        if is_drive_root(&src) {
            return Err("Cannot move or copy a drive root".into());
        }

        let dest_lower = normalize_win_path(&dest)
            .trim_end_matches(['\\', '/'])
            .to_lowercase();
        let src_lower = normalize_win_path(&src)
            .trim_end_matches(['\\', '/'])
            .to_lowercase();

        if src.is_dir() && (dest_lower == src_lower || dest_lower.starts_with(&format!("{src_lower}\\")))
        {
            return Err("Cannot place a folder inside itself".into());
        }

        let name = src
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .ok_or_else(|| "Invalid source filename".to_string())?;

        if !copy_mode {
            if let Some(p) = src.parent() {
                let p_lower = normalize_win_path(p)
                    .trim_end_matches(['\\', '/'])
                    .to_lowercase();
                if p_lower == dest_lower {
                    return Ok(TransferPcItemResultDto {
                        status: "ok".to_string(),
                        dest_path: Some(normalize_win_path(&src)),
                        existing_name: None,
                        suggested_name: None,
                    });
                }
            }
        }

        let direct_dest = dest.join(&name);
        let strategy = conflict_strategy
            .as_deref()
            .unwrap_or("ask")
            .trim()
            .to_lowercase();

        let target = if direct_dest.exists() {
            match strategy.as_str() {
                "replace" => {
                    if direct_dest == src {
                        return Ok(TransferPcItemResultDto {
                            status: "ok".to_string(),
                            dest_path: Some(normalize_win_path(&src)),
                            existing_name: None,
                            suggested_name: None,
                        });
                    }
                    if direct_dest.is_dir() {
                        fs::remove_dir_all(&direct_dest)
                            .map_err(|e| format!("Failed to replace existing folder: {e}"))?;
                    } else {
                        fs::remove_file(&direct_dest)
                            .map_err(|e| format!("Failed to replace existing file: {e}"))?;
                    }
                    direct_dest
                }
                "rename" => unique_numbered_path_in_dir(&dest, &name).1,
                _ => {
                    let (suggested_name, _) = unique_numbered_path_in_dir(&dest, &name);
                    return Ok(TransferPcItemResultDto {
                        status: "conflict".to_string(),
                        dest_path: None,
                        existing_name: Some(name),
                        suggested_name: Some(suggested_name),
                    });
                }
            }
        } else {
            direct_dest
        };

        if copy_mode {
            copy_path_with_progress(&app, &src, &target, "Copying")?;
        } else {
            move_path_with_progress(&app, &src, &target)?;
        }

        Ok(TransferPcItemResultDto {
            status: "ok".to_string(),
            dest_path: Some(normalize_win_path(&target)),
            existing_name: None,
            suggested_name: None,
        })
    })
    .await
    .map_err(|e| format!("PC transfer task failed: {e}"))?
}

#[tauri::command]
pub async fn copy_or_move_pc_items(
    app: AppHandle,
    source_paths: Vec<String>,
    dest_dir: String,
    copy_mode: bool,
) -> Result<PcBatchOpResultDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let dest = normalize_input_dir_path(&dest_dir);
        if !dest.is_dir() {
            return Err("Destination folder does not exist".into());
        }
        let dest_lower = normalize_win_path(&dest)
            .trim_end_matches(['\\', '/'])
            .to_lowercase();

        let mut ok_count = 0usize;
        let mut errors = Vec::new();

        for raw in source_paths {
            let src = normalize_input_dir_path(&raw);
            if !src.exists() {
                errors.push(format!("Missing: {raw}"));
                continue;
            }
            if is_drive_root(&src) {
                errors.push(format!("Cannot move or copy drive root: {raw}"));
                continue;
            }
            let src_lower = normalize_win_path(&src)
                .trim_end_matches(['\\', '/'])
                .to_lowercase();
            if src.is_dir()
                && (dest_lower == src_lower || dest_lower.starts_with(&format!("{src_lower}\\")))
            {
                errors.push(format!("Cannot place folder inside itself: {}", src.display()));
                continue;
            }

            let Some(name_os) = src.file_name() else {
                errors.push(format!("Invalid source path: {raw}"));
                continue;
            };
            let name = name_os.to_string_lossy().to_string();

            if !copy_mode {
                if let Some(p) = src.parent() {
                    let p_lower = normalize_win_path(p)
                        .trim_end_matches(['\\', '/'])
                        .to_lowercase();
                    if p_lower == dest_lower {
                        continue;
                    }
                }
            }

            let (_, target) = unique_numbered_path_in_dir(&dest, &name);
            let res = if copy_mode {
                copy_path_with_progress(&app, &src, &target, "Copying")
            } else {
                move_path_with_progress(&app, &src, &target)
            };
            match res {
                Ok(()) => ok_count += 1,
                Err(e) => errors.push(format!("{name}: {e}")),
            }
        }

        Ok(PcBatchOpResultDto { ok_count, errors })
    })
    .await
    .map_err(|e| format!("PC batch transfer task failed: {e}"))?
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

#[tauri::command]
pub async fn transfer_pc_to_workspace(
    app: AppHandle,
    source_path: String,
    workspace_id: String,
    target_rel_dir: String,
    copy_mode: bool,
    conflict_strategy: Option<String>,
) -> Result<TransferPcToWorkspaceResultDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let src = normalize_input_dir_path(&source_path);
        if !src.exists() {
            return Err("Source item no longer exists on disk".into());
        }
        if is_drive_root(&src) {
            return Err("Cannot transfer an entire drive root".into());
        }
        let name = src
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .ok_or_else(|| "Invalid filename".to_string())?;

        // Briefly read workspace root under lock, then drop lock before any disk transfer
        let (ws_root, is_virtual) = {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            (
                get_workspace_root(&conn, &workspace_id)?,
                is_virtual_workspace(&conn, &workspace_id),
            )
        };

        let dest_dir = if is_virtual {
            ws_root.clone()
        } else {
            safe_join_rel(&ws_root, &target_rel_dir)?
        };
        if !dest_dir.is_dir() {
            return Err("Target workspace folder does not exist".into());
        }

        let src_lower = normalize_win_path(&src)
            .trim_end_matches(['\\', '/'])
            .to_lowercase();
        let dst_lower = normalize_win_path(&dest_dir)
            .trim_end_matches(['\\', '/'])
            .to_lowercase();
        if src.is_dir() && (dst_lower == src_lower || dst_lower.starts_with(&format!("{src_lower}\\")))
        {
            return Err("Cannot transfer a folder into itself".into());
        }

        let direct_dest = dest_dir.join(&name);
        let strategy = conflict_strategy
            .as_deref()
            .unwrap_or("ask")
            .trim()
            .to_lowercase();

        let (final_name, dest_full) = if direct_dest.exists() {
            match strategy.as_str() {
                "replace" => {
                    if direct_dest.is_dir() {
                        fs::remove_dir_all(&direct_dest)
                            .map_err(|e| format!("failed to replace existing folder: {e}"))?;
                    } else {
                        fs::remove_file(&direct_dest)
                            .map_err(|e| format!("failed to replace existing file: {e}"))?;
                    }
                    (name.clone(), direct_dest)
                }
                "rename" => unique_numbered_path_in_dir(&dest_dir, &name),
                _ => {
                    let (suggested_name, _) = unique_numbered_path_in_dir(&dest_dir, &name);
                    return Ok(TransferPcToWorkspaceResultDto {
                        status: "conflict".to_string(),
                        rel_path: None,
                        existing_name: Some(name),
                        suggested_name: Some(suggested_name),
                    });
                }
            }
        } else {
            (name.clone(), direct_dest)
        };

        if copy_mode {
            copy_path_with_progress(&app, &src, &dest_full, "Copying")?;
        } else {
            move_path_with_progress(&app, &src, &dest_full)?;
        }

        let out_rel_path = if is_virtual {
            let target_vdir = clean_virtual_path(&target_rel_dir);
            if !dest_full.is_dir() {
                let conn = state.db.lock().map_err(|e| e.to_string())?;
                if let Ok(dto) = build_item_dto(&conn, &workspace_id, "", &dest_full, 0) {
                    if !target_vdir.is_empty() {
                        let _ = conn.execute(
                            "UPDATE files SET virtual_folder = ?1, updated_at = ?2 WHERE id = ?3",
                            params![&target_vdir, now_unix(), &dto.id],
                        );
                    }
                }
            }
            final_name
        } else {
            normalize_rel_path(&target_rel_dir, &final_name)
        };

        Ok(TransferPcToWorkspaceResultDto {
            status: "ok".to_string(),
            rel_path: Some(out_rel_path),
            existing_name: None,
            suggested_name: None,
        })
    })
    .await
    .map_err(|e| format!("PC-to-workspace transfer task failed: {e}"))?
}

#[tauri::command]
pub async fn transfer_pc_to_library(
    app: AppHandle,
    source_path: String,
    target_bucket: Option<String>,
    copy_mode: Option<bool>,
) -> Result<MovedToLibraryDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let src = normalize_input_dir_path(&source_path);
        if !src.exists() {
            return Err("Source item no longer exists on disk".into());
        }
        if is_drive_root(&src) {
            return Err("Cannot transfer a drive root into Library".into());
        }
        let name = src
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .ok_or_else(|| "Invalid filename".to_string())?;

        let resolved_bucket = match target_bucket.filter(|b| !b.trim().is_empty()) {
            Some(b) => b,
            None => {
                if src.is_dir() {
                    return Err("Pick a Library bucket (Documents/Pictures/Audio/Videos) for folders".into());
                }
                let ext_lower = src
                    .extension()
                    .map(|e| e.to_string_lossy().to_lowercase())
                    .unwrap_or_default();
                classify_library_bucket(&ext_lower)
                    .ok_or_else(|| {
                        format!(
                            "File format '.{ext_lower}' does not match Documents, Pictures, Audio, or Videos"
                        )
                    })?
                    .to_string()
            }
        };

        let (norm_bucket, bucket_root) = resolve_bucket_root(&resolved_bucket)?;
        let (final_name, dest_full) = unique_numbered_path_in_dir(&bucket_root, &name);

        if copy_mode.unwrap_or(false) {
            copy_path_with_progress(&app, &src, &dest_full, "Copying")?;
        } else {
            move_path_with_progress(&app, &src, &dest_full)?;
        }

        Ok(MovedToLibraryDto {
            bucket: norm_bucket.to_string(),
            final_name,
            dest_path: normalize_win_path(&dest_full),
        })
    })
    .await
    .map_err(|e| format!("PC-to-library transfer task failed: {e}"))?
}

#[tauri::command]
pub fn pin_pc_folder(
    state: State<'_, AppState>,
    path: String,
    label: Option<String>,
) -> Result<Vec<PinnedFolderDto>, String> {
    let dir = normalize_input_dir_path(&path);
    if !dir.is_dir() {
        return Err("Folder does not exist".into());
    }
    let norm = normalize_win_path(&dir);
    let norm_lower = norm.trim_end_matches(['\\', '/']).to_lowercase();
    let derived_label = label
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| {
            dir.file_name()
                .map(|n| n.to_string_lossy().to_string())
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| norm.clone())
        });

    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let mut pins = load_pinned_folders(&conn);
    if !pins
        .iter()
        .any(|p| p.path.trim_end_matches(['\\', '/']).to_lowercase() == norm_lower)
    {
        pins.push(PinnedFolderDto {
            path: norm,
            label: derived_label,
        });
        save_pinned_folders(&conn, &pins)?;
    }
    Ok(pins)
}

#[tauri::command]
pub fn unpin_pc_folder(
    state: State<'_, AppState>,
    path: String,
) -> Result<Vec<PinnedFolderDto>, String> {
    let target_lower = path.trim().trim_end_matches(['\\', '/']).to_lowercase();
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let mut pins = load_pinned_folders(&conn);
    pins.retain(|p| p.path.trim_end_matches(['\\', '/']).to_lowercase() != target_lower);
    save_pinned_folders(&conn, &pins)?;
    Ok(pins)
}
