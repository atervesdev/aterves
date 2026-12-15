use std::collections::HashMap;
use std::fs;

use rusqlite::params;
use serde::Serialize;
use tauri::{AppHandle, Manager, State};

use crate::core::db::{now_unix, AppState};
use crate::modules::explorer::{
    classify_file, ensure_file_record, format_modified, format_size, get_workspace_root,
    make_lazy_file_id, parse_lazy_file_id, safe_join_rel, walk_workspace_entries, MediaSpecsDto,
};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceTagCountDto {
    pub tag: String,
    pub count: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppliedFileMetadataDto {
    pub id: String,
    pub rel_path: String,
    pub tags: Vec<String>,
    pub note: String,
}

#[tauri::command]
pub fn update_file_metadata(
    state: State<'_, AppState>,
    file_id: String,
    tags: Vec<String>,
    note: String,
    media: Option<MediaSpecsDto>,
) -> Result<String, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let resolved_id = if let Some((ws_id, rel_path)) = parse_lazy_file_id(&file_id) {
        let ext_lower = std::path::Path::new(rel_path)
            .extension()
            .map(|e| e.to_string_lossy().to_lowercase())
            .unwrap_or_else(|| "file".to_string());
        let category = classify_file(&ext_lower, false);
        ensure_file_record(&conn, ws_id, rel_path, category)?.0
    } else {
        file_id
    };

    let tags_json = serde_json::to_string(&tags).map_err(|e| e.to_string())?;
    let media_json = match media {
        Some(m) => Some(serde_json::to_string(&m).map_err(|e| e.to_string())?),
        None => None,
    };

    let now = now_unix();
    if !tags.is_empty() {
        conn.execute(
            "UPDATE files
             SET tags_json = ?1, note = ?2, media_json = ?3, updated_at = ?4,
                 ai_tag_status = 'done', ai_tag_error = '', ai_tag_updated_at = ?4
             WHERE id = ?5",
            params![tags_json, note, media_json, now, &resolved_id],
        )
        .map_err(|e| format!("failed to persist file metadata: {e}"))?;
    } else {
        conn.execute(
            "UPDATE files
             SET tags_json = ?1, note = ?2, media_json = ?3, updated_at = ?4
             WHERE id = ?5",
            params![tags_json, note, media_json, now, &resolved_id],
        )
        .map_err(|e| format!("failed to persist file metadata: {e}"))?;
    }

    Ok(resolved_id)
}

#[tauri::command]
pub fn list_workspace_tags(
    state: State<'_, AppState>,
    workspace_id: String,
) -> Result<Vec<WorkspaceTagCountDto>, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare("SELECT tags_json FROM files WHERE workspace_id = ?1 AND tags_json != '[]'")
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map(params![workspace_id], |row| row.get::<_, String>(0))
        .map_err(|e| e.to_string())?;

    let mut counts: HashMap<String, usize> = HashMap::new();
    for r in rows.flatten() {
        if let Ok(tags) = serde_json::from_str::<Vec<String>>(&r) {
            for t in tags {
                let norm = t.trim().to_uppercase();
                if !norm.is_empty() {
                    *counts.entry(norm).or_insert(0) += 1;
                }
            }
        }
    }

    let mut out: Vec<WorkspaceTagCountDto> = counts
        .into_iter()
        .map(|(tag, count)| WorkspaceTagCountDto { tag, count })
        .collect();
    out.sort_by(|a, b| b.count.cmp(&a.count).then_with(|| a.tag.cmp(&b.tag)));
    Ok(out)
}

#[tauri::command]
pub fn apply_file_metadata_by_path(
    state: State<'_, AppState>,
    workspace_id: String,
    rel_path: String,
    tags: Vec<String>,
    note: Option<String>,
    merge_tags: Option<bool>,
) -> Result<AppliedFileMetadataDto, String> {
    let clean_rel = rel_path.trim().trim_matches('/').replace('\\', "/");
    if clean_rel.is_empty() {
        return Err("Invalid relative path".into());
    }

    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let root = get_workspace_root(&conn, &workspace_id)?;
    let full = safe_join_rel(&root, &clean_rel)?;
    if !full.exists() {
        return Err(format!("File not found in workspace: {clean_rel}"));
    }

    let meta = fs::metadata(&full).map_err(|e| format!("metadata error: {e}"))?;
    let is_dir = meta.is_dir();
    let ext_lower = if is_dir {
        "dir".to_string()
    } else {
        full.extension()
            .map(|e| e.to_string_lossy().to_lowercase())
            .unwrap_or_else(|| "file".to_string())
    };
    let category = classify_file(&ext_lower, is_dir);

    let (file_id, existing_tags, existing_note, _media) =
        ensure_file_record(&conn, &workspace_id, &clean_rel, category)?;

    let mut final_tags: Vec<String> = if merge_tags.unwrap_or(true) {
        existing_tags
            .into_iter()
            .map(|t| t.trim().to_uppercase())
            .filter(|t| !t.is_empty())
            .collect()
    } else {
        Vec::new()
    };

    for raw in tags {
        let clean = raw
            .trim()
            .trim_start_matches('#')
            .replace(' ', "-")
            .to_uppercase();
        if clean.is_empty() || clean.len() > 32 {
            continue;
        }
        if !final_tags.iter().any(|t| t == &clean) {
            final_tags.push(clean);
        }
        if final_tags.len() >= 12 {
            break;
        }
    }

    let final_note = match note {
        Some(n) => n.trim().to_string(),
        None => existing_note,
    };

    let tags_json = serde_json::to_string(&final_tags).map_err(|e| e.to_string())?;
    let now = now_unix();
    conn.execute(
        "UPDATE files
         SET tags_json = ?1, note = ?2, updated_at = ?3,
             ai_tag_status = 'done', ai_tag_error = '', ai_tag_updated_at = ?3
         WHERE id = ?4",
        params![tags_json, final_note, now, file_id],
    )
    .map_err(|e| format!("failed to persist file metadata: {e}"))?;

    Ok(AppliedFileMetadataDto {
        id: file_id,
        rel_path: clean_rel,
        tags: final_tags,
        note: final_note,
    })
}

