use std::fs;
use std::path::Path;

use rusqlite::{params, OptionalExtension};
use serde::Serialize;
use tauri::{AppHandle, Manager, State};

use crate::core::db::{
    canonicalize_dir, new_id, now_unix, read_bootstrap_config, require_active_root_dir,
    resolve_stored_path, to_stored_relative_path, write_bootstrap_roots, AppState,
};
use crate::core::watcher::{start_library_watching, start_watching};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AtervesRootStatusDto {
    pub configured: bool,
    pub root_dir: Option<String>,
    pub configured_hint: Option<String>,
    pub missing_on_disk: bool,
    pub roots: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RootCandidateInfoDto {
    pub path: String,
    pub has_existing_db: bool,
    pub existing_workspace_dirs: usize,
}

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
    pub is_git_repo: bool,
    pub auto_tag_enabled: bool,
    pub auto_sort_enabled: bool,
    pub organization_mode: String,
}

fn count_root_items(path: &Path) -> usize {
    fs::read_dir(path)
        .map(|entries| entries.filter_map(Result::ok).count())
        .unwrap_or(0)
}

pub fn detect_git_repo(path: &Path) -> bool {
    path.join(".git").exists()
}

pub fn detect_project_folder(path: &Path) -> bool {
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
    MARKERS.iter().any(|m| path.join(m).exists())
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

/// Only workspaces living strictly inside `<Root>\Workspaces\<name>` are considered managed.
/// Rows pointing at the root itself or outside it are kept in SQLite untouched but hidden from the app.
pub fn is_managed_workspace_path(resolved: &Path) -> bool {
    let Some(root) = crate::core::db::get_active_root_dir() else {
        return false;
    };
    let ws_root = canonicalize_dir(&root.join("Workspaces"));
    let ws_root_lower = ws_root
        .to_string_lossy()
        .trim_end_matches(['\\', '/'])
        .to_lowercase();
    let cand_lower = canonicalize_dir(resolved)
        .to_string_lossy()
        .trim_end_matches(['\\', '/'])
        .to_lowercase();
    cand_lower.len() > ws_root_lower.len() + 1
        && cand_lower.starts_with(&format!("{ws_root_lower}\\"))
}

pub(crate) fn sanitize_workspace_name(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("Workspace name cannot be empty".into());
    }
    if trimmed == "." || trimmed == ".." {
        return Err("Invalid workspace name".into());
    }
    if trimmed.chars().any(|c| {
        matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|') || c.is_control()
    }) {
        return Err("Workspace name contains invalid filename characters".into());
    }
    let clean = trimmed.trim_end_matches(['.', ' ']).to_string();
    if clean.is_empty() {
        return Err("Invalid workspace name".into());
    }
    Ok(clean)
}

#[tauri::command]
pub fn get_aterves_root_status(state: State<'_, AppState>) -> Result<AtervesRootStatusDto, String> {
    let active = state.current_root_dir();
    let hint = state.configured_root_hint();
    let missing_on_disk = active.is_none() && hint.is_some();

    Ok(AtervesRootStatusDto {
        configured: active.is_some(),
        root_dir: active.as_ref().map(|p| p.to_string_lossy().to_string()),
        configured_hint: hint,
        missing_on_disk,
        roots: read_bootstrap_config(&state.bootstrap_dir).map(|c| c.roots).unwrap_or_else(|| active.clone().map(|p| vec![p.to_string_lossy().to_string()]).unwrap_or_default()),
    })
}

#[tauri::command]
pub fn inspect_aterves_root_candidate(path: String) -> Result<RootCandidateInfoDto, String> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return Err("Path cannot be empty".into());
    }
    let p = Path::new(trimmed);
    let has_existing_db = p.join(".aterves").join("aterves.db").is_file();
    let ws_dir = p.join("Workspaces");
    let existing_workspace_dirs = if ws_dir.is_dir() {
        fs::read_dir(&ws_dir)
            .map(|rd| {
                rd.filter_map(Result::ok)
                    .filter(|e| e.path().is_dir())
                    .count()
            })
            .unwrap_or(0)
    } else {
        0
    };

    Ok(RootCandidateInfoDto {
        path: trimmed.to_string(),
        has_existing_db,
        existing_workspace_dirs,
    })
}

