use std::fs;
use std::path::{Path, PathBuf};

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::core::db::{
    new_id, now_unix, resolve_stored_path, to_stored_relative_path, AppState,
};
use crate::core::fs_ops::move_path_cross_device;
use crate::modules::ashtray::{format_unix_local, AshtrayItemDto};
use crate::modules::explorer::{classify_file, format_size};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MoodboardDto {
    pub id: String,
    pub workspace_id: String,
    pub name: String,
    pub pan_x: f64,
    pub pan_y: f64,
    pub zoom: f64,
    pub item_count: u64,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MoodboardItemDto {
    pub id: String,
    pub board_id: String,
    pub workspace_id: String,
    pub kind: String,
    pub title: String,
    pub content: String,
    pub asset_path: String,
    pub ext: String,
    pub size_bytes: u64,
    pub size_label: String,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub z_index: i64,
    pub meta_json: String,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArchivedMoodboardItem {
    pub id: String,
    pub board_id: String,
    pub board_name: String,
    pub kind: String,
    pub title: String,
    pub content: String,
    pub ext: String,
    pub size_bytes: u64,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub z_index: i64,
    pub meta_json: String,
    pub original_asset_name: String,
}

fn sanitize_filename(raw: &str) -> String {
    let cleaned: String = raw
        .chars()
        .map(|c| {
            if matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|') || c.is_control() {
                '_'
            } else {
                c
            }
        })
        .collect();
    let trimmed = cleaned.trim().trim_matches('.');
    if trimmed.is_empty() {
        "item".to_string()
    } else {
        trimmed.to_string()
    }
}

fn classify_moodboard_kind(ext_lower: &str) -> &'static str {
    match classify_file(ext_lower, false) {
        "image" => "image",
        "video" => "video",
        "audio" => "audio",
        _ => "file",
    }
}

fn default_dimensions_for_kind(kind: &str) -> (f64, f64) {
    match kind {
        "image" => (320.0, 240.0),
        "video" => (380.0, 240.0),
        "audio" => (310.0, 120.0),
        "link" => (300.0, 112.0),
        "note" => (240.0, 180.0),
        "text" => (220.0, 44.0),
        "draw" => (120.0, 120.0),
        "shape" => (180.0, 120.0),
        _ => (250.0, 112.0),
    }
}

fn next_z_index(conn: &Connection, board_id: &str) -> Result<i64, String> {
    let max_z: Option<i64> = conn
        .query_row(
            "SELECT MAX(z_index) FROM moodboard_items WHERE board_id = ?1",
            params![board_id],
            |r| r.get(0),
        )
        .map_err(|e| e.to_string())?;
    Ok(max_z.unwrap_or(0) + 1)
}

fn get_board_workspace(conn: &Connection, board_id: &str) -> Result<(String, String), String> {
    conn.query_row(
        "SELECT workspace_id, name FROM moodboards WHERE id = ?1",
        params![board_id],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )
    .map_err(|e| format!("moodboard not found: {e}"))
}

fn touch_board(conn: &Connection, board_id: &str, ts: i64) {
    let _ = conn.execute(
        "UPDATE moodboards SET updated_at = ?1 WHERE id = ?2",
        params![ts, board_id],
    );
}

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
pub fn add_moodboard_text_item(
    state: State<'_, AppState>,
    board_id: String,
    kind: String,
    title: String,
    content: String,
    x: f64,
    y: f64,
    width: Option<f64>,
    height: Option<f64>,
    meta_json: Option<String>,
    id: Option<String>,
    z_index: Option<i64>,
) -> Result<MoodboardItemDto, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let (workspace_id, _) = get_board_workspace(&conn, &board_id)?;
    let item_kind = match kind.as_str() {
        "link" => "link",
        "note" => "note",
        "draw" => "draw",
        "shape" => "shape",
        _ => "text",
    };
    let (def_w, def_h) = default_dimensions_for_kind(item_kind);
    let min_dim = match item_kind {
        "draw" | "shape" | "text" => 16.0,
        _ => 60.0,
    };
    let w = width.unwrap_or(def_w).max(min_dim);
    let h = height.unwrap_or(def_h).max(min_dim);
    let item_id = id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(new_id);
    let z = match z_index {
        Some(explicit_z) => explicit_z,
        None => next_z_index(&conn, &board_id)?,
    };
    let ts = now_unix();
    let meta = meta_json
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "{}".to_string());
    let size_bytes = (content.len() + meta.len()) as u64;
    let ext = match item_kind {
        "link" => "URL",
        "note" => "NOTE",
        "draw" => "INK",
        "shape" => "SVG",
        _ => "TXT",
    };

    conn.execute(
        "INSERT OR REPLACE INTO moodboard_items(
            id, board_id, workspace_id, kind, title, content, asset_path, ext,
            size_bytes, x, y, width, height, z_index, meta_json, created_at, updated_at
         ) VALUES(?1, ?2, ?3, ?4, ?5, ?6, '', ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)",
        params![
            &item_id,
            &board_id,
            &workspace_id,
            item_kind,
            &title,
            &content,
            ext,
            size_bytes as i64,
            x,
            y,
            w,
            h,
            z,
            &meta,
            ts,
            ts
        ],
    )
    .map_err(|e| format!("failed to add text item: {e}"))?;

    touch_board(&conn, &board_id, ts);

    Ok(MoodboardItemDto {
        id: item_id,
        board_id,
        workspace_id,
        kind: item_kind.to_string(),
        title,
        content,
        asset_path: String::new(),
        ext: ext.to_string(),
        size_bytes,
        size_label: format_size(size_bytes, false),
        x,
        y,
        width: w,
        height: h,
        z_index: z,
        meta_json: meta,
        created_at: ts,
        updated_at: ts,
    })
}

