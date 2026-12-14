use rusqlite::params;
use serde::Serialize;
use tauri::State;

use crate::core::db::{new_id, now_unix, AppState};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteDto {
    pub id: String,
    pub workspace_id: String,
    pub title: String,
    pub content: String,
    pub pinned: bool,
    pub color: String,
    pub created_at: i64,
    pub updated_at: i64,
}

fn derive_title(raw_title: &str, content: &str) -> String {
    let trimmed = raw_title.trim();
    if !trimmed.is_empty() {
        return trimmed.to_string();
    }
    for line in content.lines() {
        let cleaned = line.trim().trim_start_matches('#').trim();
        if !cleaned.is_empty() {
            let mut title: String = cleaned.chars().take(64).collect();
            if cleaned.chars().count() > 64 {
                title.push('…');
            }
            return title;
        }
    }
    "Untitled Note".to_string()
}

#[tauri::command]
pub fn list_notes(
    state: State<'_, AppState>,
    _workspace_id: Option<String>,
) -> Result<Vec<NoteDto>, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare(
            "SELECT id, workspace_id, title, content, pinned, color, created_at, updated_at
             FROM notes
             ORDER BY pinned DESC, updated_at DESC",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map([], |row| {
            let pinned_int: i64 = row.get(4)?;
            Ok(NoteDto {
                id: row.get(0)?,
                workspace_id: row.get(1)?,
                title: row.get(2)?,
                content: row.get(3)?,
                pinned: pinned_int != 0,
                color: row.get::<_, String>(5).unwrap_or_else(|_| "paper".to_string()),
                created_at: row.get(6)?,
                updated_at: row.get(7)?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut out = Vec::new();
    for r in rows {
        out.push(r.map_err(|e| e.to_string())?);
    }
    Ok(out)
}

#[tauri::command]
pub fn create_note(
    state: State<'_, AppState>,
    workspace_id: String,
    title: String,
    content: String,
    color: Option<String>,
) -> Result<NoteDto, String> {
    let final_title = derive_title(&title, &content);
    let final_color = color
        .map(|c| c.trim().to_string())
        .filter(|c| !c.is_empty())
        .unwrap_or_else(|| "paper".to_string());
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let id = new_id();
    let now = now_unix();

    conn.execute(
        "INSERT INTO notes (id, workspace_id, title, content, pinned, color, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, 0, ?5, ?6, ?7)",
        params![id, workspace_id, final_title, content, final_color, now, now],
    )
    .map_err(|e| format!("failed to create note: {e}"))?;

    Ok(NoteDto {
        id,
        workspace_id,
        title: final_title,
        content,
        pinned: false,
        color: final_color,
        created_at: now,
        updated_at: now,
    })
}

#[tauri::command]
pub fn update_note(
    state: State<'_, AppState>,
    id: String,
    title: String,
    content: String,
    pinned: bool,
    color: Option<String>,
) -> Result<NoteDto, String> {
    let final_title = derive_title(&title, &content);
    let now = now_unix();
    let pinned_int: i64 = if pinned { 1 } else { 0 };

    let conn = state.db.lock().map_err(|e| e.to_string())?;
    if let Some(c) = color.map(|v| v.trim().to_string()).filter(|v| !v.is_empty()) {
        conn.execute(
            "UPDATE notes
             SET title = ?1, content = ?2, pinned = ?3, color = ?4, updated_at = ?5
             WHERE id = ?6",
            params![final_title, content, pinned_int, c, now, id],
        )
        .map_err(|e| format!("failed to update note: {e}"))?;
    } else {
        conn.execute(
            "UPDATE notes
             SET title = ?1, content = ?2, pinned = ?3, updated_at = ?4
             WHERE id = ?5",
            params![final_title, content, pinned_int, now, id],
        )
        .map_err(|e| format!("failed to update note: {e}"))?;
    }

    let row = conn
        .query_row(
            "SELECT id, workspace_id, title, content, pinned, color, created_at, updated_at
             FROM notes WHERE id = ?1",
            params![id],
            |row| {
                let p: i64 = row.get(4)?;
                Ok(NoteDto {
                    id: row.get(0)?,
                    workspace_id: row.get(1)?,
                    title: row.get(2)?,
                    content: row.get(3)?,
                    pinned: p != 0,
                    color: row.get::<_, String>(5).unwrap_or_else(|_| "paper".to_string()),
                    created_at: row.get(6)?,
                    updated_at: row.get(7)?,
                })
            },
        )
        .map_err(|e| format!("failed to load updated note: {e}"))?;

    Ok(row)
}

#[tauri::command]
pub fn delete_note(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM notes WHERE id = ?1", params![id])
        .map_err(|e| format!("failed to delete note: {e}"))?;
    Ok(())
}
