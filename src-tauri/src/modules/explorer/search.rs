use std::collections::HashMap;
use std::fs::{self, File};
use std::io::Read;
use std::path::PathBuf;

use rusqlite::params;
use tauri::{AppHandle, Manager};

use crate::core::db::AppState;

use super::dto::{SearchWorkspaceFilesRequest, WorkspaceFilePreviewDto, WorkspaceSearchHitDto};
use super::helpers::{
    classify_file, ensure_file_record, format_modified, format_size, get_workspace_root,
    safe_join_rel, walk_workspace_entries,
};

fn extract_content_snippet(text: &str, token: &str) -> String {
    let lower = text.to_lowercase();
    let Some(byte_pos) = lower.find(token) else {
        return String::new();
    };
    let mut start = byte_pos.saturating_sub(70);
    while start > 0 && !text.is_char_boundary(start) {
        start -= 1;
    }
    let mut end = (byte_pos + token.len() + 130).min(text.len());
    while end < text.len() && !text.is_char_boundary(end) {
        end += 1;
    }
    let raw = text[start..end].replace('\r', " ").replace('\n', " ");
    let collapsed = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    let prefix = if start > 0 { "…" } else { "" };
    let suffix = if end < text.len() { "…" } else { "" };
    format!("{prefix}{collapsed}{suffix}")
}

