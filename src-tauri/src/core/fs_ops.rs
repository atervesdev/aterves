use std::fs::{self, File};
use std::io::{self, Read, Write};
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use tauri::{AppHandle, Emitter, Manager, State};

use crate::core::db::{new_id, now_unix, AppState};
use crate::core::media_core::JobProgressEvent;

const CHUNK_SIZE: usize = 512 * 1024; // 512 KB streaming buffer
const AUTO_PROGRESS_THRESHOLD_BYTES: u64 = 20 * 1024 * 1024; // 20 MB
const PROGRESS_THROTTLE: Duration = Duration::from_millis(120);

fn is_cross_device_error(err: &io::Error, src: &Path, dst: &Path) -> bool {
    #[cfg(target_os = "windows")]
    {
        // ERROR_NOT_SAME_DEVICE = 17
        if err.raw_os_error() == Some(17) {
            return true;
        }
        if let (Some(Component::Prefix(a)), Some(Component::Prefix(b))) =
            (src.components().next(), dst.components().next())
        {
            if a.as_os_str().to_string_lossy().to_lowercase()
                != b.as_os_str().to_string_lossy().to_lowercase()
            {
                return true;
            }
        }
        false
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (src, dst);
        // EXDEV = 18 on Linux/macOS
        err.raw_os_error() == Some(18)
    }
}

fn format_bytes_short(bytes: u64) -> String {
    const KB: f64 = 1024.0;
    const MB: f64 = KB * 1024.0;
    const GB: f64 = MB * 1024.0;
    let b = bytes as f64;
    if b >= GB {
        format!("{:.2} GB", b / GB)
    } else if b >= MB {
        format!("{:.1} MB", b / MB)
    } else if b >= KB {
        format!("{:.0} KB", b / KB)
    } else {
        format!("{bytes} B")
    }
}

/// Iteratively computes total bytes and file count for a file or directory tree (symlink-safe).
pub fn compute_tree_stats(src: &Path) -> (u64, usize) {
    let Ok(meta) = fs::symlink_metadata(src) else {
        return (0, 0);
    };
    if meta.file_type().is_symlink() {
        return (0, 0);
    }
    if meta.is_file() {
        return (meta.len(), 1);
    }
    if !meta.is_dir() {
        return (0, 0);
    }

    let mut total_bytes = 0u64;
    let mut total_files = 0usize;
    let mut stack = vec![src.to_path_buf()];
    while let Some(dir) = stack.pop() {
        let Ok(entries) = fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let Ok(ft) = entry.file_type() else {
                continue;
            };
            if ft.is_symlink() {
                continue;
            }
            if ft.is_dir() {
                stack.push(entry.path());
            } else if ft.is_file() {
                total_files += 1;
                if let Ok(m) = entry.metadata() {
                    total_bytes = total_bytes.saturating_add(m.len());
                }
            }
        }
    }
    (total_bytes, total_files)
}

fn copy_file_chunked(
    src: &Path,
    dst: &Path,
    cancel: Option<&AtomicBool>,
    on_bytes: &mut impl FnMut(u64),
) -> Result<(), String> {
    if let Some(parent) = dst.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("failed to create parent dir: {e}"))?;
    }
    let mut reader = File::open(src).map_err(|e| format!("failed to open source file: {e}"))?;
    let mut writer = File::create(dst).map_err(|e| format!("failed to create target file: {e}"))?;
    let mut buf = vec![0u8; CHUNK_SIZE];

    loop {
        if cancel.map(|c| c.load(Ordering::Relaxed)).unwrap_or(false) {
            drop(writer);
            let _ = fs::remove_file(dst);
            return Err("Transfer cancelled".into());
        }
        let n = reader
            .read(&mut buf)
            .map_err(|e| format!("failed to read source file: {e}"))?;
        if n == 0 {
            break;
        }
        writer
            .write_all(&buf[..n])
            .map_err(|e| format!("failed to write target file: {e}"))?;
        on_bytes(n as u64);
    }

    writer
        .flush()
        .map_err(|e| format!("failed to flush target file: {e}"))?;
    Ok(())
}

