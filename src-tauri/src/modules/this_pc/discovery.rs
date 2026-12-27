use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use rusqlite::{params, Connection, OptionalExtension};
use tauri::{AppHandle, Manager, State};

use crate::core::db::{get_active_root_dir, normalize_win_path, AppState};
use crate::modules::explorer::{classify_file, format_modified, format_size};
use crate::modules::library::classify_library_bucket;

use super::dto::{
    DriveInfoDto, PcBreadcrumbDto, PcDirectorySnapshotDto, PcEntryDto, PcOverviewDto,
    PinnedFolderDto, QuickLocationDto,
};

const PINNED_FOLDERS_PREF_KEY: &str = "thisPcPinnedFolders";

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

pub(super) fn is_drive_root(p: &Path) -> bool {
    let norm = normalize_win_path(p);
    let trimmed = norm.trim().trim_end_matches(['\\', '/']);
    trimmed.len() == 2 && trimmed.as_bytes()[1] == b':'
}

pub(super) fn normalize_input_dir_path(raw: &str) -> PathBuf {
    let trimmed = raw.trim().trim_matches('"');
    if trimmed.len() == 2 && trimmed.as_bytes()[1] == b':' {
        return PathBuf::from(format!("{}\\", trimmed.to_uppercase()));
    }
    PathBuf::from(trimmed)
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

    let push_opt =
        |out: &mut Vec<QuickLocationDto>, id: &str, name: &str, kind: &str, p: Option<PathBuf>| {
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
    push_opt(
        &mut out,
        "aterves",
        "Aterves Root",
        "aterves",
        get_active_root_dir(),
    );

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
