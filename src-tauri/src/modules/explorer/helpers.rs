use std::fs;
use std::path::{Component, Path, PathBuf};

use chrono::{DateTime, Local};
use rusqlite::{params, Connection, OptionalExtension};

use crate::core::db::{new_id, now_unix, resolve_stored_path};
use crate::core::file_identity::capture_fingerprint;

use super::dto::{FolderNodeDto, MediaSpecsDto, WorkspaceItemDto};

pub const LAZY_FILE_ID_PREFIX: &str = "lazy:";

pub fn get_workspace_root(conn: &Connection, workspace_id: &str) -> Result<PathBuf, String> {
    let path: String = conn
        .query_row(
            "SELECT path FROM workspaces WHERE id = ?1",
            params![workspace_id],
            |row| row.get(0),
        )
        .map_err(|e| format!("workspace not found: {e}"))?;
    Ok(resolve_stored_path(&path))
}

pub fn is_virtual_workspace(conn: &Connection, workspace_id: &str) -> bool {
    conn.query_row(
        "SELECT organization_mode FROM workspaces WHERE id = ?1",
        params![workspace_id],
        |row| row.get::<_, String>(0),
    )
    .map(|m| m.eq_ignore_ascii_case("virtual"))
    .unwrap_or(false)
}

pub fn clean_virtual_path(raw: &str) -> String {
    raw.trim()
        .replace('\\', "/")
        .split('/')
        .filter(|s| !s.is_empty() && *s != "." && *s != "..")
        .collect::<Vec<_>>()
        .join("/")
}

pub fn parent_virtual_path(path: &str) -> String {
    match path.rsplit_once('/') {
        Some((parent, _)) => parent.to_string(),
        None => String::new(),
    }
}

pub(super) fn format_unix_ts(ts: i64) -> String {
    DateTime::from_timestamp(ts, 0)
        .map(|dt| {
            let local: DateTime<Local> = dt.into();
            local.format("%Y-%m-%d %H:%M").to_string()
        })
        .unwrap_or_else(|| "—".to_string())
}

pub(super) fn build_virtual_folder_tree(all_paths: &[String], parent: &str) -> Vec<FolderNodeDto> {
    let mut direct: Vec<&String> = all_paths
        .iter()
        .filter(|p| parent_virtual_path(p) == parent)
        .collect();
    direct.sort_by(|a, b| a.to_lowercase().cmp(&b.to_lowercase()));

    direct
        .into_iter()
        .map(|p| {
            let name = p
                .rsplit_once('/')
                .map(|(_, n)| n)
                .unwrap_or(p.as_str())
                .to_string();
            let children = build_virtual_folder_tree(all_paths, p);
            FolderNodeDto {
                name,
                rel_path: p.clone(),
                path: p.clone(),
                children,
            }
        })
        .collect()
}

pub fn safe_join_rel(root: &Path, rel: &str) -> Result<PathBuf, String> {
    let mut target = root.to_path_buf();
    for comp in Path::new(rel).components() {
        match comp {
            Component::Normal(part) => target.push(part),
            Component::CurDir => {}
            _ => return Err("Invalid relative path".into()),
        }
    }
    Ok(target)
}

pub(crate) fn validate_windows_filename(raw: &str) -> Result<String, String> {
    if raw.ends_with('.') || raw.ends_with(' ') {
        return Err("Name cannot end with a dot or space".into());
    }
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("Name cannot be empty".into());
    }
    if trimmed == "." || trimmed == ".." {
        return Err("Invalid filename".into());
    }
    if trimmed.chars().any(|c| {
        matches!(c, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*') || c.is_control()
    }) {
        return Err("Name cannot contain < > : \" / \\ | ? * or control characters".into());
    }
    let stem_upper = trimmed
        .split('.')
        .next()
        .unwrap_or("")
        .to_ascii_uppercase();
    if matches!(
        stem_upper.as_str(),
        "CON"
            | "PRN"
            | "AUX"
            | "NUL"
            | "COM1"
            | "COM2"
            | "COM3"
            | "COM4"
            | "COM5"
            | "COM6"
            | "COM7"
            | "COM8"
            | "COM9"
            | "LPT1"
            | "LPT2"
            | "LPT3"
            | "LPT4"
            | "LPT5"
            | "LPT6"
            | "LPT7"
            | "LPT8"
            | "LPT9"
    ) {
        return Err(format!("\"{stem_upper}\" is a reserved Windows device name"));
    }
    Ok(trimmed.to_string())
}

pub(crate) fn suggest_unique_name(parent_dir: &Path, name: &str) -> String {
    if !parent_dir.join(name).exists() {
        return name.to_string();
    }
    let (stem, ext) = match name.rfind('.') {
        Some(idx) if idx > 0 => (&name[..idx], &name[idx..]),
        _ => (name, ""),
    };
    for i in 1..10_000 {
        let candidate = format!("{stem} ({i}){ext}");
        if !parent_dir.join(&candidate).exists() {
            return candidate;
        }
    }
    format!("{stem} ({}){ext}", now_unix())
}

