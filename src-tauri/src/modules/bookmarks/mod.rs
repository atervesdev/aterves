use std::fs;
use std::path::PathBuf;
use std::time::Duration;

use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::core::db::{new_id, now_unix, AppState};
use crate::core::fs_ops::unique_path_in_dir;

const BOOKMARKS_MODULE_ID: &str = "bookmarks";

fn init_bookmarks_schema(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS bookmarks (
            id TEXT PRIMARY KEY,
            workspace_id TEXT NOT NULL DEFAULT '',
            url TEXT NOT NULL,
            title TEXT NOT NULL DEFAULT '',
            description TEXT NOT NULL DEFAULT '',
            site_name TEXT NOT NULL DEFAULT '',
            image_url TEXT NOT NULL DEFAULT '',
            favicon_url TEXT NOT NULL DEFAULT '',
            category TEXT NOT NULL DEFAULT 'article',
            tags_json TEXT NOT NULL DEFAULT '[]',
            note TEXT NOT NULL DEFAULT '',
            snapshot_md TEXT NOT NULL DEFAULT '',
            pinned INTEGER NOT NULL DEFAULT 0,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_bookmarks_ws ON bookmarks(workspace_id, pinned DESC, created_at DESC);",
    )
    .map_err(|e| format!("failed to initialize bookmarks plugin.db schema: {e}"))
}

pub(crate) fn with_bookmarks_db<T>(
    state: &AppState,
    f: impl FnOnce(&Connection) -> Result<T, String>,
) -> Result<T, String> {
    state
        .module_dbs
        .with_db(state, BOOKMARKS_MODULE_ID, init_bookmarks_schema, f)
}