// ============================================================================
// Persistent Background AI Auto-Tag Queue Helpers
// ============================================================================

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AutoTagCandidateDto {
    pub id: String,
    pub name: String,
    pub ext: String,
    pub category: String,
    pub path: String,
    pub rel_path: String,
    pub size_bytes: u64,
    pub size_label: String,
    pub modified: String,
    pub tags: Vec<String>,
    pub note: String,
    pub ai_tag_status: String,
    pub ai_tag_attempts: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AutoTagQueueSnapshotDto {
    pub pending: Vec<AutoTagCandidateDto>,
    pub failed_count: usize,
    pub skipped_count: usize,
    pub done_count: usize,
}

fn is_ignored_auto_tag_filename(name: &str) -> bool {
    let lower = name.to_lowercase();
    if lower.starts_with('.') {
        return true;
    }
    if matches!(
        lower.as_str(),
        "package.json"
            | "package-lock.json"
            | "bun.lock"
            | "bun.lockb"
            | "yarn.lock"
            | "pnpm-lock.yaml"
            | "cargo.toml"
            | "cargo.lock"
            | "go.mod"
            | "go.sum"
            | "pyproject.toml"
            | "poetry.lock"
            | "requirements.txt"
            | "composer.json"
            | "composer.lock"
            | "gemfile"
            | "gemfile.lock"
            | "makefile"
            | "cmakelists.txt"
            | "dockerfile"
            | "thumbs.db"
            | "desktop.ini"
            | ".ds_store"
    ) {
        return true;
    }
    if lower.starts_with("tsconfig") && lower.ends_with(".json") {
        return true;
    }
    if lower.contains(".config.")
        || lower.ends_with(".map")
        || lower.ends_with(".min.js")
        || lower.ends_with(".min.css")
        || lower.ends_with(".d.ts")
        || lower.ends_with(".log")
        || lower.ends_with(".tmp")
        || lower.ends_with(".bak")
        || lower.ends_with(".part")
        || lower.ends_with(".crdownload")
    {
        return true;
    }
    false
}

#[tauri::command]
pub async fn list_auto_tag_candidates(
    app: AppHandle,
    workspace_id: String,
    include_code: bool,
    supports_vision: bool,
) -> Result<AutoTagQueueSnapshotDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();

        // 1. Read workspace root & existing file rows under lock, then drop lock before walking disk
        let (root, meta_map) = {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            let root = get_workspace_root(&conn, &workspace_id)?;
            if !root.is_dir() {
                return Ok(AutoTagQueueSnapshotDto {
                    pending: Vec::new(),
                    failed_count: 0,
                    skipped_count: 0,
                    done_count: 0,
                });
            }

            let mut meta_map: HashMap<String, (String, Vec<String>, String, String, String, i64)> =
                HashMap::new();
            let mut stmt = conn
                .prepare(
                    "SELECT id, rel_path, tags_json, note, ai_tag_status, ai_tag_error, ai_tag_attempts
                     FROM files WHERE workspace_id = ?1",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![&workspace_id], |row| {
                    Ok((
                        row.get::<_, String>(0)?,
                        row.get::<_, String>(1)?,
                        row.get::<_, String>(2)?,
                        row.get::<_, String>(3)?,
                        row.get::<_, String>(4)?,
                        row.get::<_, String>(5)?,
                        row.get::<_, i64>(6)?,
                    ))
                })
                .map_err(|e| e.to_string())?;
            for r in rows.flatten() {
                let tags: Vec<String> = serde_json::from_str(&r.2).unwrap_or_default();
                meta_map.insert(r.1, (r.0, tags, r.3, r.4, r.5, r.6));
            }
            (root, meta_map)
        };

        // 2. Walk disk WITHOUT holding SQLite lock
        let mut walked = Vec::new();
        walk_workspace_entries(&root, &root, "", 8, 5_000, &mut walked);

        let mut pending: Vec<AutoTagCandidateDto> = Vec::new();
        let mut failed_count = 0usize;
        let mut skipped_count = 0usize;
        let mut done_count = 0usize;

        for (name, rel_path, full_path, is_dir) in walked {
            if is_dir || is_ignored_auto_tag_filename(&name) {
                continue;
            }
            let Ok(fs_meta) = fs::metadata(&full_path) else {
                continue;
            };
            let ext_lower = full_path
                .extension()
                .map(|e| e.to_string_lossy().to_lowercase())
                .unwrap_or_else(|| "file".to_string());
            let category = classify_file(&ext_lower, false);

            if category == "video" || category == "audio" {
                continue;
            }
            if category == "code" && !include_code {
                continue;
            }

            if let Some((existing_id, tags, note, status, error, attempts)) = meta_map.get(&rel_path) {
                if !tags.is_empty() || status == "done" {
                    done_count += 1;
                    continue;
                }
                if status == "failed" {
                    failed_count += 1;
                    continue;
                }
                if status == "skipped" {
                    let was_vision_skip = category == "image"
                        && supports_vision
                        && error.to_lowercase().contains("vision");
                    if !was_vision_skip {
                        skipped_count += 1;
                        continue;
                    }
                }
                if category == "image" && !supports_vision {
                    skipped_count += 1;
                    continue;
                }
                if attempts >= &3 {
                    failed_count += 1;
                    continue;
                }
                let size_bytes = fs_meta.len();
                pending.push(AutoTagCandidateDto {
                    id: existing_id.clone(),
                    name,
                    ext: ext_lower.to_uppercase(),
                    category: category.to_string(),
                    path: full_path.to_string_lossy().to_string(),
                    rel_path,
                    size_bytes,
                    size_label: format_size(size_bytes, false),
                    modified: format_modified(&fs_meta),
                    tags: tags.clone(),
                    note: note.clone(),
                    ai_tag_status: status.clone(),
                    ai_tag_attempts: *attempts,
                });
            } else {
                if category == "image" && !supports_vision {
                    skipped_count += 1;
                    continue;
                }
                let id = make_lazy_file_id(&workspace_id, &rel_path);
                let size_bytes = fs_meta.len();
                pending.push(AutoTagCandidateDto {
                    id,
                    name,
                    ext: ext_lower.to_uppercase(),
                    category: category.to_string(),
                    path: full_path.to_string_lossy().to_string(),
                    rel_path,
                    size_bytes,
                    size_label: format_size(size_bytes, false),
                    modified: format_modified(&fs_meta),
                    tags: Vec::new(),
                    note: String::new(),
                    ai_tag_status: "none".to_string(),
                    ai_tag_attempts: 0,
                });
            }
        }

        pending.sort_by(|a, b| b.modified.cmp(&a.modified));

        Ok(AutoTagQueueSnapshotDto {
            pending,
            failed_count,
            skipped_count,
            done_count,
        })
    })
    .await
    .map_err(|e| format!("auto-tag scan task failed: {e}"))?
}

