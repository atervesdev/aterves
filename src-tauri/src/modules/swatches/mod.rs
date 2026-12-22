use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::core::db::{new_id, now_unix, AppState};
use crate::core::module_db::open_existing_module_db_for_active_root;

const SWATCHES_MODULE_ID: &str = "swatches";

fn init_swatches_schema(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS color_palettes (
            id TEXT PRIMARY KEY,
            workspace_id TEXT NOT NULL DEFAULT '',
            name TEXT NOT NULL DEFAULT '',
            source_file TEXT NOT NULL DEFAULT '',
            swatches_json TEXT NOT NULL DEFAULT '[]',
            note TEXT NOT NULL DEFAULT '',
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_color_palettes_ws ON color_palettes(workspace_id);",
    )
    .map_err(|e| format!("failed to initialize swatches plugin.db schema: {e}"))
}

pub(crate) fn with_swatches_db<T>(
    state: &AppState,
    f: impl FnOnce(&Connection) -> Result<T, String>,
) -> Result<T, String> {
    state
        .module_dbs
        .with_db(state, SWATCHES_MODULE_ID, init_swatches_schema, f)
}

pub(crate) fn with_swatches_db_if_exists<T>(
    state: &AppState,
    f: impl FnOnce(&Connection) -> Result<T, String>,
) -> Result<Option<T>, String> {
    state
        .module_dbs
        .with_db_if_exists(state, SWATCHES_MODULE_ID, init_swatches_schema, f)
}

/// Updates `color_palettes.source_file` in the isolated swatches DB when a workspace file is moved/relinked.
pub(crate) fn rewrite_source_file_paths_for_active_root(
    old_workspace_id: &str,
    old_rel: &str,
    new_rel: &str,
    old_abs_str: &str,
    new_abs_str: &str,
    old_abs_fwd: &str,
) {
    let Ok(Some(conn)) = open_existing_module_db_for_active_root(SWATCHES_MODULE_ID) else {
        return;
    };
    let _ = conn.execute(
        "UPDATE color_palettes
         SET source_file = ?1
         WHERE workspace_id = ?2 AND source_file = ?3",
        params![new_rel, old_workspace_id, old_rel],
    );
    let _ = conn.execute(
        "UPDATE color_palettes
         SET source_file = ?1
         WHERE source_file = ?2 OR source_file = ?3",
        params![new_abs_str, old_abs_str, old_abs_fwd],
    );
}

