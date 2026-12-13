use std::fs::OpenOptions;

use tauri::State;

use crate::core::db::AppState;
use crate::modules::explorer::{
    build_item_dto, get_workspace_root, safe_join_rel, WorkspaceItemDto,
};

#[tauri::command]
pub fn create_file(
    state: State<'_, AppState>,
    workspace_id: String,
    rel_dir: String,
    filename: String,
) -> Result<WorkspaceItemDto, String> {
    let clean = filename.trim();
    if clean.is_empty() || clean.contains('/') || clean.contains('\\') {
        return Err("Invalid filename".into());
    }

    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let root = get_workspace_root(&conn, &workspace_id)?;
    let dir_path = safe_join_rel(&root, &rel_dir)?;
    let file_path = dir_path.join(clean);

    if file_path.exists() {
        return Err("File already exists".into());
    }

    OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&file_path)
        .map_err(|e| format!("failed to create file: {e}"))?;

    build_item_dto(&conn, &workspace_id, &rel_dir, &file_path, 0)
}
