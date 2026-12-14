use std::fs;

use base64::Engine;
use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::core::db::{new_id, now_unix, AppState};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClipboardHistoryEntryDto {
    pub id: String,
    pub workspace_id: String,
    pub kind: String,
    pub content: String,
    pub preview: String,
    pub image_path: String,
    pub pinned: bool,
    pub created_at: i64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordClipboardInput {
    pub workspace_id: Option<String>,
    pub kind: Option<String>,
    pub content: String,
    pub preview: Option<String>,
    pub image_base64: Option<String>,
}

fn map_entry(r: &rusqlite::Row<'_>) -> rusqlite::Result<ClipboardHistoryEntryDto> {
    let pinned_i: i64 = r.get(6)?;
    let raw_image_path: String = r.get(5)?;
    let resolved_image_path = if raw_image_path.is_empty() {
        String::new()
    } else {
        crate::core::db::resolve_stored_path(&raw_image_path)
            .to_string_lossy()
            .to_string()
    };
    Ok(ClipboardHistoryEntryDto {
        id: r.get(0)?,
        workspace_id: r.get(1)?,
        kind: r.get(2)?,
        content: r.get(3)?,
        preview: r.get(4)?,
        image_path: resolved_image_path,
        pinned: pinned_i != 0,
        created_at: r.get(7)?,
    })
}

fn infer_clip_kind(content: &str, has_image: bool) -> String {
    if has_image {
        return "image".into();
    }
    let trimmed = content.trim();
    if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
        return "url".into();
    }
    if (trimmed.len() >= 3 && trimmed.as_bytes()[1] == b':' && (trimmed.as_bytes()[2] == b'\\' || trimmed.as_bytes()[2] == b'/'))
        || trimmed.starts_with("\\\\")
    {
        return "path".into();
    }
    if trimmed.contains('{') && trimmed.contains('}')
        || trimmed.contains("function ")
        || trimmed.contains("const ")
        || trimmed.contains("import ")
        || trimmed.contains("fn ")
    {
        return "code".into();
    }
    "text".into()
}

#[tauri::command]
pub fn list_clipboard_history(
    state: State<'_, AppState>,
    query: Option<String>,
    kind: Option<String>,
    limit: Option<usize>,
) -> Result<Vec<ClipboardHistoryEntryDto>, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let lim = limit.unwrap_or(120).clamp(10, 300) as i64;
    let q = query.unwrap_or_default().trim().to_lowercase();
    let kind_filter = kind.unwrap_or_default().trim().to_lowercase();

    let mut stmt = conn
        .prepare(
            "SELECT id, workspace_id, kind, content, preview, image_path, pinned, created_at
             FROM clipboard_history
             ORDER BY pinned DESC, created_at DESC
             LIMIT ?1",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map(params![lim], map_entry)
        .map_err(|e| e.to_string())?;

    let mut out = Vec::new();
    for item in rows.flatten() {
        if !kind_filter.is_empty() && kind_filter != "all" && item.kind != kind_filter {
            continue;
        }
        if !q.is_empty() {
            let hay = format!("{} {}", item.content, item.preview).to_lowercase();
            if !hay.contains(&q) {
                continue;
            }
        }
        out.push(item);
    }
    Ok(out)
}

