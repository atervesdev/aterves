use rusqlite::params;
use tauri::State;

use crate::core::db::{new_id, now_unix, AppState};

use super::dto::{AiChatDto, AiMessageDto};

fn map_chat_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<AiChatDto> {
    let pinned_int: i64 = row.get(6)?;
    Ok(AiChatDto {
        id: row.get(0)?,
        workspace_id: row.get(1)?,
        title: row.get(2)?,
        model: row.get(3)?,
        system_prompt: row.get(4)?,
        params_json: row.get(5)?,
        pinned: pinned_int != 0,
        message_count: row.get(7)?,
        last_preview: row.get(8)?,
        created_at: row.get(9)?,
        updated_at: row.get(10)?,
    })
}

fn map_message_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<AiMessageDto> {
    Ok(AiMessageDto {
        id: row.get(0)?,
        chat_id: row.get(1)?,
        role: row.get(2)?,
        content: row.get(3)?,
        reasoning: row.get(4)?,
        attachments_json: row.get(5)?,
        model: row.get(6)?,
        usage_json: row.get(7)?,
        tool_calls_json: row.get(8)?,
        tool_call_id: row.get(9)?,
        tool_name: row.get(10)?,
        created_at: row.get(11)?,
    })
}

fn fetch_chat_by_id(conn: &rusqlite::Connection, id: &str) -> Result<AiChatDto, String> {
    conn.query_row(
        "SELECT
            c.id,
            c.workspace_id,
            c.title,
            c.model,
            c.system_prompt,
            c.params_json,
            c.pinned,
            (SELECT COUNT(*) FROM ai_messages m WHERE m.chat_id = c.id) AS message_count,
            COALESCE(
                (SELECT m.content FROM ai_messages m WHERE m.chat_id = c.id ORDER BY m.rowid DESC LIMIT 1),
                ''
            ) AS last_preview,
            c.created_at,
            c.updated_at
         FROM ai_chats c
         WHERE c.id = ?1",
        params![id],
        map_chat_row,
    )
    .map_err(|e| format!("failed to load AI chat: {e}"))
}

#[tauri::command]
pub fn list_ai_chats(
    state: State<'_, AppState>,
    workspace_id: String,
) -> Result<Vec<AiChatDto>, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare(
            "SELECT
                c.id,
                c.workspace_id,
                c.title,
                c.model,
                c.system_prompt,
                c.params_json,
                c.pinned,
                (SELECT COUNT(*) FROM ai_messages m WHERE m.chat_id = c.id) AS message_count,
                COALESCE(
                    (SELECT m.content FROM ai_messages m WHERE m.chat_id = c.id ORDER BY m.rowid DESC LIMIT 1),
                    ''
                ) AS last_preview,
                c.created_at,
                c.updated_at
             FROM ai_chats c
             WHERE c.workspace_id = ?1
             ORDER BY c.pinned DESC, c.updated_at DESC",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map(params![workspace_id], map_chat_row)
        .map_err(|e| e.to_string())?;

    let mut out = Vec::new();
    for r in rows {
        out.push(r.map_err(|e| e.to_string())?);
    }
    Ok(out)
}

#[tauri::command]
pub fn create_ai_chat(
    state: State<'_, AppState>,
    workspace_id: String,
    title: String,
    model: String,
    system_prompt: String,
    params_json: String,
) -> Result<AiChatDto, String> {
    let final_title = if title.trim().is_empty() {
        "New Chat".to_string()
    } else {
        title.trim().to_string()
    };
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let id = new_id();
    let now = now_unix();

    conn.execute(
        "INSERT INTO ai_chats (id, workspace_id, title, model, system_prompt, params_json, pinned, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, 0, ?7, ?8)",
        params![id, workspace_id, final_title, model, system_prompt, params_json, now, now],
    )
    .map_err(|e| format!("failed to create AI chat: {e}"))?;

    fetch_chat_by_id(&conn, &id)
}

#[tauri::command]
pub fn update_ai_chat(
    state: State<'_, AppState>,
    id: String,
    title: String,
    model: String,
    system_prompt: String,
    params_json: String,
    pinned: bool,
) -> Result<AiChatDto, String> {
    let final_title = if title.trim().is_empty() {
        "New Chat".to_string()
    } else {
        title.trim().to_string()
    };
    let now = now_unix();
    let pinned_int: i64 = if pinned { 1 } else { 0 };

    let conn = state.db.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "UPDATE ai_chats
         SET title = ?1, model = ?2, system_prompt = ?3, params_json = ?4, pinned = ?5, updated_at = ?6
         WHERE id = ?7",
        params![final_title, model, system_prompt, params_json, pinned_int, now, id],
    )
    .map_err(|e| format!("failed to update AI chat: {e}"))?;

    fetch_chat_by_id(&conn, &id)
}

