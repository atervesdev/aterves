use std::collections::HashMap;
use std::fs::{self, File};
use std::io::Read;
use std::path::{Path, PathBuf};

use rusqlite::params;
use serde::Serialize;
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Manager, State};

use crate::core::db::AppState;
use crate::modules::explorer::classify_file;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageFolderStatDto {
    pub rel_path: String,
    pub name: String,
    pub bytes: u64,
    pub file_count: usize,
    pub share_pct: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageCategoryStatDto {
    pub category: String,
    pub bytes: u64,
    pub file_count: usize,
    pub share_pct: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageFileStatDto {
    pub name: String,
    pub rel_path: String,
    pub path: String,
    pub ext: String,
    pub category: String,
    pub bytes: u64,
    pub modified: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageAnalysisDto {
    pub workspace_id: String,
    pub total_bytes: u64,
    pub total_files: usize,
    pub total_folders: usize,
    pub folders: Vec<StorageFolderStatDto>,
    pub categories: Vec<StorageCategoryStatDto>,
    pub largest_files: Vec<StorageFileStatDto>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DuplicateFileDto {
    pub name: String,
    pub rel_path: String,
    pub path: String,
    pub ext: String,
    pub category: String,
    pub bytes: u64,
    pub modified_unix: i64,
    pub modified: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DuplicateGroupDto {
    pub hash: String,
    pub size_bytes: u64,
    pub wasted_bytes: u64,
    pub files: Vec<DuplicateFileDto>,
}

fn should_skip_dir(name: &str, include_ignored: bool) -> bool {
    if include_ignored {
        return name == ".git";
    }
    name.starts_with('.')
        || matches!(
            name,
            "node_modules" | "target" | "dist" | "build" | "__pycache__" | ".next" | ".venv"
        )
}

fn format_modified_meta(meta: &fs::Metadata) -> (i64, String) {
    let ts = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    let label = chrono::DateTime::from_timestamp(ts, 0)
        .map(|dt| dt.format("%Y-%m-%d %H:%M").to_string())
        .unwrap_or_default();
    (ts, label)
}

fn get_ws_root(state: &State<'_, AppState>, workspace_id: &str) -> Result<PathBuf, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let root: String = conn
        .query_row(
            "SELECT path FROM workspaces WHERE id = ?1",
            params![workspace_id],
            |r| r.get(0),
        )
        .map_err(|_| "workspace not found".to_string())?;
    let p = crate::core::db::resolve_stored_path(&root);
    if !p.is_dir() {
        return Err("workspace directory does not exist".into());
    }
    Ok(p)
}

fn walk_for_storage(
    root: &Path,
    dir: &Path,
    depth: usize,
    include_ignored: bool,
    total_folders: &mut usize,
    folder_totals: &mut HashMap<String, (u64, usize)>,
    cat_totals: &mut HashMap<String, (u64, usize)>,
    all_files: &mut Vec<StorageFileStatDto>,
) {
    if depth > 12 || all_files.len() >= 30_000 {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        let Ok(ft) = entry.file_type() else {
            continue;
        };
        if ft.is_symlink() {
            continue;
        }
        if ft.is_dir() {
            if should_skip_dir(&name, include_ignored) {
                continue;
            }
            *total_folders += 1;
            walk_for_storage(
                root,
                &path,
                depth + 1,
                include_ignored,
                total_folders,
                folder_totals,
                cat_totals,
                all_files,
            );
        } else if ft.is_file() {
            let Ok(meta) = entry.metadata() else {
                continue;
            };
            let bytes = meta.len();
            let rel_path = path
                .strip_prefix(root)
                .map(|p| p.to_string_lossy().replace('\\', "/"))
                .unwrap_or_else(|_| name.clone());
            let ext = path
                .extension()
                .map(|e| e.to_string_lossy().to_lowercase())
                .unwrap_or_default();
            let category = classify_file(&ext, false).to_string();

            // Attribute size to top-level folder (or "(root)")
            let top_bucket = match rel_path.split_once('/') {
                Some((top, _)) => top.to_string(),
                None => "(root)".to_string(),
            };
            let f_entry = folder_totals.entry(top_bucket).or_insert((0, 0));
            f_entry.0 = f_entry.0.saturating_add(bytes);
            f_entry.1 += 1;

            let c_entry = cat_totals.entry(category.clone()).or_insert((0, 0));
            c_entry.0 = c_entry.0.saturating_add(bytes);
            c_entry.1 += 1;

            let (_, modified) = format_modified_meta(&meta);
            all_files.push(StorageFileStatDto {
                name,
                rel_path,
                path: path.to_string_lossy().to_string(),
                ext: ext.to_uppercase(),
                category,
                bytes,
                modified,
            });
        }
    }
}

#[tauri::command]
pub async fn analyze_workspace_storage(
    app: AppHandle,
    workspace_id: String,
    include_ignored: Option<bool>,
) -> Result<StorageAnalysisDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let root = get_ws_root(&state, &workspace_id)?;
        let mut total_folders = 0usize;
        let mut folder_totals: HashMap<String, (u64, usize)> = HashMap::new();
        let mut cat_totals: HashMap<String, (u64, usize)> = HashMap::new();
        let mut all_files: Vec<StorageFileStatDto> = Vec::new();

        walk_for_storage(
            &root,
            &root,
            0,
            include_ignored.unwrap_or(false),
            &mut total_folders,
            &mut folder_totals,
            &mut cat_totals,
            &mut all_files,
        );

        let total_files = all_files.len();
        let total_bytes: u64 = all_files.iter().map(|f| f.bytes).sum();
        let denom = if total_bytes == 0 { 1.0 } else { total_bytes as f64 };

        let mut folders: Vec<StorageFolderStatDto> = folder_totals
            .into_iter()
            .map(|(name, (bytes, file_count))| StorageFolderStatDto {
                rel_path: if name == "(root)" { String::new() } else { name.clone() },
                name,
                bytes,
                file_count,
                share_pct: ((bytes as f64 / denom) * 1000.0).round() / 10.0,
            })
            .collect();
        folders.sort_by(|a, b| b.bytes.cmp(&a.bytes));

        let mut categories: Vec<StorageCategoryStatDto> = cat_totals
            .into_iter()
            .map(|(category, (bytes, file_count))| StorageCategoryStatDto {
                category,
                bytes,
                file_count,
                share_pct: ((bytes as f64 / denom) * 1000.0).round() / 10.0,
            })
            .collect();
        categories.sort_by(|a, b| b.bytes.cmp(&a.bytes));

        all_files.sort_by(|a, b| b.bytes.cmp(&a.bytes));
        all_files.truncate(60);

        Ok(StorageAnalysisDto {
            workspace_id,
            total_bytes,
            total_files,
            total_folders,
            folders,
            categories,
            largest_files: all_files,
        })
    })
    .await
    .map_err(|e| format!("storage analysis task failed: {e}"))?
}

fn sha256_file(path: &Path, partial_limit: Option<usize>) -> Result<String, String> {
    let mut f = File::open(path).map_err(|e| format!("open failed: {e}"))?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 65536];
    let mut read_total = 0usize;
    loop {
        let to_read = match partial_limit {
            Some(lim) if read_total >= lim => break,
            Some(lim) => (lim - read_total).min(buf.len()),
            None => buf.len(),
        };
        let n = f.read(&mut buf[..to_read]).map_err(|e| format!("read failed: {e}"))?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
        read_total += n;
    }
    let digest = hasher.finalize();
    Ok(digest.iter().map(|b| format!("{b:02x}")).collect())
}

fn collect_files_for_dupes(
    root: &Path,
    dir: &Path,
    depth: usize,
    min_bytes: u64,
    include_ignored: bool,
    by_size: &mut HashMap<u64, Vec<DuplicateFileDto>>,
    count: &mut usize,
) {
    if depth > 12 || *count >= 25_000 {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        let Ok(ft) = entry.file_type() else {
            continue;
        };
        if ft.is_symlink() {
            continue;
        }
        if ft.is_dir() {
            if should_skip_dir(&name, include_ignored) {
                continue;
            }
            collect_files_for_dupes(root, &path, depth + 1, min_bytes, include_ignored, by_size, count);
        } else if ft.is_file() {
            let Ok(meta) = entry.metadata() else {
                continue;
            };
            let bytes = meta.len();
            if bytes < min_bytes {
                continue;
            }
            *count += 1;
            let rel_path = path
                .strip_prefix(root)
                .map(|p| p.to_string_lossy().replace('\\', "/"))
                .unwrap_or_else(|_| name.clone());
            let ext = path
                .extension()
                .map(|e| e.to_string_lossy().to_lowercase())
                .unwrap_or_default();
            let category = classify_file(&ext, false).to_string();
            let (modified_unix, modified) = format_modified_meta(&meta);
            by_size.entry(bytes).or_default().push(DuplicateFileDto {
                name,
                rel_path,
                path: path.to_string_lossy().to_string(),
                ext: ext.to_uppercase(),
                category,
                bytes,
                modified_unix,
                modified,
            });
        }
    }
}

#[tauri::command]
pub async fn find_workspace_duplicates(
    app: AppHandle,
    workspace_id: String,
    min_size_bytes: Option<u64>,
    include_ignored: Option<bool>,
) -> Result<Vec<DuplicateGroupDto>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let root = get_ws_root(&state, &workspace_id)?;
        let min_bytes = min_size_bytes.unwrap_or(1024).max(1);
        let mut by_size: HashMap<u64, Vec<DuplicateFileDto>> = HashMap::new();
        let mut count = 0usize;

        collect_files_for_dupes(
            &root,
            &root,
            0,
            min_bytes,
            include_ignored.unwrap_or(false),
            &mut by_size,
            &mut count,
        );

        let mut groups: Vec<DuplicateGroupDto> = Vec::new();
        for (size_bytes, candidates) in by_size {
            if candidates.len() < 2 {
                continue;
            }
            let mut by_partial: HashMap<String, Vec<DuplicateFileDto>> = HashMap::new();
            for c in candidates {
                if let Ok(ph) = sha256_file(Path::new(&c.path), Some(8192)) {
                    by_partial.entry(ph).or_default().push(c);
                }
            }
            for (_, partial_group) in by_partial {
                if partial_group.len() < 2 {
                    continue;
                }
                let mut by_full: HashMap<String, Vec<DuplicateFileDto>> = HashMap::new();
                for c in partial_group {
                    if let Ok(fh) = sha256_file(Path::new(&c.path), None) {
                        by_full.entry(fh).or_default().push(c);
                    }
                }
                for (hash, mut files) in by_full {
                    if files.len() < 2 {
                        continue;
                    }
                    files.sort_by(|a, b| {
                        a.rel_path
                            .len()
                            .cmp(&b.rel_path.len())
                            .then_with(|| a.rel_path.cmp(&b.rel_path))
                    });
                    let wasted_bytes = size_bytes.saturating_mul((files.len() - 1) as u64);
                    groups.push(DuplicateGroupDto {
                        hash,
                        size_bytes,
                        wasted_bytes,
                        files,
                    });
                }
            }
        }

        groups.sort_by(|a, b| b.wasted_bytes.cmp(&a.wasted_bytes));
        groups.truncate(120);
        Ok(groups)
    })
    .await
    .map_err(|e| format!("duplicate scan task failed: {e}"))?
}
