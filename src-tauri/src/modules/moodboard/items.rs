use std::fs;
use std::path::Path;

use rusqlite::{params, Connection, OptionalExtension};
use tauri::State;

use crate::core::db::{
    new_id, now_unix, resolve_stored_path, to_stored_relative_path, AppState,
};
use crate::core::fs_ops::move_path_cross_device;
use crate::modules::ashtray::{format_unix_local, AshtrayItemDto};
use crate::modules::explorer::format_size;

use super::dto::{ArchivedMoodboardItem, MoodboardItemDto};
use super::ingest::{next_z_index, sanitize_filename, touch_board};

struct StoredMoodboardItem {
    board_id: String,
    workspace_id: String,
    kind: String,
    title: String,
    content: String,
    asset_path: String,
    ext: String,
    size_bytes: i64,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    z_index: i64,
    meta_json: String,
}

fn fetch_stored_item(conn: &Connection, item_id: &str) -> Result<StoredMoodboardItem, String> {
    conn.query_row(
        "SELECT board_id, workspace_id, kind, title, content, asset_path, ext,
                size_bytes, x, y, width, height, z_index, meta_json
         FROM moodboard_items WHERE id = ?1",
        params![item_id],
        |r| {
            Ok(StoredMoodboardItem {
                board_id: r.get(0)?,
                workspace_id: r.get(1)?,
                kind: r.get(2)?,
                title: r.get(3)?,
                content: r.get(4)?,
                asset_path: r.get(5)?,
                ext: r.get(6)?,
                size_bytes: r.get(7)?,
                x: r.get(8)?,
                y: r.get(9)?,
                width: r.get(10)?,
                height: r.get(11)?,
                z_index: r.get(12)?,
                meta_json: r.get(13)?,
            })
        },
    )
    .map_err(|e| format!("moodboard item not found: {e}"))
}

#[tauri::command]
pub fn list_moodboard_items(
    state: State<'_, AppState>,
    board_id: String,
) -> Result<Vec<MoodboardItemDto>, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare(
            "SELECT id, board_id, workspace_id, kind, title, content, asset_path, ext,
                    size_bytes, x, y, width, height, z_index, meta_json, created_at, updated_at
             FROM moodboard_items
             WHERE board_id = ?1
             ORDER BY z_index ASC, created_at ASC",
        )
        .map_err(|e| format!("failed to query moodboard items: {e}"))?;

    let rows = stmt
        .query_map(params![&board_id], |row| {
            let size_bytes = row.get::<_, i64>(8)? as u64;
            let raw_asset_path: String = row.get(6)?;
            let resolved_asset = if raw_asset_path.is_empty() {
                String::new()
            } else {
                resolve_stored_path(&raw_asset_path)
                    .to_string_lossy()
                    .to_string()
            };
            Ok(MoodboardItemDto {
                id: row.get(0)?,
                board_id: row.get(1)?,
                workspace_id: row.get(2)?,
                kind: row.get(3)?,
                title: row.get(4)?,
                content: row.get(5)?,
                asset_path: resolved_asset,
                ext: row.get(7)?,
                size_bytes,
                size_label: format_size(size_bytes, false),
                x: row.get(9)?,
                y: row.get(10)?,
                width: row.get(11)?,
                height: row.get(12)?,
                z_index: row.get(13)?,
                meta_json: row.get(14)?,
                created_at: row.get(15)?,
                updated_at: row.get(16)?,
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
pub fn update_moodboard_item(
    state: State<'_, AppState>,
    item_id: String,
    title: Option<String>,
    content: Option<String>,
    x: Option<f64>,
    y: Option<f64>,
    width: Option<f64>,
    height: Option<f64>,
    z_index: Option<i64>,
    meta_json: Option<String>,
) -> Result<(), String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let current: Option<(String, String, String, f64, f64, f64, f64, i64, String, String, i64)> =
        conn.query_row(
            "SELECT board_id, title, content, x, y, width, height, z_index, meta_json, kind, size_bytes
             FROM moodboard_items WHERE id = ?1",
            params![&item_id],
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
                    r.get(8)?,
                    r.get(9)?,
                    r.get(10)?,
                ))
            },
        )
        .optional()
        .map_err(|e| e.to_string())?;

    let (
        board_id,
        cur_title,
        cur_content,
        cur_x,
        cur_y,
        cur_w,
        cur_h,
        cur_z,
        cur_meta,
        cur_kind,
        cur_size,
    ) = current.ok_or_else(|| "moodboard item not found".to_string())?;

    let new_title = title.unwrap_or(cur_title);
    let new_content = content.unwrap_or(cur_content);
    let new_meta = meta_json.unwrap_or(cur_meta);
    let new_size = if matches!(cur_kind.as_str(), "text" | "note" | "link" | "draw" | "shape") {
        (new_content.len() + new_meta.len()) as i64
    } else {
        cur_size
    };
    let ts = now_unix();

    conn.execute(
        "UPDATE moodboard_items
         SET title = ?1, content = ?2, x = ?3, y = ?4, width = ?5, height = ?6,
             z_index = ?7, meta_json = ?8, size_bytes = ?9, updated_at = ?10
         WHERE id = ?11",
        params![
            new_title,
            new_content,
            x.unwrap_or(cur_x),
            y.unwrap_or(cur_y),
            width.unwrap_or(cur_w).max(16.0),
            height.unwrap_or(cur_h).max(16.0),
            z_index.unwrap_or(cur_z),
            new_meta,
            new_size,
            ts,
            &item_id,
        ],
    )
    .map_err(|e| format!("failed to update moodboard item: {e}"))?;

    touch_board(&conn, &board_id, ts);
    Ok(())
}

