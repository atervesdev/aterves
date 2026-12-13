use rusqlite::params;
use tauri::State;

use crate::core::db::{now_unix, AppState};
use crate::modules::explorer::MediaSpecsDto;

#[tauri::command]
pub fn update_file_metadata(
    state: State<'_, AppState>,
    file_id: String,
    tags: Vec<String>,
    note: String,
    media: Option<MediaSpecsDto>,
) -> Result<(), String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let tags_json = serde_json::to_string(&tags).map_err(|e| e.to_string())?;
    let media_json = match media {
        Some(m) => Some(serde_json::to_string(&m).map_err(|e| e.to_string())?),
        None => None,
    };

    conn.execute(
        "UPDATE files
         SET tags_json = ?1, note = ?2, media_json = ?3, updated_at = ?4
         WHERE id = ?5",
        params![tags_json, note, media_json, now_unix(), file_id],
    )
    .map_err(|e| format!("failed to persist file metadata: {e}"))?;

    Ok(())
}