#[tauri::command]
pub fn set_file_ai_tag_state(
    state: State<'_, AppState>,
    workspace_id: String,
    rel_path: String,
    status: String,
    error: Option<String>,
    increment_attempts: Option<bool>,
) -> Result<i64, String> {
    let clean_rel = rel_path.trim().trim_matches('/').replace('\\', "/");
    if clean_rel.is_empty() {
        return Err("Invalid relative path".into());
    }
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let root = get_workspace_root(&conn, &workspace_id)?;
    let full = safe_join_rel(&root, &clean_rel)?;
    let ext_lower = full
        .extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .unwrap_or_else(|| "file".to_string());
    let category = classify_file(&ext_lower, full.is_dir());

    let (file_id, _, _, _) = ensure_file_record(&conn, &workspace_id, &clean_rel, category)?;
    let inc: i64 = if increment_attempts.unwrap_or(false) { 1 } else { 0 };
    let err_str = error.unwrap_or_default();
    let now = now_unix();

    conn.execute(
        "UPDATE files
         SET ai_tag_status = ?1,
             ai_tag_error = ?2,
             ai_tag_attempts = ai_tag_attempts + ?3,
             ai_tag_updated_at = ?4
         WHERE id = ?5",
        params![status, err_str, inc, now, file_id],
    )
    .map_err(|e| format!("failed to update AI tag state: {e}"))?;

    let attempts: i64 = conn
        .query_row(
            "SELECT ai_tag_attempts FROM files WHERE id = ?1",
            params![file_id],
            |row| row.get(0),
        )
        .unwrap_or(0);

    Ok(attempts)
}

#[tauri::command]
pub fn reset_failed_ai_tags(
    state: State<'_, AppState>,
    workspace_id: String,
) -> Result<usize, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let changed = conn
        .execute(
            "UPDATE files
             SET ai_tag_status = 'none', ai_tag_error = '', ai_tag_attempts = 0
             WHERE workspace_id = ?1 AND (ai_tag_status = 'failed' OR ai_tag_attempts >= 3)",
            params![workspace_id],
        )
        .map_err(|e| format!("failed to reset failed AI tags: {e}"))?;
    Ok(changed)
}