#[tauri::command]
pub async fn search_workspace_files(
    app: AppHandle,
    request: SearchWorkspaceFilesRequest,
) -> Result<Vec<WorkspaceSearchHitDto>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let (root, meta_map) = {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            let workspace_root = if request.library_bucket.is_some() {
                PathBuf::new()
            } else {
                get_workspace_root(&conn, &request.workspace_id)?
            };
            let scan_root = if let Some(bucket) = request.library_bucket.as_deref() {
                crate::modules::library::resolve_bucket_root(bucket)?.1
            } else {
                workspace_root
            };
            let root = if let Some(relative) = request
                .root_path
                .as_deref()
                .filter(|p| !p.trim().is_empty())
            {
                safe_join_rel(&scan_root, relative)?
            } else {
                scan_root
            };
            if !root.is_dir() {
                return Ok(Vec::new());
            }

            let mut meta_map: HashMap<String, (String, Vec<String>, String)> = HashMap::new();
            if request.library_bucket.is_none() {
                let mut stmt = conn
                    .prepare(
                        "SELECT id, rel_path, tags_json, note FROM files WHERE workspace_id = ?1",
                    )
                    .map_err(|e| e.to_string())?;
                let rows = stmt
                    .query_map(params![&request.workspace_id], |row| {
                        Ok((
                            row.get::<_, String>(0)?,
                            row.get::<_, String>(1)?,
                            row.get::<_, String>(2)?,
                            row.get::<_, String>(3)?,
                        ))
                    })
                    .map_err(|e| e.to_string())?;
                for r in rows.flatten() {
                    let tags: Vec<String> = serde_json::from_str(&r.2).unwrap_or_default();
                    meta_map.insert(r.1, (r.0, tags, r.3));
                }
            }
            (root, meta_map)
        };

        let root_prefix = request
            .root_path
            .as_deref()
            .unwrap_or("")
            .trim_matches(|c| c == '/' || c == '\\')
            .to_string();
        let mut walked: Vec<(String, String, PathBuf, bool)> = Vec::new();
        walk_workspace_entries(&root, &root, &root_prefix, 32, 50_000, &mut walked);

        let tokens: Vec<String> = request
            .query
            .as_deref()
            .unwrap_or("")
            .split(|c: char| c.is_whitespace() || c == ',' || c == ';')
            .map(|s| s.trim().to_lowercase())
            .filter(|s| !s.is_empty())
            .collect();

        let want_category = request
            .category
            .as_deref()
            .map(|s| s.trim().to_lowercase())
            .filter(|s| {
                matches!(
                    s.as_str(),
                    "image" | "video" | "audio" | "code" | "text" | "folder"
                )
            });

        let want_exts: Vec<String> = request
            .extensions
            .clone()
            .unwrap_or_default()
            .into_iter()
            .map(|e| e.trim().trim_start_matches('.').to_lowercase())
            .filter(|e| !e.is_empty() && e != "*" && e != "all" && e != "any")
            .collect();

        let want_tags: Vec<String> = request
            .tags
            .clone()
            .unwrap_or_default()
            .into_iter()
            .map(|t| t.trim().trim_start_matches('#').to_uppercase())
            .filter(|t| !t.is_empty() && t != "*" && t != "ALL" && t != "ANY")
            .collect();

        let is_iso_date = |s: &str| -> bool {
            let bytes = s.as_bytes();
            bytes.len() >= 10
                && bytes[0..4].iter().all(|b| b.is_ascii_digit())
                && bytes[4] == b'-'
                && bytes[5..7].iter().all(|b| b.is_ascii_digit())
                && bytes[7] == b'-'
                && bytes[8..10].iter().all(|b| b.is_ascii_digit())
        };

        let after_date = request
            .modified_after
            .as_deref()
            .map(|s| s.trim().to_string())
            .filter(|s| is_iso_date(s));
        let before_date = request
            .modified_before
            .as_deref()
            .map(|s| s.trim().to_string())
            .filter(|s| is_iso_date(s));

        let include_content = request.include_content.unwrap_or(true);
        let limit = request.limit.unwrap_or(25).clamp(1, 60);

        const MAX_CONTENT_SCAN_BYTES: u64 = 512 * 1024;
        let mut content_reads = 0usize;
        const MAX_CONTENT_READS: usize = 600;

        struct Candidate {
            matched_tokens: usize,
            score: i32,
            modified: String,
            id: Option<String>,
            name: String,
            ext_upper: String,
            category: &'static str,
            path: String,
            rel_path: String,
            size_bytes: u64,
            size_label: String,
            tags: Vec<String>,
            note: String,
            snippet: Option<String>,
        }

        let mut candidates: Vec<Candidate> = Vec::new();

        for (name, rel_path, full_path, is_dir) in walked {
            if is_dir && want_category.as_deref() != Some("folder") {
                continue;
            }
            let Ok(fs_meta) = fs::metadata(&full_path) else {
                continue;
            };
            let ext_lower = if is_dir {
                "dir".to_string()
            } else {
                full_path
                    .extension()
                    .map(|e| e.to_string_lossy().to_lowercase())
                    .unwrap_or_else(|| "file".to_string())
            };
            let category = classify_file(&ext_lower, is_dir);

            if let Some(ref wc) = want_category {
                if category != wc.as_str() {
                    continue;
                }
            }
            if !want_exts.is_empty() && !want_exts.iter().any(|e| e == &ext_lower) {
                continue;
            }

            let modified = format_modified(&fs_meta);
            let mod_date = modified.get(..10).unwrap_or(&modified);
            if let Some(ref after) = after_date {
                let cmp_after = after.get(..10).unwrap_or(after);
                if mod_date < cmp_after {
                    continue;
                }
            }
            if let Some(ref before) = before_date {
                let cmp_before = before.get(..10).unwrap_or(before);
                if mod_date > cmp_before {
                    continue;
                }
            }

            let (existing_id, tags, note) = match meta_map.get(&rel_path) {
                Some((id, t, n)) => (Some(id.clone()), t.clone(), n.clone()),
                None => (None, Vec::new(), String::new()),
            };

            if !want_tags.is_empty() {
                let upper_tags: Vec<String> = tags.iter().map(|t| t.to_uppercase()).collect();
                if !want_tags.iter().any(|wt| upper_tags.iter().any(|ut| ut == wt)) {
                    continue;
                }
            }

            let size_bytes = if is_dir { 0 } else { fs_meta.len() };
            let name_lower = name.to_lowercase();
            let rel_lower = rel_path.to_lowercase();
            let tags_lower: Vec<String> = tags.iter().map(|t| t.to_lowercase()).collect();
            let note_lower = note.to_lowercase();

            let mut score: i32 = 0;
            let mut matched_tokens: usize = 0;
            let mut snippet: Option<String> = None;

            if tokens.is_empty() {
                score = 10;
            } else {
                let mut content_text: Option<String> = None;
                let mut content_lower: Option<String> = None;

                for tok in &tokens {
                    let mut tok_hit = false;
                    if name_lower == *tok {
                        score += 120;
                        tok_hit = true;
                    } else if name_lower.contains(tok) {
                        score += 70;
                        tok_hit = true;
                    }
                    if rel_lower.contains(tok) {
                        score += 30;
                        tok_hit = true;
                    }
                    if tags_lower.iter().any(|t| t == tok || t.contains(tok)) {
                        score += 65;
                        tok_hit = true;
                    }
                    if !note_lower.is_empty() && note_lower.contains(tok) {
                        score += 50;
                        tok_hit = true;
                    }

                    if !tok_hit
                        && include_content
                        && !is_dir
                        && ((category == "text" || category == "code")
                            || ext_lower == "pdf"
                            || ext_lower == "docx")
                        && size_bytes > 0
                        && (size_bytes <= MAX_CONTENT_SCAN_BYTES
                            || ext_lower == "pdf"
                            || ext_lower == "docx")
                        && content_reads < MAX_CONTENT_READS
                    {
                        if content_text.is_none() {
                            content_reads += 1;
                            if ext_lower == "pdf" {
                                if let Ok(conn) = state.db.lock() {
                                    if let Some(s) = crate::modules::pdf::extract_pdf_text_cached(
                                        &conn, &full_path, 48_000,
                                    ) {
                                        content_lower = Some(s.to_lowercase());
                                        content_text = Some(s);
                                    }
                                }
                            } else if ext_lower == "docx" {
                                if let Ok(conn) = state.db.lock() {
                                    if let Some(s) =
                                        crate::modules::docx::extract_docx_text_cached(
                                            &conn, &full_path, 48_000,
                                        )
                                    {
                                        content_lower = Some(s.to_lowercase());
                                        content_text = Some(s);
                                    }
                                }
                            } else if let Ok(bytes) = fs::read(&full_path) {
                                if let Ok(s) = String::from_utf8(bytes) {
                                    content_lower = Some(s.to_lowercase());
                                    content_text = Some(s);
                                }
                            }
                        }
                        if let (Some(ref cl), Some(ref ct)) = (&content_lower, &content_text) {
                            if cl.contains(tok) {
                                score += 40;
                                tok_hit = true;
                                if snippet.is_none() {
                                    let sn = extract_content_snippet(ct, tok);
                                    if !sn.is_empty() {
                                        snippet = Some(sn);
                                    }
                                }
                            }
                        }
                    }

                    if tok_hit {
                        matched_tokens += 1;
                    }
                }

                if matched_tokens == 0 {
                    continue;
                }
                if matched_tokens == tokens.len() {
                    score += 100;
                }
            }

            candidates.push(Candidate {
                matched_tokens,
                score,
                modified,
                id: existing_id,
                name,
                ext_upper: ext_lower.to_uppercase(),
                category,
                path: full_path.to_string_lossy().to_string(),
                rel_path,
                size_bytes,
                size_label: format_size(size_bytes, is_dir),
                tags,
                note,
                snippet,
            });
        }

        candidates.sort_by(|a, b| {
            b.matched_tokens
                .cmp(&a.matched_tokens)
                .then_with(|| b.score.cmp(&a.score))
                .then_with(|| b.modified.cmp(&a.modified))
        });
        candidates.truncate(limit);

        let conn = state.db.lock().map_err(|e| e.to_string())?;
        let mut hits = Vec::with_capacity(candidates.len());
        for c in candidates {
            let id = match c.id {
                Some(existing) => existing,
                None if request.library_bucket.is_some() => format!(
                    "library:{}:{}",
                    request.library_bucket.as_deref().unwrap_or_default(),
                    c.rel_path
                ),
                None => ensure_file_record(&conn, &request.workspace_id, &c.rel_path, c.category)?.0,
            };
            hits.push(WorkspaceSearchHitDto {
                id,
                name: c.name,
                ext: c.ext_upper,
                category: c.category.to_string(),
                path: c.path,
                rel_path: c.rel_path,
                size_bytes: c.size_bytes,
                size_label: c.size_label,
                modified: c.modified,
                tags: c.tags,
                note: c.note,
                snippet: c.snippet,
                score: c.score,
            });
        }

        Ok(hits)
    })
    .await
    .map_err(|e| format!("search task failed: {e}"))?
}

