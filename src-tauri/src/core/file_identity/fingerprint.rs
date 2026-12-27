use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;
use std::sync::OnceLock;

use rusqlite::{params, Connection};
use serde::Serialize;
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Emitter};

use crate::core::db::normalize_win_path;

pub const FILE_MOVED_EVENT: &str = "aterves://file-moved";

static FILE_IDENTITY_APP_HANDLE: OnceLock<AppHandle> = OnceLock::new();

pub fn register_app_handle(app: AppHandle) {
    let _ = FILE_IDENTITY_APP_HANDLE.set(app);
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileMovedEventPayload {
    pub old_workspace_id: String,
    pub new_workspace_id: String,
    pub old_rel_path: String,
    pub new_rel_path: String,
    pub old_abs_path: String,
    pub new_abs_path: String,
}

pub const QUICK_HASH_MIN_BYTES: u64 = 64;
pub const QUICK_HASH_CHUNK_BYTES: usize = 64 * 1024;

#[derive(Debug, Clone)]
pub struct FileFingerprint {
    pub fs_id: String,
    pub size_bytes: i64,
    pub quick_hash: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RelinkedRecordDto {
    pub file_id: String,
    pub workspace_id: String,
    pub old_rel_path: String,
    pub new_rel_path: String,
    pub matched_by: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RelinkCandidateDto {
    pub workspace_id: String,
    pub workspace_name: String,
    pub rel_path: String,
    pub name: String,
    pub match_kind: String, // "fs_id" | "content_hash" | "same_name"
    pub cross_workspace: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UnlinkedFileRecordDto {
    pub id: String,
    pub workspace_id: String,
    pub rel_path: String,
    pub name: String,
    pub tags: Vec<String>,
    pub note: String,
    pub virtual_folder: String,
    pub missing_since: i64,
    pub reason: String, // "missing" | "ambiguous_duplicate" | "path_conflict"
    pub newly_missing: bool,
    pub suggestions: Vec<RelinkCandidateDto>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReconcileConflictDto {
    pub file_id: String,
    pub old_rel_path: String,
    pub target_rel_path: String,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReconcileResultDto {
    pub workspace_id: String,
    pub relinked: Vec<RelinkedRecordDto>,
    pub unlinked: Vec<UnlinkedFileRecordDto>,
    pub conflicts: Vec<ReconcileConflictDto>,
    pub pruned_empty_count: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WatcherRenameSummaryEvent {
    pub workspace_id: String,
    pub relinked: Vec<RelinkedRecordDto>,
    pub conflicts: Vec<ReconcileConflictDto>,
}

/// Checks if a Windows file is an offline/cloud-only placeholder (e.g., OneDrive Files On-Demand)
/// so we never accidentally trigger a network download while computing quick hashes.
pub fn is_cloud_placeholder(path: &Path) -> bool {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::ffi::OsStrExt;
        use windows_sys::Win32::Storage::FileSystem::{GetFileAttributesW, INVALID_FILE_ATTRIBUTES};

        const FILE_ATTR_OFFLINE: u32 = 0x0000_1000;
        const FILE_ATTR_RECALL_ON_OPEN: u32 = 0x0004_0000;
        const FILE_ATTR_RECALL_ON_DATA_ACCESS: u32 = 0x0040_0000;

        let wide: Vec<u16> = path
            .as_os_str()
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();
        let attrs = unsafe { GetFileAttributesW(wide.as_ptr()) };
        if attrs == INVALID_FILE_ATTRIBUTES {
            return false;
        }
        (attrs & (FILE_ATTR_OFFLINE | FILE_ATTR_RECALL_ON_OPEN | FILE_ATTR_RECALL_ON_DATA_ACCESS))
            != 0
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = path;
        false
    }
}

/// Queries the stable NTFS `(volume_serial:file_index)` using metadata-only access (`desired_access = 0`)
/// so it never triggers read locks, doesn't modify timestamps, and doesn't hydrate cloud stubs.
pub fn get_fs_id(path: &Path) -> Option<String> {
    #[cfg(target_os = "windows")]
    {
        use std::mem::MaybeUninit;
        use std::os::windows::ffi::OsStrExt;
        use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
        use windows_sys::Win32::Storage::FileSystem::{
            CreateFileW, GetFileInformationByHandle, BY_HANDLE_FILE_INFORMATION,
            FILE_FLAG_BACKUP_SEMANTICS, FILE_SHARE_DELETE, FILE_SHARE_READ, FILE_SHARE_WRITE,
            OPEN_EXISTING,
        };

        let wide: Vec<u16> = path
            .as_os_str()
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();

        let handle = unsafe {
            CreateFileW(
                wide.as_ptr(),
                0,
                FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
                std::ptr::null(),
                OPEN_EXISTING,
                FILE_FLAG_BACKUP_SEMANTICS,
                std::ptr::null_mut(),
            )
        };

        if handle == INVALID_HANDLE_VALUE || handle.is_null() {
            return None;
        }

        let mut info = MaybeUninit::<BY_HANDLE_FILE_INFORMATION>::zeroed();
        let ok = unsafe { GetFileInformationByHandle(handle, info.as_mut_ptr()) };
        unsafe {
            CloseHandle(handle);
        }

        if ok == 0 {
            return None;
        }

        let info = unsafe { info.assume_init() };
        if info.dwVolumeSerialNumber == 0
            || (info.nFileIndexHigh == 0 && info.nFileIndexLow == 0)
        {
            return None;
        }

        Some(format!(
            "{:08x}:{:08x}{:08x}",
            info.dwVolumeSerialNumber, info.nFileIndexHigh, info.nFileIndexLow
        ))
    }
    #[cfg(not(target_os = "windows"))]
    {
        use std::os::unix::fs::MetadataExt;
        let meta = fs::symlink_metadata(path).ok()?;
        let dev = meta.dev();
        let ino = meta.ino();
        if ino == 0 {
            return None;
        }
        Some(format!("{dev:x}:{ino:x}"))
    }
}

/// Computes a fast partial SHA-256 fingerprint (size + first 64 KB + middle 64 KB + last 64 KB).
/// Returns `None` for files smaller than 64 bytes or offline cloud placeholders.
pub fn compute_quick_hash(path: &Path, size_bytes: u64) -> Option<String> {
    if size_bytes < QUICK_HASH_MIN_BYTES || is_cloud_placeholder(path) {
        return None;
    }

    let mut file = File::open(path).ok()?;
    let mut hasher = Sha256::new();
    hasher.update(size_bytes.to_le_bytes());

    let full_threshold = (QUICK_HASH_CHUNK_BYTES as u64) * 3;
    let mut buf = vec![0u8; QUICK_HASH_CHUNK_BYTES];

    if size_bytes <= full_threshold {
        let mut total = 0u64;
        loop {
            let n = file.read(&mut buf).ok()?;
            if n == 0 {
                break;
            }
            hasher.update(&buf[..n]);
            total += n as u64;
        }
        if total != size_bytes {
            return None;
        }
    } else {
        file.read_exact(&mut buf).ok()?;
        hasher.update(&buf);

        let mid_offset = (size_bytes / 2).saturating_sub((QUICK_HASH_CHUNK_BYTES / 2) as u64);
        file.seek(SeekFrom::Start(mid_offset)).ok()?;
        file.read_exact(&mut buf).ok()?;
        hasher.update(&buf);

        let tail_offset = size_bytes.saturating_sub(QUICK_HASH_CHUNK_BYTES as u64);
        file.seek(SeekFrom::Start(tail_offset)).ok()?;
        file.read_exact(&mut buf).ok()?;
        hasher.update(&buf);
    }

    let digest = hasher.finalize();
    let mut hex = String::with_capacity(digest.len() * 2);
    for byte in digest {
        use std::fmt::Write as _;
        let _ = write!(&mut hex, "{byte:02x}");
    }
    Some(hex)
}

/// Captures `(fs_id, size_bytes, quick_hash)` for a concrete file or folder.
pub fn capture_fingerprint(path: &Path, include_hash: bool) -> Option<FileFingerprint> {
    let meta = fs::symlink_metadata(path).ok()?;
    if meta.file_type().is_symlink() {
        return None;
    }
    let is_dir = meta.is_dir();
    let size_bytes = if is_dir { 0i64 } else { meta.len() as i64 };
    let fs_id = get_fs_id(path).unwrap_or_default();
    let quick_hash = if !is_dir && include_hash {
        compute_quick_hash(path, meta.len()).unwrap_or_default()
    } else {
        String::new()
    };

    Some(FileFingerprint {
        fs_id,
        size_bytes,
        quick_hash,
    })
}

/// Stamps a `files` row with the current disk fingerprint and clears `missing_since`.
pub fn stamp_file_fingerprint(conn: &Connection, file_id: &str, full_path: &Path) {
    if let Some(fp) = capture_fingerprint(full_path, true) {
        let _ = conn.execute(
            "UPDATE files
             SET fs_id = ?1, size_bytes = ?2, quick_hash = ?3, missing_since = 0
             WHERE id = ?4",
            params![fp.fs_id, fp.size_bytes, fp.quick_hash, file_id],
        );
    }
}

/// Updates core secondary caches (PDF/DOCX text caches) and emits a generic
/// `aterves://file-moved` event so installed plugins can update file references.
pub fn rewrite_related_file_paths(
    conn: &Connection,
    old_workspace_id: &str,
    new_workspace_id: &str,
    old_rel: &str,
    new_rel: &str,
    old_abs: &Path,
    new_abs: &Path,
) {
    let old_abs_str = normalize_win_path(old_abs);
    let new_abs_str = normalize_win_path(new_abs);
    let old_abs_fwd = old_abs_str.replace('\\', "/");

    let _ = conn.execute(
        "UPDATE OR IGNORE pdf_text_cache SET file_path = ?1 WHERE file_path = ?2 OR file_path = ?3",
        params![&new_abs_str, &old_abs_str, &old_abs_fwd],
    );
    let _ = conn.execute(
        "UPDATE OR IGNORE docx_text_cache SET file_path = ?1 WHERE file_path = ?2 OR file_path = ?3",
        params![&new_abs_str, &old_abs_str, &old_abs_fwd],
    );

    if let Some(app) = FILE_IDENTITY_APP_HANDLE.get() {
        let _ = app.emit(
            FILE_MOVED_EVENT,
            FileMovedEventPayload {
                old_workspace_id: old_workspace_id.to_string(),
                new_workspace_id: new_workspace_id.to_string(),
                old_rel_path: old_rel.to_string(),
                new_rel_path: new_rel.to_string(),
                old_abs_path: old_abs_str,
                new_abs_path: new_abs_str,
            },
        );
    }
}

pub fn has_meaningful_metadata(
    tags_json: &str,
    note: &str,
    virtual_folder: &str,
    ai_tag_status: &str,
) -> bool {
    let tags: Vec<String> = serde_json::from_str(tags_json).unwrap_or_default();
    !tags.is_empty()
        || !note.trim().is_empty()
        || !virtual_folder.trim().is_empty()
        || ai_tag_status == "done"
}