pub(super) fn flick_moodboard_item_conn(
    conn: &Connection,
    app_data_dir: &Path,
    item_id: &str,
) -> Result<AshtrayItemDto, String> {
    let item = fetch_stored_item(conn, item_id)?;

    let board_name: String = conn
        .query_row(
            "SELECT name FROM moodboards WHERE id = ?1",
            params![&item.board_id],
            |r| r.get(0),
        )
        .unwrap_or_else(|_| "Moodboard".to_string());

    let ash_id = new_id();
    let size_bytes = item.size_bytes.max(0) as u64;
    let size_label = format_size(size_bytes, false);

    let display_name = if !item.title.trim().is_empty() {
        item.title.trim().to_string()
    } else if item.kind == "note" {
        let first_line = item.content.lines().next().unwrap_or("Sticky Note").trim();
        if first_line.is_empty() {
            "Sticky Note".to_string()
        } else {
            first_line.chars().take(48).collect()
        }
    } else if item.kind == "text" {
        let first_line = item.content.lines().next().unwrap_or("Text").trim();
        if first_line.is_empty() {
            "Text".to_string()
        } else {
            first_line.chars().take(48).collect()
        }
    } else if item.kind == "draw" {
        "Sketch Stroke".to_string()
    } else if item.kind == "shape" {
        "Shape".to_string()
    } else if item.kind == "link" {
        if item.content.trim().is_empty() {
            "Link".to_string()
        } else {
            item.content.trim().chars().take(48).collect()
        }
    } else {
        format!("Item {item_id}")
    };

    let mut original_asset_name = String::new();
    let mut trash_path_str = String::new();
    if !item.asset_path.is_empty() {
        let src = resolve_stored_path(&item.asset_path);
        if src.exists() {
            let file_name = src
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_else(|| sanitize_filename(&display_name));
            original_asset_name = file_name.clone();
            let trash_target = app_data_dir.join("ashtray").join(&ash_id).join(&file_name);
            move_path_cross_device(&src, &trash_target)?;
            trash_path_str = to_stored_relative_path(&trash_target);
        }
    }

    let category = match item.kind.as_str() {
        "image" => "image",
        "video" => "video",
        "audio" => "audio",
        _ => "text",
    }
    .to_string();

    let archived = ArchivedMoodboardItem {
        id: item_id.to_string(),
        board_id: item.board_id.clone(),
        board_name: board_name.clone(),
        kind: item.kind,
        title: item.title,
        content: item.content,
        ext: item.ext.clone(),
        size_bytes,
        x: item.x,
        y: item.y,
        width: item.width,
        height: item.height,
        z_index: item.z_index,
        meta_json: item.meta_json,
        original_asset_name,
    };
    let archived_json =
        serde_json::to_string(&archived).map_err(|e| format!("failed to serialize item: {e}"))?;

    let deleted_ts = now_unix();
    let original_rel_path = format!("Moodboard / {board_name}");

    conn.execute(
        "INSERT INTO ashtray(
            id, file_id, workspace_id, original_rel_path, name, ext, category,
            size_bytes, size_label, trash_path, tags_json, note, media_json, deleted_at,
            source_kind, moodboard_id, moodboard_name, moodboard_item_json
         ) VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, '[]', '', NULL, ?11, 'moodboard', ?12, ?13, ?14)",
        params![
            &ash_id,
            item_id,
            &item.workspace_id,
            &original_rel_path,
            &display_name,
            &item.ext,
            &category,
            size_bytes as i64,
            &size_label,
            &trash_path_str,
            deleted_ts,
            &item.board_id,
            &board_name,
            &archived_json,
        ],
    )
    .map_err(|e| format!("failed to insert moodboard item into ashtray: {e}"))?;

    conn.execute("DELETE FROM moodboard_items WHERE id = ?1", params![item_id])
        .map_err(|e| format!("failed to remove moodboard item: {e}"))?;

    touch_board(conn, &item.board_id, deleted_ts);

    Ok(AshtrayItemDto {
        id: ash_id,
        file_id: item_id.to_string(),
        workspace_id: item.workspace_id,
        original_rel_path,
        name: display_name,
        ext: item.ext,
        category,
        size_bytes,
        size_label,
        tags: Vec::new(),
        note: String::new(),
        deleted_at: format_unix_local(deleted_ts),
        source_kind: "moodboard".to_string(),
        moodboard_id: Some(item.board_id),
        moodboard_name: Some(board_name),
        library_bucket: None,
        payload_json: None,
        trash_path: None,
    })
}