#[tauri::command]
pub async fn configure_aterves_root(
    app: AppHandle,
    root_path: String,
) -> Result<AtervesRootStatusDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let root = state.configure_root(&root_path)?;
        Ok(AtervesRootStatusDto {
            configured: true,
            root_dir: Some(root.to_string_lossy().to_string()),
            configured_hint: Some(root.to_string_lossy().to_string()),
            missing_on_disk: false,
            roots: read_bootstrap_config(&state.bootstrap_dir).map(|c| c.roots).unwrap_or_default(),
        })
    })
    .await
    .map_err(|e| format!("configure root task failed: {e}"))?
}

#[tauri::command]
pub fn register_aterves_root(state: State<'_, AppState>, path: String) -> Result<Vec<String>, String> {
    let trimmed = path.trim();
    if trimmed.is_empty() { return Err("Aterves root path cannot be empty".into()); }
    let candidate = Path::new(trimmed);
    if !candidate.is_dir() { return Err("Selected Aterves root does not exist".into()); }
    let canonical = canonicalize_dir(candidate);
    let active = state.current_root_dir().ok_or_else(|| "No active Aterves root".to_string())?;
    let roots = read_bootstrap_config(&state.bootstrap_dir).map(|c| c.roots).unwrap_or_default();
    let mut paths = roots;
    let value = canonical.to_string_lossy().to_string();
    if !paths.iter().any(|p| p.eq_ignore_ascii_case(&value)) { paths.push(value); }
    write_bootstrap_roots(&state.bootstrap_dir, &active, &paths)?;
    Ok(paths)
}

#[tauri::command]
pub async fn activate_aterves_root(app: AppHandle, path: String) -> Result<AtervesRootStatusDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let trimmed = path.trim();
        if trimmed.is_empty() || !Path::new(trimmed).is_dir() { return Err("Saved Aterves root is unavailable".into()); }
        let root = canonicalize_dir(Path::new(trimmed));
        let roots = read_bootstrap_config(&state.bootstrap_dir).map(|c| c.roots).unwrap_or_default();
        if !roots.iter().any(|p| p.eq_ignore_ascii_case(&root.to_string_lossy())) { return Err("Aterves root is not registered".into()); }
        let active = state.configure_root(&root.to_string_lossy())?;
        let config = read_bootstrap_config(&state.bootstrap_dir);
        Ok(AtervesRootStatusDto { configured: true, root_dir: Some(active.to_string_lossy().to_string()), configured_hint: Some(active.to_string_lossy().to_string()), missing_on_disk: false, roots: config.map(|c| c.roots).unwrap_or_default() })
    }).await.map_err(|e| format!("activate root task failed: {e}"))?
}

#[tauri::command]
pub fn remove_aterves_root(state: State<'_, AppState>, path: String) -> Result<Vec<String>, String> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return Err("Aterves root path cannot be empty".into());
    }
    let active = state
        .current_root_dir()
        .ok_or_else(|| "No active Aterves root".to_string())?;
    let active_norm = active.to_string_lossy().trim_end_matches(['\\', '/']).to_lowercase();
    let target_norm = trimmed.trim_end_matches(['\\', '/']).to_lowercase();
    if active_norm == target_norm {
        return Err("Cannot remove the active Aterves root. Switch to another root first.".into());
    }
    let existing = read_bootstrap_config(&state.bootstrap_dir)
        .map(|c| c.roots)
        .unwrap_or_default();
    let next: Vec<String> = existing
        .into_iter()
        .filter(|p| p.trim_end_matches(['\\', '/']).to_lowercase() != target_norm)
        .collect();
    write_bootstrap_roots(&state.bootstrap_dir, &active, &next)?;
    Ok(next)
}

