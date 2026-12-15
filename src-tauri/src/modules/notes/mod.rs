use rusqlite::{params, OptionalExtension};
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
    let old: Option<(String, String, String, i64, String)> = conn
        .query_row("SELECT workspace_id, title, content, pinned, color FROM notes WHERE id = ?1", params![id], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?))
        }).optional().map_err(|e| e.to_string())?;
    if let Some((workspace_id, old_title, old_content, old_pinned, old_color)) = old {
        if old_title != final_title || old_content != content {
            let latest_history: Option<i64> = conn.query_row(
                "SELECT MAX(created_at) FROM note_history WHERE note_id=?1",
                params![id],
                |r| r.get(0),
            ).optional().map_err(|e| e.to_string())?.flatten();
            let within_edit_burst = latest_history.is_some_and(|ts| now.saturating_sub(ts) < 300);
            if !within_edit_burst {
                conn.execute("INSERT INTO note_history (id, note_id, workspace_id, title, content, pinned, color, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)", params![new_id(), id, workspace_id, old_title, old_content, old_pinned, old_color, now]).map_err(|e| format!("failed to save note history: {e}"))?;
                conn.execute("DELETE FROM note_history WHERE id IN (SELECT id FROM note_history WHERE note_id = ?1 ORDER BY created_at DESC LIMIT -1 OFFSET 50)", params![id]).map_err(|e| e.to_string())?;
            }
        }
    }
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

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteHistoryDto { pub id: String, pub note_id: String, pub title: String, pub content: String, pub pinned: bool, pub color: String, pub created_at: i64 }

#[tauri::command]
pub fn list_note_history(state: State<'_, AppState>, note_id: String) -> Result<Vec<NoteHistoryDto>, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    // Collapse rapid autosave snapshots into one baseline per five-minute editing burst.
    let mut stmt = conn.prepare("SELECT id, created_at FROM note_history WHERE note_id=?1 ORDER BY created_at ASC").map_err(|e|e.to_string())?;
    let rows = stmt.query_map(params![note_id], |r| Ok((r.get::<_,String>(0)?,r.get::<_,i64>(1)?))).map_err(|e|e.to_string())?;
    let mut redundant = Vec::new();
    let mut last_kept: Option<i64> = None;
    for row in rows {
        let (id, timestamp) = row.map_err(|e|e.to_string())?;
        if last_kept.is_some_and(|last| timestamp.saturating_sub(last) < 300) {
            redundant.push(id);
        } else {
            last_kept = Some(timestamp);
        }
    }
    drop(stmt);
    for id in redundant {
        conn.execute("DELETE FROM note_history WHERE id=?1", params![id]).map_err(|e|e.to_string())?;
    }
    let mut stmt = conn.prepare("SELECT id, note_id, title, content, pinned, color, created_at FROM note_history WHERE note_id = ?1 ORDER BY created_at DESC").map_err(|e| e.to_string())?;
    let rows = stmt.query_map(params![note_id], |r| Ok(NoteHistoryDto { id:r.get(0)?, note_id:r.get(1)?, title:r.get(2)?, content:r.get(3)?, pinned:r.get::<_, i64>(4)? != 0, color:r.get(5)?, created_at:r.get(6)? })).map_err(|e| e.to_string())?;
    rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_note_history(state: State<'_, AppState>, note_id: String, history_id: String) -> Result<(), String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM note_history WHERE id=?1 AND note_id=?2", params![history_id, note_id])
        .map_err(|e| format!("failed to permanently delete note history: {e}"))?;
    Ok(())
}

#[tauri::command]
pub fn restore_note_history(state: State<'_, AppState>, note_id: String, history_id: String) -> Result<NoteDto, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let snap: (String, String, i64, String) = conn.query_row("SELECT title, content, pinned, color FROM note_history WHERE id=?1 AND note_id=?2", params![history_id, note_id], |r| Ok((r.get(0)?,r.get(1)?,r.get(2)?,r.get(3)?))).map_err(|e| e.to_string())?;
    let current: (String,String,String,i64,String) = conn.query_row("SELECT workspace_id,title,content,pinned,color FROM notes WHERE id=?1",params![note_id],|r|Ok((r.get(0)?,r.get(1)?,r.get(2)?,r.get(3)?,r.get(4)?))).map_err(|e|e.to_string())?;
    conn.execute("INSERT INTO note_history (id,note_id,workspace_id,title,content,pinned,color,created_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8)",params![new_id(),note_id,current.0,current.1,current.2,current.3,current.4,now_unix()]).map_err(|e|e.to_string())?;
    drop(conn);
    update_note(state, note_id, snap.0, snap.1, snap.2 != 0, Some(snap.3))
}

#[tauri::command]
pub fn delete_note(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let note: Option<(String, String, String, i64, String, i64)> = conn.query_row("SELECT workspace_id,title,content,pinned,color,updated_at FROM notes WHERE id=?1", params![id], |r| Ok((r.get(0)?,r.get(1)?,r.get(2)?,r.get(3)?,r.get(4)?,r.get(5)?))).optional().map_err(|e|e.to_string())?;
    let Some((workspace_id,title,content,pinned,color,updated_at)) = note else { return Ok(()); };
    let payload = serde_json::json!({"type":"note","noteId":id,"workspaceId":workspace_id,"title":title,"content":content,"pinned":pinned != 0,"color":color,"updatedAt":updated_at});
    let ash_id = new_id();
    conn.execute("INSERT INTO ashtray (id,file_id,workspace_id,original_rel_path,name,ext,category,size_bytes,size_label,trash_path,tags_json,note,media_json,deleted_at,source_kind,moodboard_id,moodboard_name,moodboard_item_json,library_bucket) VALUES (?1,?2,?3,'',?4,'md','text',?5,?6,'','[]','',NULL,?7,'note','','',?8,'')", params![ash_id,id,workspace_id,title,content.len() as i64,format!("{} B",content.len()),now_unix(),payload.to_string()]).map_err(|e|format!("failed to move note to Ashtray: {e}"))?;
    conn.execute("DELETE FROM notes WHERE id = ?1", params![id])
        .map_err(|e| format!("failed to delete note: {e}"))?;
    Ok(())
}