pub(crate) fn with_bookmarks_db_if_exists<T>(
    state: &AppState,
    f: impl FnOnce(&Connection) -> Result<T, String>,
) -> Result<Option<T>, String> {
    state.module_dbs.with_db_if_exists(
        state,
        BOOKMARKS_MODULE_ID,
        init_bookmarks_schema,
        f,
    )
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BookmarkItemDto {
    pub id: String,
    pub workspace_id: String,
    pub url: String,
    pub title: String,
    pub description: String,
    pub site_name: String,
    pub image_url: String,
    pub favicon_url: String,
    pub category: String,
    pub tags: Vec<String>,
    pub note: String,
    pub snapshot_md: String,
    pub pinned: bool,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BookmarkMetaFetchDto {
    pub url: String,
    pub title: String,
    pub description: String,
    pub site_name: String,
    pub image_url: String,
    pub favicon_url: String,
    pub category: String,
    pub snapshot_md: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateBookmarkInput {
    pub workspace_id: String,
    pub url: String,
    pub title: Option<String>,
    pub description: Option<String>,
    pub site_name: Option<String>,
    pub image_url: Option<String>,
    pub favicon_url: Option<String>,
    pub category: Option<String>,
    pub tags: Option<Vec<String>>,
    pub note: Option<String>,
    pub snapshot_md: Option<String>,
    pub pinned: Option<bool>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateBookmarkInput {
    pub id: String,
    pub title: Option<String>,
    pub description: Option<String>,
    pub category: Option<String>,
    pub tags: Option<Vec<String>>,
    pub note: Option<String>,
    pub snapshot_md: Option<String>,
    pub pinned: Option<bool>,
}

fn map_bookmark(r: &rusqlite::Row<'_>) -> rusqlite::Result<BookmarkItemDto> {
    let tags_json: String = r.get(9)?;
    let tags: Vec<String> = serde_json::from_str(&tags_json).unwrap_or_default();
    let pinned_i: i64 = r.get(12)?;
    Ok(BookmarkItemDto {
        id: r.get(0)?,
        workspace_id: r.get(1)?,
        url: r.get(2)?,
        title: r.get(3)?,
        description: r.get(4)?,
        site_name: r.get(5)?,
        image_url: r.get(6)?,
        favicon_url: r.get(7)?,
        category: r.get(8)?,
        tags,
        note: r.get(10)?,
        snapshot_md: r.get(11)?,
        pinned: pinned_i != 0,
        created_at: r.get(13)?,
        updated_at: r.get(14)?,
    })
}

fn html_unescape(input: &str) -> String {
    input
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&apos;", "'")
        .replace("&nbsp;", " ")
}

fn extract_tag_inner(html: &str, tag: &str) -> String {
    let lower = html.to_lowercase();
    let open = format!("<{tag}");
    let close = format!("</{tag}>");
    if let Some(start) = lower.find(&open) {
        if let Some(gt) = lower[start..].find('>') {
            let content_start = start + gt + 1;
            if let Some(end_rel) = lower[content_start..].find(&close) {
                return html_unescape(html[content_start..content_start + end_rel].trim());
            }
        }
    }
    String::new()
}

fn extract_meta_attr(tag_str: &str, attr_name: &str) -> Option<String> {
    let lower = tag_str.to_lowercase();
    let needle = format!("{attr_name}=");
    let pos = lower.find(&needle)?;
    let rest = &tag_str[pos + needle.len()..];
    let first = rest.chars().next()?;
    if first == '"' || first == '\'' {
        let inner = &rest[1..];
        let end = inner.find(first)?;
        Some(html_unescape(inner[..end].trim()))
    } else {
        let end = rest
            .find(|c: char| c.is_whitespace() || c == '>')
            .unwrap_or(rest.len());
        Some(html_unescape(rest[..end].trim()))
    }
}

fn extract_meta_content(html: &str, keys: &[&str]) -> String {
    let lower = html.to_lowercase();
    let mut offset = 0usize;
    while let Some(pos) = lower[offset..].find("<meta") {
        let abs = offset + pos;
        let Some(end_rel) = lower[abs..].find('>') else {
            break;
        };
        let tag = &html[abs..=abs + end_rel];
        let prop = extract_meta_attr(tag, "property")
            .or_else(|| extract_meta_attr(tag, "name"))
            .unwrap_or_default()
            .to_lowercase();
        if keys.iter().any(|k| *k == prop) {
            if let Some(val) = extract_meta_attr(tag, "content") {
                if !val.is_empty() {
                    return val;
                }
            }
        }
        offset = abs + end_rel + 1;
    }
    String::new()
}

fn strip_tag_blocks(html: &str, tag: &str) -> String {
    let mut result = html.to_string();
    let open_pat = format!("<{tag}");
    let close_pat = format!("</{tag}>");
    loop {
        let lower = result.to_lowercase();
        let Some(start) = lower.find(&open_pat) else {
            break;
        };
        let end = lower[start..]
            .find(&close_pat)
            .map(|e| start + e + close_pat.len())
            .unwrap_or(result.len());
        result.replace_range(start..end, " ");
    }
    result
}

fn html_to_simple_markdown(html: &str, title: &str, url: &str) -> String {
    let mut body = strip_tag_blocks(html, "script");
    body = strip_tag_blocks(&body, "style");
    body = strip_tag_blocks(&body, "noscript");
    body = strip_tag_blocks(&body, "svg");

    // Extract <body> if present
    let lower = body.to_lowercase();
    if let Some(b_start) = lower.find("<body") {
        if let Some(gt) = lower[b_start..].find('>') {
            let content_start = b_start + gt + 1;
            let content_end = lower[content_start..]
                .find("</body>")
                .map(|e| content_start + e)
                .unwrap_or(body.len());
            body = body[content_start..content_end].to_string();
        }
    }

    // Light structural replacements before stripping remaining tags
    let replacements = [
        ("<h1", "\n\n# "),
        ("<h2", "\n\n## "),
        ("<h3", "\n\n### "),
        ("<p", "\n\n"),
        ("<li", "\n- "),
        ("<br", "\n"),
        ("</p>", "\n"),
        ("</div>", "\n"),
    ];
    let mut processed = body;
    for (pat, rep) in replacements {
        let mut out = String::with_capacity(processed.len());
        let lower_p = processed.to_lowercase();
        let mut i = 0usize;
        while let Some(pos) = lower_p[i..].find(pat) {
            let abs = i + pos;
            out.push_str(&processed[i..abs]);
            out.push_str(rep);
            if pat.ends_with('>') {
                i = abs + pat.len();
            } else if let Some(gt) = lower_p[abs..].find('>') {
                i = abs + gt + 1;
            } else {
                i = processed.len();
            }
        }
        out.push_str(&processed[i..]);
        processed = out;
    }

    // Strip remaining HTML tags
    let mut text = String::with_capacity(processed.len());
    let mut in_tag = false;
    for ch in processed.chars() {
        match ch {
            '<' => in_tag = true,
            '>' => in_tag = false,
            _ if !in_tag => text.push(ch),
            _ => {}
        }
    }

    let cleaned = html_unescape(&text);
    let mut lines = Vec::new();
    let mut blank_run = 0usize;
    for raw in cleaned.lines() {
        let trimmed = raw.split_whitespace().collect::<Vec<_>>().join(" ");
        if trimmed.is_empty() {
            blank_run += 1;
            if blank_run <= 1 {
                lines.push(String::new());
            }
        } else {
            blank_run = 0;
            lines.push(trimmed);
        }
    }

    let body_md: String = lines.join("\n").trim().chars().take(18_000).collect();
    let heading = if title.is_empty() { url } else { title };
    format!("# {heading}\n\n> Source: {url}\n\n{body_md}\n")
}

fn infer_category(url: &str) -> &'static str {
    let lower = url.to_lowercase();
    if lower.contains("github.com") || lower.contains("gitlab.com") || lower.contains("crates.io") || lower.contains("npmjs.com") {
        "repo"
    } else if lower.contains("dribbble") || lower.contains("behance") || lower.contains("figma") || lower.contains("awwwards") || lower.contains("pinterest") {
        "design"
    } else if lower.contains("docs.") || lower.contains("/docs") || lower.contains("developer.mozilla") || lower.contains("doc.rust-lang") {
        "docs"
    } else {
        "article"
    }
}

fn extract_host(url: &str) -> String {
    url.split("://")
        .nth(1)
        .unwrap_or(url)
        .split('/')
        .next()
        .unwrap_or("")
        .to_string()
}

#[tauri::command]
pub async fn fetch_bookmark_metadata(
    url: String,
    include_snapshot: Option<bool>,
) -> Result<BookmarkMetaFetchDto, String> {
    let trimmed = url.trim().to_string();
    if !trimmed.starts_with("http://") && !trimmed.starts_with("https://") {
        return Err("URL must start with http:// or https://".into());
    }
    let host = extract_host(&trimmed);
    let scheme = if trimmed.starts_with("https://") { "https" } else { "http" };
    let favicon_url = if host.is_empty() {
        String::new()
    } else {
        format!("{scheme}://{host}/favicon.ico")
    };

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(12))
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AtelierStudio/1.0")
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))?;

    let resp = client
        .get(&trimmed)
        .send()
        .await
        .map_err(|e| format!("Failed to fetch URL: {e}"))?;

    let html = resp
        .text()
        .await
        .map_err(|e| format!("Failed to read response: {e}"))?;

    let og_title = extract_meta_content(&html, &["og:title", "twitter:title"]);
    let tag_title = extract_tag_inner(&html, "title");
    let title = if !og_title.is_empty() {
        og_title
    } else if !tag_title.is_empty() {
        tag_title
    } else {
        host.clone()
    };

    let description = extract_meta_content(&html, &["og:description", "description", "twitter:description"]);
    let site_name_raw = extract_meta_content(&html, &["og:site_name"]);
    let site_name = if site_name_raw.is_empty() {
        host
    } else {
        site_name_raw
    };
    let image_url = extract_meta_content(&html, &["og:image", "twitter:image"]);
    let snapshot_md = if include_snapshot.unwrap_or(false) {
        html_to_simple_markdown(&html, &title, &trimmed)
    } else {
        String::new()
    };

    Ok(BookmarkMetaFetchDto {
        url: trimmed.clone(),
        title,
        description,
        site_name,
        image_url,
        favicon_url,
        category: infer_category(&trimmed).to_string(),
        snapshot_md,
    })
}