pub fn normalize_rel_path(rel_dir: &str, name: &str) -> String {
    let clean_dir = rel_dir.trim().trim_matches('/').trim_matches('\\');
    if clean_dir.is_empty() {
        name.to_string()
    } else {
        format!("{}/{}", clean_dir.replace('\\', "/"), name)
    }
}

pub fn format_size(bytes: u64, is_dir: bool) -> String {
    if is_dir {
        return "—".to_string();
    }
    const KB: f64 = 1024.0;
    const MB: f64 = KB * 1024.0;
    const GB: f64 = MB * 1024.0;
    let b = bytes as f64;
    if b >= GB {
        format!("{:.1} GB", b / GB)
    } else if b >= MB {
        format!("{:.1} MB", b / MB)
    } else if b >= KB {
        format!("{:.1} KB", b / KB)
    } else {
        format!("{bytes} B")
    }
}

pub fn classify_file(ext_lower: &str, is_dir: bool) -> &'static str {
    if is_dir {
        return "folder";
    }
    match ext_lower {
        "mp4" | "mkv" | "mov" | "webm" | "avi" | "m4v" => "video",
        "wav" | "mp3" | "flac" | "ogg" | "opus" | "m4a" | "aac" => "audio",
        "png" | "jpg" | "jpeg" | "webp" | "gif" | "bmp" | "svg" | "avif" => "image",
        "rs" | "ts" | "tsx" | "js" | "jsx" | "py" | "html" | "css" | "scss" | "json"
        | "toml" | "yaml" | "yml" | "sh" | "ps1" | "c" | "cpp" | "h" | "go" | "java"
        | "sql" | "xml" => "code",
        _ => "text",
    }
}

pub fn format_modified(meta: &fs::Metadata) -> String {
    meta.modified()
        .ok()
        .map(|st| {
            let dt: DateTime<Local> = st.into();
            dt.format("%Y-%m-%d %H:%M").to_string()
        })
        .unwrap_or_else(|| "—".to_string())
}

pub(super) fn default_media_placeholder(category: &str) -> Option<MediaSpecsDto> {
    match category {
        "video" | "audio" | "image" => Some(MediaSpecsDto {
            format: None,
            audio: None,
            subtitle_tracks: Vec::new(),
            resolution: if category == "audio" {
                None
            } else {
                Some(String::new())
            },
            codec: String::new(),
            fps: if category == "video" {
                Some(String::new())
            } else {
                None
            },
            duration: if category == "image" {
                None
            } else {
                Some(String::new())
            },
            bitrate: String::new(),
            sample_rate: if category == "audio" {
                Some(String::new())
            } else {
                None
            },
        }),
        _ => None,
    }
}

pub fn ensure_file_record(
    conn: &Connection,
    workspace_id: &str,
    rel_path: &str,
    category: &str,
) -> Result<(String, Vec<String>, String, Option<MediaSpecsDto>), String> {
    let existing: Option<(String, String, String, Option<String>)> = conn
        .query_row(
            "SELECT id, tags_json, note, media_json FROM files
             WHERE workspace_id = ?1 AND rel_path = ?2",
            params![workspace_id, rel_path],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
        )
        .optional()
        .map_err(|e| e.to_string())?;

    if let Some((id, tags_json, note, media_json)) = existing {
        let tags: Vec<String> = serde_json::from_str(&tags_json).unwrap_or_default();
        let media: Option<MediaSpecsDto> = media_json
            .as_deref()
            .and_then(|s| serde_json::from_str(s).ok())
            .or_else(|| default_media_placeholder(category));
        return Ok((id, tags, note, media));
    }

    let id = new_id();
    let default_media = default_media_placeholder(category);
    let media_json = default_media
        .as_ref()
        .and_then(|m| serde_json::to_string(m).ok());

    let (fs_id, size_bytes, quick_hash) = get_workspace_root(conn, workspace_id)
        .ok()
        .and_then(|root| safe_join_rel(&root, rel_path).ok())
        .and_then(|full| capture_fingerprint(&full, true))
        .map(|fp| (fp.fs_id, fp.size_bytes, fp.quick_hash))
        .unwrap_or_else(|| (String::new(), -1, String::new()));

    conn.execute(
        "INSERT INTO files(id, workspace_id, rel_path, tags_json, note, media_json, updated_at, fs_id, size_bytes, quick_hash, missing_since)
         VALUES(?1, ?2, ?3, '[]', '', ?4, ?5, ?6, ?7, ?8, 0)",
        params![
            &id,
            workspace_id,
            rel_path,
            media_json,
            now_unix(),
            &fs_id,
            size_bytes,
            &quick_hash
        ],
    )
    .map_err(|e| format!("failed to index file in SQLite: {e}"))?;

    Ok((id, Vec::new(), String::new(), default_media))
}

