use std::fs;
use std::path::{Path, PathBuf};

use rusqlite::{params, Connection};
use tauri::State;

use crate::core::db::{new_id, now_unix, to_stored_relative_path, AppState};
use crate::modules::explorer::{classify_file, format_size};

use super::dto::MoodboardItemDto;

pub(super) fn sanitize_filename(raw: &str) -> String {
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

pub(super) fn next_z_index(conn: &Connection, board_id: &str) -> Result<i64, String> {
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

pub(super) fn touch_board(conn: &Connection, board_id: &str, ts: i64) {
    let _ = conn.execute(
        "UPDATE moodboards SET updated_at = ?1 WHERE id = ?2",
        params![ts, board_id],
    );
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
    let item_id = id.filter(|s| !s.trim().is_empty()).unwrap_or_else(new_id);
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
