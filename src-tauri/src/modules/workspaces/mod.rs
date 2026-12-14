use std::fs;
use std::path::Path;

use rusqlite::{params, OptionalExtension};
use serde::Serialize;
use tauri::{AppHandle, State};

use crate::core::db::{new_id, now_unix, AppState};
use crate::core::watcher::start_watching;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceDto {
    pub id: String,
    pub name: String,
    pub jp_label: String,
    pub path: String,
    pub memo: String,
    pub item_count: usize,
    pub is_project_folder: bool,
    pub auto_tag_enabled: bool,
    pub organization_mode: String,
}

fn count_root_items(path: &str) -> usize {
    fs::read_dir(path)
        .map(|entries| entries.filter_map(Result::ok).count())
        .unwrap_or(0)
}

pub fn detect_project_folder(path: &str) -> bool {
    let root = Path::new(path);
    const MARKERS: &[&str] = &[
        ".git",
        "package.json",
        "Cargo.toml",
        "pyproject.toml",
        "go.mod",
        "pom.xml",
        "build.gradle",
        "composer.json",
        "Gemfile",
        "Makefile",
        "CMakeLists.txt",
    ];
    MARKERS.iter().any(|m| root.join(m).exists())
}

fn resolve_auto_tag_enabled(raw_flag: i64, is_project: bool) -> bool {
    match raw_flag {
        1 => true,
        0 => false,
        _ => !is_project, // -1 (default): OFF for detected project folders, ON otherwise
    }
}

fn normalize_organization_mode(raw: &str) -> String {
    if raw.eq_ignore_ascii_case("virtual") {
        "virtual".to_string()
    } else {
        "folder".to_string()
    }
}

#[tauri::command]
pub fn list_workspaces(state: State<'_, AppState>) -> Result<Vec<WorkspaceDto>, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare("SELECT id, name, jp_label, path, memo, auto_tag_enabled, organization_mode FROM workspaces ORDER BY created_at ASC")
        .map_err(|e| format!("failed to query workspaces: {e}"))?;

    let rows = stmt
        .query_map([], |row| {
            let path: String = row.get(3)?;
            let raw_flag: i64 = row.get(5)?;
            let raw_mode: String = row.get(6)?;
            let is_project = detect_project_folder(&path);
            Ok(WorkspaceDto {
                id: row.get(0)?,
                name: row.get(1)?,
                jp_label: row.get(2)?,
                item_count: count_root_items(&path),
                is_project_folder: is_project,
                auto_tag_enabled: resolve_auto_tag_enabled(raw_flag, is_project),
                organization_mode: normalize_organization_mode(&raw_mode),
                path,
                memo: row.get(4)?,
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
pub fn add_workspace(
    app: AppHandle,
    state: State<'_, AppState>,
    path: String,
) -> Result<WorkspaceDto, String> {
    let p = Path::new(&path);
    if !p.exists() || !p.is_dir() {
        return Err("Selected path does not exist or is not a folder".into());
    }

    // Normalize path string
    let normalized = p
        .canonicalize()
        .ok()
        .map(|cp| {
            let s = cp.to_string_lossy().to_string();
            s.strip_prefix(r"\\?\").unwrap_or(&s).to_string()
        })
        .unwrap_or(path);

    let folder_name = Path::new(&normalized)
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| normalized.clone());

    let dto = {
        let conn = state.db.lock().map_err(|e| e.to_string())?;
        let existing: Option<(String, String, String, String, i64, String)> = conn
            .query_row(
                "SELECT id, name, jp_label, memo, auto_tag_enabled, organization_mode FROM workspaces WHERE path = ?1",
                params![&normalized],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?, row.get(5)?)),
            )
            .optional()
            .map_err(|e| e.to_string())?;

        let is_project = detect_project_folder(&normalized);
        if let Some((id, name, jp_label, memo, raw_flag, raw_mode)) = existing {
            WorkspaceDto {
                id,
                name,
                jp_label,
                item_count: count_root_items(&normalized),
                is_project_folder: is_project,
                auto_tag_enabled: resolve_auto_tag_enabled(raw_flag, is_project),
                organization_mode: normalize_organization_mode(&raw_mode),
                path: normalized.clone(),
                memo,
            }
        } else {
            let id = new_id();
            let jp_label = "監視フォルダ".to_string();
            let memo = String::new();
            let org_mode = "folder".to_string();
            conn.execute(
                "INSERT INTO workspaces(id, name, jp_label, path, memo, organization_mode, created_at)
                 VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                params![&id, &folder_name, &jp_label, &normalized, &memo, &org_mode, now_unix()],
            )
            .map_err(|e| format!("failed to save workspace: {e}"))?;

            WorkspaceDto {
                id,
                name: folder_name,
                jp_label,
                item_count: count_root_items(&normalized),
                is_project_folder: is_project,
                auto_tag_enabled: resolve_auto_tag_enabled(-1, is_project),
                organization_mode: org_mode,
                path: normalized.clone(),
                memo,
            }
        }
    };

    // Start live watcher on this workspace
    if let Ok(handle) = start_watching(app, &dto.path) {
        if let Ok(mut guard) = state.watcher.lock() {
            *guard = Some(handle);
        }
    }

    Ok(dto)
}

#[tauri::command]
pub fn watch_workspace(
    app: AppHandle,
    state: State<'_, AppState>,
    workspace_id: String,
) -> Result<(), String> {
    let path: String = {
        let conn = state.db.lock().map_err(|e| e.to_string())?;
        conn.query_row(
            "SELECT path FROM workspaces WHERE id = ?1",
            params![&workspace_id],
            |row| row.get(0),
        )
        .map_err(|e| format!("workspace not found: {e}"))?
    };

    if !Path::new(&path).is_dir() {
        return Err("Workspace folder no longer exists on disk".into());
    }

    let handle = start_watching(app, &path)?;
    let mut guard = state.watcher.lock().map_err(|e| e.to_string())?;
    *guard = Some(handle);
    Ok(())
}

#[tauri::command]
pub fn update_workspace_memo(
    state: State<'_, AppState>,
    workspace_id: String,
    memo: String,
) -> Result<(), String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "UPDATE workspaces SET memo = ?1 WHERE id = ?2",
        params![memo, workspace_id],
    )
    .map_err(|e| format!("failed to update workspace memo: {e}"))?;
    Ok(())
}

#[tauri::command]
pub fn set_workspace_auto_tag(
    state: State<'_, AppState>,
    workspace_id: String,
    enabled: bool,
) -> Result<(), String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let val: i64 = if enabled { 1 } else { 0 };
    conn.execute(
        "UPDATE workspaces SET auto_tag_enabled = ?1 WHERE id = ?2",
        params![val, workspace_id],
    )
    .map_err(|e| format!("failed to update workspace auto-tag setting: {e}"))?;
    Ok(())
}

#[tauri::command]
pub fn set_workspace_organization_mode(
    state: State<'_, AppState>,
    workspace_id: String,
    mode: String,
) -> Result<String, String> {
    let normalized = normalize_organization_mode(&mode);
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "UPDATE workspaces SET organization_mode = ?1 WHERE id = ?2",
        params![&normalized, &workspace_id],
    )
    .map_err(|e| format!("failed to update workspace organization mode: {e}"))?;
    Ok(normalized)
}

#[tauri::command]
pub fn remove_workspace(
    state: State<'_, AppState>,
    workspace_id: String,
) -> Result<(), String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM workspaces WHERE id = ?1", params![workspace_id])
        .map_err(|e| format!("failed to remove workspace: {e}"))?;
    Ok(())
}