pub fn build_item_dto(
    conn: &Connection,
    workspace_id: &str,
    rel_dir: &str,
    entry_path: &Path,
    idx: usize,
) -> Result<WorkspaceItemDto, String> {
    let meta = fs::metadata(entry_path).map_err(|e| format!("metadata error: {e}"))?;
    let is_dir = meta.is_dir();
    let name = entry_path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_default();

    let ext_lower = if is_dir {
        "dir".to_string()
    } else {
        entry_path
            .extension()
            .map(|e| e.to_string_lossy().to_lowercase())
            .unwrap_or_else(|| "file".to_string())
    };

    let category = classify_file(&ext_lower, is_dir);
    let rel_path = normalize_rel_path(rel_dir, &name);
    let (id, tags, note, media) = ensure_file_record(conn, workspace_id, &rel_path, category)?;
    let (ai_tag_status, ai_tag_error, ai_tag_attempts): (String, String, i64) = conn
        .query_row(
            "SELECT ai_tag_status, ai_tag_error, ai_tag_attempts FROM files WHERE id = ?1",
            params![&id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .unwrap_or_else(|_| ("none".to_string(), String::new(), 0));
    let size_bytes = if is_dir { 0 } else { meta.len() };

    Ok(WorkspaceItemDto {
        id,
        index: format!("{:02}", idx + 1),
        name,
        ext: ext_lower.to_uppercase(),
        category: category.to_string(),
        path: entry_path.to_string_lossy().to_string(),
        rel_path,
        size_bytes,
        size_label: format_size(size_bytes, is_dir),
        modified: format_modified(&meta),
        tags,
        note,
        media,
        ai_tag_status,
        ai_tag_error,
        ai_tag_attempts,
    })
}

pub fn make_lazy_file_id(workspace_id: &str, rel_path: &str) -> String {
    format!("{LAZY_FILE_ID_PREFIX}{workspace_id}:{rel_path}")
}

pub fn parse_lazy_file_id(file_id: &str) -> Option<(&str, &str)> {
    let rest = file_id.strip_prefix(LAZY_FILE_ID_PREFIX)?;
    rest.split_once(':')
}

pub fn should_skip_search_dir(name: &str) -> bool {
    name.starts_with('.')
        || matches!(
            name,
            "node_modules"
                | "target"
                | "dist"
                | "build"
                | ".next"
                | ".nuxt"
                | ".venv"
                | "venv"
                | "__pycache__"
                | ".cache"
                | "vendor"
                | "out"
                | "coverage"
        )
}

pub fn walk_workspace_entries(
    root: &Path,
    dir: &Path,
    rel_prefix: &str,
    depth: usize,
    max_entries: usize,
    out: &mut Vec<(String, String, PathBuf, bool)>,
) {
    if depth == 0 || out.len() >= max_entries {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        if out.len() >= max_entries {
            break;
        }
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        let Ok(ft) = entry.file_type() else {
            continue;
        };
        if ft.is_symlink() {
            continue;
        }
        let is_dir = ft.is_dir();
        if is_dir && should_skip_search_dir(&name) {
            continue;
        }
        let rel_path = normalize_rel_path(rel_prefix, &name);
        out.push((name, rel_path.clone(), path.clone(), is_dir));
        if is_dir {
            walk_workspace_entries(root, &path, &rel_path, depth - 1, max_entries, out);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn safe_join_rel_blocks_traversal_and_joins_normal_paths() {
        let root = PathBuf::from("workspace_root");
        assert_eq!(
            safe_join_rel(&root, "docs/spec.md").unwrap(),
            root.join("docs").join("spec.md")
        );
        assert_eq!(safe_join_rel(&root, "./nested").unwrap(), root.join("nested"));
        assert!(safe_join_rel(&root, "../escape").is_err());
        assert!(safe_join_rel(&root, "a/../../escape").is_err());
    }

    #[test]
    fn virtual_path_and_rel_path_normalization_work() {
        assert_eq!(clean_virtual_path(r" \a\..\b//./c/ "), "a/b/c");
        assert_eq!(parent_virtual_path("a/b/c"), "a/b");
        assert_eq!(parent_virtual_path("top"), "");
        assert_eq!(normalize_rel_path("", "file.txt"), "file.txt");
        assert_eq!(normalize_rel_path(r"/sub\dir/", "file.txt"), "sub/dir/file.txt");
    }

    #[test]
    fn classify_and_lazy_ids_roundtrip() {
        assert_eq!(classify_file("dir", true), "folder");
        assert_eq!(classify_file("rs", false), "code");
        assert_eq!(classify_file("png", false), "image");
        assert_eq!(classify_file("mp4", false), "video");
        assert_eq!(classify_file("wav", false), "audio");
        assert_eq!(classify_file("txt", false), "text");

        let lazy = make_lazy_file_id("ws-1", "a/b:c.txt");
        assert_eq!(parse_lazy_file_id(&lazy), Some(("ws-1", "a/b:c.txt")));
        assert_eq!(parse_lazy_file_id("normal-uuid"), None);
    }
}
