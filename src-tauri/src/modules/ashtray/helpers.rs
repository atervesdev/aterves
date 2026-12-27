use std::fs;
use std::path::Path;

use chrono::{DateTime, Local, TimeZone};

pub fn format_unix_local(ts: i64) -> String {
    Local
        .timestamp_opt(ts, 0)
        .single()
        .map(|dt: DateTime<Local>| dt.format("%Y-%m-%d %H:%M").to_string())
        .unwrap_or_else(|| "—".to_string())
}

pub(super) fn strip_mbi_prefix(name: &str) -> String {
    if let Some(rest) = name.strip_prefix("MBI-") {
        if let Some(idx) = rest.find('_') {
            let after = &rest[idx + 1..];
            if !after.is_empty() {
                return after.to_string();
            }
        }
    }
    name.to_string()
}

pub(super) fn sanitize_export_filename(raw: &str) -> String {
    let cleaned: String = raw
        .chars()
        .map(|c| {
            if matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|') || c.is_control() {
                '_'
            } else {
                c
            }
        })
        .collect();
    let trimmed = cleaned.trim().trim_matches('.');
    if trimmed.is_empty() {
        "moodboard-item".to_string()
    } else {
        trimmed.to_string()
    }
}

pub(super) fn delete_trash_on_disk(trash_path: &Path) {
    if trash_path.as_os_str().is_empty() {
        return;
    }
    if trash_path.is_dir() {
        let _ = fs::remove_dir_all(trash_path);
    } else if trash_path.exists() {
        let _ = fs::remove_file(trash_path);
    }
    if let Some(ash_dir) = trash_path.parent() {
        let _ = fs::remove_dir(ash_dir);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn strip_mbi_prefix_handles_prefixed_and_plain_names() {
        assert_eq!(strip_mbi_prefix("MBI-1234_photo.png"), "photo.png");
        assert_eq!(strip_mbi_prefix("MBI-abc_"), "MBI-abc_");
        assert_eq!(strip_mbi_prefix("plain.txt"), "plain.txt");
    }

    #[test]
    fn sanitize_export_filename_replaces_illegal_chars_and_falls_back() {
        assert_eq!(sanitize_export_filename("a/b:c*d?"), "a_b_c_d_");
        assert_eq!(sanitize_export_filename("..."), "moodboard-item");
        assert_eq!(sanitize_export_filename("  "), "moodboard-item");
    }
}