/// Iteratively copies a file or directory tree from `src` to `dst`.
/// Never follows symlinks or NTFS junctions (preventing cyclic stack overflows).
pub fn copy_path_recursive(src: &Path, dst: &Path) -> Result<(), String> {
    let root_meta =
        fs::symlink_metadata(src).map_err(|e| format!("failed to inspect source: {e}"))?;

    if root_meta.file_type().is_symlink() {
        return Err("Refusing to copy symlink/junction to prevent cyclic recursion".into());
    }

    if !root_meta.is_dir() {
        if let Some(parent) = dst.parent() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("failed to create parent dir: {e}"))?;
        }
        fs::copy(src, dst).map_err(|e| format!("failed to copy file: {e}"))?;
        return Ok(());
    }

    let mut stack: Vec<(PathBuf, PathBuf)> = vec![(src.to_path_buf(), dst.to_path_buf())];

    while let Some((cur_src, cur_dst)) = stack.pop() {
        fs::create_dir_all(&cur_dst)
            .map_err(|e| format!("failed to create directory: {e}"))?;

        for entry in fs::read_dir(&cur_src).map_err(|e| format!("failed to read dir: {e}"))? {
            let entry = entry.map_err(|e| e.to_string())?;
            let child_src = entry.path();
            let ft = match entry.file_type() {
                Ok(ft) => ft,
                Err(_) => continue,
            };

            if ft.is_symlink() {
                continue;
            }

            let child_dst = cur_dst.join(entry.file_name());
            if ft.is_dir() {
                stack.push((child_src, child_dst));
            } else if ft.is_file() {
                fs::copy(&child_src, &child_dst)
                    .map_err(|e| format!("failed to copy file {}: {e}", child_src.display()))?;
            }
        }
    }

    Ok(())
}

/// Chunked, cancellable recursive copy that automatically emits throttled `aterves://job-progress`
/// events for large files/folders (>= 20 MB or >= 25 files) so the user can monitor and cancel.
pub fn copy_path_with_progress(
    app: &AppHandle,
    src: &Path,
    dst: &Path,
    verb: &str,
) -> Result<(), String> {
    let root_meta =
        fs::symlink_metadata(src).map_err(|e| format!("failed to inspect source: {e}"))?;

    if root_meta.file_type().is_symlink() {
        return Err("Refusing to copy symlink/junction to prevent cyclic recursion".into());
    }

    let (total_bytes, total_files) = compute_tree_stats(src);
    let show_progress = total_bytes >= AUTO_PROGRESS_THRESHOLD_BYTES || total_files >= 25;

    if !show_progress {
        return copy_path_recursive(src, dst);
    }

    let state = app.state::<AppState>();
    let job_id = format!("file-op-{}", new_id());
    let cancel_flag = state.register_file_op(&job_id);
    let target_name = src
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "files".into());
    let dst_str = dst.to_string_lossy().to_string();

    let emit_progress = |progress: u8, status: &str, detail: String| {
        let _ = app.emit(
            "aterves://job-progress",
            JobProgressEvent {
                id: job_id.clone(),
                target_file: target_name.clone(),
                output_path: dst_str.clone(),
                progress,
                status: status.to_string(),
                detail: Some(detail),
            },
        );
    };

    emit_progress(
        1,
        "running",
        format!(
            "{verb} 0 / {} ({total_files} file{})",
            format_bytes_short(total_bytes),
            if total_files == 1 { "" } else { "s" }
        ),
    );

    let mut copied_bytes = 0u64;
    let mut copied_files = 0usize;
    let mut last_emit = Instant::now();

    let run_res: Result<(), String> = (|| {
        if !root_meta.is_dir() {
            copy_file_chunked(src, dst, Some(&cancel_flag), &mut |delta| {
                copied_bytes = copied_bytes.saturating_add(delta);
                if last_emit.elapsed() >= PROGRESS_THROTTLE {
                    last_emit = Instant::now();
                    let pct = if total_bytes > 0 {
                        ((copied_bytes as f64 / total_bytes as f64) * 99.0).clamp(1.0, 99.0) as u8
                    } else {
                        50
                    };
                    emit_progress(
                        pct,
                        "running",
                        format!(
                            "{verb} {} / {}",
                            format_bytes_short(copied_bytes),
                            format_bytes_short(total_bytes)
                        ),
                    );
                }
            })?;
            return Ok(());
        }

        let mut stack: Vec<(PathBuf, PathBuf)> = vec![(src.to_path_buf(), dst.to_path_buf())];
        while let Some((cur_src, cur_dst)) = stack.pop() {
            if cancel_flag.load(Ordering::Relaxed) {
                return Err("Transfer cancelled".into());
            }
            fs::create_dir_all(&cur_dst)
                .map_err(|e| format!("failed to create directory: {e}"))?;

            for entry in fs::read_dir(&cur_src).map_err(|e| format!("failed to read dir: {e}"))? {
                if cancel_flag.load(Ordering::Relaxed) {
                    return Err("Transfer cancelled".into());
                }
                let entry = entry.map_err(|e| e.to_string())?;
                let child_src = entry.path();
                let Ok(ft) = entry.file_type() else {
                    continue;
                };
                if ft.is_symlink() {
                    continue;
                }
                let child_dst = cur_dst.join(entry.file_name());
                if ft.is_dir() {
                    stack.push((child_src, child_dst));
                } else if ft.is_file() {
                    copy_file_chunked(&child_src, &child_dst, Some(&cancel_flag), &mut |delta| {
                        copied_bytes = copied_bytes.saturating_add(delta);
                        if last_emit.elapsed() >= PROGRESS_THROTTLE {
                            last_emit = Instant::now();
                            let pct = if total_bytes > 0 {
                                ((copied_bytes as f64 / total_bytes as f64) * 99.0)
                                    .clamp(1.0, 99.0) as u8
                            } else if total_files > 0 {
                                ((copied_files as f64 / total_files as f64) * 99.0)
                                    .clamp(1.0, 99.0) as u8
                            } else {
                                50
                            };
                            emit_progress(
                                pct,
                                "running",
                                format!(
                                    "{verb} {copied_files}/{total_files} · {} / {}",
                                    format_bytes_short(copied_bytes),
                                    format_bytes_short(total_bytes)
                                ),
                            );
                        }
                    })?;
                    copied_files += 1;
                }
            }
        }
        Ok(())
    })();

    state.finish_file_op(&job_id);

    match run_res {
        Ok(()) => {
            emit_progress(
                100,
                "done",
                format!(
                    "{verb} complete ({})",
                    format_bytes_short(total_bytes)
                ),
            );
            Ok(())
        }
        Err(err) => {
            // If cancelled on a directory copy, clean up partial destination tree
            if cancel_flag.load(Ordering::Relaxed) && root_meta.is_dir() && dst.exists() {
                let _ = fs::remove_dir_all(dst);
            }
            emit_progress(100, "error", err.clone());
            Err(err)
        }
    }
}