#[tauri::command]
pub fn add_moodboard_file_item(
    state: State<'_, AppState>,
    board_id: String,
    source_path: String,
    x: f64,
    y: f64,
) -> Result<MoodboardItemDto, String> {
    let src = PathBuf::from(&source_path);
    if !src.exists() || !src.is_file() {
        return Err("Source file does not exist or is not a regular file".into());
    }

    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let (workspace_id, _) = get_board_workspace(&conn, &board_id)?;

    let orig_name = src
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "asset".to_string());
    let safe_name = sanitize_filename(&orig_name);
    let ext_lower = src
        .extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .unwrap_or_else(|| "bin".to_string());

    let item_kind = classify_moodboard_kind(&ext_lower);
    let (w, h) = default_dimensions_for_kind(item_kind);
    let id = new_id();
    let z = next_z_index(&conn, &board_id)?;
    let ts = now_unix();

    let board_dir = state.current_app_data_dir().join("moodboards").join(&board_id);
    fs::create_dir_all(&board_dir)
        .map_err(|e| format!("failed to create moodboard storage dir: {e}"))?;

    let stored_name = format!("{id}_{safe_name}");
    let dest_path = board_dir.join(&stored_name);
    fs::copy(&src, &dest_path).map_err(|e| format!("failed to copy asset into storage: {e}"))?;

    let size_bytes = fs::metadata(&dest_path).map(|m| m.len()).unwrap_or(0);
    let stored_asset_path = to_stored_relative_path(&dest_path);
    let asset_path_str = dest_path.to_string_lossy().to_string();
    let ext_upper = ext_lower.to_uppercase();

    conn.execute(
        "INSERT INTO moodboard_items(
            id, board_id, workspace_id, kind, title, content, asset_path, ext,
            size_bytes, x, y, width, height, z_index, meta_json, created_at, updated_at
         ) VALUES(?1, ?2, ?3, ?4, ?5, '', ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, '{}', ?14, ?15)",
        params![
            &id,
            &board_id,
            &workspace_id,
            item_kind,
            &orig_name,
            &stored_asset_path,
            &ext_upper,
            size_bytes as i64,
            x,
            y,
            w,
            h,
            z,
            ts,
            ts
        ],
    )
    .map_err(|e| format!("failed to save moodboard file item: {e}"))?;

    touch_board(&conn, &board_id, ts);

    Ok(MoodboardItemDto {
        id,
        board_id,
        workspace_id,
        kind: item_kind.to_string(),
        title: orig_name,
        content: String::new(),
        asset_path: asset_path_str,
        ext: ext_upper,
        size_bytes,
        size_label: format_size(size_bytes, false),
        x,
        y,
        width: w,
        height: h,
        z_index: z,
        meta_json: "{}".to_string(),
        created_at: ts,
        updated_at: ts,
    })
}