/// Returns `source_file` paths referenced by palettes in the isolated swatches DB for reconcile checks.
pub(crate) fn collect_referenced_palette_paths_for_active_root(workspace_id: &str) -> Vec<String> {
    let Ok(Some(conn)) = open_existing_module_db_for_active_root(SWATCHES_MODULE_ID) else {
        return Vec::new();
    };
    let Ok(mut stmt) = conn.prepare(
        "SELECT source_file FROM color_palettes WHERE workspace_id = ?1 AND source_file != ''",
    ) else {
        return Vec::new();
    };
    let Ok(rows) = stmt.query_map(params![workspace_id], |r| r.get::<_, String>(0)) else {
        return Vec::new();
    };
    rows.flatten().collect()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ColorSwatchEntry {
    pub hex: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ColorPaletteDto {
    pub id: String,
    pub workspace_id: String,
    pub name: String,
    pub source_file: String,
    pub swatches: Vec<ColorSwatchEntry>,
    pub note: String,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateColorPaletteInput {
    pub workspace_id: String,
    pub name: String,
    pub source_file: Option<String>,
    pub swatches: Vec<ColorSwatchEntry>,
    pub note: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateColorPaletteInput {
    pub id: String,
    pub name: Option<String>,
    pub swatches: Option<Vec<ColorSwatchEntry>>,
    pub note: Option<String>,
}

fn map_palette(r: &rusqlite::Row<'_>) -> rusqlite::Result<ColorPaletteDto> {
    let sw_json: String = r.get(4)?;
    let swatches: Vec<ColorSwatchEntry> = serde_json::from_str(&sw_json).unwrap_or_default();
    Ok(ColorPaletteDto {
        id: r.get(0)?,
        workspace_id: r.get(1)?,
        name: r.get(2)?,
        source_file: r.get(3)?,
        swatches,
        note: r.get(5)?,
        created_at: r.get(6)?,
        updated_at: r.get(7)?,
    })
}

#[tauri::command]
pub fn list_color_palettes(
    state: State<'_, AppState>,
    workspace_id: Option<String>,
    scope: Option<String>,
) -> Result<Vec<ColorPaletteDto>, String> {
    let all = scope.as_deref() == Some("all")
        || workspace_id.as_deref().unwrap_or("").trim().is_empty();
    Ok(with_swatches_db_if_exists(&state, |conn| {
        let mut out = Vec::new();
        if all {
            let mut stmt = conn
                .prepare(
                    "SELECT id, workspace_id, name, source_file, swatches_json, note, created_at, updated_at
                     FROM color_palettes ORDER BY updated_at DESC",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt.query_map([], map_palette).map_err(|e| e.to_string())?;
            for r in rows.flatten() {
                out.push(r);
            }
        } else {
            let ws = workspace_id.unwrap_or_default();
            let mut stmt = conn
                .prepare(
                    "SELECT id, workspace_id, name, source_file, swatches_json, note, created_at, updated_at
                     FROM color_palettes WHERE workspace_id = ?1 OR workspace_id = ''
                     ORDER BY updated_at DESC",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![ws], map_palette)
                .map_err(|e| e.to_string())?;
            for r in rows.flatten() {
                out.push(r);
            }
        }
        Ok(out)
    })?
    .unwrap_or_default())
}

#[tauri::command]
pub fn create_color_palette(
    state: State<'_, AppState>,
    input: CreateColorPaletteInput,
) -> Result<ColorPaletteDto, String> {
    let name = input.name.trim().to_string();
    if name.is_empty() {
        return Err("palette name is required".into());
    }
    with_swatches_db(&state, |conn| {
        let id = new_id();
        let now = now_unix();
        let source_file = input.source_file.unwrap_or_default();
        let note = input.note.unwrap_or_default();
        let swatches_json = serde_json::to_string(&input.swatches).unwrap_or_else(|_| "[]".into());

        conn.execute(
            "INSERT INTO color_palettes (id, workspace_id, name, source_file, swatches_json, note, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![
                &id,
                &input.workspace_id,
                &name,
                &source_file,
                &swatches_json,
                &note,
                now,
                now
            ],
        )
        .map_err(|e| format!("failed to save palette: {e}"))?;

        Ok(ColorPaletteDto {
            id,
            workspace_id: input.workspace_id,
            name,
            source_file,
            swatches: input.swatches,
            note,
            created_at: now,
            updated_at: now,
        })
    })
}

#[tauri::command]
pub fn update_color_palette(
    state: State<'_, AppState>,
    input: UpdateColorPaletteInput,
) -> Result<ColorPaletteDto, String> {
    with_swatches_db(&state, |conn| {
        let existing = conn
            .query_row(
                "SELECT id, workspace_id, name, source_file, swatches_json, note, created_at, updated_at
                 FROM color_palettes WHERE id = ?1",
                params![&input.id],
                map_palette,
            )
            .map_err(|_| "palette not found".to_string())?;

        let name = input
            .name
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or(existing.name);
        let swatches = input.swatches.unwrap_or(existing.swatches);
        let note = input.note.unwrap_or(existing.note);
        let swatches_json = serde_json::to_string(&swatches).unwrap_or_else(|_| "[]".into());
        let now = now_unix();

        conn.execute(
            "UPDATE color_palettes SET name = ?1, swatches_json = ?2, note = ?3, updated_at = ?4 WHERE id = ?5",
            params![&name, &swatches_json, &note, now, &input.id],
        )
        .map_err(|e| format!("failed to update palette: {e}"))?;

        Ok(ColorPaletteDto {
            id: existing.id,
            workspace_id: existing.workspace_id,
            name,
            source_file: existing.source_file,
            swatches,
            note,
            created_at: existing.created_at,
            updated_at: now,
        })
    })
}

#[tauri::command]
pub fn delete_color_palette(state: State<'_, AppState>, id: String) -> Result<(), String> {
    with_swatches_db_if_exists(&state, |conn| {
        conn.execute("DELETE FROM color_palettes WHERE id = ?1", params![id])
            .map_err(|e| format!("failed to delete palette: {e}"))?;
        Ok(())
    })?;
    Ok(())
}