#[tauri::command]
pub async fn list_workspaces(app: AppHandle) -> Result<Vec<WorkspaceDto>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let raw_rows: Vec<(String, String, String, String, String, i64, String, i64)> = {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            let mut stmt = conn
                .prepare(
                    "SELECT id, name, jp_label, path, memo, auto_tag_enabled, organization_mode, auto_sort_enabled
                     FROM workspaces ORDER BY created_at ASC",
                )
                .map_err(|e| format!("failed to query workspaces: {e}"))?;
            let rows = stmt
                .query_map([], |row| {
                    Ok((
                        row.get::<_, String>(0)?,
                        row.get::<_, String>(1)?,
                        row.get::<_, String>(2)?,
                        row.get::<_, String>(3)?,
                        row.get::<_, String>(4)?,
                        row.get::<_, i64>(5)?,
                        row.get::<_, String>(6)?,
                        row.get::<_, Option<i64>>(7)?.unwrap_or(0),
                    ))
                })
                .map_err(|e| e.to_string())?;
            rows.filter_map(Result::ok).collect()
        };

        let mut list = Vec::new();
        for (id, name, jp_label, stored_path, memo, raw_flag, raw_mode, raw_sort) in raw_rows {
            let resolved = resolve_stored_path(&stored_path);
            if !is_managed_workspace_path(&resolved) {
                continue;
            }
            let is_project = detect_project_folder(&resolved);
            let is_git_repo = detect_git_repo(&resolved);
            list.push(WorkspaceDto {
                id,
                name,
                jp_label,
                item_count: count_root_items(&resolved),
                is_project_folder: is_project,
                is_git_repo,
                auto_tag_enabled: resolve_auto_tag_enabled(raw_flag, is_project),
                auto_sort_enabled: raw_sort != 0,
                organization_mode: normalize_organization_mode(&raw_mode),
                path: resolved.to_string_lossy().to_string(),
                memo,
            });
        }
        Ok(list)
    })
    .await
    .map_err(|e| format!("list workspaces task failed: {e}"))?
}

pub(crate) fn register_workspace_dir(
    app: &AppHandle,
    state: &State<'_, AppState>,
    target_dir: &Path,
    clean_name: &str,
) -> Result<WorkspaceDto, String> {
    let canonical = canonicalize_dir(target_dir);
    let stored_rel = to_stored_relative_path(&canonical);
    let resolved_str = canonical.to_string_lossy().to_string();

    let dto = {
        let conn = state.db.lock().map_err(|e| e.to_string())?;
        let existing: Option<(String, String, String, String, i64, String, i64)> = conn
            .query_row(
                "SELECT id, name, jp_label, memo, auto_tag_enabled, organization_mode, auto_sort_enabled
                 FROM workspaces WHERE path = ?1 OR path = ?2",
                params![&stored_rel, &resolved_str],
                |row| {
                    Ok((
                        row.get(0)?,
                        row.get(1)?,
                        row.get(2)?,
                        row.get(3)?,
                        row.get(4)?,
                        row.get(5)?,
                        row.get::<_, Option<i64>>(6)?.unwrap_or(0),
                    ))
                },
            )
            .optional()
            .map_err(|e| e.to_string())?;

        let is_project = detect_project_folder(&canonical);
        let is_git_repo = detect_git_repo(&canonical);
        if let Some((id, ws_name, jp_label, memo, raw_flag, raw_mode, raw_sort)) = existing {
            WorkspaceDto {
                id,
                name: ws_name,
                jp_label,
                item_count: count_root_items(&canonical),
                is_project_folder: is_project,
                is_git_repo,
                auto_tag_enabled: resolve_auto_tag_enabled(raw_flag, is_project),
                auto_sort_enabled: raw_sort != 0,
                organization_mode: normalize_organization_mode(&raw_mode),
                path: resolved_str,
                memo,
            }
        } else {
            let id = new_id();
            let jp_label = "作業空間".to_string();
            let memo = String::new();
            let org_mode = "folder".to_string();
            conn.execute(
                "INSERT INTO workspaces(id, name, jp_label, path, memo, organization_mode, auto_sort_enabled, created_at)
                 VALUES(?1, ?2, ?3, ?4, ?5, ?6, 0, ?7)",
                params![&id, clean_name, &jp_label, &stored_rel, &memo, &org_mode, now_unix()],
            )
            .map_err(|e| format!("failed to save workspace: {e}"))?;

            WorkspaceDto {
                id,
                name: clean_name.to_string(),
                jp_label,
                item_count: count_root_items(&canonical),
                is_project_folder: is_project,
                is_git_repo,
                auto_tag_enabled: resolve_auto_tag_enabled(-1, is_project),
                auto_sort_enabled: false,
                organization_mode: org_mode,
                path: resolved_str,
                memo,
            }
        }
    };

    if let Ok(handle) = start_watching(app.clone(), dto.id.clone(), &dto.path) {
        if let Ok(mut guard) = state.watcher.lock() {
            *guard = Some(handle);
        }
    }

    Ok(dto)
}