#[tauri::command]
pub fn list_bookmarks(
    state: State<'_, AppState>,
    workspace_id: Option<String>,
    scope: Option<String>,
) -> Result<Vec<BookmarkItemDto>, String> {
    let all = scope.as_deref() == Some("all")
        || workspace_id.as_deref().unwrap_or("").trim().is_empty();
    Ok(with_bookmarks_db_if_exists(&state, |conn| {
        let mut out = Vec::new();
        if all {
            let mut stmt = conn
                .prepare(
                    "SELECT id, workspace_id, url, title, description, site_name, image_url, favicon_url, category, tags_json, note, snapshot_md, pinned, created_at, updated_at
                     FROM bookmarks ORDER BY pinned DESC, created_at DESC",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt.query_map([], map_bookmark).map_err(|e| e.to_string())?;
            for r in rows.flatten() {
                out.push(r);
            }
        } else {
            let ws = workspace_id.unwrap_or_default();
            let mut stmt = conn
                .prepare(
                    "SELECT id, workspace_id, url, title, description, site_name, image_url, favicon_url, category, tags_json, note, snapshot_md, pinned, created_at, updated_at
                     FROM bookmarks WHERE workspace_id = ?1 OR workspace_id = ''
                     ORDER BY pinned DESC, created_at DESC",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![ws], map_bookmark)
                .map_err(|e| e.to_string())?;
            for r in rows.flatten() {
                out.push(r);
            }
        }
        Ok(out)
    })?
    .unwrap_or_default())
}

#[tauri::command]
pub fn create_bookmark(
    state: State<'_, AppState>,
    input: CreateBookmarkInput,
) -> Result<BookmarkItemDto, String> {
    let url = input.url.trim().to_string();
    if url.is_empty() {
        return Err("bookmark URL is required".into());
    }
    with_bookmarks_db(&state, |conn| {
        let id = new_id();
        let now = now_unix();
        let host = extract_host(&url);
        let title = input
            .title
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| if host.is_empty() { url.clone() } else { host.clone() });
        let description = input.description.unwrap_or_default();
        let site_name = input
            .site_name
            .filter(|s| !s.trim().is_empty())
            .unwrap_or(host);
        let image_url = input.image_url.unwrap_or_default();
        let favicon_url = input.favicon_url.unwrap_or_default();
        let category = input
            .category
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| infer_category(&url).to_string());
        let tags = input.tags.unwrap_or_default();
        let tags_json = serde_json::to_string(&tags).unwrap_or_else(|_| "[]".into());
        let note = input.note.unwrap_or_default();
        let snapshot_md = input.snapshot_md.unwrap_or_default();
        let pinned = input.pinned.unwrap_or(false);

        conn.execute(
            "INSERT INTO bookmarks (id, workspace_id, url, title, description, site_name, image_url, favicon_url, category, tags_json, note, snapshot_md, pinned, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)",
            params![
                &id,
                &input.workspace_id,
                &url,
                &title,
                &description,
                &site_name,
                &image_url,
                &favicon_url,
                &category,
                &tags_json,
                &note,
                &snapshot_md,
                if pinned { 1i64 } else { 0i64 },
                now,
                now
            ],
        )
        .map_err(|e| format!("failed to save bookmark: {e}"))?;

        Ok(BookmarkItemDto {
            id,
            workspace_id: input.workspace_id,
            url,
            title,
            description,
            site_name,
            image_url,
            favicon_url,
            category,
            tags,
            note,
            snapshot_md,
            pinned,
            created_at: now,
            updated_at: now,
        })
    })
}

