use std::collections::{HashMap, HashSet};
use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};

use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use sha2::{Digest, Sha256};

use crate::core::db::{normalize_win_path, now_unix, resolve_stored_path};
use crate::modules::explorer::{
    get_workspace_root, safe_join_rel, walk_workspace_entries,
};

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
                0, // Metadata-only open: works even on locked files
                FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
                std::ptr::null(),
                OPEN_EXISTING,
                FILE_FLAG_BACKUP_SEMANTICS, // Required to open directories as well as files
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
            // File changed mid-read; avoid storing a torn fingerprint
            return None;
        }
    } else {
        // 1. Head 64 KB
        file.read_exact(&mut buf).ok()?;
        hasher.update(&buf);

        // 2. Middle 64 KB
        let mid_offset = (size_bytes / 2).saturating_sub((QUICK_HASH_CHUNK_BYTES / 2) as u64);
        file.seek(SeekFrom::Start(mid_offset)).ok()?;
        file.read_exact(&mut buf).ok()?;
        hasher.update(&buf);

        // 3. Tail 64 KB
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
/// Skips symlinks to remain safe against cycles/junctions.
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

/// Updates secondary tables that store direct file paths (`expenses.receipt_path`,
/// `color_palettes.source_file`, and PDF/DOCX text caches) whenever a file is moved or relinked.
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
    let new_abs_fwd = new_abs_str.replace('\\', "/");

    // 1. Expenses receipts (isolated expenses plugin.db + best-effort legacy fallback on conn)
    crate::modules::expenses::rewrite_receipt_paths_for_active_root(
        old_workspace_id,
        new_workspace_id,
        old_rel,
        new_rel,
        &old_abs_str,
        &new_abs_str,
        &old_abs_fwd,
    );
    let _ = conn.execute(
        "UPDATE expenses
         SET receipt_path = ?1, receipt_workspace_id = ?2
         WHERE receipt_workspace_id = ?3 AND receipt_path = ?4",
        params![new_rel, new_workspace_id, old_workspace_id, old_rel],
    );
    let _ = conn.execute(
        "UPDATE expenses
         SET receipt_path = ?1, receipt_workspace_id = ?2
         WHERE receipt_path = ?3 OR receipt_path = ?4",
        params![&new_abs_str, new_workspace_id, &old_abs_str, &old_abs_fwd],
    );

    // 2. Color palettes source_file (isolated swatches plugin.db + best-effort legacy fallback on conn)
    crate::modules::swatches::rewrite_source_file_paths_for_active_root(
        old_workspace_id,
        old_rel,
        new_rel,
        &old_abs_str,
        &new_abs_str,
        &old_abs_fwd,
    );
    let _ = conn.execute(
        "UPDATE color_palettes
         SET source_file = ?1
         WHERE workspace_id = ?2 AND source_file = ?3",
        params![new_rel, old_workspace_id, old_rel],
    );
    let _ = conn.execute(
        "UPDATE color_palettes
         SET source_file = ?1
         WHERE source_file = ?2 OR source_file = ?3",
        params![&new_abs_str, &old_abs_str, &old_abs_fwd],
    );

    // 3. PDF & DOCX text caches (keyed by file_path)
    let _ = conn.execute(
        "UPDATE OR IGNORE pdf_text_cache SET file_path = ?1 WHERE file_path = ?2 OR file_path = ?3",
        params![&new_abs_str, &old_abs_str, &old_abs_fwd],
    );
    let _ = conn.execute(
        "UPDATE OR IGNORE docx_text_cache SET file_path = ?1 WHERE file_path = ?2 OR file_path = ?3",
        params![&new_abs_str, &old_abs_str, &old_abs_fwd],
    );
    let _ = new_abs_fwd;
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

fn rel_path_from_abs(root: &Path, abs: &Path) -> Option<String> {
    if let Ok(rel) = abs.strip_prefix(root) {
        let s = rel.to_string_lossy().replace('\\', "/");
        let clean = s.trim().trim_matches('/').to_string();
        if !clean.is_empty() {
            return Some(clean);
        }
        return None;
    }
    // Case-insensitive fallback on Windows
    let root_norm = normalize_win_path(root);
    let abs_norm = normalize_win_path(abs);
    let root_lower = root_norm.to_lowercase();
    let abs_lower = abs_norm.to_lowercase();
    if abs_lower.starts_with(&root_lower) {
        let rest = abs_norm[root_norm.len()..]
            .trim_start_matches(['\\', '/'])
            .replace('\\', "/");
        if !rest.is_empty() {
            return Some(rest);
        }
    }
    None
}

/// Chains rapid consecutive renames (`a -> b`, `b -> c`) into `a -> c` before checking disk.
fn collapse_rename_pairs(pairs: Vec<(PathBuf, PathBuf)>) -> Vec<(PathBuf, PathBuf)> {
    let mut out: Vec<(PathBuf, PathBuf)> = Vec::new();
    for (old_p, new_p) in pairs {
        if old_p == new_p {
            continue;
        }
        if let Some(prev) = out.iter_mut().find(|(_, dst)| *dst == old_p) {
            prev.1 = new_p;
        } else {
            out.push((old_p, new_p));
        }
    }
    out.retain(|(src, dst)| src != dst);
    out
}

/// Applies live OS watcher rename pairs `(old_abs, new_abs)` safely to SQLite.
/// - No-op if `old_rel` isn't in `files` (e.g. unindexed file or already updated by in-app rename).
/// - Never overwrites an existing meaningful row at `new_rel`; reports a conflict instead.
pub fn apply_watcher_renames(
    conn: &mut Connection,
    workspace_id: &str,
    workspace_root: &Path,
    raw_pairs: Vec<(PathBuf, PathBuf)>,
) -> WatcherRenameSummaryEvent {
    let pairs = collapse_rename_pairs(raw_pairs);
    let mut relinked = Vec::new();
    let mut conflicts = Vec::new();

    if pairs.is_empty() {
        return WatcherRenameSummaryEvent {
            workspace_id: workspace_id.to_string(),
            relinked,
            conflicts,
        };
    }

    let now = now_unix();

    for (old_abs, new_abs) in pairs {
        let (Some(old_rel), Some(new_rel)) = (
            rel_path_from_abs(workspace_root, &old_abs),
            rel_path_from_abs(workspace_root, &new_abs),
        ) else {
            continue;
        };
        if old_rel == new_rel {
            continue;
        }
        // Verify disk state matches the rename (guards against stale/replayed events or atomic saves)
        if !new_abs.exists() || old_abs.exists() {
            continue;
        }

        let old_prefix = format!("{}/", old_rel.trim_end_matches('/'));
        let new_prefix = format!("{}/", new_rel.trim_end_matches('/'));

        // Check whether either the exact row or any descendant rows exist in SQLite
        let exact_row: Option<String> = conn
            .query_row(
                "SELECT id FROM files WHERE workspace_id = ?1 AND rel_path = ?2",
                params![workspace_id, &old_rel],
                |row| row.get(0),
            )
            .optional()
            .ok()
            .flatten();

        let descendants: Vec<(String, String)> = conn
            .prepare("SELECT id, rel_path FROM files WHERE workspace_id = ?1 AND rel_path LIKE ?2")
            .ok()
            .and_then(|mut stmt| {
                stmt.query_map(params![workspace_id, format!("{old_prefix}%")], |row| {
                    Ok((row.get(0)?, row.get(1)?))
                })
                .ok()
                .map(|rows| rows.filter_map(Result::ok).collect())
            })
            .unwrap_or_default();

        if exact_row.is_none() && descendants.is_empty() {
            // Unindexed file OR already moved in-app -> clean no-op
            continue;
        }

        // Handle exact file/folder row
        if let Some(file_id) = exact_row {
            let dest_existing: Option<(String, String, String, String, String)> = conn
                .query_row(
                    "SELECT id, tags_json, note, virtual_folder, ai_tag_status
                     FROM files WHERE workspace_id = ?1 AND rel_path = ?2",
                    params![workspace_id, &new_rel],
                    |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?)),
                )
                .optional()
                .ok()
                .flatten();

            let mut blocked = false;
            if let Some((dst_id, tags_json, note, vfolder, ai_status)) = dest_existing {
                if has_meaningful_metadata(&tags_json, &note, &vfolder, &ai_status) {
                    conflicts.push(ReconcileConflictDto {
                        file_id: file_id.clone(),
                        old_rel_path: old_rel.clone(),
                        target_rel_path: new_rel.clone(),
                        reason: "Destination path already has saved metadata".to_string(),
                    });
                    blocked = true;
                } else {
                    // Safe to clear an empty placeholder row at the destination
                    let _ = conn.execute("DELETE FROM files WHERE id = ?1", params![dst_id]);
                }
            }

            if !blocked {
                let fp = capture_fingerprint(&new_abs, true);
                let res = if let Some(fp) = fp {
                    conn.execute(
                        "UPDATE files
                         SET rel_path = ?1, fs_id = ?2, size_bytes = ?3, quick_hash = ?4,
                             missing_since = 0, updated_at = ?5
                         WHERE id = ?6",
                        params![&new_rel, fp.fs_id, fp.size_bytes, fp.quick_hash, now, &file_id],
                    )
                } else {
                    conn.execute(
                        "UPDATE files
                         SET rel_path = ?1, missing_since = 0, updated_at = ?2
                         WHERE id = ?3",
                        params![&new_rel, now, &file_id],
                    )
                };
                if res.is_ok() {
                    rewrite_related_file_paths(
                        conn,
                        workspace_id,
                        workspace_id,
                        &old_rel,
                        &new_rel,
                        &old_abs,
                        &new_abs,
                    );
                    relinked.push(RelinkedRecordDto {
                        file_id,
                        workspace_id: workspace_id.to_string(),
                        old_rel_path: old_rel.clone(),
                        new_rel_path: new_rel.clone(),
                        matched_by: "watcher_rename".to_string(),
                    });
                }
            }
        }

        // Handle descendants (when a folder is renamed or moved externally)
        for (child_id, child_old_rel) in descendants {
            let Some(suffix) = child_old_rel.strip_prefix(&old_prefix) else {
                continue;
            };
            let child_new_rel = format!("{new_prefix}{suffix}");
            let Ok(child_old_abs) = safe_join_rel(workspace_root, &child_old_rel) else {
                continue;
            };
            let Ok(child_new_abs) = safe_join_rel(workspace_root, &child_new_rel) else {
                continue;
            };

            let dest_existing: Option<(String, String, String, String, String)> = conn
                .query_row(
                    "SELECT id, tags_json, note, virtual_folder, ai_tag_status
                     FROM files WHERE workspace_id = ?1 AND rel_path = ?2",
                    params![workspace_id, &child_new_rel],
                    |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?)),
                )
                .optional()
                .ok()
                .flatten();

            if let Some((dst_id, tags_json, note, vfolder, ai_status)) = dest_existing {
                if has_meaningful_metadata(&tags_json, &note, &vfolder, &ai_status) {
                    conflicts.push(ReconcileConflictDto {
                        file_id: child_id,
                        old_rel_path: child_old_rel,
                        target_rel_path: child_new_rel,
                        reason: "Destination path already has saved metadata".to_string(),
                    });
                    continue;
                } else {
                    let _ = conn.execute("DELETE FROM files WHERE id = ?1", params![dst_id]);
                }
            }

            let fp = capture_fingerprint(&child_new_abs, true);
            let res = if let Some(fp) = fp {
                conn.execute(
                    "UPDATE files
                     SET rel_path = ?1, fs_id = ?2, size_bytes = ?3, quick_hash = ?4,
                         missing_since = 0, updated_at = ?5
                     WHERE id = ?6",
                    params![
                        &child_new_rel,
                        fp.fs_id,
                        fp.size_bytes,
                        fp.quick_hash,
                        now,
                        &child_id
                    ],
                )
            } else {
                conn.execute(
                    "UPDATE files
                     SET rel_path = ?1, missing_since = 0, updated_at = ?2
                     WHERE id = ?3",
                    params![&child_new_rel, now, &child_id],
                )
            };

            if res.is_ok() {
                rewrite_related_file_paths(
                    conn,
                    workspace_id,
                    workspace_id,
                    &child_old_rel,
                    &child_new_rel,
                    &child_old_abs,
                    &child_new_abs,
                );
                relinked.push(RelinkedRecordDto {
                    file_id: child_id,
                    workspace_id: workspace_id.to_string(),
                    old_rel_path: child_old_rel,
                    new_rel_path: child_new_rel,
                    matched_by: "watcher_rename".to_string(),
                });
            }
        }
    }

    WatcherRenameSummaryEvent {
        workspace_id: workspace_id.to_string(),
        relinked,
        conflicts,
    }
}