#[tauri::command]
pub fn create_workspace(
    app: AppHandle,
    state: State<'_, AppState>,
    name: String,
) -> Result<WorkspaceDto, String> {
    let clean_name = sanitize_workspace_name(&name)?;
    let root = require_active_root_dir()?;
    let workspaces_dir = root.join("Workspaces");
    fs::create_dir_all(&workspaces_dir)
        .map_err(|e| format!("failed to prepare Workspaces directory: {e}"))?;

    let target_dir = workspaces_dir.join(&clean_name);
    fs::create_dir_all(&target_dir)
        .map_err(|e| format!("failed to create workspace folder: {e}"))?;

    register_workspace_dir(&app, &state, &target_dir, &clean_name)
}

#[tauri::command]
pub fn add_workspace(
    app: AppHandle,
    state: State<'_, AppState>,
    path: String,
) -> Result<WorkspaceDto, String> {
    let root = require_active_root_dir()?;
    let workspaces_root = canonicalize_dir(&root.join("Workspaces"));
    let p = Path::new(&path);
    if !p.exists() || !p.is_dir() {
        return Err("Selected path does not exist or is not a folder".into());
    }

    let canonical = canonicalize_dir(p);
    let ws_root_lower = workspaces_root.to_string_lossy().to_lowercase();
    let cand_lower = canonical.to_string_lossy().to_lowercase();
    if !cand_lower.starts_with(&ws_root_lower) || cand_lower == ws_root_lower {
        return Err(format!(
            "Workspaces must live inside your Aterves Root ({})",
            workspaces_root.display()
        ));
    }

    let folder_name = canonical
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "Invalid workspace folder name".to_string())?;

    create_workspace(app, state, folder_name)
}

#[tauri::command]
pub async fn watch_workspace(app: AppHandle, workspace_id: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let stored_path: String = {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            conn.query_row(
                "SELECT path FROM workspaces WHERE id = ?1",
                params![&workspace_id],
                |row| row.get(0),
            )
            .map_err(|e| format!("workspace not found: {e}"))?
        };

        let resolved = resolve_stored_path(&stored_path);
        if !resolved.is_dir() {
            return Err("Workspace folder no longer exists on disk".into());
        }

        let resolved_str = resolved.to_string_lossy().to_string();
        let handle = start_watching(app.clone(), workspace_id, &resolved_str)?;
        let mut guard = state.watcher.lock().map_err(|e| e.to_string())?;
        *guard = Some(handle);
        Ok(())
    })
    .await
    .map_err(|e| format!("watch workspace task failed: {e}"))?
}

#[tauri::command]
pub async fn watch_library(app: AppHandle) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let library_path = require_active_root_dir()?.join("Library");
        fs::create_dir_all(&library_path).map_err(|e| format!("failed to prepare Library root: {e}"))?;
        let mut guard = state.library_watcher.lock().map_err(|e| e.to_string())?;
        if guard.is_none() {
            *guard = Some(start_library_watching(app.clone(), &library_path.to_string_lossy())?);
        }
        Ok(())
    }).await.map_err(|e| format!("Library watcher task failed: {e}"))?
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
pub fn set_workspace_auto_sort(
    state: State<'_, AppState>,
    workspace_id: String,
    enabled: bool,
) -> Result<(), String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let val: i64 = if enabled { 1 } else { 0 };
    conn.execute(
        "UPDATE workspaces SET auto_sort_enabled = ?1 WHERE id = ?2",
        params![val, workspace_id],
    )
    .map_err(|e| format!("failed to update workspace auto-sort setting: {e}"))?;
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