/// Moves a file or directory safely: uses fast atomic `fs::rename` on the same volume,
/// and falls back to copy + remove ONLY for genuine cross-device moves.
pub fn move_path_cross_device(src: &Path, dst: &Path) -> Result<(), String> {
    if let Some(parent) = dst.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("failed to create parent dir: {e}"))?;
    }

    match fs::rename(src, dst) {
        Ok(()) => return Ok(()),
        Err(err) => {
            if !is_cross_device_error(&err, src, dst) {
                return Err(format!("failed to move item: {err}"));
            }
        }
    }

    let meta = fs::symlink_metadata(src).map_err(|e| format!("failed to inspect source: {e}"))?;
    copy_path_recursive(src, dst)?;
    if meta.is_dir() {
        fs::remove_dir_all(src).map_err(|e| format!("failed to remove source folder: {e}"))?;
    } else {
        fs::remove_file(src).map_err(|e| format!("failed to remove source file: {e}"))?;
    }
    Ok(())
}

/// Same as `move_path_cross_device`, with cancellable live progress on cross-device moves.
pub fn move_path_with_progress(app: &AppHandle, src: &Path, dst: &Path) -> Result<(), String> {
    if let Some(parent) = dst.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("failed to create parent dir: {e}"))?;
    }

    match fs::rename(src, dst) {
        Ok(()) => return Ok(()),
        Err(err) => {
            if !is_cross_device_error(&err, src, dst) {
                return Err(format!("failed to move item: {err}"));
            }
        }
    }

    let meta = fs::symlink_metadata(src).map_err(|e| format!("failed to inspect source: {e}"))?;
    copy_path_with_progress(app, src, dst, "Moving")?;
    if meta.is_dir() {
        fs::remove_dir_all(src).map_err(|e| format!("failed to remove source folder: {e}"))?;
    } else {
        fs::remove_file(src).map_err(|e| format!("failed to remove source file: {e}"))?;
    }
    Ok(())
}

#[tauri::command]
pub fn cancel_file_operation(state: State<'_, AppState>, job_id: String) -> Result<bool, String> {
    Ok(state.cancel_file_op(&job_id))
}

