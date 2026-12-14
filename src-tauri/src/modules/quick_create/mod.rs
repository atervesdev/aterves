use std::fs::{self, OpenOptions};

use rusqlite::params;
use tauri::State;

use crate::core::db::{new_id, now_unix, AppState};
use crate::modules::explorer::{
    build_item_dto, clean_virtual_path, get_workspace_root, is_virtual_workspace,
    normalize_rel_path, safe_join_rel, WorkspaceItemDto,
};

#[tauri::command]
pub fn create_file(
    state: State<'_, AppState>,
    workspace_id: String,
    rel_dir: String,
    filename: String,
) -> Result<WorkspaceItemDto, String> {
    let clean = filename.trim();
    if clean.is_empty() || clean == "." || clean == ".." || clean.contains('/') || clean.contains('\\') {
        return Err("Invalid filename".into());
    }

    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let root = get_workspace_root(&conn, &workspace_id)?;

    if is_virtual_workspace(&conn, &workspace_id) {
        let target_vdir = clean_virtual_path(&rel_dir);
        let file_path = root.join(clean);
        if file_path.exists() {
            return Err("File already exists".into());
        }
        OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&file_path)
            .map_err(|e| format!("failed to create file: {e}"))?;

        let dto = build_item_dto(&conn, &workspace_id, "", &file_path, 0)?;
        if !target_vdir.is_empty() {
            let _ = conn.execute(
                "UPDATE files SET virtual_folder = ?1, updated_at = ?2 WHERE id = ?3",
                params![&target_vdir, now_unix(), &dto.id],
            );
        }
        return Ok(dto);
    }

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

#[tauri::command]
pub fn create_folder(
    state: State<'_, AppState>,
    workspace_id: String,
    rel_dir: String,
    folder_name: String,
) -> Result<WorkspaceItemDto, String> {
    let clean = folder_name.trim();
    if clean.is_empty() || clean == "." || clean == ".." || clean.contains('/') || clean.contains('\\') {
        return Err("Invalid folder name".into());
    }

    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let root = get_workspace_root(&conn, &workspace_id)?;

    if is_virtual_workspace(&conn, &workspace_id) {
        let parent_vdir = clean_virtual_path(&rel_dir);
        let vf_path = normalize_rel_path(&parent_vdir, clean);
        let exists: bool = conn
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM virtual_folders WHERE workspace_id = ?1 AND path = ?2)",
                params![&workspace_id, &vf_path],
                |row| row.get(0),
            )
            .unwrap_or(false);
        if exists {
            return Err("Virtual folder already exists".into());
        }

        let vf_id = new_id();
        let ts = now_unix();
        conn.execute(
            "INSERT INTO virtual_folders(id, workspace_id, path, created_at)
             VALUES(?1, ?2, ?3, ?4)",
            params![&vf_id, &workspace_id, &vf_path, ts],
        )
        .map_err(|e| format!("failed to create virtual folder: {e}"))?;

        return Ok(WorkspaceItemDto {
            id: vf_id,
            index: "01".to_string(),
            name: clean.to_string(),
            ext: "VDIR".to_string(),
            category: "folder".to_string(),
            path: root.to_string_lossy().to_string(),
            rel_path: vf_path,
            size_bytes: 0,
            size_label: "—".to_string(),
            modified: chrono::Local::now().format("%Y-%m-%d %H:%M").to_string(),
            tags: Vec::new(),
            note: String::new(),
            media: None,
            ai_tag_status: "none".to_string(),
            ai_tag_error: String::new(),
            ai_tag_attempts: 0,
        });
    }

    let dir_path = safe_join_rel(&root, &rel_dir)?;
    let folder_path = dir_path.join(clean);

    if folder_path.exists() {
        return Err("Folder already exists".into());
    }

    fs::create_dir(&folder_path).map_err(|e| format!("failed to create folder: {e}"))?;

    build_item_dto(&conn, &workspace_id, &rel_dir, &folder_path, 0)
}
