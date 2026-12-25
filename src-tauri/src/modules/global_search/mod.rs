use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::Path;

use rusqlite::params;
use serde::Serialize;
use tauri::{AppHandle, Manager, State};

use crate::core::db::AppState;
use crate::modules::explorer::classify_file;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GlobalSearchHitDto {
    pub kind: String,
    pub id: String,
    pub workspace_id: String,
    pub workspace_name: String,
    pub title: String,
    pub subtitle: String,
    pub snippet: String,
    pub score: i64,
    pub rel_path: Option<String>,
    pub category: Option<String>,
    pub ext: Option<String>,
    pub board_id: Option<String>,
    pub url: Option<String>,
    pub tags: Vec<String>,
}

fn score_text(haystack: &str, tokens: &[String], exact_weight: i64, token_weight: i64) -> i64 {
    if haystack.is_empty() {
        return 0;
    }
    let lower = haystack.to_lowercase();
    let mut score = 0i64;
    let mut matched = 0usize;
    for tok in tokens {
        if lower == *tok {
            score += exact_weight;
            matched += 1;
        } else if lower.contains(tok.as_str()) {
            score += token_weight;
            matched += 1;
        }
    }
    if matched == tokens.len() && tokens.len() > 1 {
        score += token_weight;
    }
    score
}

fn extract_snippet(text: &str, tokens: &[String]) -> String {
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    let lower = trimmed.to_lowercase();
    let mut best_idx: Option<usize> = None;
    for tok in tokens {
        if let Some(pos) = lower.find(tok.as_str()) {
            best_idx = Some(best_idx.map_or(pos, |cur| cur.min(pos)));
        }
    }

    let chars: Vec<char> = trimmed.chars().collect();
    if chars.len() <= 140 {
        return trimmed.replace('\r', "").replace('\n', " ");
    }

    let char_start = if let Some(byte_pos) = best_idx {
        let prefix_chars = trimmed[..byte_pos.min(trimmed.len())].chars().count();
        prefix_chars.saturating_sub(36)
    } else {
        0
    };
    let char_end = (char_start + 130).min(chars.len());
    let slice: String = chars[char_start..char_end].iter().collect();
    let clean = slice.replace('\r', "").replace('\n', " ");
    let prefix = if char_start > 0 { "…" } else { "" };
    let suffix = if char_end < chars.len() { "…" } else { "" };
    format!("{prefix}{clean}{suffix}")
}

fn walk_workspace_files(
    root: &Path,
    dir: &Path,
    depth: usize,
    out: &mut Vec<(String, String, String, std::path::PathBuf)>,
) {
    if depth > 6 || out.len() >= 1500 {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        if out.len() >= 1500 {
            break;
        }
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.')
            || matches!(
                name.as_str(),
                "node_modules" | "target" | "dist" | "build" | "__pycache__" | ".git"
            )
        {
            continue;
        }
        let Ok(ft) = entry.file_type() else {
            continue;
        };
        if ft.is_symlink() {
            continue;
        }
        if ft.is_dir() {
            walk_workspace_files(root, &path, depth + 1, out);
        } else if ft.is_file() {
            let rel = path
                .strip_prefix(root)
                .map(|p| p.to_string_lossy().replace('\\', "/"))
                .unwrap_or_else(|_| name.clone());
            let ext = path
                .extension()
                .map(|e| e.to_string_lossy().to_lowercase())
                .unwrap_or_default();
            out.push((name, rel, ext, path));
        }
    }
}

#[tauri::command]
pub async fn global_search(
    app: AppHandle,
    query: String,
    scope: Option<String>,
    active_workspace_id: Option<String>,
    kinds: Option<Vec<String>>,
    limit: Option<usize>,
) -> Result<Vec<GlobalSearchHitDto>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        global_search_sync(state, query, scope, active_workspace_id, kinds, limit)
    })
    .await
    .map_err(|e| format!("global search task failed: {e}"))?
}