#[tauri::command]
pub fn update_bookmark(
    state: State<'_, AppState>,
    input: UpdateBookmarkInput,
) -> Result<BookmarkItemDto, String> {
    with_bookmarks_db(&state, |conn| {
        let existing = conn
            .query_row(
                "SELECT id, workspace_id, url, title, description, site_name, image_url, favicon_url, category, tags_json, note, snapshot_md, pinned, created_at, updated_at
                 FROM bookmarks WHERE id = ?1",
                params![&input.id],
                map_bookmark,
            )
            .map_err(|_| "bookmark not found".to_string())?;

        let title = input
            .title
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or(existing.title);
        let description = input.description.unwrap_or(existing.description);
        let category = input.category.unwrap_or(existing.category);
        let tags = input.tags.unwrap_or(existing.tags);
        let note = input.note.unwrap_or(existing.note);
        let snapshot_md = input.snapshot_md.unwrap_or(existing.snapshot_md);
        let pinned = input.pinned.unwrap_or(existing.pinned);
        let tags_json = serde_json::to_string(&tags).unwrap_or_else(|_| "[]".into());
        let now = now_unix();

        conn.execute(
            "UPDATE bookmarks
             SET title = ?1, description = ?2, category = ?3, tags_json = ?4, note = ?5, snapshot_md = ?6, pinned = ?7, updated_at = ?8
             WHERE id = ?9",
            params![
                &title,
                &description,
                &category,
                &tags_json,
                &note,
                &snapshot_md,
                if pinned { 1i64 } else { 0i64 },
                now,
                &input.id
            ],
        )
        .map_err(|e| format!("failed to update bookmark: {e}"))?;

        Ok(BookmarkItemDto {
            id: existing.id,
            workspace_id: existing.workspace_id,
            url: existing.url,
            title,
            description,
            site_name: existing.site_name,
            image_url: existing.image_url,
            favicon_url: existing.favicon_url,
            category,
            tags,
            note,
            snapshot_md,
            pinned,
            created_at: existing.created_at,
            updated_at: now,
        })
    })
}