#[derive(Debug, Clone)]
struct DbFileRow {
    id: String,
    rel_path: String,
    tags_json: String,
    tags: Vec<String>,
    note: String,
    ai_tag_status: String,
    virtual_folder: String,
    fs_id: String,
    size_bytes: i64,
    quick_hash: String,
    missing_since: i64,
}

#[derive(Debug, Clone)]
struct DiskCandidate {
    name: String,
    rel_path: String,
    full_path: PathBuf,
    is_dir: bool,
    size_bytes: i64,
    fs_id: String,
    quick_hash: String,
}

struct OtherWorkspaceInfo {
    id: String,
    name: String,
    root: PathBuf,
    indexed_rel_paths: HashSet<String>,
}

/// Core reconciliation pass that NEVER holds the SQLite lock during disk I/O.
/// Takes a `with_db` closure so it can be called from both Tauri commands and unit tests.
pub fn reconcile_workspace_files_with_db<F>(
    workspace_id: &str,
    mut with_db: F,
) -> Result<ReconcileResultDto, String>
where
    F: FnMut(&mut dyn FnMut(&mut Connection) -> Result<(), String>) -> Result<(), String>,
{
    let mut root = PathBuf::new();
    let mut rows: Vec<DbFileRow> = Vec::new();
    let mut referenced_rels: HashSet<String> = HashSet::new();

    // 1. Snapshot DB rows briefly under lock
    with_db(&mut |conn| {
        root = get_workspace_root(conn, workspace_id)?;
        let mut stmt = conn
            .prepare(
                "SELECT id, rel_path, tags_json, note, ai_tag_status, virtual_folder,
                        fs_id, size_bytes, quick_hash, missing_since
                 FROM files WHERE workspace_id = ?1",
            )
            .map_err(|e| e.to_string())?;
        let mapped = stmt
            .query_map(params![workspace_id], |row| {
                let tags_json: String = row.get(2)?;
                let tags: Vec<String> = serde_json::from_str(&tags_json).unwrap_or_default();
                Ok(DbFileRow {
                    id: row.get(0)?,
                    rel_path: row.get(1)?,
                    tags_json,
                    tags,
                    note: row.get(3)?,
                    ai_tag_status: row.get(4)?,
                    virtual_folder: row.get(5)?,
                    fs_id: row.get(6)?,
                    size_bytes: row.get(7)?,
                    quick_hash: row.get(8)?,
                    missing_since: row.get(9)?,
                })
            })
            .map_err(|e| e.to_string())?;
        for r in mapped.flatten() {
            rows.push(r);
        }

        // Check secondary references (isolated expenses & swatches DBs + legacy fallback on conn)
        for p in crate::modules::expenses::collect_referenced_receipt_paths_for_active_root(
            workspace_id,
        ) {
            referenced_rels.insert(p);
        }
        for p in crate::modules::swatches::collect_referenced_palette_paths_for_active_root(
            workspace_id,
        ) {
            referenced_rels.insert(p);
        }
        if let Ok(mut estmt) = conn.prepare(
            "SELECT receipt_path FROM expenses WHERE receipt_workspace_id = ?1 AND receipt_path != ''",
        ) {
            if let Ok(erows) = estmt.query_map(params![workspace_id], |r| r.get::<_, String>(0)) {
                for p in erows.flatten() {
                    referenced_rels.insert(p);
                }
            }
        }
        if let Ok(mut pstmt) = conn.prepare(
            "SELECT source_file FROM color_palettes WHERE workspace_id = ?1 AND source_file != ''",
        ) {
            if let Ok(prows) = pstmt.query_map(params![workspace_id], |r| r.get::<_, String>(0)) {
                for p in prows.flatten() {
                    referenced_rels.insert(p);
                }
            }
        }
        Ok(())
    })?;

    if !root.is_dir() || rows.is_empty() {
        return Ok(ReconcileResultDto {
            workspace_id: workspace_id.to_string(),
            relinked: Vec::new(),
            unlinked: Vec::new(),
            conflicts: Vec::new(),
            pruned_empty_count: 0,
        });
    }

    // 2. Check disk presence WITHOUT holding SQLite lock
    let mut present_rel_set: HashSet<String> = HashSet::new();
    let mut fp_updates: Vec<(String, FileFingerprint, bool)> = Vec::new(); // (id, fp, clear_missing)
    let mut clear_missing_only: Vec<String> = Vec::new();
    let mut prune_empty_ids: Vec<String> = Vec::new();
    let mut orphans: Vec<DbFileRow> = Vec::new();

    for row in rows {
        let Ok(full) = safe_join_rel(&root, &row.rel_path) else {
            continue;
        };
        if let Ok(meta) = fs::symlink_metadata(&full) {
            if meta.file_type().is_symlink() {
                continue;
            }
            present_rel_set.insert(row.rel_path.clone());
            let is_dir = meta.is_dir();
            let disk_size = if is_dir { 0i64 } else { meta.len() as i64 };
            let needs_fp = row.fs_id.is_empty()
                || row.size_bytes < 0
                || row.size_bytes != disk_size
                || (!is_dir && disk_size >= QUICK_HASH_MIN_BYTES as i64 && row.quick_hash.is_empty());

            if needs_fp {
                if let Some(fp) = capture_fingerprint(&full, true) {
                    fp_updates.push((row.id, fp, row.missing_since != 0));
                } else if row.missing_since != 0 {
                    clear_missing_only.push(row.id);
                }
            } else if row.missing_since != 0 {
                clear_missing_only.push(row.id);
            }
        } else {
            let meaningful = has_meaningful_metadata(
                &row.tags_json,
                &row.note,
                &row.virtual_folder,
                &row.ai_tag_status,
            ) || referenced_rels.contains(&row.rel_path);

            if meaningful {
                orphans.push(row);
            } else {
                prune_empty_ids.push(row.id);
            }
        }
    }

    // Fast path: no meaningful orphans -> apply fingerprint backfills/prunes and exit (ZERO directory walk!)
    if orphans.is_empty() {
        let pruned_count = prune_empty_ids.len();
        if !fp_updates.is_empty() || !clear_missing_only.is_empty() || !prune_empty_ids.is_empty() {
            with_db(&mut |conn| {
                let tx = conn.transaction().map_err(|e| e.to_string())?;
                for (id, fp, _) in &fp_updates {
                    let _ = tx.execute(
                        "UPDATE files
                         SET fs_id = ?1, size_bytes = ?2, quick_hash = ?3, missing_since = 0
                         WHERE id = ?4",
                        params![&fp.fs_id, fp.size_bytes, &fp.quick_hash, id],
                    );
                }
                for id in &clear_missing_only {
                    let _ = tx.execute(
                        "UPDATE files SET missing_since = 0 WHERE id = ?1",
                        params![id],
                    );
                }
                for id in &prune_empty_ids {
                    let _ = tx.execute("DELETE FROM files WHERE id = ?1", params![id]);
                }
                tx.commit().map_err(|e| e.to_string())?;
                Ok(())
            })?;
        }
        return Ok(ReconcileResultDto {
            workspace_id: workspace_id.to_string(),
            relinked: Vec::new(),
            unlinked: Vec::new(),
            conflicts: Vec::new(),
            pruned_empty_count: pruned_count,
        });
    }

    // 3. Walk disk to collect unindexed candidates (without holding DB lock)
    let mut walked = Vec::new();
    walk_workspace_entries(&root, &root, "", 10, 12_000, &mut walked);

    let want_fs_id = orphans.iter().any(|o| !o.fs_id.is_empty());
    let orphan_sizes: HashSet<i64> = orphans
        .iter()
        .filter(|o| o.size_bytes >= QUICK_HASH_MIN_BYTES as i64 && !o.quick_hash.is_empty())
        .map(|o| o.size_bytes)
        .collect();

    let mut candidates: Vec<DiskCandidate> = Vec::new();
    for (name, rel_path, full_path, is_dir) in walked {
        if present_rel_set.contains(&rel_path) {
            continue;
        }
        let Ok(meta) = fs::symlink_metadata(&full_path) else {
            continue;
        };
        if meta.file_type().is_symlink() {
            continue;
        }
        let size_bytes = if is_dir { 0i64 } else { meta.len() as i64 };
        let fs_id = if want_fs_id {
            get_fs_id(&full_path).unwrap_or_default()
        } else {
            String::new()
        };
        let quick_hash = if !is_dir && orphan_sizes.contains(&size_bytes) {
            compute_quick_hash(&full_path, meta.len()).unwrap_or_default()
        } else {
            String::new()
        };
        candidates.push(DiskCandidate {
            name,
            rel_path,
            full_path,
            is_dir,
            size_bytes,
            fs_id,
            quick_hash,
        });
    }

    let mut orphan_consumed = vec![false; orphans.len()];
    let mut cand_consumed = vec![false; candidates.len()];
    let mut planned_relinks: Vec<(usize, usize, &'static str)> = Vec::new();
    let mut orphan_reasons: Vec<&'static str> = vec!["missing"; orphans.len()];
    let mut orphan_suggestions: Vec<Vec<RelinkCandidateDto>> = vec![Vec::new(); orphans.len()];

    // Fetch current workspace display name for suggestion DTOs
    let mut current_ws_name = String::new();
    let _ = with_db(&mut |conn| {
        current_ws_name = conn
            .query_row(
                "SELECT name FROM workspaces WHERE id = ?1",
                params![workspace_id],
                |r| r.get::<_, String>(0),
            )
            .unwrap_or_default();
        Ok(())
    });

    // Pass A: Exact 1-to-1 NTFS/inode `fs_id` match
    {
        let mut orphans_by_fs: HashMap<&str, Vec<usize>> = HashMap::new();
        for (i, o) in orphans.iter().enumerate() {
            if !o.fs_id.is_empty() {
                orphans_by_fs.entry(o.fs_id.as_str()).or_default().push(i);
            }
        }
        let mut cands_by_fs: HashMap<&str, Vec<usize>> = HashMap::new();
        for (j, c) in candidates.iter().enumerate() {
            if !c.fs_id.is_empty() {
                cands_by_fs.entry(c.fs_id.as_str()).or_default().push(j);
            }
        }

        for (fs_key, o_indices) in orphans_by_fs {
            if let Some(c_indices) = cands_by_fs.get(fs_key) {
                if o_indices.len() == 1 && c_indices.len() == 1 {
                    let oi = o_indices[0];
                    let ci = c_indices[0];
                    // Basic file-vs-dir guard if size_bytes > 0 (definitely a file)
                    if orphans[oi].size_bytes > 0 && candidates[ci].is_dir {
                        continue;
                    }
                    orphan_consumed[oi] = true;
                    cand_consumed[ci] = true;
                    planned_relinks.push((oi, ci, "fs_id"));
                } else {
                    // Ambiguous fs_id -> never guess
                    for &oi in &o_indices {
                        orphan_reasons[oi] = "ambiguous_duplicate";
                        for &ci in c_indices {
                            orphan_suggestions[oi].push(RelinkCandidateDto {
                                workspace_id: workspace_id.to_string(),
                                workspace_name: current_ws_name.clone(),
                                rel_path: candidates[ci].rel_path.clone(),
                                name: candidates[ci].name.clone(),
                                match_kind: "fs_id".to_string(),
                                cross_workspace: false,
                            });
                        }
                    }
                }
            }
        }
    }

    // Pass B: Exact 1-to-1 `(size_bytes, quick_hash)` match (for files >= 64 bytes)
    {
        let mut orphans_by_hash: HashMap<(i64, &str), Vec<usize>> = HashMap::new();
        for (i, o) in orphans.iter().enumerate() {
            if orphan_consumed[i] {
                continue;
            }
            if o.size_bytes >= QUICK_HASH_MIN_BYTES as i64 && !o.quick_hash.is_empty() {
                orphans_by_hash
                    .entry((o.size_bytes, o.quick_hash.as_str()))
                    .or_default()
                    .push(i);
            }
        }

        let mut cands_by_hash: HashMap<(i64, &str), Vec<usize>> = HashMap::new();
        for (j, c) in candidates.iter().enumerate() {
            if cand_consumed[j] || c.is_dir {
                continue;
            }
            if c.size_bytes >= QUICK_HASH_MIN_BYTES as i64 && !c.quick_hash.is_empty() {
                cands_by_hash
                    .entry((c.size_bytes, c.quick_hash.as_str()))
                    .or_default()
                    .push(j);
            }
        }

        for (key, o_indices) in orphans_by_hash {
            if let Some(c_indices) = cands_by_hash.get(&key) {
                if o_indices.len() == 1 && c_indices.len() == 1 {
                    let oi = o_indices[0];
                    let ci = c_indices[0];
                    orphan_consumed[oi] = true;
                    cand_consumed[ci] = true;
                    planned_relinks.push((oi, ci, "content_hash"));
                } else {
                    // Identical duplicate files -> DO NOT GUESS, attach as suggestions
                    for &oi in &o_indices {
                        orphan_reasons[oi] = "ambiguous_duplicate";
                        for &ci in c_indices {
                            if !orphan_suggestions[oi]
                                .iter()
                                .any(|s| !s.cross_workspace && s.rel_path == candidates[ci].rel_path)
                            {
                                orphan_suggestions[oi].push(RelinkCandidateDto {
                                    workspace_id: workspace_id.to_string(),
                                    workspace_name: current_ws_name.clone(),
                                    rel_path: candidates[ci].rel_path.clone(),
                                    name: candidates[ci].name.clone(),
                                    match_kind: "content_hash".to_string(),
                                    cross_workspace: false,
                                });
                            }
                        }
                    }
                }
            }
        }
    }

    // Pass C: Helpful manual suggestions for remaining unresolved orphans
    let unresolved_indices: Vec<usize> = (0..orphans.len())
        .filter(|&i| !orphan_consumed[i])
        .collect();

    if !unresolved_indices.is_empty() {
        // C1: Same-workspace same-filename suggestions (never auto-relinked)
        for &oi in &unresolved_indices {
            let old_name = Path::new(&orphans[oi].rel_path)
                .file_name()
                .map(|n| n.to_string_lossy().to_lowercase())
                .unwrap_or_default();
            if old_name.is_empty() {
                continue;
            }
            for (ci, c) in candidates.iter().enumerate() {
                if cand_consumed[ci] {
                    continue;
                }
                if c.name.to_lowercase() == old_name
                    && !orphan_suggestions[oi]
                        .iter()
                        .any(|s| !s.cross_workspace && s.rel_path == c.rel_path)
                {
                    orphan_suggestions[oi].push(RelinkCandidateDto {
                        workspace_id: workspace_id.to_string(),
                        workspace_name: current_ws_name.clone(),
                        rel_path: c.rel_path.clone(),
                        name: c.name.clone(),
                        match_kind: "same_name".to_string(),
                        cross_workspace: false,
                    });
                    if orphan_suggestions[oi].len() >= 6 {
                        break;
                    }
                }
            }
        }

        // C2: Cross-workspace suggestions (never auto-mutates other workspaces)
        let mut other_workspaces: Vec<OtherWorkspaceInfo> = Vec::new();
        let _ = with_db(&mut |conn| {
            let mut stmt = conn
                .prepare("SELECT id, name, path FROM workspaces WHERE id != ?1")
                .map_err(|e| e.to_string())?;
            let ws_rows: Vec<(String, String, String)> = stmt
                .query_map(params![workspace_id], |r| {
                    Ok((r.get(0)?, r.get(1)?, r.get(2)?))
                })
                .map_err(|e| e.to_string())?
                .filter_map(Result::ok)
                .collect();
            drop(stmt);

            for (oid, oname, opath) in ws_rows {
                let oroot = resolve_stored_path(&opath);
                if !oroot.is_dir() {
                    continue;
                }
                let mut indexed = HashSet::new();
                if let Ok(mut fstmt) = conn.prepare(
                    "SELECT rel_path FROM files WHERE workspace_id = ?1 AND missing_since = 0",
                ) {
                    if let Ok(frows) = fstmt.query_map(params![&oid], |r| r.get::<_, String>(0)) {
                        for rp in frows.flatten() {
                            indexed.insert(rp);
                        }
                    }
                }
                other_workspaces.push(OtherWorkspaceInfo {
                    id: oid,
                    name: oname,
                    root: oroot,
                    indexed_rel_paths: indexed,
                });
            }
            Ok(())
        });

        let want_other_fs: HashSet<&str> = unresolved_indices
            .iter()
            .filter_map(|&oi| {
                let id = orphans[oi].fs_id.as_str();
                if id.is_empty() { None } else { Some(id) }
            })
            .collect();
        let want_other_sizes: HashSet<i64> = unresolved_indices
            .iter()
            .filter(|&&oi| {
                orphans[oi].size_bytes >= QUICK_HASH_MIN_BYTES as i64
                    && !orphans[oi].quick_hash.is_empty()
            })
            .map(|&oi| orphans[oi].size_bytes)
            .collect();

        if !other_workspaces.is_empty() && (!want_other_fs.is_empty() || !want_other_sizes.is_empty()) {
            for ows in other_workspaces {
                let mut owalked = Vec::new();
                walk_workspace_entries(&ows.root, &ows.root, "", 8, 6_000, &mut owalked);
                for (name, rel_path, full_path, is_dir) in owalked {
                    if ows.indexed_rel_paths.contains(&rel_path) {
                        continue;
                    }
                    let Ok(meta) = fs::symlink_metadata(&full_path) else {
                        continue;
                    };
                    if meta.file_type().is_symlink() {
                        continue;
                    }
                    let size_bytes = if is_dir { 0i64 } else { meta.len() as i64 };
                    let fs_id = if !want_other_fs.is_empty() {
                        get_fs_id(&full_path).unwrap_or_default()
                    } else {
                        String::new()
                    };
                    let quick_hash = if !is_dir && want_other_sizes.contains(&size_bytes) {
                        compute_quick_hash(&full_path, meta.len()).unwrap_or_default()
                    } else {
                        String::new()
                    };

                    for &oi in &unresolved_indices {
                        let o = &orphans[oi];
                        let match_kind = if !o.fs_id.is_empty() && o.fs_id == fs_id {
                            Some("fs_id")
                        } else if !is_dir
                            && o.size_bytes >= QUICK_HASH_MIN_BYTES as i64
                            && o.size_bytes == size_bytes
                            && !o.quick_hash.is_empty()
                            && o.quick_hash == quick_hash
                        {
                            Some("content_hash")
                        } else {
                            None
                        };

                        if let Some(mk) = match_kind {
                            if !orphan_suggestions[oi]
                                .iter()
                                .any(|s| s.workspace_id == ows.id && s.rel_path == rel_path)
                            {
                                orphan_suggestions[oi].push(RelinkCandidateDto {
                                    workspace_id: ows.id.clone(),
                                    workspace_name: ows.name.clone(),
                                    rel_path: rel_path.clone(),
                                    name: name.clone(),
                                    match_kind: mk.to_string(),
                                    cross_workspace: true,
                                });
                            }
                        }
                    }
                }
            }
        }
    }

    // 4. Commit all updates in a single atomic SQLite transaction
    let now = now_unix();
    let mut relinked: Vec<RelinkedRecordDto> = Vec::new();
    let mut conflicts: Vec<ReconcileConflictDto> = Vec::new();
    let mut unlinked: Vec<UnlinkedFileRecordDto> = Vec::new();
    let pruned_empty_count = prune_empty_ids.len();

    with_db(&mut |conn| {
        let tx = conn.transaction().map_err(|e| e.to_string())?;

        for (id, fp, _) in &fp_updates {
            let _ = tx.execute(
                "UPDATE files
                 SET fs_id = ?1, size_bytes = ?2, quick_hash = ?3, missing_since = 0
                 WHERE id = ?4",
                params![&fp.fs_id, fp.size_bytes, &fp.quick_hash, id],
            );
        }
        for id in &clear_missing_only {
            let _ = tx.execute("UPDATE files SET missing_since = 0 WHERE id = ?1", params![id]);
        }
        for id in &prune_empty_ids {
            let _ = tx.execute("DELETE FROM files WHERE id = ?1", params![id]);
        }

        // Apply safe auto-relinks (re-checking destination inside transaction to prevent races)
        for &(oi, ci, matched_by) in &planned_relinks {
            let o = &orphans[oi];
            let c = &candidates[ci];

            let dest_existing: Option<(String, String, String, String, String)> = tx
                .query_row(
                    "SELECT id, tags_json, note, virtual_folder, ai_tag_status
                     FROM files WHERE workspace_id = ?1 AND rel_path = ?2",
                    params![workspace_id, &c.rel_path],
                    |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?)),
                )
                .optional()
                .ok()
                .flatten();

            if let Some((dst_id, tags_json, note, vfolder, ai_status)) = dest_existing {
                if has_meaningful_metadata(&tags_json, &note, &vfolder, &ai_status) {
                    conflicts.push(ReconcileConflictDto {
                        file_id: o.id.clone(),
                        old_rel_path: o.rel_path.clone(),
                        target_rel_path: c.rel_path.clone(),
                        reason: "Destination path already has saved metadata".to_string(),
                    });
                    // Mark orphan as unresolved conflict instead of overwriting
                    orphan_consumed[oi] = false;
                    orphan_reasons[oi] = "path_conflict";
                    orphan_suggestions[oi].push(RelinkCandidateDto {
                        workspace_id: workspace_id.to_string(),
                        workspace_name: current_ws_name.clone(),
                        rel_path: c.rel_path.clone(),
                        name: c.name.clone(),
                        match_kind: matched_by.to_string(),
                        cross_workspace: false,
                    });
                    continue;
                } else {
                    let _ = tx.execute("DELETE FROM files WHERE id = ?1", params![dst_id]);
                }
            }

            let fresh_fp = capture_fingerprint(&c.full_path, true);
            let (new_fs_id, new_size, new_hash) = match fresh_fp {
                Some(fp) => (fp.fs_id, fp.size_bytes, fp.quick_hash),
                None => (c.fs_id.clone(), c.size_bytes, c.quick_hash.clone()),
            };

            tx.execute(
                "UPDATE files
                 SET rel_path = ?1, fs_id = ?2, size_bytes = ?3, quick_hash = ?4,
                     missing_since = 0, updated_at = ?5
                 WHERE id = ?6",
                params![&c.rel_path, &new_fs_id, new_size, &new_hash, now, &o.id],
            )
            .map_err(|e| format!("failed to auto-relink file record: {e}"))?;

            if let Ok(old_abs) = safe_join_rel(&root, &o.rel_path) {
                rewrite_related_file_paths(
                    &tx,
                    workspace_id,
                    workspace_id,
                    &o.rel_path,
                    &c.rel_path,
                    &old_abs,
                    &c.full_path,
                );
            }

            relinked.push(RelinkedRecordDto {
                file_id: o.id.clone(),
                workspace_id: workspace_id.to_string(),
                old_rel_path: o.rel_path.clone(),
                new_rel_path: c.rel_path.clone(),
                matched_by: matched_by.to_string(),
            });
        }

        // Persist `missing_since` for unresolved orphans and build response list
        for (i, o) in orphans.iter().enumerate() {
            if orphan_consumed[i] {
                continue;
            }
            let newly_missing = o.missing_since == 0;
            let missing_since = if newly_missing {
                let _ = tx.execute(
                    "UPDATE files SET missing_since = ?1 WHERE id = ?2",
                    params![now, &o.id],
                );
                now
            } else {
                o.missing_since
            };

            let name = Path::new(&o.rel_path)
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_else(|| o.rel_path.clone());

            // Prioritize cross-workspace/content/fs_id suggestions over plain same_name
            let mut suggestions = orphan_suggestions[i].clone();
            suggestions.sort_by_key(|s| match s.match_kind.as_str() {
                "fs_id" => 0,
                "content_hash" => 1,
                _ => 2,
            });

            unlinked.push(UnlinkedFileRecordDto {
                id: o.id.clone(),
                workspace_id: workspace_id.to_string(),
                rel_path: o.rel_path.clone(),
                name,
                tags: o.tags.clone(),
                note: o.note.clone(),
                virtual_folder: o.virtual_folder.clone(),
                missing_since,
                reason: orphan_reasons[i].to_string(),
                newly_missing,
                suggestions,
            });
        }

        tx.commit().map_err(|e| e.to_string())?;
        Ok(())
    })?;

    unlinked.sort_by(|a, b| b.missing_since.cmp(&a.missing_since).then_with(|| a.rel_path.cmp(&b.rel_path)));

    Ok(ReconcileResultDto {
        workspace_id: workspace_id.to_string(),
        relinked,
        unlinked,
        conflicts,
        pruned_empty_count,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use uuid::Uuid;

    fn make_temp_dir(label: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("atelier_fid_{label}_{}", Uuid::now_v7()));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn setup_test_db(ws_id: &str, ws_root: &Path) -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "
            CREATE TABLE workspaces (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                jp_label TEXT NOT NULL DEFAULT '',
                path TEXT NOT NULL UNIQUE,
                memo TEXT NOT NULL DEFAULT '',
                created_at INTEGER NOT NULL
            );
            CREATE TABLE files (
                id TEXT PRIMARY KEY,
                workspace_id TEXT NOT NULL,
                rel_path TEXT NOT NULL,
                tags_json TEXT NOT NULL DEFAULT '[]',
                note TEXT NOT NULL DEFAULT '',
                media_json TEXT,
                updated_at INTEGER NOT NULL,
                ai_tag_status TEXT NOT NULL DEFAULT 'none',
                ai_tag_error TEXT NOT NULL DEFAULT '',
                ai_tag_attempts INTEGER NOT NULL DEFAULT 0,
                ai_tag_updated_at INTEGER NOT NULL DEFAULT 0,
                virtual_folder TEXT NOT NULL DEFAULT '',
                fs_id TEXT NOT NULL DEFAULT '',
                size_bytes INTEGER NOT NULL DEFAULT -1,
                quick_hash TEXT NOT NULL DEFAULT '',
                missing_since INTEGER NOT NULL DEFAULT 0,
                UNIQUE(workspace_id, rel_path)
            );
            CREATE TABLE expenses (
                id TEXT PRIMARY KEY,
                receipt_path TEXT NOT NULL DEFAULT '',
                receipt_workspace_id TEXT NOT NULL DEFAULT ''
            );
            CREATE TABLE color_palettes (
                id TEXT PRIMARY KEY,
                workspace_id TEXT NOT NULL DEFAULT '',
                source_file TEXT NOT NULL DEFAULT ''
            );
            CREATE TABLE pdf_text_cache (file_path TEXT PRIMARY KEY);
            CREATE TABLE docx_text_cache (file_path TEXT PRIMARY KEY);
            ",
        )
        .unwrap();
        conn.execute(
            "INSERT INTO workspaces(id, name, path, created_at) VALUES(?1, 'TestWS', ?2, 1)",
            params![ws_id, ws_root.to_string_lossy().to_string()],
        )
        .unwrap();
        conn
    }

    #[test]
    fn quick_hash_skips_tiny_files_and_hashes_normal_and_large() {
        let dir = make_temp_dir("qhash");
        let tiny = dir.join("tiny.txt");
        fs::write(&tiny, b"short").unwrap();
        assert!(compute_quick_hash(&tiny, 5).is_none());

        let normal = dir.join("normal.bin");
        let data = vec![42u8; 200];
        fs::write(&normal, &data).unwrap();
        let h1 = compute_quick_hash(&normal, data.len() as u64).unwrap();
        let h2 = compute_quick_hash(&normal, data.len() as u64).unwrap();
        assert_eq!(h1, h2);

        // Large file > 192KB: changing middle byte changes quick_hash
        let large = dir.join("large.bin");
        let mut big = vec![7u8; 300 * 1024];
        fs::write(&large, &big).unwrap();
        let hb1 = compute_quick_hash(&large, big.len() as u64).unwrap();
        big[150 * 1024] = 99;
        fs::write(&large, &big).unwrap();
        let hb2 = compute_quick_hash(&large, big.len() as u64).unwrap();
        assert_ne!(hb1, hb2);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn reconcile_auto_relinks_by_fs_id_and_preserves_id() {
        let dir = make_temp_dir("fsid");
        let orig = dir.join("alpha.txt");
        fs::write(&orig, "hello world this is a test file with enough bytes to fingerprint cleanly!").unwrap();

        let ws_id = "ws-1";
        let mut conn = setup_test_db(ws_id, &dir);
        let fp = capture_fingerprint(&orig, true).unwrap();
        conn.execute(
            "INSERT INTO files(id, workspace_id, rel_path, tags_json, note, updated_at, fs_id, size_bytes, quick_hash)
             VALUES('file-original-id', ?1, 'alpha.txt', '[\"DESIGN\"]', 'important', 1, ?2, ?3, ?4)",
            params![ws_id, fp.fs_id, fp.size_bytes, fp.quick_hash],
        )
        .unwrap();

        // Simulate external move AND edit while Atelier is closed
        let sub = dir.join("nested");
        fs::create_dir_all(&sub).unwrap();
        let moved = sub.join("beta_renamed.txt");
        fs::rename(&orig, &moved).unwrap();
        {
            let mut f = fs::OpenOptions::new().append(true).open(&moved).unwrap();
            writeln!(f, "edited after external move").unwrap();
        }

        let res = reconcile_workspace_files_with_db(ws_id, |f| f(&mut conn)).unwrap();
        assert_eq!(res.relinked.len(), 1);
        assert_eq!(res.relinked[0].file_id, "file-original-id");
        assert_eq!(res.relinked[0].new_rel_path, "nested/beta_renamed.txt");
        assert_eq!(res.relinked[0].matched_by, "fs_id");
        assert!(res.unlinked.is_empty());

        let (rel, note): (String, String) = conn
            .query_row(
                "SELECT rel_path, note FROM files WHERE id = 'file-original-id'",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap();
        assert_eq!(rel, "nested/beta_renamed.txt");
        assert_eq!(note, "important");

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn reconcile_flags_ambiguous_duplicates_without_guessing() {
        let dir = make_temp_dir("dup");
        let payload = "identical content repeated across two duplicate files for safety testing 1234567890";
        let copy1 = dir.join("copy1.txt");
        let copy2 = dir.join("copy2.txt");
        fs::write(&copy1, payload).unwrap();
        fs::write(&copy2, payload).unwrap();
        let qh = compute_quick_hash(&copy1, payload.len() as u64).unwrap();

        let ws_id = "ws-dup";
        let mut conn = setup_test_db(ws_id, &dir);
        // Simulate orphan with stale/different fs_id (cross-drive move) matching both copies by content_hash
        conn.execute(
            "INSERT INTO files(id, workspace_id, rel_path, tags_json, note, updated_at, fs_id, size_bytes, quick_hash)
             VALUES('file-dup-id', ?1, 'old.txt', '[\"KEEP\"]', 'do not guess', 1, 'deadbeef:00000001', ?2, ?3)",
            params![ws_id, payload.len() as i64, qh],
        )
        .unwrap();

        let res = reconcile_workspace_files_with_db(ws_id, |f| f(&mut conn)).unwrap();
        assert!(res.relinked.is_empty());
        assert_eq!(res.unlinked.len(), 1);
        assert_eq!(res.unlinked[0].reason, "ambiguous_duplicate");
        assert_eq!(res.unlinked[0].suggestions.len(), 2);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn reconcile_suggests_cross_workspace_match_without_auto_mutating() {
        let dir_a = make_temp_dir("ws_a");
        let dir_b = make_temp_dir("ws_b");
        let orig = dir_a.join("spec.md");
        let payload = "cross workspace document content with enough bytes to compute quick hash cleanly!";
        fs::write(&orig, payload).unwrap();

        let mut conn = setup_test_db("ws-a", &dir_a);
        conn.execute(
            "INSERT INTO workspaces(id, name, path, created_at) VALUES('ws-b', 'WorkspaceB', ?1, 1)",
            params![dir_b.to_string_lossy().to_string()],
        )
        .unwrap();

        let fp = capture_fingerprint(&orig, true).unwrap();
        conn.execute(
            "INSERT INTO files(id, workspace_id, rel_path, tags_json, note, updated_at, fs_id, size_bytes, quick_hash)
             VALUES('file-xws', 'ws-a', 'spec.md', '[\"SPEC\"]', 'moved to B', 1, ?1, ?2, ?3)",
            params![fp.fs_id, fp.size_bytes, fp.quick_hash],
        )
        .unwrap();

        // Externally move file from Workspace A -> Workspace B
        fs::rename(&orig, dir_b.join("spec_moved.md")).unwrap();

        let res = reconcile_workspace_files_with_db("ws-a", |f| f(&mut conn)).unwrap();
        assert!(res.relinked.is_empty());
        assert_eq!(res.unlinked.len(), 1);
        assert_eq!(res.unlinked[0].suggestions.len(), 1);
        assert!(res.unlinked[0].suggestions[0].cross_workspace);
        assert_eq!(res.unlinked[0].suggestions[0].workspace_id, "ws-b");
        assert_eq!(res.unlinked[0].suggestions[0].rel_path, "spec_moved.md");

        let _ = fs::remove_dir_all(&dir_a);
        let _ = fs::remove_dir_all(&dir_b);
    }

    #[test]
    fn reconcile_prunes_empty_metadata_orphans_silently() {
        let dir = make_temp_dir("prune");
        let ws_id = "ws-prune";
        let mut conn = setup_test_db(ws_id, &dir);
        conn.execute(
            "INSERT INTO files(id, workspace_id, rel_path, tags_json, note, updated_at)
             VALUES('empty-orphan', ?1, 'vanished.txt', '[]', '', 1)",
            params![ws_id],
        )
        .unwrap();

        let res = reconcile_workspace_files_with_db(ws_id, |f| f(&mut conn)).unwrap();
        assert_eq!(res.pruned_empty_count, 1);
        assert!(res.unlinked.is_empty());

        let count: i64 = conn
            .query_row("SELECT COUNT(*) FROM files", [], |r| r.get(0))
            .unwrap();
        assert_eq!(count, 0);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn reconcile_auto_relinks_by_content_hash_when_fs_id_changes() {
        let dir = make_temp_dir("qhash_relink");
        let payload = "cross-drive moved document payload with enough bytes for deterministic quick hash!";
        let moved = dir.join("archive").join("renamed_copy.txt");
        fs::create_dir_all(moved.parent().unwrap()).unwrap();
        fs::write(&moved, payload).unwrap();
        let qh = compute_quick_hash(&moved, payload.len() as u64).unwrap();

        let ws_id = "ws-xdrive";
        let mut conn = setup_test_db(ws_id, &dir);
        conn.execute(
            "INSERT INTO files(id, workspace_id, rel_path, tags_json, note, updated_at, fs_id, size_bytes, quick_hash)
             VALUES('file-xdrive-id', ?1, 'orig.txt', '[\"ARCHIVE\"]', 'cross-drive note', 1, '11111111:00000001', ?2, ?3)",
            params![ws_id, payload.len() as i64, qh],
        )
        .unwrap();

        let res = reconcile_workspace_files_with_db(ws_id, |f| f(&mut conn)).unwrap();
        assert_eq!(res.relinked.len(), 1);
        assert_eq!(res.relinked[0].file_id, "file-xdrive-id");
        assert_eq!(res.relinked[0].new_rel_path, "archive/renamed_copy.txt");
        assert_eq!(res.relinked[0].matched_by, "content_hash");
        assert!(res.unlinked.is_empty());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn watcher_rename_updates_folder_descendants_and_refuses_to_overwrite_conflict() {
        let dir = make_temp_dir("watcher_ren");
        let old_dir = dir.join("FolderA");
        let new_dir = dir.join("FolderB");
        fs::create_dir_all(&old_dir).unwrap();
        let old_child = old_dir.join("doc.txt");
        fs::write(&old_child, "hello folder descendant file content with more than 64 bytes for hashing!").unwrap();

        let ws_id = "ws-watch";
        let mut conn = setup_test_db(ws_id, &dir);
        conn.execute(
            "INSERT INTO files(id, workspace_id, rel_path, tags_json, note, updated_at)
             VALUES('child-1', ?1, 'FolderA/doc.txt', '[\"TAG1\"]', 'from A', 1)",
            params![ws_id],
        )
        .unwrap();

        // Simulate external folder rename
        fs::rename(&old_dir, &new_dir).unwrap();
        let summary = apply_watcher_renames(&mut conn, ws_id, &dir, vec![(old_dir.clone(), new_dir.clone())]);
        assert_eq!(summary.relinked.len(), 1);
        assert_eq!(summary.relinked[0].file_id, "child-1");
        assert_eq!(summary.relinked[0].new_rel_path, "FolderB/doc.txt");
        assert!(summary.conflicts.is_empty());

        // Now test destination conflict protection: create another row at target path
        conn.execute(
            "INSERT INTO files(id, workspace_id, rel_path, tags_json, note, updated_at)
             VALUES('existing-dest', ?1, 'FolderB/taken.txt', '[\"KEEP_ME\"]', 'dest note', 1)",
            params![ws_id],
        )
        .unwrap();
        let src_file = new_dir.join("doc.txt");
        let dst_file = new_dir.join("taken.txt");
        fs::rename(&src_file, &dst_file).unwrap();

        let summary2 = apply_watcher_renames(&mut conn, ws_id, &dir, vec![(src_file, dst_file)]);
        assert!(summary2.relinked.is_empty());
        assert_eq!(summary2.conflicts.len(), 1);
        assert_eq!(summary2.conflicts[0].file_id, "child-1");

        // Verify existing destination metadata was NOT overwritten
        let dest_note: String = conn
            .query_row("SELECT note FROM files WHERE id = 'existing-dest'", [], |r| r.get(0))
            .unwrap();
        assert_eq!(dest_note, "dest note");

        let _ = fs::remove_dir_all(&dir);
    }
}