#[tauri::command]
pub fn delete_ai_chat(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM ai_chats WHERE id = ?1", params![id])
        .map_err(|e| format!("failed to delete AI chat: {e}"))?;
    Ok(())
}

#[tauri::command]
pub fn list_ai_messages(
    state: State<'_, AppState>,
    chat_id: String,
) -> Result<Vec<AiMessageDto>, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare(
            "SELECT id, chat_id, role, content, reasoning, attachments_json, model, usage_json, tool_calls_json, tool_call_id, tool_name, created_at
             FROM ai_messages
             WHERE chat_id = ?1
             ORDER BY rowid ASC",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map(params![chat_id], map_message_row)
        .map_err(|e| e.to_string())?;

    let mut out = Vec::new();
    for r in rows {
        out.push(r.map_err(|e| e.to_string())?);
    }
    Ok(out)
}

#[tauri::command]
pub fn save_ai_message(
    state: State<'_, AppState>,
    chat_id: String,
    role: String,
    content: String,
    reasoning: String,
    attachments_json: String,
    model: String,
    usage_json: String,
    tool_calls_json: Option<String>,
    tool_call_id: Option<String>,
    tool_name: Option<String>,
) -> Result<AiMessageDto, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let id = new_id();
    let now = now_unix();
    let tc_json = tool_calls_json.unwrap_or_else(|| "[]".to_string());
    let tc_id = tool_call_id.unwrap_or_default();
    let t_name = tool_name.unwrap_or_default();

    conn.execute(
        "INSERT INTO ai_messages (id, chat_id, role, content, reasoning, attachments_json, model, usage_json, tool_calls_json, tool_call_id, tool_name, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
        params![id, chat_id, role, content, reasoning, attachments_json, model, usage_json, tc_json, tc_id, t_name, now],
    )
    .map_err(|e| format!("failed to save AI message: {e}"))?;

    let _ = conn.execute(
        "UPDATE ai_chats SET updated_at = ?1 WHERE id = ?2",
        params![now, chat_id],
    );

    Ok(AiMessageDto {
        id,
        chat_id,
        role,
        content,
        reasoning,
        attachments_json,
        model,
        usage_json,
        tool_calls_json: tc_json,
        tool_call_id: tc_id,
        tool_name: t_name,
        created_at: now,
    })
}

#[tauri::command]
pub fn update_ai_message(
    state: State<'_, AppState>,
    id: String,
    content: String,
    reasoning: String,
) -> Result<AiMessageDto, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "UPDATE ai_messages SET content = ?1, reasoning = ?2 WHERE id = ?3",
        params![content, reasoning, id],
    )
    .map_err(|e| format!("failed to update AI message: {e}"))?;

    let msg = conn
        .query_row(
            "SELECT id, chat_id, role, content, reasoning, attachments_json, model, usage_json, tool_calls_json, tool_call_id, tool_name, created_at
             FROM ai_messages WHERE id = ?1",
            params![id],
            map_message_row,
        )
        .map_err(|e| format!("failed to load updated AI message: {e}"))?;

    let now = now_unix();
    let _ = conn.execute(
        "UPDATE ai_chats SET updated_at = ?1 WHERE id = ?2",
        params![now, msg.chat_id],
    );

    Ok(msg)
}

#[tauri::command]
pub fn delete_ai_message(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM ai_messages WHERE id = ?1", params![id])
        .map_err(|e| format!("failed to delete AI message: {e}"))?;
    Ok(())
}

#[tauri::command]
pub fn truncate_ai_messages_from(
    state: State<'_, AppState>,
    chat_id: String,
    message_id: String,
    inclusive: bool,
) -> Result<(), String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let target_rowid: i64 = conn
        .query_row(
            "SELECT rowid FROM ai_messages WHERE id = ?1 AND chat_id = ?2",
            params![message_id, chat_id],
            |row| row.get(0),
        )
        .map_err(|e| format!("message not found for truncation: {e}"))?;

    let sql = if inclusive {
        "DELETE FROM ai_messages WHERE chat_id = ?1 AND rowid >= ?2"
    } else {
        "DELETE FROM ai_messages WHERE chat_id = ?1 AND rowid > ?2"
    };
    conn.execute(sql, params![chat_id, target_rowid])
        .map_err(|e| format!("failed to truncate messages: {e}"))?;

    let now = now_unix();
    let _ = conn.execute(
        "UPDATE ai_chats SET updated_at = ?1 WHERE id = ?2",
        params![now, chat_id],
    );
    Ok(())
}