/// Generates a non-colliding path in `dir` (e.g. `file (copy).py` or `file (copy 2).py`).
pub fn unique_path_in_dir(dir: &Path, filename: &str, suffix_word: &str) -> (String, PathBuf) {
    let candidate = dir.join(filename);
    if !candidate.exists() {
        return (filename.to_string(), candidate);
    }

    let p = Path::new(filename);
    let stem = p
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| filename.to_string());
    let ext = p.extension().map(|e| e.to_string_lossy().to_string());

    for n in 1..=999 {
        let tag = if n == 1 {
            format!(" ({suffix_word})")
        } else {
            format!(" ({suffix_word} {n})")
        };
        let next_name = match &ext {
            Some(e) => format!("{stem}{tag}.{e}"),
            None => format!("{stem}{tag}"),
        };
        let next_path = dir.join(&next_name);
        if !next_path.exists() {
            return (next_name, next_path);
        }
    }

    let fallback = format!("{stem}_{suffix_word}");
    let path = dir.join(&fallback);
    (fallback, path)
}

/// Validates and trims a single file or folder name, rejecting traversal segments
/// and illegal Windows/POSIX filename characters or control characters.
pub fn sanitize_filename(raw: &str) -> Result<String, String> {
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

/// Generates a non-colliding numbered path in `dir` (e.g. `file (2).png`, `file (3).png`).
pub fn unique_numbered_path_in_dir(dir: &Path, filename: &str) -> (String, PathBuf) {
    let candidate = dir.join(filename);
    if !candidate.exists() {
        return (filename.to_string(), candidate);
    }

    let p = Path::new(filename);
    let stem = p
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| filename.to_string());
    let ext = p.extension().map(|e| e.to_string_lossy().to_string());

    for n in 2..=999 {
        let next_name = match &ext {
            Some(e) => format!("{stem} ({n}).{e}"),
            None => format!("{stem} ({n})"),
        };
        let next_path = dir.join(&next_name);
        if !next_path.exists() {
            return (next_name, next_path);
        }
    }

    let fallback = format!("{stem}_{}", now_unix());
    let path = dir.join(&fallback);
    (fallback, path)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_temp_dir(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("aterves_fs_ops_{tag}_{}", new_id()));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn sanitize_filename_accepts_valid_and_rejects_unsafe() {
        assert_eq!(sanitize_filename("  report_2026.pdf  ").unwrap(), "report_2026.pdf");
        assert!(sanitize_filename("").is_err());
        assert!(sanitize_filename("   ").is_err());
        assert!(sanitize_filename(".").is_err());
        assert!(sanitize_filename("..").is_err());
        for bad in ["a/b", r"a\b", "a:b", "a*b", "a?b", "a\"b", "a<b", "a>b", "a|b", "a\nb"] {
            assert!(sanitize_filename(bad).is_err(), "expected error for {bad:?}");
        }
    }

    #[test]
    fn unique_path_in_dir_resolves_collisions() {
        let dir = make_temp_dir("copy");
        let (n0, p0) = unique_path_in_dir(&dir, "note.txt", "copy");
        assert_eq!(n0, "note.txt");
        fs::write(&p0, "a").unwrap();

        let (n1, p1) = unique_path_in_dir(&dir, "note.txt", "copy");
        assert_eq!(n1, "note (copy).txt");
        fs::write(&p1, "b").unwrap();

        let (n2, _) = unique_path_in_dir(&dir, "note.txt", "copy");
        assert_eq!(n2, "note (copy 2).txt");

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn unique_numbered_path_resolves_collisions_with_and_without_ext() {
        let dir = make_temp_dir("num");
        let (n0, p0) = unique_numbered_path_in_dir(&dir, "shot.png");
        assert_eq!(n0, "shot.png");
        fs::write(&p0, "1").unwrap();

        let (n1, p1) = unique_numbered_path_in_dir(&dir, "shot.png");
        assert_eq!(n1, "shot (2).png");
        fs::write(&p1, "2").unwrap();

        let (n2, _) = unique_numbered_path_in_dir(&dir, "shot.png");
        assert_eq!(n2, "shot (3).png");

        fs::create_dir(dir.join("Album")).unwrap();
        let (d1, _) = unique_numbered_path_in_dir(&dir, "Album");
        assert_eq!(d1, "Album (2)");

        let _ = fs::remove_dir_all(&dir);
    }
}