#[tauri::command]
pub fn record_clipboard_entry(
    state: State<'_, AppState>,
    input: RecordClipboardInput,
) -> Result<ClipboardHistoryEntryDto, String> {
    let has_img = input
        .image_base64
        .as_deref()
        .map(|s| !s.trim().is_empty())
        .unwrap_or(false);
    let content: String = input.content.chars().take(64_000).collect();
    if content.trim().is_empty() && !has_img {
        return Err("empty clipboard entry".into());
    }

    let kind = input
        .kind
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| infer_clip_kind(&content, has_img));
    let workspace_id = input.workspace_id.unwrap_or_default();
    let preview = input
        .preview
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| {
            if has_img {
                "Clipboard Image".into()
            } else {
                content
                    .trim()
                    .replace('\r', "")
                    .replace('\n', " ")
                    .chars()
                    .take(140)
                    .collect()
            }
        });

    let mut stored_image_path = String::new();
    let mut resolved_image_path = String::new();
    let id = new_id();
    let now = now_unix();

    if let Some(b64) = input.image_base64.filter(|s| !s.trim().is_empty()) {
        let raw_b64 = b64.split(',').last().unwrap_or(&b64);
        if let Ok(bytes) = base64::engine::general_purpose::STANDARD.decode(raw_b64) {
            let cache_dir = state.current_app_data_dir().join("clipboard_cache");
            let _ = fs::create_dir_all(&cache_dir);
            let file_path = cache_dir.join(format!("{id}.png"));
            if fs::write(&file_path, bytes).is_ok() {
                stored_image_path = crate::core::db::to_stored_relative_path(&file_path);
                resolved_image_path = file_path.to_string_lossy().to_string();
            }
        }
    }

    let conn = state.db.lock().map_err(|e| e.to_string())?;

    // Deduplicate against existing identical non-image entry: bump timestamp instead of duplicating
    if !has_img {
        if let Ok(Some(existing)) = conn
            .query_row(
                "SELECT id, workspace_id, kind, content, preview, image_path, pinned, created_at
                 FROM clipboard_history WHERE content = ?1 AND kind = ?2 LIMIT 1",
                params![&content, &kind],
                map_entry,
            )
            .optional()
        {
            let _ = conn.execute(
                "UPDATE clipboard_history SET created_at = ?1, workspace_id = ?2 WHERE id = ?3",
                params![now, &workspace_id, &existing.id],
            );
            return Ok(ClipboardHistoryEntryDto {
                created_at: now,
                workspace_id,
                ..existing
            });
        }
    }

    conn.execute(
        "INSERT INTO clipboard_history (id, workspace_id, kind, content, preview, image_path, pinned, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, 0, ?7)",
        params![&id, &workspace_id, &kind, &content, &preview, &stored_image_path, now],
    )
    .map_err(|e| format!("failed to record clipboard entry: {e}"))?;

    // Keep unpinned history capped at 200 items
    let _ = conn.execute(
        "DELETE FROM clipboard_history
         WHERE pinned = 0 AND id NOT IN (
           SELECT id FROM clipboard_history WHERE pinned = 0 ORDER BY created_at DESC LIMIT 200
         )",
        [],
    );

    Ok(ClipboardHistoryEntryDto {
        id,
        workspace_id,
        kind,
        content,
        preview,
        image_path: resolved_image_path,
        pinned: false,
        created_at: now,
    })
}

#[tauri::command]
pub fn toggle_pin_clipboard_entry(state: State<'_, AppState>, id: String) -> Result<bool, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let current: i64 = conn
        .query_row(
            "SELECT pinned FROM clipboard_history WHERE id = ?1",
            params![&id],
            |r| r.get(0),
        )
        .map_err(|_| "clipboard entry not found".to_string())?;
    let next = if current == 0 { 1i64 } else { 0i64 };
    conn.execute(
        "UPDATE clipboard_history SET pinned = ?1 WHERE id = ?2",
        params![next, &id],
    )
    .map_err(|e| e.to_string())?;
    Ok(next != 0)
}

#[tauri::command]
pub fn delete_clipboard_entry(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    if let Ok(img) = conn.query_row(
        "SELECT image_path FROM clipboard_history WHERE id = ?1",
        params![&id],
        |r| r.get::<_, String>(0),
    ) {
        if !img.is_empty() {
            let p = crate::core::db::resolve_stored_path(&img);
            let _ = fs::remove_file(p);
        }
    }
    conn.execute("DELETE FROM clipboard_history WHERE id = ?1", params![&id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn clear_clipboard_history(
    state: State<'_, AppState>,
    keep_pinned: Option<bool>,
) -> Result<(), String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    if keep_pinned.unwrap_or(true) {
        let _ = conn.execute("DELETE FROM clipboard_history WHERE pinned = 0", []);
    } else {
        let _ = conn.execute("DELETE FROM clipboard_history", []);
    }
    Ok(())
}
