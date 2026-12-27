use std::fs::{self, OpenOptions};
use std::path::{Path, PathBuf};
use std::time::SystemTime;

use crate::core::db::require_active_root_dir;
pub(crate) use crate::core::fs_ops::unique_numbered_path_in_dir;

pub fn bucket_dir_name(bucket: &str) -> Result<(String, String), String> {
    match bucket.trim().to_lowercase().as_str() {
        "documents" => Ok(("documents".into(), "Documents".into())),
        "pictures" => Ok(("pictures".into(), "Pictures".into())),
        "audio" => Ok(("audio".into(), "Audio".into())),
        "videos" => Ok(("videos".into(), "Videos".into())),
        _ => {
            let name = bucket.trim();
            if name.is_empty()
                || name == "."
                || name == ".."
                || name.chars().any(|c| {
                    matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|')
                        || c.is_control()
                })
            {
                return Err("Invalid library folder name".into());
            }
            Ok((name.to_string(), name.to_string()))
        }
    }
}

pub fn classify_library_bucket(ext_lower: &str) -> Option<&'static str> {
    match ext_lower {
        "png" | "jpg" | "jpeg" | "webp" | "gif" | "bmp" | "svg" | "avif" | "ico" | "tif"
        | "tiff" | "heic" | "heif" | "psd" => Some("pictures"),
        "mp4" | "mkv" | "mov" | "webm" | "avi" | "m4v" | "wmv" | "flv" => Some("videos"),
        "wav" | "mp3" | "flac" | "ogg" | "opus" | "m4a" | "aac" | "wma" | "aiff" | "mid"
        | "midi" => Some("audio"),
        "pdf" | "doc" | "docx" | "xls" | "xlsx" | "ppt" | "pptx" | "odt" | "ods" | "odp"
        | "rtf" | "txt" | "md" | "markdown" | "csv" | "tsv" | "epub" => Some("documents"),
        _ => None,
    }
}

pub fn resolve_bucket_root(bucket: &str) -> Result<(String, PathBuf), String> {
    let (norm, dir_name) = bucket_dir_name(bucket)?;
    let root = require_active_root_dir()?;
    let dir = root.join("Library").join(&dir_name);
    fs::create_dir_all(&dir)
        .map_err(|e| format!("failed to prepare Library/{dir_name} folder: {e}"))?;
    Ok((norm, dir))
}

pub(super) fn is_ignored_entry(name: &str) -> bool {
    let lower = name.to_lowercase();
    lower.starts_with('.')
        || lower == "desktop.ini"
        || lower == "thumbs.db"
        || lower.ends_with(".crdownload")
        || lower.ends_with(".part")
        || lower.ends_with(".tmp")
        || lower.ends_with(".download")
}

pub(super) fn is_file_settled(path: &Path) -> bool {
    let Ok(meta) = fs::metadata(path) else {
        return false;
    };
    if !meta.is_file() {
        return false;
    }
    if let Ok(modified) = meta.modified() {
        if let Ok(elapsed) = SystemTime::now().duration_since(modified) {
            if elapsed.as_millis() < 600 {
                return false;
            }
        }
    }
    // Check file is not exclusively locked for writing
    OpenOptions::new().read(true).write(true).open(path).is_ok()
}

pub(super) fn count_bucket_entries(dir: &Path) -> usize {
    let Ok(entries) = fs::read_dir(dir) else {
        return 0;
    };
    entries
        .filter_map(Result::ok)
        .filter(|e| !is_ignored_entry(&e.file_name().to_string_lossy()))
        .count()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bucket_dir_name_normalizes_core_and_validates_custom() {
        assert_eq!(
            bucket_dir_name("Documents").unwrap(),
            ("documents".into(), "Documents".into())
        );
        assert_eq!(
            bucket_dir_name("  Design Assets ").unwrap(),
            ("Design Assets".into(), "Design Assets".into())
        );
        assert!(bucket_dir_name("").is_err());
        assert!(bucket_dir_name("..").is_err());
        assert!(bucket_dir_name("bad/name").is_err());
    }

    #[test]
    fn classify_library_bucket_routes_extensions() {
        assert_eq!(classify_library_bucket("png"), Some("pictures"));
        assert_eq!(classify_library_bucket("mp4"), Some("videos"));
        assert_eq!(classify_library_bucket("flac"), Some("audio"));
        assert_eq!(classify_library_bucket("pdf"), Some("documents"));
        assert_eq!(classify_library_bucket("exe"), None);
    }

    #[test]
    fn is_ignored_entry_skips_hidden_and_partial_downloads() {
        assert!(is_ignored_entry(".DS_Store"));
        assert!(is_ignored_entry("Thumbs.db"));
        assert!(is_ignored_entry("file.crdownload"));
        assert!(!is_ignored_entry("report.pdf"));
    }
}