#[tauri::command]
pub fn add_moodboard_bytes_item(
    state: State<'_, AppState>,
    board_id: String,
    file_name: String,
    bytes: Vec<u8>,
    x: f64,
    y: f64,
) -> Result<MoodboardItemDto, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let (workspace_id, _) = get_board_workspace(&conn, &board_id)?;

    let safe_name = sanitize_filename(&file_name);
    let ext_lower = Path::new(&safe_name)
        .extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .unwrap_or_else(|| "png".to_string());

    let item_kind = classify_moodboard_kind(&ext_lower);
    let (w, h) = default_dimensions_for_kind(item_kind);
    let id = new_id();
    let z = next_z_index(&conn, &board_id)?;
    let ts = now_unix();

    let board_dir = state.current_app_data_dir().join("moodboards").join(&board_id);
    fs::create_dir_all(&board_dir)
        .map_err(|e| format!("failed to create moodboard storage dir: {e}"))?;

    let stored_name = format!("{id}_{safe_name}");
    let dest_path = board_dir.join(&stored_name);
    fs::write(&dest_path, &bytes).map_err(|e| format!("failed to write asset bytes: {e}"))?;

    let size_bytes = bytes.len() as u64;
    let stored_asset_path = to_stored_relative_path(&dest_path);
    let asset_path_str = dest_path.to_string_lossy().to_string();
    let ext_upper = ext_lower.to_uppercase();

    conn.execute(
        "INSERT INTO moodboard_items(
            id, board_id, workspace_id, kind, title, content, asset_path, ext,
            size_bytes, x, y, width, height, z_index, meta_json, created_at, updated_at
         ) VALUES(?1, ?2, ?3, ?4, ?5, '', ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, '{}', ?14, ?15)",
        params![
            &id,
            &board_id,
            &workspace_id,
            item_kind,
            &safe_name,
            &stored_asset_path,
            &ext_upper,
            size_bytes as i64,
            x,
            y,
            w,
            h,
            z,
            ts,
            ts
        ],
    )
    .map_err(|e| format!("failed to save moodboard bytes item: {e}"))?;

    touch_board(&conn, &board_id, ts);

    Ok(MoodboardItemDto {
        id,
        board_id,
        workspace_id,
        kind: item_kind.to_string(),
        title: safe_name,
        content: String::new(),
        asset_path: asset_path_str,
        ext: ext_upper,
        size_bytes,
        size_label: format_size(size_bytes, false),
        x,
        y,
        width: w,
        height: h,
        z_index: z,
        meta_json: "{}".to_string(),
        created_at: ts,
        updated_at: ts,
    })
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