#[tauri::command]
pub async fn read_workspace_file_preview(
    app: AppHandle,
    workspace_id: String,
    rel_path: String,
    max_bytes: Option<usize>,
) -> Result<WorkspaceFilePreviewDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let clean_rel = rel_path.trim().trim_matches('/').replace('\\', "/");
        if clean_rel.is_empty() {
            return Err("Invalid relative path".into());
        }
        let root = {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            get_workspace_root(&conn, &workspace_id)?
        };
        let full = safe_join_rel(&root, &clean_rel)?;
        if !full.is_file() {
            return Err(format!("File not found: {clean_rel}"));
        }

        let meta = fs::metadata(&full).map_err(|e| format!("metadata error: {e}"))?;
        let name = full
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_default();
        let ext_lower = full
            .extension()
            .map(|e| e.to_string_lossy().to_lowercase())
            .unwrap_or_else(|| "file".to_string());
        let category = classify_file(&ext_lower, false);

        let (id, tags, note, media) = {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            ensure_file_record(&conn, &workspace_id, &clean_rel, category)?
        };

        let cap = max_bytes.unwrap_or(16_000).clamp(512, 120_000);
        let mut content: Option<String> = None;
        let mut truncated = false;

        if ext_lower == "pdf" {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            if let Some(text) = crate::modules::pdf::extract_pdf_text_cached(&conn, &full, cap) {
                if text.len() >= cap {
                    truncated = true;
                }
                content = Some(text);
            }
        } else if ext_lower == "docx" {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            if let Some(text) = crate::modules::docx::extract_docx_text_cached(&conn, &full, cap) {
                if text.len() >= cap {
                    truncated = true;
                }
                content = Some(text);
            }
        } else if category == "text" || category == "code" {
            // Bounded read: never load a multi-GB file into RAM just for a preview
            if let Ok(file) = File::open(&full) {
                let mut buf = Vec::with_capacity(cap.min(64 * 1024));
                if file.take((cap as u64) + 1).read_to_end(&mut buf).is_ok() {
                    if buf.len() > cap {
                        truncated = true;
                        content = Some(String::from_utf8_lossy(&buf[..cap]).to_string());
                    } else if let Ok(text) = String::from_utf8(buf) {
                        content = Some(text);
                    }
                }
            }
        }

        Ok(WorkspaceFilePreviewDto {
            id,
            name,
            ext: ext_lower.to_uppercase(),
            category: category.to_string(),
            path: full.to_string_lossy().to_string(),
            rel_path: clean_rel,
            size_bytes: meta.len(),
            modified: format_modified(&meta),
            tags,
            note,
            media,
            content,
            truncated,
        })
    })
    .await
    .map_err(|e| format!("preview task failed: {e}"))?
}
