use std::fs;
use std::path::{Path, PathBuf};

use chrono::{DateTime, Local, TimeZone};
use rusqlite::{params, OptionalExtension};
use serde::Serialize;
use tauri::State;

use crate::core::db::{next_sequence_id, now_unix, AppState};
use crate::core::fs_ops::{move_path_cross_device, unique_path_in_dir};
use crate::modules::explorer::{
    classify_file, format_size, get_workspace_root, normalize_rel_path, safe_join_rel,
};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AshtrayItemDto {
    pub id: String,
    pub file_id: String,
    pub workspace_id: String,
    pub original_rel_path: String,
    pub name: String,
    pub ext: String,
    pub category: String,
    pub size_bytes: u64,
    pub size_label: String,
    pub tags: Vec<String>,
    pub note: String,
    pub deleted_at: String,
}

fn format_unix_local(ts: i64) -> String {
    Local
        .timestamp_opt(ts, 0)
        .single()
        .map(|dt: DateTime<Local>| dt.format("%Y-%m-%d %H:%M").to_string())
        .unwrap_or_else(|| "—".to_string())
}

#[tauri::command]
pub fn list_ashtray(
    state: State<'_, AppState>,
    workspace_id: String,
) -> Result<Vec<AshtrayItemDto>, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare(
            "SELECT id, file_id, workspace_id, original_rel_path, name, ext, category,
                    size_bytes, size_label, tags_json, note, deleted_at
             FROM ashtray
             WHERE workspace_id = ?1
             ORDER BY deleted_at DESC",
        )
        .map_err(|e| format!("failed to query ashtray: {e}"))?;

    let rows = stmt
        .query_map(params![&workspace_id], |row| {
            let tags_json: String = row.get(9)?;
            let tags: Vec<String> = serde_json::from_str(&tags_json).unwrap_or_default();
            let deleted_ts: i64 = row.get(11)?;
            Ok(AshtrayItemDto {
                id: row.get(0)?,
                file_id: row.get(1)?,
                workspace_id: row.get(2)?,
                original_rel_path: row.get(3)?,
                name: row.get(4)?,
                ext: row.get(5)?,
                category: row.get(6)?,
                size_bytes: row.get::<_, i64>(7)? as u64,
                size_label: row.get(8)?,
                tags,
                note: row.get(10)?,
                deleted_at: format_unix_local(deleted_ts),
            })
        })
        .map_err(|e| e.to_string())?;

    let mut list = Vec::new();
    for r in rows {
        list.push(r.map_err(|e| e.to_string())?);
    }
    Ok(list)
}

#[tauri::command]
pub fn flick_to_ashtray(
    state: State<'_, AppState>,
    workspace_id: String,
    rel_path: String,
) -> Result<AshtrayItemDto, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let root = get_workspace_root(&conn, &workspace_id)?;
    let source_path = safe_join_rel(&root, &rel_path)?;

    if !source_path.exists() {
        return Err("Item does not exist on disk".into());
    }

    let meta = fs::metadata(&source_path).map_err(|e| format!("metadata error: {e}"))?;
    let is_dir = meta.is_dir();
    let name = source_path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_default();

    let ext_lower = if is_dir {
        "dir".to_string()
    } else {
        source_path
            .extension()
            .map(|e| e.to_string_lossy().to_lowercase())
            .unwrap_or_else(|| "file".to_string())
    };
    let category = classify_file(&ext_lower, is_dir).to_string();
    let size_bytes = if is_dir { 0 } else { meta.len() };
    let size_label = format_size(size_bytes, is_dir);

    // Grab existing SQLite metadata if present
    let existing: Option<(String, String, String, Option<String>)> = conn
        .query_row(
            "SELECT id, tags_json, note, media_json FROM files
             WHERE workspace_id = ?1 AND rel_path = ?2",
            params![&workspace_id, &rel_path],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
        )
        .optional()
        .map_err(|e| e.to_string())?;

    let (file_id, tags_json, note, media_json) = match existing {
        Some(row) => row,
        None => (
            next_sequence_id(&conn, "file_id", "F")?,
            "[]".to_string(),
            String::new(),
            None,
        ),
    };

    let ash_id = next_sequence_id(&conn, "ash_id", "ASH")?;
    let trash_dir = state.app_data_dir.join("ashtray").join(&ash_id);
    let trash_target = trash_dir.join(&name);

    move_path_cross_device(&source_path, &trash_target)?;

    let deleted_ts = now_unix();
    let trash_path_str = trash_target.to_string_lossy().to_string();

    conn.execute(
        "INSERT INTO ashtray(
            id, file_id, workspace_id, original_rel_path, name, ext, category,
            size_bytes, size_label, trash_path, tags_json, note, media_json, deleted_at
         ) VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)",
        params![
            &ash_id,
            &file_id,
            &workspace_id,
            &rel_path,
            &name,
            ext_lower.to_uppercase(),
            &category,
            size_bytes as i64,
            &size_label,
            &trash_path_str,
            &tags_json,
            &note,
            &media_json,
            deleted_ts,
        ],
    )
    .map_err(|e| format!("failed to record ashtray item: {e}"))?;

    // Remove active index row (and descendants if folder)
    let _ = conn.execute(
        "DELETE FROM files WHERE workspace_id = ?1 AND (rel_path = ?2 OR rel_path LIKE ?3)",
        params![
            &workspace_id,
            &rel_path,
            format!("{}/%", rel_path.trim_end_matches('/'))
        ],
    );

    let tags: Vec<String> = serde_json::from_str(&tags_json).unwrap_or_default();

    Ok(AshtrayItemDto {
        id: ash_id,
        file_id,
        workspace_id,
        original_rel_path: rel_path,
        name,
        ext: ext_lower.to_uppercase(),
        category,
        size_bytes,
        size_label,
        tags,
        note,
        deleted_at: format_unix_local(deleted_ts),
    })
}

