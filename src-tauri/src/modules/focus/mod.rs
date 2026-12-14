use rusqlite::params;
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::core::db::{new_id, now_unix, AppState};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FocusSessionDto {
    pub id: String,
    pub workspace_id: String,
    pub mode: String,
    pub label: String,
    pub duration_sec: i64,
    pub completed_sec: i64,
    pub completed: bool,
    pub started_at: i64,
    pub ended_at: i64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordFocusSessionInput {
    pub workspace_id: Option<String>,
    pub mode: String,
    pub label: String,
    pub duration_sec: i64,
    pub completed_sec: i64,
    pub completed: bool,
    pub started_at: Option<i64>,
    pub ended_at: Option<i64>,
}

#[tauri::command]
pub fn list_focus_sessions(
    state: State<'_, AppState>,
    workspace_id: Option<String>,
    limit: Option<i64>,
) -> Result<Vec<FocusSessionDto>, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let cap = limit.unwrap_or(200).clamp(1, 1000);
    let ws = workspace_id.unwrap_or_default().trim().to_string();

    let mut items = Vec::new();
    if ws.is_empty() {
        let mut stmt = conn
            .prepare(
                "SELECT id, workspace_id, mode, label, duration_sec, completed_sec, completed, started_at, ended_at
                 FROM focus_sessions
                 ORDER BY ended_at DESC
                 LIMIT ?1",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![cap], map_row)
            .map_err(|e| e.to_string())?;
        for r in rows.flatten() {
            items.push(r);
        }
    } else {
        let mut stmt = conn
            .prepare(
                "SELECT id, workspace_id, mode, label, duration_sec, completed_sec, completed, started_at, ended_at
                 FROM focus_sessions
                 WHERE workspace_id = ?1
                 ORDER BY ended_at DESC
                 LIMIT ?2",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![ws, cap], map_row)
            .map_err(|e| e.to_string())?;
        for r in rows.flatten() {
            items.push(r);
        }
    }

    Ok(items)
}

fn map_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<FocusSessionDto> {
    Ok(FocusSessionDto {
        id: row.get(0)?,
        workspace_id: row.get(1)?,
        mode: row.get(2)?,
        label: row.get(3)?,
        duration_sec: row.get(4)?,
        completed_sec: row.get(5)?,
        completed: row.get::<_, i64>(6)? != 0,
        started_at: row.get(7)?,
        ended_at: row.get(8)?,
    })
}

#[tauri::command]
pub fn record_focus_session(
    state: State<'_, AppState>,
    input: RecordFocusSessionInput,
) -> Result<FocusSessionDto, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let id = new_id();
    let now = now_unix();
    let ended_at = input.ended_at.unwrap_or(now);
    let started_at = input
        .started_at
        .unwrap_or_else(|| (ended_at - input.completed_sec.max(0)).max(0));
    let workspace_id = input.workspace_id.unwrap_or_default().trim().to_string();
    let mode = if input.mode.trim().is_empty() {
        "focus".to_string()
    } else {
        input.mode.trim().to_string()
    };
    let label = input.label.trim().to_string();
    let duration_sec = input.duration_sec.max(0);
    let completed_sec = input.completed_sec.max(0);

    conn.execute(
        "INSERT INTO focus_sessions(id, workspace_id, mode, label, duration_sec, completed_sec, completed, started_at, ended_at)
         VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
        params![
            &id,
            &workspace_id,
            &mode,
            &label,
            duration_sec,
            completed_sec,
            if input.completed { 1 } else { 0 },
            started_at,
            ended_at
        ],
    )
    .map_err(|e| format!("failed to record focus session: {e}"))?;

    Ok(FocusSessionDto {
        id,
        workspace_id,
        mode,
        label,
        duration_sec,
        completed_sec,
        completed: input.completed,
        started_at,
        ended_at,
    })
}

#[tauri::command]
pub fn delete_focus_session(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM focus_sessions WHERE id = ?1", params![id])
        .map_err(|e| format!("failed to delete focus session: {e}"))?;
    Ok(())
}
