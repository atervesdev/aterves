use rusqlite::params;
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::core::db::{new_id, AppState};

const MAX_NOTIFICATIONS: i64 = 500;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NotificationDto {
    pub id: String,
    pub level: String,
    pub category: String,
    pub source: String,
    pub title: String,
    pub message: String,
    pub detail: String,
    pub workspace_id: String,
    pub read: bool,
    pub created_at: i64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordNotificationInput {
    pub id: Option<String>,
    pub level: String,
    pub category: String,
    pub source: Option<String>,
    pub title: String,
    pub message: Option<String>,
    pub detail: Option<String>,
    pub workspace_id: Option<String>,
    pub read: Option<bool>,
    pub created_at: Option<i64>,
}

fn now_unix_ms() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

fn normalize_level(raw: &str) -> String {
    match raw.trim().to_lowercase().as_str() {
        "success" | "warning" | "error" | "info" => raw.trim().to_lowercase(),
        _ => "info".to_string(),
    }
}

#[tauri::command]
pub fn list_notifications(
    state: State<'_, AppState>,
    limit: Option<i64>,
    level: Option<String>,
    category: Option<String>,
) -> Result<Vec<NotificationDto>, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let max_rows = limit.unwrap_or(200).clamp(1, MAX_NOTIFICATIONS);
    let level_filter = level.unwrap_or_default().trim().to_lowercase();
    let cat_filter = category.unwrap_or_default().trim().to_lowercase();

    let mut stmt = conn
        .prepare(
            "SELECT id, level, category, source, title, message, detail, workspace_id, read, created_at
             FROM notifications
             WHERE (?1 = '' OR level = ?1)
               AND (?2 = '' OR category = ?2)
             ORDER BY created_at DESC
             LIMIT ?3",
        )
        .map_err(|e| format!("failed to prepare list_notifications: {e}"))?;

    let rows = stmt
        .query_map(params![level_filter, cat_filter, max_rows], |row| {
            Ok(NotificationDto {
                id: row.get(0)?,
                level: row.get(1)?,
                category: row.get(2)?,
                source: row.get(3)?,
                title: row.get(4)?,
                message: row.get(5)?,
                detail: row.get(6)?,
                workspace_id: row.get(7)?,
                read: row.get::<_, i64>(8)? != 0,
                created_at: row.get(9)?,
            })
        })
        .map_err(|e| format!("failed to query notifications: {e}"))?;

    let mut out = Vec::new();
    for item in rows {
        if let Ok(n) = item {
            out.push(n);
        }
    }
    Ok(out)
}

#[tauri::command]
pub fn record_notification(
    state: State<'_, AppState>,
    input: RecordNotificationInput,
) -> Result<NotificationDto, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let id = input
        .id
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(new_id);
    let level = normalize_level(&input.level);
    let category = {
        let trimmed = input.category.trim().to_lowercase();
        if trimmed.is_empty() {
            "system".to_string()
        } else {
            trimmed
        }
    };
    let source = input.source.unwrap_or_default().trim().to_string();
    let title = input.title.trim().to_string();
    let message = input.message.unwrap_or_default().trim().to_string();
    let detail = input.detail.unwrap_or_default().trim().to_string();
    let workspace_id = input.workspace_id.unwrap_or_default().trim().to_string();
    let read = input.read.unwrap_or(false);
    let created_at = input.created_at.unwrap_or_else(now_unix_ms);

    conn.execute(
        "INSERT OR REPLACE INTO notifications
            (id, level, category, source, title, message, detail, workspace_id, read, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
        params![
            id,
            level,
            category,
            source,
            title,
            message,
            detail,
            workspace_id,
            if read { 1 } else { 0 },
            created_at
        ],
    )
    .map_err(|e| format!("failed to insert notification: {e}"))?;

    // Prune oldest rows beyond MAX_NOTIFICATIONS
    let _ = conn.execute(
        "DELETE FROM notifications
         WHERE id NOT IN (
            SELECT id FROM notifications ORDER BY created_at DESC LIMIT ?1
         )",
        params![MAX_NOTIFICATIONS],
    );

    Ok(NotificationDto {
        id,
        level,
        category,
        source,
        title,
        message,
        detail,
        workspace_id,
        read,
        created_at,
    })
}

#[tauri::command]
pub fn mark_notification_read(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "UPDATE notifications SET read = 1 WHERE id = ?1",
        params![id],
    )
    .map_err(|e| format!("failed to mark notification read: {e}"))?;
    Ok(())
}

#[tauri::command]
pub fn mark_all_notifications_read(state: State<'_, AppState>) -> Result<(), String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    conn.execute("UPDATE notifications SET read = 1 WHERE read = 0", [])
        .map_err(|e| format!("failed to mark all notifications read: {e}"))?;
    Ok(())
}

#[tauri::command]
pub fn delete_notification(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM notifications WHERE id = ?1", params![id])
        .map_err(|e| format!("failed to delete notification: {e}"))?;
    Ok(())
}

#[tauri::command]
pub fn clear_notifications(
    state: State<'_, AppState>,
    level: Option<String>,
    only_read: Option<bool>,
) -> Result<(), String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let level_filter = level.unwrap_or_default().trim().to_lowercase();
    let only_read_flag = only_read.unwrap_or(false);

    if level_filter.is_empty() && !only_read_flag {
        conn.execute("DELETE FROM notifications", [])
            .map_err(|e| format!("failed to clear notifications: {e}"))?;
    } else if level_filter.is_empty() {
        conn.execute("DELETE FROM notifications WHERE read = 1", [])
            .map_err(|e| format!("failed to clear read notifications: {e}"))?;
    } else if !only_read_flag {
        conn.execute(
            "DELETE FROM notifications WHERE level = ?1",
            params![level_filter],
        )
        .map_err(|e| format!("failed to clear notifications by level: {e}"))?;
    } else {
        conn.execute(
            "DELETE FROM notifications WHERE level = ?1 AND read = 1",
            params![level_filter],
        )
        .map_err(|e| format!("failed to clear read notifications by level: {e}"))?;
    }

    Ok(())
}