fn global_search_sync(
    state: State<'_, AppState>,
    query: String,
    scope: Option<String>,
    active_workspace_id: Option<String>,
    kinds: Option<Vec<String>>,
    limit: Option<usize>,
) -> Result<Vec<GlobalSearchHitDto>, String> {
    let tokens: Vec<String> = query
        .split_whitespace()
        .map(|s| s.trim().to_lowercase())
        .filter(|s| !s.is_empty())
        .collect();
    if tokens.is_empty() {
        return Ok(Vec::new());
    }

    let max_results = limit.unwrap_or(45).clamp(5, 120);
    let active_ws = active_workspace_id.unwrap_or_default().trim().to_string();
    let scope_all = scope.as_deref() == Some("all") || active_ws.is_empty();

    let allowed_kinds: Option<HashSet<String>> = kinds.and_then(|ks| {
        if ks.is_empty() {
            None
        } else {
            Some(ks.into_iter().collect())
        }
    });
    let allow = |k: &str| {
        allowed_kinds
            .as_ref()
            .map_or(true, |set| set.contains(k))
    };

    let conn = state.db.lock().map_err(|e| e.to_string())?;

    // Load workspaces map
    let mut workspaces: Vec<(String, String, String)> = Vec::new();
    let mut ws_names: HashMap<String, String> = HashMap::new();
    {
        let mut stmt = conn
            .prepare("SELECT id, name, path FROM workspaces ORDER BY created_at ASC")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                ))
            })
            .map_err(|e| e.to_string())?;
        for r in rows.flatten() {
            let resolved_pb = crate::core::db::resolve_stored_path(&r.2);
            if !crate::modules::workspaces::is_managed_workspace_path(&resolved_pb) {
                continue;
            }
            let resolved_path = resolved_pb.to_string_lossy().to_string();
            ws_names.insert(r.0.clone(), r.1.clone());
            if scope_all || r.0 == active_ws {
                workspaces.push((r.0, r.1, resolved_path));
            }
        }
    }

    let mut hits: Vec<GlobalSearchHitDto> = Vec::new();

    // 1. Files (metadata + filesystem scan + bounded text content)
    if allow("file") {
        for (ws_id, ws_name, ws_path) in &workspaces {
            let mut meta_map: HashMap<String, (String, Vec<String>, String)> = HashMap::new();
            if let Ok(mut stmt) = conn.prepare(
                "SELECT id, rel_path, tags_json, note FROM files WHERE workspace_id = ?1",
            ) {
                if let Ok(rows) = stmt.query_map(params![ws_id], |row| {
                    let id: String = row.get(0)?;
                    let rel: String = row.get(1)?;
                    let tags_json: String = row.get(2)?;
                    let note: String = row.get(3)?;
                    let tags: Vec<String> = serde_json::from_str(&tags_json).unwrap_or_default();
                    Ok((rel, (id, tags, note)))
                }) {
                    for (rel, val) in rows.flatten() {
                        meta_map.insert(rel, val);
                    }
                }
            }

            let root = Path::new(ws_path);
            let mut walked = Vec::new();
            if root.is_dir() {
                walk_workspace_files(root, root, 0, &mut walked);
            }

            for (name, rel, ext, full_path) in walked {
                let category = classify_file(&ext, false);
                let (file_id, tags, note) = meta_map
                    .get(&rel)
                    .cloned()
                    .unwrap_or_else(|| (format!("{ws_id}:{rel}"), Vec::new(), String::new()));

                let mut score = 0i64;
                score += score_text(&name, &tokens, 120, 60);
                score += score_text(&rel, &tokens, 45, 25);
                if !tags.is_empty() {
                    score += score_text(&tags.join(" "), &tokens, 85, 45);
                }
                if !note.is_empty() {
                    score += score_text(&note, &tokens, 55, 30);
                }

                let mut snippet = if !note.is_empty() && score_text(&note, &tokens, 1, 1) > 0 {
                    extract_snippet(&note, &tokens)
                } else {
                    String::new()
                };

                // Check bounded text content (including cached PDF & DOCX text) if still unmatched or to enrich snippet
                if ((category == "text" || category == "code") || ext == "pdf" || ext == "docx")
                    && (score == 0 || snippet.is_empty())
                {
                    if ext == "pdf" {
                        if let Some(text) = crate::modules::pdf::extract_pdf_text_cached(&conn, &full_path, 32_000) {
                            let content_score = score_text(&text, &tokens, 32, 20);
                            if content_score > 0 {
                                score += content_score;
                                if snippet.is_empty() {
                                    snippet = extract_snippet(&text, &tokens);
                                }
                            }
                        }
                    } else if ext == "docx" {
                        if let Some(text) = crate::modules::docx::extract_docx_text_cached(&conn, &full_path, 32_000) {
                            let content_score = score_text(&text, &tokens, 32, 20);
                            if content_score > 0 {
                                score += content_score;
                                if snippet.is_empty() {
                                    snippet = extract_snippet(&text, &tokens);
                                }
                            }
                        }
                    } else if let Ok(meta) = fs::metadata(&full_path) {
                        if meta.len() <= 256 * 1024 {
                            if let Ok(bytes) = fs::read(&full_path) {
                                if let Ok(text) = String::from_utf8(bytes) {
                                    let content_score = score_text(&text, &tokens, 30, 18);
                                    if content_score > 0 {
                                        score += content_score;
                                        if snippet.is_empty() {
                                            snippet = extract_snippet(&text, &tokens);
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                if score > 0 {
                    hits.push(GlobalSearchHitDto {
                        kind: "file".to_string(),
                        id: file_id,
                        workspace_id: ws_id.clone(),
                        workspace_name: ws_name.clone(),
                        title: name,
                        subtitle: rel.clone(),
                        snippet,
                        score,
                        rel_path: Some(rel),
                        category: Some(category.to_string()),
                        ext: Some(ext.to_uppercase()),
                        board_id: None,
                        url: None,
                        tags,
                    });
                }
            }
        }
    }

    // 2. Notes
    if allow("note") {
        let mut stmt = conn
            .prepare("SELECT id, workspace_id, title, content, pinned FROM notes ORDER BY updated_at DESC")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                    row.get::<_, String>(3)?,
                    row.get::<_, i64>(4)?,
                ))
            })
            .map_err(|e| e.to_string())?;
        for (id, ws_id, title, content, pinned) in rows.flatten() {
            if !scope_all && !ws_id.is_empty() && ws_id != active_ws {
                continue;
            }
            let mut score = score_text(&title, &tokens, 110, 55) + score_text(&content, &tokens, 45, 25);
            if score > 0 {
                if pinned != 0 {
                    score += 8;
                }
                let ws_name = ws_names
                    .get(&ws_id)
                    .cloned()
                    .unwrap_or_else(|| "Notes".to_string());
                let display_title = if title.trim().is_empty() {
                    content.lines().next().unwrap_or("Untitled Note").trim().to_string()
                } else {
                    title
                };
                hits.push(GlobalSearchHitDto {
                    kind: "note".to_string(),
                    id,
                    workspace_id: ws_id,
                    workspace_name: ws_name,
                    title: display_title,
                    subtitle: "Studio Note".to_string(),
                    snippet: extract_snippet(&content, &tokens),
                    score,
                    rel_path: None,
                    category: None,
                    ext: None,
                    board_id: None,
                    url: None,
                    tags: Vec::new(),
                });
            }
        }
    }

    // 3. Moodboard items
    if allow("moodboard") {
        let mut board_names: HashMap<String, String> = HashMap::new();
        if let Ok(mut bstmt) = conn.prepare("SELECT id, name FROM moodboards") {
            if let Ok(brows) = bstmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))) {
                for (bid, bname) in brows.flatten() {
                    board_names.insert(bid, bname);
                }
            }
        }
        let mut stmt = conn
            .prepare(
                "SELECT id, board_id, workspace_id, kind, title, content, asset_path
                 FROM moodboard_items ORDER BY updated_at DESC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                    row.get::<_, String>(3)?,
                    row.get::<_, String>(4)?,
                    row.get::<_, String>(5)?,
                    row.get::<_, String>(6)?,
                ))
            })
            .map_err(|e| e.to_string())?;
        for (id, board_id, ws_id, item_kind, title, content, asset_path) in rows.flatten() {
            if !scope_all && !ws_id.is_empty() && ws_id != active_ws {
                continue;
            }
            let score = score_text(&title, &tokens, 95, 48)
                + score_text(&content, &tokens, 45, 24)
                + score_text(&asset_path, &tokens, 40, 20);
            if score > 0 {
                let board_name = board_names
                    .get(&board_id)
                    .cloned()
                    .unwrap_or_else(|| "Moodboard".to_string());
                let ws_name = ws_names
                    .get(&ws_id)
                    .cloned()
                    .unwrap_or_else(|| "Shared".to_string());
                let display_title = if !title.trim().is_empty() {
                    title
                } else if !content.trim().is_empty() {
                    extract_snippet(&content, &tokens)
                } else {
                    format!("Moodboard {item_kind}")
                };
                hits.push(GlobalSearchHitDto {
                    kind: "moodboard".to_string(),
                    id,
                    workspace_id: ws_id,
                    workspace_name: ws_name,
                    title: display_title,
                    subtitle: format!("Board · {board_name}"),
                    snippet: extract_snippet(&content, &tokens),
                    score,
                    rel_path: None,
                    category: Some(item_kind),
                    ext: None,
                    board_id: Some(board_id),
                    url: None,
                    tags: Vec::new(),
                });
            }
        }
    }

    // Release main aterves.db lock before querying isolated optional plugin databases
    drop(conn);

    // 4. Embedded YouTube (isolated .aterves/plugin_data/youtube/plugin.db)
    if allow("youtube") {
        let _ = crate::modules::youtube::with_youtube_db_if_exists(&state, |pconn| {
            let mut stmt = pconn
                .prepare(
                    "SELECT id, workspace_id, title, note, url
                     FROM embedded_youtube ORDER BY created_at DESC",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map([], |row| {
                    Ok((
                        row.get::<_, String>(0)?,
                        row.get::<_, String>(1)?,
                        row.get::<_, String>(2)?,
                        row.get::<_, String>(3)?,
                        row.get::<_, String>(4)?,
                    ))
                })
                .map_err(|e| e.to_string())?;
            for (id, ws_id, title, note, url) in rows.flatten() {
                if !scope_all && !ws_id.is_empty() && ws_id != active_ws {
                    continue;
                }
                let score = score_text(&title, &tokens, 100, 50)
                    + score_text(&note, &tokens, 50, 26)
                    + score_text(&url, &tokens, 30, 15);
                if score > 0 {
                    let ws_name = ws_names
                        .get(&ws_id)
                        .cloned()
                        .unwrap_or_else(|| "YouTube".to_string());
                    hits.push(GlobalSearchHitDto {
                        kind: "youtube".to_string(),
                        id,
                        workspace_id: ws_id,
                        workspace_name: ws_name,
                        title: if title.trim().is_empty() { url.clone() } else { title },
                        subtitle: "YouTube Shelf".to_string(),
                        snippet: extract_snippet(&note, &tokens),
                        score,
                        rel_path: None,
                        category: None,
                        ext: None,
                        board_id: None,
                        url: Some(url),
                        tags: Vec::new(),
                    });
                }
            }
            Ok(())
        })?;
    }

    // 5. Expenses / Studio Ledger (isolated .aterves/plugin_data/expenses/plugin.db)
    if allow("expense") {
        let _ = crate::modules::expenses::with_expenses_db_if_exists(&state, |pconn| {
            let mut wallet_names: HashMap<String, String> = HashMap::new();
            if let Ok(mut wstmt) = pconn.prepare("SELECT id, name FROM expense_wallets") {
                if let Ok(wrows) = wstmt.query_map([], |r| {
                    Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
                }) {
                    for (wid, wname) in wrows.flatten() {
                        wallet_names.insert(wid, wname);
                    }
                }
            }
            let mut stmt = pconn
                .prepare(
                    "SELECT id, workspace_id, wallet_id, kind, amount, currency, category, title, vendor, date, tags_json, note
                     FROM expenses ORDER BY date DESC",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map([], |row| {
                    Ok((
                        row.get::<_, String>(0)?,
                        row.get::<_, String>(1)?,
                        row.get::<_, String>(2)?,
                        row.get::<_, String>(3)?,
                        row.get::<_, f64>(4)?,
                        row.get::<_, String>(5)?,
                        row.get::<_, String>(6)?,
                        row.get::<_, String>(7)?,
                        row.get::<_, String>(8)?,
                        row.get::<_, String>(9)?,
                        row.get::<_, String>(10)?,
                        row.get::<_, String>(11)?,
                    ))
                })
                .map_err(|e| e.to_string())?;
            for (
                id,
                ws_id,
                wallet_id,
                entry_kind,
                amount,
                currency,
                category,
                title,
                vendor,
                date,
                tags_json,
                note,
            ) in rows.flatten()
            {
                if !scope_all && !ws_id.is_empty() && ws_id != active_ws {
                    continue;
                }
                let wallet_name = wallet_names
                    .get(&wallet_id)
                    .cloned()
                    .unwrap_or_default();
                let tags: Vec<String> = serde_json::from_str(&tags_json).unwrap_or_default();
                let score = score_text(&title, &tokens, 105, 52)
                    + score_text(&wallet_name, &tokens, 85, 45)
                    + score_text(&vendor, &tokens, 80, 42)
                    + score_text(&category, &tokens, 75, 38)
                    + score_text(&date, &tokens, 60, 30)
                    + score_text(&tags.join(" "), &tokens, 70, 35)
                    + score_text(&note, &tokens, 40, 22);
                if score > 0 {
                    let sign = match entry_kind.as_str() {
                        "income" => "+",
                        "transfer" => "⇄",
                        _ => "-",
                    };
                    let ws_name = if ws_id.is_empty() {
                        "Personal".to_string()
                    } else {
                        ws_names
                            .get(&ws_id)
                            .cloned()
                            .unwrap_or_else(|| "Ledger".to_string())
                    };
                    let wallet_part = if wallet_name.is_empty() {
                        String::new()
                    } else {
                        format!(" · {wallet_name}")
                    };
                    hits.push(GlobalSearchHitDto {
                        kind: "expense".to_string(),
                        id,
                        workspace_id: ws_id,
                        workspace_name: ws_name,
                        title,
                        subtitle: format!("{date}{wallet_part} · {category} · {sign}{amount:.2} {currency}"),
                        snippet: if !vendor.is_empty() && !note.is_empty() {
                            format!("{vendor} — {}", extract_snippet(&note, &tokens))
                        } else if !vendor.is_empty() {
                            vendor
                        } else {
                            extract_snippet(&note, &tokens)
                        },
                        score,
                        rel_path: None,
                        category: Some(entry_kind),
                        ext: None,
                        board_id: None,
                        url: None,
                        tags,
                    });
                }
            }
            Ok(())
        })?;
    }

    // 6. Tasks (isolated .aterves/plugin_data/tasks/plugin.db)
    if allow("task") {
        let _ = crate::modules::tasks::with_tasks_db_if_exists(&state, |pconn| {
            if let Ok(mut stmt) = pconn.prepare(
                "SELECT id, workspace_id, title, description, status, priority, due_date, tags_json
                 FROM tasks ORDER BY updated_at DESC",
            ) {
                if let Ok(rows) = stmt.query_map([], |row| {
                    Ok((
                        row.get::<_, String>(0)?,
                        row.get::<_, String>(1)?,
                        row.get::<_, String>(2)?,
                        row.get::<_, String>(3)?,
                        row.get::<_, String>(4)?,
                        row.get::<_, String>(5)?,
                        row.get::<_, String>(6)?,
                        row.get::<_, String>(7)?,
                    ))
                }) {
                    for (id, ws_id, title, description, status, priority, due_date, tags_json) in
                        rows.flatten()
                    {
                        if !scope_all && !ws_id.is_empty() && ws_id != active_ws {
                            continue;
                        }
                        let tags: Vec<String> = serde_json::from_str(&tags_json).unwrap_or_default();
                        let score = score_text(&title, &tokens, 110, 55)
                            + score_text(&description, &tokens, 45, 24)
                            + score_text(&tags.join(" "), &tokens, 70, 35)
                            + score_text(&status, &tokens, 35, 18);
                        if score > 0 {
                            let ws_name = ws_names
                                .get(&ws_id)
                                .cloned()
                                .unwrap_or_else(|| "Tasks".to_string());
                            let due_part = if due_date.is_empty() {
                                String::new()
                            } else {
                                format!(" · due {due_date}")
                            };
                            hits.push(GlobalSearchHitDto {
                                kind: "task".to_string(),
                                id,
                                workspace_id: ws_id,
                                workspace_name: ws_name,
                                title,
                                subtitle: format!("{} · {}{}", status.to_uppercase(), priority.to_uppercase(), due_part),
                                snippet: extract_snippet(&description, &tokens),
                                score,
                                rel_path: None,
                                category: Some(status),
                                ext: None,
                                board_id: None,
                                url: None,
                                tags,
                            });
                        }
                    }
                }
            }
            Ok(())
        })?;
    }

    // 7. Bookmarks (isolated .aterves/plugin_data/bookmarks/plugin.db)
    if allow("bookmark") {
        let _ = crate::modules::bookmarks::with_bookmarks_db_if_exists(&state, |pconn| {
            if let Ok(mut stmt) = pconn.prepare(
                "SELECT id, workspace_id, url, title, description, site_name, category, tags_json, note
                 FROM bookmarks ORDER BY pinned DESC, created_at DESC",
            ) {
                if let Ok(rows) = stmt.query_map([], |row| {
                    Ok((
                        row.get::<_, String>(0)?,
                        row.get::<_, String>(1)?,
                        row.get::<_, String>(2)?,
                        row.get::<_, String>(3)?,
                        row.get::<_, String>(4)?,
                        row.get::<_, String>(5)?,
                        row.get::<_, String>(6)?,
                        row.get::<_, String>(7)?,
                        row.get::<_, String>(8)?,
                    ))
                }) {
                    for (id, ws_id, url, title, description, site_name, category, tags_json, note) in
                        rows.flatten()
                    {
                        if !scope_all && !ws_id.is_empty() && ws_id != active_ws {
                            continue;
                        }
                        let tags: Vec<String> = serde_json::from_str(&tags_json).unwrap_or_default();
                        let score = score_text(&title, &tokens, 110, 55)
                            + score_text(&url, &tokens, 60, 30)
                            + score_text(&site_name, &tokens, 55, 28)
                            + score_text(&description, &tokens, 45, 22)
                            + score_text(&tags.join(" "), &tokens, 75, 38)
                            + score_text(&note, &tokens, 50, 25);
                        if score > 0 {
                            let ws_name = ws_names
                                .get(&ws_id)
                                .cloned()
                                .unwrap_or_else(|| "Bookmarks".to_string());
                            hits.push(GlobalSearchHitDto {
                                kind: "bookmark".to_string(),
                                id,
                                workspace_id: ws_id,
                                workspace_name: ws_name,
                                title: if title.is_empty() { url.clone() } else { title },
                                subtitle: if site_name.is_empty() {
                                    category.clone()
                                } else {
                                    format!("{site_name} · {category}")
                                },
                                snippet: if !note.is_empty() {
                                    extract_snippet(&note, &tokens)
                                } else {
                                    extract_snippet(&description, &tokens)
                                },
                                score,
                                rel_path: None,
                                category: Some(category),
                                ext: None,
                                board_id: None,
                                url: Some(url),
                                tags,
                            });
                        }
                    }
                }
            }
            Ok(())
        })?;
    }

    hits.sort_by(|a, b| b.score.cmp(&a.score).then_with(|| a.title.cmp(&b.title)));
    hits.truncate(max_results);
    Ok(hits)
}
