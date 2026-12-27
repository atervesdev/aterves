use std::fs;

use rusqlite::params;
use tauri::State;

use crate::core::db::{new_id, now_unix, AppState};

use super::dto::MoodboardDto;
use super::items::flick_moodboard_item_conn;

#[tauri::command]
pub fn list_moodboards(
    state: State<'_, AppState>,
    _workspace_id: Option<String>,
) -> Result<Vec<MoodboardDto>, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare(
            "SELECT m.id, m.workspace_id, m.name, m.pan_x, m.pan_y, m.zoom,
                    (SELECT COUNT(*) FROM moodboard_items i WHERE i.board_id = m.id) AS item_count,
                    m.created_at, m.updated_at
             FROM moodboards m
             ORDER BY m.updated_at DESC, m.created_at DESC",
        )
        .map_err(|e| format!("failed to query moodboards: {e}"))?;

    let rows = stmt
        .query_map([], |row| {
            Ok(MoodboardDto {
                id: row.get(0)?,
                workspace_id: row.get(1)?,
                name: row.get(2)?,
                pan_x: row.get(3)?,
                pan_y: row.get(4)?,
                zoom: row.get(5)?,
                item_count: row.get::<_, i64>(6)? as u64,
                created_at: row.get(7)?,
                updated_at: row.get(8)?,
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
pub fn create_moodboard(
    state: State<'_, AppState>,
    workspace_id: String,
    name: String,
) -> Result<MoodboardDto, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let id = new_id();
    let clean_name = if name.trim().is_empty() {
        "Untitled Board".to_string()
    } else {
        name.trim().to_string()
    };
    let ts = now_unix();

    conn.execute(
        "INSERT INTO moodboards(id, workspace_id, name, pan_x, pan_y, zoom, created_at, updated_at)
         VALUES(?1, ?2, ?3, 0.0, 0.0, 1.0, ?4, ?5)",
        params![&id, &workspace_id, &clean_name, ts, ts],
    )
    .map_err(|e| format!("failed to create moodboard: {e}"))?;

    Ok(MoodboardDto {
        id,
        workspace_id,
        name: clean_name,
        pan_x: 0.0,
        pan_y: 0.0,
        zoom: 1.0,
        item_count: 0,
        created_at: ts,
        updated_at: ts,
    })
}

#[tauri::command]
pub fn rename_moodboard(
    state: State<'_, AppState>,
    board_id: String,
    name: String,
) -> Result<(), String> {
    let clean = name.trim();
    if clean.is_empty() {
        return Err("Board name cannot be empty".into());
    }
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "UPDATE moodboards SET name = ?1, updated_at = ?2 WHERE id = ?3",
        params![clean, now_unix(), &board_id],
    )
    .map_err(|e| format!("failed to rename moodboard: {e}"))?;
    Ok(())
}

#[tauri::command]
pub fn update_moodboard_viewport(
    state: State<'_, AppState>,
    board_id: String,
    pan_x: f64,
    pan_y: f64,
    zoom: f64,
) -> Result<(), String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "UPDATE moodboards SET pan_x = ?1, pan_y = ?2, zoom = ?3 WHERE id = ?4",
        params![pan_x, pan_y, zoom.clamp(0.15, 3.0), &board_id],
    )
    .map_err(|e| format!("failed to update viewport: {e}"))?;
    Ok(())
}

#[tauri::command]
pub fn delete_moodboard(state: State<'_, AppState>, board_id: String) -> Result<u32, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare("SELECT id FROM moodboard_items WHERE board_id = ?1")
        .map_err(|e| e.to_string())?;
    let item_ids: Vec<String> = stmt
        .query_map(params![&board_id], |r| r.get(0))
        .map_err(|e| e.to_string())?
        .filter_map(Result::ok)
        .collect();
    drop(stmt);

    let app_data_dir = state.current_app_data_dir();
    let mut flicked = 0u32;
    for id in item_ids {
        flick_moodboard_item_conn(&conn, &app_data_dir, &id)?;
        flicked += 1;
    }

    conn.execute("DELETE FROM moodboards WHERE id = ?1", params![&board_id])
        .map_err(|e| format!("failed to delete moodboard: {e}"))?;

    let board_dir = app_data_dir.join("moodboards").join(&board_id);
    if board_dir.exists() {
        let _ = fs::remove_dir_all(&board_dir);
    }

    Ok(flicked)
}