#[tauri::command]
pub fn retrieve_from_ashtray(
    state: State<'_, AppState>,
    ashtray_id: String,
) -> Result<String, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let row: (
        String,
        String,
        String,
        String,
        String,
        String,
        String,
        Option<String>,
    ) = conn
        .query_row(
            "SELECT file_id, workspace_id, original_rel_path, name, trash_path,
                    tags_json, note, media_json
             FROM ashtray WHERE id = ?1",
            params![&ashtray_id],
            |r| {
                Ok((
                    r.get(0)?,
                    r.get(1)?,
                    r.get(2)?,
                    r.get(3)?,
                    r.get(4)?,
                    r.get(5)?,
                    r.get(6)?,
                    r.get(7)?,
                ))
            },
        )
        .map_err(|e| format!("ashtray item not found: {e}"))?;

    let (file_id, workspace_id, original_rel_path, name, trash_path_str, tags_json, note, media_json) =
        row;

    let trash_path = PathBuf::from(&trash_path_str);
    if !trash_path.exists() {
        let _ = conn.execute("DELETE FROM ashtray WHERE id = ?1", params![&ashtray_id]);
        return Err("Stored ashtray file is missing from disk".into());
    }

    let root = get_workspace_root(&conn, &workspace_id)?;
    let parent_rel = Path::new(&original_rel_path)
        .parent()
        .map(|p| p.to_string_lossy().replace('\\', "/"))
        .unwrap_or_default();
    let dest_dir = safe_join_rel(&root, &parent_rel)?;
    fs::create_dir_all(&dest_dir).map_err(|e| format!("failed to recreate parent folder: {e}"))?;

    let (final_name, final_dest) = unique_path_in_dir(&dest_dir, &name, "restored");
    let final_rel = normalize_rel_path(&parent_rel, &final_name);

    move_path_cross_device(&trash_path, &final_dest)?;

    // Clean up empty ashtray/<ash_id> directory
    if let Some(ash_dir) = trash_path.parent() {
        let _ = fs::remove_dir(ash_dir);
    }

    // Restore original File ID & metadata into `files` table
    conn.execute(
        "INSERT OR REPLACE INTO files(id, workspace_id, rel_path, tags_json, note, media_json, updated_at)
         VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![
            &file_id,
            &workspace_id,
            &final_rel,
            &tags_json,
            &note,
            &media_json,
            now_unix()
        ],
    )
    .map_err(|e| format!("failed to restore metadata: {e}"))?;

    conn.execute("DELETE FROM ashtray WHERE id = ?1", params![&ashtray_id])
        .map_err(|e| format!("failed to remove ashtray row: {e}"))?;

    Ok(final_rel)
}

fn delete_trash_on_disk(trash_path: &Path) {
    if trash_path.is_dir() {
        let _ = fs::remove_dir_all(trash_path);
    } else if trash_path.exists() {
        let _ = fs::remove_file(trash_path);
    }
    if let Some(ash_dir) = trash_path.parent() {
        let _ = fs::remove_dir(ash_dir);
    }
}

#[tauri::command]
pub fn burn_ashtray_item(
    state: State<'_, AppState>,
    ashtray_id: String,
) -> Result<(), String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let trash_path_str: Option<String> = conn
        .query_row(
            "SELECT trash_path FROM ashtray WHERE id = ?1",
            params![&ashtray_id],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;

    if let Some(tp) = trash_path_str {
        delete_trash_on_disk(Path::new(&tp));
    }

    conn.execute("DELETE FROM ashtray WHERE id = ?1", params![&ashtray_id])
        .map_err(|e| format!("failed to delete ashtray item: {e}"))?;
    Ok(())
}

#[tauri::command]
pub fn clear_ashtray(
    state: State<'_, AppState>,
    workspace_id: String,
) -> Result<(), String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare("SELECT trash_path FROM ashtray WHERE workspace_id = ?1")
        .map_err(|e| e.to_string())?;
    let paths: Vec<String> = stmt
        .query_map(params![&workspace_id], |r| r.get(0))
        .map_err(|e| e.to_string())?
        .filter_map(Result::ok)
        .collect();
    drop(stmt);

    for tp in paths {
        delete_trash_on_disk(Path::new(&tp));
    }

    conn.execute(
        "DELETE FROM ashtray WHERE workspace_id = ?1",
        params![&workspace_id],
    )
    .map_err(|e| format!("failed to clear ashtray: {e}"))?;
    Ok(())
}
