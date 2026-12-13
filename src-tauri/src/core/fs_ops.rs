use std::fs;
use std::path::{Path, PathBuf};

/// Recursively copies a file or directory from `src` to `dst`.
pub fn copy_path_recursive(src: &Path, dst: &Path) -> Result<(), String> {
    if src.is_dir() {
        fs::create_dir_all(dst).map_err(|e| format!("failed to create directory: {e}"))?;
        for entry in fs::read_dir(src).map_err(|e| format!("failed to read dir: {e}"))? {
            let entry = entry.map_err(|e| e.to_string())?;
            let child_src = entry.path();
            let child_dst = dst.join(entry.file_name());
            copy_path_recursive(&child_src, &child_dst)?;
        }
        Ok(())
    } else {
        if let Some(parent) = dst.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("failed to create parent dir: {e}"))?;
        }
        fs::copy(src, dst).map_err(|e| format!("failed to copy file: {e}"))?;
        Ok(())
    }
}

/// Moves a file or directory across drives safely (rename first, fallback to copy + remove).
pub fn move_path_cross_device(src: &Path, dst: &Path) -> Result<(), String> {
    if let Some(parent) = dst.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("failed to create parent dir: {e}"))?;
    }
    if fs::rename(src, dst).is_ok() {
        return Ok(());
    }
    copy_path_recursive(src, dst)?;
    if src.is_dir() {
        fs::remove_dir_all(src).map_err(|e| format!("failed to remove source folder: {e}"))?;
    } else {
        fs::remove_file(src).map_err(|e| format!("failed to remove source file: {e}"))?;
    }
    Ok(())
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