#[tauri::command]
pub fn flick_moodboard_item_to_ashtray(
    state: State<'_, AppState>,
    item_id: String,
) -> Result<AshtrayItemDto, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let app_data_dir = state.current_app_data_dir();
    flick_moodboard_item_conn(&conn, &app_data_dir, &item_id)
}

#[tauri::command]
pub fn delete_moodboard_item_permanent(
    state: State<'_, AppState>,
    item_id: String,
) -> Result<(), String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let row: Option<(String, String)> = conn
        .query_row(
            "SELECT board_id, asset_path FROM moodboard_items WHERE id = ?1",
            params![&item_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()
        .map_err(|e| e.to_string())?;

    if let Some((board_id, asset_path)) = row {
        if !asset_path.is_empty() {
            let p = resolve_stored_path(&asset_path);
            if p.exists() && p.is_file() {
                let _ = fs::remove_file(&p);
            }
        }
        conn.execute(
            "DELETE FROM moodboard_items WHERE id = ?1",
            params![&item_id],
        )
        .map_err(|e| format!("failed to delete moodboard item: {e}"))?;
        touch_board(&conn, &board_id, now_unix());
    }
    Ok(())
}

#[tauri::command]
pub fn duplicate_moodboard_item(
    state: State<'_, AppState>,
    item_id: String,
    dx: f64,
    dy: f64,
) -> Result<MoodboardItemDto, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let item = fetch_stored_item(&conn, &item_id)?;

    let new_item_id = new_id();
    let z = next_z_index(&conn, &item.board_id)?;
    let ts = now_unix();
    let next_x = item.x + dx;
    let next_y = item.y + dy;

    let mut stored_new_asset_path = String::new();
    let mut resolved_new_asset_path = String::new();
    if !item.asset_path.is_empty() {
        let src = resolve_stored_path(&item.asset_path);
        if src.exists() && src.is_file() {
            let board_dir = state
                .current_app_data_dir()
                .join("moodboards")
                .join(&item.board_id);
            fs::create_dir_all(&board_dir)
                .map_err(|e| format!("failed to create moodboard dir: {e}"))?;
            let orig_name = src
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_else(|| "asset".to_string());
            let clean_tail = if let Some((_, tail)) = orig_name.split_once('_') {
                if !tail.is_empty() {
                    tail
                } else {
                    &orig_name
                }
            } else {
                &orig_name
            };
            let dest = board_dir.join(format!("{new_item_id}_{}", sanitize_filename(clean_tail)));
            fs::copy(&src, &dest)
                .map_err(|e| format!("failed to copy duplicated asset: {e}"))?;
            stored_new_asset_path = to_stored_relative_path(&dest);
            resolved_new_asset_path = dest.to_string_lossy().to_string();
        }
    }

    let size_bytes = item.size_bytes.max(0) as u64;

    conn.execute(
        "INSERT INTO moodboard_items(
            id, board_id, workspace_id, kind, title, content, asset_path, ext,
            size_bytes, x, y, width, height, z_index, meta_json, created_at, updated_at
         ) VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17)",
        params![
            &new_item_id,
            &item.board_id,
            &item.workspace_id,
            &item.kind,
            &item.title,
            &item.content,
            &stored_new_asset_path,
            &item.ext,
            size_bytes as i64,
            next_x,
            next_y,
            item.width,
            item.height,
            z,
            &item.meta_json,
            ts,
            ts,
        ],
    )
    .map_err(|e| format!("failed to duplicate moodboard item: {e}"))?;

    touch_board(&conn, &item.board_id, ts);

    Ok(MoodboardItemDto {
        id: new_item_id,
        board_id: item.board_id,
        workspace_id: item.workspace_id,
        kind: item.kind,
        title: item.title,
        content: item.content,
        asset_path: resolved_new_asset_path,
        ext: item.ext,
        size_bytes,
        size_label: format_size(size_bytes, false),
        x: next_x,
        y: next_y,
        width: item.width,
        height: item.height,
        z_index: z,
        meta_json: item.meta_json,
        created_at: ts,
        updated_at: ts,
    })
}