fn flick_moodboard_item_conn(
    conn: &Connection,
    app_data_dir: &Path,
    item_id: &str,
) -> Result<AshtrayItemDto, String> {
    let row: (
        String,
        String,
        String,
        String,
        String,
        String,
        String,
        i64,
        f64,
        f64,
        f64,
        f64,
        i64,
        String,
    ) = conn
        .query_row(
            "SELECT board_id, workspace_id, kind, title, content, asset_path, ext,
                    size_bytes, x, y, width, height, z_index, meta_json
             FROM moodboard_items WHERE id = ?1",
            params![item_id],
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
                    r.get(11)?,
                    r.get(12)?,
                    r.get(13)?,
                ))
            },
        )
        .map_err(|e| format!("moodboard item not found: {e}"))?;

    let (
        board_id,
        workspace_id,
        kind,
        title,
        content,
        asset_path_str,
        ext,
        size_bytes_i64,
        x,
        y,
        width,
        height,
        z_index,
        meta_json,
    ) = row;

    let board_name: String = conn
        .query_row(
            "SELECT name FROM moodboards WHERE id = ?1",
            params![&board_id],
            |r| r.get(0),
        )
        .unwrap_or_else(|_| "Moodboard".to_string());

    let ash_id = new_id();
    let size_bytes = size_bytes_i64.max(0) as u64;
    let size_label = format_size(size_bytes, false);

    let display_name = if !title.trim().is_empty() {
        title.trim().to_string()
    } else if kind == "note" {
        let first_line = content.lines().next().unwrap_or("Sticky Note").trim();
        if first_line.is_empty() {
            "Sticky Note".to_string()
        } else {
            first_line.chars().take(48).collect()
        }
    } else if kind == "text" {
        let first_line = content.lines().next().unwrap_or("Text").trim();
        if first_line.is_empty() {
            "Text".to_string()
        } else {
            first_line.chars().take(48).collect()
        }
    } else if kind == "draw" {
        "Sketch Stroke".to_string()
    } else if kind == "shape" {
        "Shape".to_string()
    } else if kind == "link" {
        if content.trim().is_empty() {
            "Link".to_string()
        } else {
            content.trim().chars().take(48).collect()
        }
    } else {
        format!("Item {item_id}")
    };

    let mut original_asset_name = String::new();
    let mut trash_path_str = String::new();
    if !asset_path_str.is_empty() {
        let src = resolve_stored_path(&asset_path_str);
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

    let category = match kind.as_str() {
        "image" => "image",
        "video" => "video",
        "audio" => "audio",
        _ => "text",
    }
    .to_string();

    let archived = ArchivedMoodboardItem {
        id: item_id.to_string(),
        board_id: board_id.clone(),
        board_name: board_name.clone(),
        kind: kind.clone(),
        title: title.clone(),
        content: content.clone(),
        ext: ext.clone(),
        size_bytes,
        x,
        y,
        width,
        height,
        z_index,
        meta_json,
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
            &workspace_id,
            &original_rel_path,
            &display_name,
            &ext,
            &category,
            size_bytes as i64,
            &size_label,
            &trash_path_str,
            deleted_ts,
            &board_id,
            &board_name,
            &archived_json,
        ],
    )
    .map_err(|e| format!("failed to insert moodboard item into ashtray: {e}"))?;

    conn.execute("DELETE FROM moodboard_items WHERE id = ?1", params![item_id])
        .map_err(|e| format!("failed to remove moodboard item: {e}"))?;

    touch_board(conn, &board_id, deleted_ts);

    Ok(AshtrayItemDto {
        id: ash_id,
        file_id: item_id.to_string(),
        workspace_id,
        original_rel_path,
        name: display_name,
        ext,
        category,
        size_bytes,
        size_label,
        tags: Vec::new(),
        note: String::new(),
        deleted_at: format_unix_local(deleted_ts),
        source_kind: "moodboard".to_string(),
        moodboard_id: Some(board_id),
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
        conn.execute("DELETE FROM moodboard_items WHERE id = ?1", params![&item_id])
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
    let row: (
        String,
        String,
        String,
        String,
        String,
        String,
        String,
        i64,
        f64,
        f64,
        f64,
        f64,
        String,
    ) = conn
        .query_row(
            "SELECT board_id, workspace_id, kind, title, content, asset_path, ext,
                    size_bytes, x, y, width, height, meta_json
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
                    r.get(11)?,
                    r.get(12)?,
                ))
            },
        )
        .map_err(|e| format!("moodboard item not found: {e}"))?;

    let (
        board_id,
        workspace_id,
        kind,
        title,
        content,
        asset_path_str,
        ext,
        size_bytes_i64,
        x,
        y,
        width,
        height,
        meta_json,
    ) = row;

    let new_item_id = new_id();
    let z = next_z_index(&conn, &board_id)?;
    let ts = now_unix();
    let next_x = x + dx;
    let next_y = y + dy;

    let mut stored_new_asset_path = String::new();
    let mut resolved_new_asset_path = String::new();
    if !asset_path_str.is_empty() {
        let src = resolve_stored_path(&asset_path_str);
        if src.exists() && src.is_file() {
            let board_dir = state.current_app_data_dir().join("moodboards").join(&board_id);
            fs::create_dir_all(&board_dir)
                .map_err(|e| format!("failed to create moodboard dir: {e}"))?;
            let orig_name = src
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_else(|| "asset".to_string());
            let clean_tail = if let Some((_, tail)) = orig_name.split_once('_') {
                if !tail.is_empty() { tail } else { &orig_name }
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

    let size_bytes = size_bytes_i64.max(0) as u64;

    conn.execute(
        "INSERT INTO moodboard_items(
            id, board_id, workspace_id, kind, title, content, asset_path, ext,
            size_bytes, x, y, width, height, z_index, meta_json, created_at, updated_at
         ) VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17)",
        params![
            &new_item_id,
            &board_id,
            &workspace_id,
            &kind,
            &title,
            &content,
            &stored_new_asset_path,
            &ext,
            size_bytes as i64,
            next_x,
            next_y,
            width,
            height,
            z,
            &meta_json,
            ts,
            ts,
        ],
    )
    .map_err(|e| format!("failed to duplicate moodboard item: {e}"))?;

    touch_board(&conn, &board_id, ts);

    Ok(MoodboardItemDto {
        id: new_item_id,
        board_id,
        workspace_id,
        kind,
        title,
        content,
        asset_path: resolved_new_asset_path,
        ext,
        size_bytes,
        size_label: format_size(size_bytes, false),
        x: next_x,
        y: next_y,
        width,
        height,
        z_index: z,
        meta_json,
        created_at: ts,
        updated_at: ts,
    })
}

#[tauri::command]
pub fn delete_moodboard(
    state: State<'_, AppState>,
    board_id: String,
) -> Result<u32, String> {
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