#[tauri::command]
pub fn delete_bookmark(state: State<'_, AppState>, id: String) -> Result<(), String> {
    with_bookmarks_db_if_exists(&state, |conn| {
        conn.execute("DELETE FROM bookmarks WHERE id = ?1", params![id])
            .map_err(|e| format!("failed to delete bookmark: {e}"))?;
        Ok(())
    })?;
    Ok(())
}

#[tauri::command]
pub fn export_bookmark_snapshot(
    state: State<'_, AppState>,
    id: String,
    workspace_id: String,
) -> Result<String, String> {
    let bm = with_bookmarks_db_if_exists(&state, |conn| {
        conn.query_row(
            "SELECT id, workspace_id, url, title, description, site_name, image_url, favicon_url, category, tags_json, note, snapshot_md, pinned, created_at, updated_at
             FROM bookmarks WHERE id = ?1",
            params![&id],
            map_bookmark,
        )
        .map_err(|_| "bookmark not found".to_string())
    })?
    .ok_or_else(|| "bookmark not found".to_string())?;

    let root: String = {
        let main_conn = state.db.lock().map_err(|e| e.to_string())?;
        main_conn
            .query_row(
                "SELECT path FROM workspaces WHERE id = ?1",
                params![&workspace_id],
                |r| r.get(0),
            )
            .map_err(|_| "workspace not found".to_string())?
    };
    let root = crate::core::db::resolve_stored_path(&root)
        .to_string_lossy()
        .to_string();

    let safe_slug: String = bm
        .title
        .chars()
        .map(|c| {
            if c.is_alphanumeric() || c == '-' || c == '_' || c == ' ' {
                c
            } else {
                '-'
            }
        })
        .collect::<String>()
        .trim()
        .chars()
        .take(60)
        .collect();
    let filename = format!(
        "{}.md",
        if safe_slug.is_empty() {
            "clipping"
        } else {
            &safe_slug
        }
    );

    let (_, dest) = unique_path_in_dir(&PathBuf::from(root), &filename, "clip");
    let content = if !bm.snapshot_md.trim().is_empty() {
        bm.snapshot_md
    } else {
        format!(
            "# {}\n\n> URL: {}\n\n{}\n\n---\n\n{}\n",
            bm.title, bm.url, bm.description, bm.note
        )
    };
    fs::write(&dest, content).map_err(|e| format!("failed to write snapshot: {e}"))?;
    Ok(dest.to_string_lossy().to_string())
}
