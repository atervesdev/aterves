use std::fs;
use std::io::Read;
use std::path::{Component, Path, PathBuf};

use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use chrono::Utc;
use rusqlite::config::DbConfig;
use rusqlite::limits::Limit;
use rusqlite::types::Value as SqlValue;
use rusqlite::{params, params_from_iter, Connection};
use serde::{Deserialize, Serialize};
use tauri::State;
use zip::ZipArchive;

use super::db::{canonicalize_dir, require_active_root_dir, resolve_stored_path, AppState};
use super::fs_ops::copy_path_recursive;

const MAX_KV_KEY_LEN: usize = 128;
const MAX_KV_VALUE_BYTES: usize = 2 * 1024 * 1024; // 2 MiB
const MAX_FS_WRITE_BYTES: usize = 8 * 1024 * 1024; // 8 MiB
const MAX_DB_SQL_BYTES: usize = 64 * 1024; // 64 KiB
const MAX_DB_QUERY_ROWS: usize = 10_000;
const MAX_DB_TX_STATEMENTS: usize = 256;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginManifest {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub jp_name: String,
    #[serde(default = "default_version")]
    pub version: String,
    #[serde(default = "default_api_version")]
    pub api_version: u32,
    #[serde(default)]
    pub author: String,
    #[serde(default)]
    pub description: String,
    #[serde(default = "default_entry")]
    pub entry: String,
    #[serde(default = "default_category")]
    pub category: String,
    #[serde(default)]
    pub permissions: Vec<String>,
}

fn default_version() -> String {
    "0.1.0".to_string()
}

fn default_api_version() -> u32 {
    1
}

fn default_entry() -> String {
    "index.js".to_string()
}

fn default_category() -> String {
    "studio".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledPluginDto {
    pub manifest: PluginManifest,
    pub plugin_dir: String,
    pub entry_path: String,
}

fn is_valid_plugin_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 64
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.')
        && !id.contains("..")
}

fn validate_manifest(manifest: &PluginManifest) -> Result<(), String> {
    if !is_valid_plugin_id(&manifest.id) {
        return Err(format!("Invalid plugin id '{}'", manifest.id));
    }
    if manifest.name.trim().is_empty() {
        return Err("Plugin manifest 'name' cannot be empty".to_string());
    }
    if manifest.api_version != 1 {
        return Err(format!(
            "Unsupported plugin apiVersion {} (expected 1)",
            manifest.api_version
        ));
    }
    Ok(())
}

fn resolve_safe_relative(base: &Path, rel: &str) -> Result<PathBuf, String> {
    let rel_path = Path::new(rel.trim());
    if rel_path.is_absolute() {
        return Err("Plugin path must be relative".to_string());
    }
    let mut out = base.to_path_buf();
    for comp in rel_path.components() {
        match comp {
            Component::Normal(part) => out.push(part),
            Component::CurDir => {}
            _ => return Err("Path traversal is not allowed".to_string()),
        }
    }
    Ok(out)
}

fn ensure_within_workspace_read(ws_root: &Path, rel: &str) -> Result<PathBuf, String> {
    let canonical_root = canonicalize_dir(ws_root);
    let candidate = resolve_safe_relative(&canonical_root, rel)?;
    let canonical_target = candidate
        .canonicalize()
        .map_err(|e| format!("Failed to resolve file: {e}"))?;
    if !canonical_target.starts_with(&canonical_root) {
        return Err("Resolved path escapes workspace root".to_string());
    }
    Ok(canonical_target)
}

fn ensure_within_workspace_write(ws_root: &Path, rel: &str) -> Result<PathBuf, String> {
    let canonical_root = canonicalize_dir(ws_root);
    let candidate = resolve_safe_relative(&canonical_root, rel)?;
    if candidate.exists() {
        let canonical_target = candidate
            .canonicalize()
            .map_err(|e| format!("Failed to resolve target file: {e}"))?;
        if !canonical_target.starts_with(&canonical_root) {
            return Err("Resolved path escapes workspace root".to_string());
        }
        return Ok(canonical_target);
    }
    // Verify deepest existing ancestor is within canonical_root (blocks symlink parent escapes)
    let mut ancestor = candidate.parent();
    while let Some(dir) = ancestor {
        if dir.exists() {
            let canonical_dir = canonicalize_dir(dir);
            if !canonical_dir.starts_with(&canonical_root) {
                return Err("Resolved parent directory escapes workspace root".to_string());
            }
            break;
        }
        ancestor = dir.parent();
    }
    Ok(candidate)
}

fn plugins_root_dir() -> Result<PathBuf, String> {
    let root = require_active_root_dir()?;
    Ok(root.join(".atelier").join("plugins"))
}

fn plugin_data_root_dir() -> Result<PathBuf, String> {
    let root = require_active_root_dir()?;
    Ok(root.join(".atelier").join("plugin_data"))
}

fn plugin_data_dir(plugin_id: &str) -> Result<PathBuf, String> {
    if !is_valid_plugin_id(plugin_id) {
        return Err("Invalid plugin id".to_string());
    }
    Ok(plugin_data_root_dir()?.join(plugin_id))
}

fn plugin_private_files_dir(plugin_id: &str) -> Result<PathBuf, String> {
    Ok(plugin_data_dir(plugin_id)?.join("files"))
}

fn plugin_sqlite_path(plugin_id: &str) -> Result<PathBuf, String> {
    Ok(plugin_data_dir(plugin_id)?.join("plugin.db"))
}

fn read_manifest_from_dir(dir: &Path) -> Result<InstalledPluginDto, String> {
    let manifest_path = dir.join("manifest.json");
    let raw = fs::read_to_string(&manifest_path)
        .map_err(|e| format!("Failed to read manifest.json: {e}"))?;
    let manifest: PluginManifest = serde_json::from_str(&raw)
        .map_err(|e| format!("Invalid manifest.json: {e}"))?;
    validate_manifest(&manifest)?;
    let entry_path = resolve_safe_relative(dir, &manifest.entry)?;
    if !entry_path.is_file() {
        return Err(format!(
            "Plugin entry '{}' not found",
            entry_path.display()
        ));
    }
    Ok(InstalledPluginDto {
        manifest,
        plugin_dir: dir.to_string_lossy().to_string(),
        entry_path: entry_path.to_string_lossy().to_string(),
    })
}

fn is_archive_path(path: &Path) -> bool {
    if !path.is_file() {
        return false;
    }
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase());
    matches!(ext.as_deref(), Some("zip") | Some("atelier-plugin"))
}

fn detect_zip_prefix(archive: &mut ZipArchive<fs::File>) -> Result<(Option<String>, PluginManifest), String> {
    let mut manifest_entry_name: Option<String> = None;
    for i in 0..archive.len() {
        let file = archive.by_index(i).map_err(|e| e.to_string())?;
        let norm = file.name().replace('\\', "/");
        if norm == "manifest.json" {
            manifest_entry_name = Some(norm);
            break;
        }
        if manifest_entry_name.is_none() && norm.ends_with("/manifest.json") && norm.matches('/').count() == 1 {
            manifest_entry_name = Some(norm);
        }
    }
    let entry_name = manifest_entry_name
        .ok_or_else(|| "Archive does not contain manifest.json".to_string())?;
    let prefix = entry_name
        .strip_suffix("manifest.json")
        .filter(|p| !p.is_empty())
        .map(|p| p.to_string());

    let mut raw = String::new();
    {
        let mut mf = archive.by_name(&entry_name).map_err(|e| e.to_string())?;
        mf.read_to_string(&mut raw)
            .map_err(|e| format!("Failed to read manifest.json from archive: {e}"))?;
    }
    let manifest: PluginManifest =
        serde_json::from_str(&raw).map_err(|e| format!("Invalid manifest.json: {e}"))?;
    validate_manifest(&manifest)?;

    let expected_entry = match &prefix {
        Some(p) => format!("{p}{}", manifest.entry.trim_start_matches("./")),
        None => manifest.entry.trim_start_matches("./").to_string(),
    };
    let has_entry = archive.by_name(&expected_entry).is_ok();
    if !has_entry {
        return Err(format!("Plugin entry '{}' not found in archive", manifest.entry));
    }

    Ok((prefix, manifest))
}

fn extract_zip_plugin(archive_path: &Path, dest: &Path) -> Result<(), String> {
    let file = fs::File::open(archive_path)
        .map_err(|e| format!("Failed to open plugin archive: {e}"))?;
    let mut archive =
        ZipArchive::new(file).map_err(|e| format!("Invalid plugin zip archive: {e}"))?;
    let (prefix, _manifest) = detect_zip_prefix(&mut archive)?;

    fs::create_dir_all(dest).map_err(|e| format!("Failed to create plugin dir: {e}"))?;

    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).map_err(|e| e.to_string())?;
        let norm = entry.name().replace('\\', "/");
        let rel = match &prefix {
            Some(p) => match norm.strip_prefix(p.as_str()) {
                Some(r) => r,
                None => continue,
            },
            None => norm.as_str(),
        };
        if rel.is_empty() {
            continue;
        }
        let out_path = resolve_safe_relative(dest, rel)?;
        if entry.is_dir() {
            fs::create_dir_all(&out_path)
                .map_err(|e| format!("Failed to create directory: {e}"))?;
        } else {
            if let Some(parent) = out_path.parent() {
                fs::create_dir_all(parent)
                    .map_err(|e| format!("Failed to create parent dir: {e}"))?;
            }
            let mut out_file = fs::File::create(&out_path)
                .map_err(|e| format!("Failed to create extracted file: {e}"))?;
            std::io::copy(&mut entry, &mut out_file)
                .map_err(|e| format!("Failed to extract file: {e}"))?;
        }
    }
    Ok(())
}

fn require_plugin_permission(plugin_id: &str, permission: &str) -> Result<(), String> {
    if !is_valid_plugin_id(plugin_id) {
        return Err("Invalid plugin id".to_string());
    }
    let dir = plugins_root_dir()?.join(plugin_id);
    if !dir.is_dir() {
        return Err(format!("Plugin '{plugin_id}' is not installed"));
    }
    let dto = read_manifest_from_dir(&dir)?;
    if dto.manifest.permissions.iter().any(|p| p == permission) {
        Ok(())
    } else {
        Err(format!(
            "Plugin '{plugin_id}' lacks required permission '{permission}'"
        ))
    }
}

#[tauri::command]
pub fn list_installed_plugins() -> Result<Vec<InstalledPluginDto>, String> {
    let root = match plugins_root_dir() {
        Ok(dir) => dir,
        Err(_) => return Ok(Vec::new()),
    };
    if !root.is_dir() {
        return Ok(Vec::new());
    }
    let mut out = Vec::new();
    let entries = fs::read_dir(&root)
        .map_err(|e| format!("Failed to read plugins directory: {e}"))?;
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        if let Ok(dto) = read_manifest_from_dir(&path) {
            out.push(dto);
        }
    }
    out.sort_by(|a, b| a.manifest.name.cmp(&b.manifest.name));
    Ok(out)
}

#[tauri::command]
pub fn inspect_plugin_package(source_path: String) -> Result<PluginManifest, String> {
    let src = PathBuf::from(source_path.trim());
    if src.is_dir() {
        return Ok(read_manifest_from_dir(&src)?.manifest);
    }
    if is_archive_path(&src) {
        let file = fs::File::open(&src)
            .map_err(|e| format!("Failed to open plugin archive: {e}"))?;
        let mut archive =
            ZipArchive::new(file).map_err(|e| format!("Invalid plugin zip archive: {e}"))?;
        let (_prefix, manifest) = detect_zip_prefix(&mut archive)?;
        return Ok(manifest);
    }
    Err("Selected path must be a plugin folder or .atelier-plugin / .zip file".to_string())
}

#[tauri::command]
pub fn install_plugin_package(source_dir: String) -> Result<InstalledPluginDto, String> {
    let src = PathBuf::from(source_dir.trim());
    let root = plugins_root_dir()?;
    fs::create_dir_all(&root).map_err(|e| format!("Failed to create plugins dir: {e}"))?;

    if src.is_dir() {
        let validated = read_manifest_from_dir(&src)?;
        let dest = root.join(&validated.manifest.id);
        if dest.exists() {
            fs::remove_dir_all(&dest)
                .map_err(|e| format!("Failed to replace existing plugin: {e}"))?;
        }
        copy_path_recursive(&src, &dest)?;
        return read_manifest_from_dir(&dest);
    }

    if is_archive_path(&src) {
        let manifest = inspect_plugin_package(source_dir)?;
        let dest = root.join(&manifest.id);
        if dest.exists() {
            fs::remove_dir_all(&dest)
                .map_err(|e| format!("Failed to replace existing plugin: {e}"))?;
        }
        extract_zip_plugin(&src, &dest)?;
        return read_manifest_from_dir(&dest);
    }

    Err("Selected path must be a plugin folder or .atelier-plugin / .zip file".to_string())
}

#[tauri::command]
pub fn uninstall_plugin_package(
    state: State<'_, AppState>,
    plugin_id: String,
    purge_data: Option<bool>,
) -> Result<(), String> {
    if !is_valid_plugin_id(&plugin_id) {
        return Err("Invalid plugin id".to_string());
    }
    let dest = plugins_root_dir()?.join(&plugin_id);
    if dest.is_dir() {
        fs::remove_dir_all(&dest)
            .map_err(|e| format!("Failed to remove plugin directory: {e}"))?;
    }
    if purge_data.unwrap_or(false) {
        state.module_dbs.close(&plugin_id);
        let data_dir = plugin_data_dir(&plugin_id)?;
        if data_dir.is_dir() {
            fs::remove_dir_all(&data_dir)
                .map_err(|e| format!("Failed to remove plugin data directory: {e}"))?;
        }
        let conn = state.db.lock().map_err(|_| "Database lock poisoned".to_string())?;
        conn.execute(
            "DELETE FROM plugin_kv WHERE plugin_id = ?1",
            params![plugin_id],
        )
        .map_err(|e| format!("Failed to clean up plugin storage: {e}"))?;
    }
    Ok(())
}

#[tauri::command]
pub fn plugin_kv_get(
    state: State<'_, AppState>,
    plugin_id: String,
    key: String,
) -> Result<Option<String>, String> {
    require_plugin_permission(&plugin_id, "storage:kv")?;
    if key.is_empty() || key.len() > MAX_KV_KEY_LEN {
        return Err("Invalid storage key length".to_string());
    }
    let conn = state.db.lock().map_err(|_| "Database lock poisoned".to_string())?;
    let mut stmt = conn
        .prepare("SELECT value_json FROM plugin_kv WHERE plugin_id = ?1 AND key = ?2")
        .map_err(|e| format!("Failed to prepare plugin_kv query: {e}"))?;
    let mut rows = stmt
        .query(params![plugin_id, key])
        .map_err(|e| format!("Failed to query plugin_kv: {e}"))?;
    if let Some(row) = rows.next().map_err(|e| e.to_string())? {
        let val: String = row.get(0).map_err(|e| e.to_string())?;
        Ok(Some(val))
    } else {
        Ok(None)
    }
}

#[tauri::command]
pub fn plugin_kv_set(
    state: State<'_, AppState>,
    plugin_id: String,
    key: String,
    value_json: String,
) -> Result<(), String> {
    require_plugin_permission(&plugin_id, "storage:kv")?;
    if key.is_empty() || key.len() > MAX_KV_KEY_LEN {
        return Err("Invalid storage key length".to_string());
    }
    if value_json.len() > MAX_KV_VALUE_BYTES {
        return Err("Plugin storage value exceeds 2 MiB limit".to_string());
    }
    let now = Utc::now().timestamp_millis();
    let conn = state.db.lock().map_err(|_| "Database lock poisoned".to_string())?;
    conn.execute(
        "INSERT INTO plugin_kv (plugin_id, key, value_json, updated_at)
         VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT(plugin_id, key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at",
        params![plugin_id, key, value_json, now],
    )
    .map_err(|e| format!("Failed to write plugin_kv: {e}"))?;
    Ok(())
}

#[tauri::command]
pub fn plugin_kv_delete(
    state: State<'_, AppState>,
    plugin_id: String,
    key: String,
) -> Result<(), String> {
    require_plugin_permission(&plugin_id, "storage:kv")?;
    if key.is_empty() || key.len() > MAX_KV_KEY_LEN {
        return Err("Invalid storage key length".to_string());
    }
    let conn = state.db.lock().map_err(|_| "Database lock poisoned".to_string())?;
    conn.execute(
        "DELETE FROM plugin_kv WHERE plugin_id = ?1 AND key = ?2",
        params![plugin_id, key],
    )
    .map_err(|e| format!("Failed to delete plugin_kv: {e}"))?;
    Ok(())
}

#[tauri::command]
pub fn plugin_fs_read_text(
    state: State<'_, AppState>,
    plugin_id: String,
    workspace_id: String,
    rel_path: String,
) -> Result<String, String> {
    require_plugin_permission(&plugin_id, "fs:workspace-read")?;
    let ws_root = {
        let conn = state.db.lock().map_err(|_| "Database lock poisoned".to_string())?;
        let stored: String = conn
            .query_row(
                "SELECT path FROM workspaces WHERE id = ?1",
                params![workspace_id],
                |row| row.get(0),
            )
            .map_err(|_| "Workspace not found".to_string())?;
        resolve_stored_path(&stored)
    };
    let target = ensure_within_workspace_read(&ws_root, &rel_path)?;
    fs::read_to_string(&target).map_err(|e| format!("Failed to read file: {e}"))
}

#[tauri::command]
pub fn plugin_fs_write_text(
    state: State<'_, AppState>,
    plugin_id: String,
    workspace_id: String,
    rel_path: String,
    content: String,
) -> Result<(), String> {
    require_plugin_permission(&plugin_id, "fs:workspace-write")?;
    if content.len() > MAX_FS_WRITE_BYTES {
        return Err("File write exceeds 8 MiB limit".to_string());
    }
    let ws_root = {
        let conn = state.db.lock().map_err(|_| "Database lock poisoned".to_string())?;
        let stored: String = conn
            .query_row(
                "SELECT path FROM workspaces WHERE id = ?1",
                params![workspace_id],
                |row| row.get(0),
            )
            .map_err(|_| "Workspace not found".to_string())?;
        resolve_stored_path(&stored)
    };
    let target = ensure_within_workspace_write(&ws_root, &rel_path)?;
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed to create parent dir: {e}"))?;
    }
    fs::write(&target, content).map_err(|e| format!("Failed to write file: {e}"))
}

#[tauri::command]
pub fn plugin_fs_read_bytes(
    state: State<'_, AppState>,
    plugin_id: String,
    workspace_id: String,
    rel_path: String,
) -> Result<String, String> {
    require_plugin_permission(&plugin_id, "fs:workspace-read")?;
    let ws_root = {
        let conn = state.db.lock().map_err(|_| "Database lock poisoned".to_string())?;
        let stored: String = conn
            .query_row(
                "SELECT path FROM workspaces WHERE id = ?1",
                params![workspace_id],
                |row| row.get(0),
            )
            .map_err(|_| "Workspace not found".to_string())?;
        resolve_stored_path(&stored)
    };
    let target = ensure_within_workspace_read(&ws_root, &rel_path)?;
    let meta = fs::metadata(&target).map_err(|e| format!("Failed to stat file: {e}"))?;
    if meta.len() > MAX_FS_WRITE_BYTES as u64 {
        return Err("File read exceeds 8 MiB limit".to_string());
    }
    let bytes = fs::read(&target).map_err(|e| format!("Failed to read file: {e}"))?;
    Ok(BASE64.encode(bytes))
}

#[tauri::command]
pub fn plugin_fs_write_bytes(
    state: State<'_, AppState>,
    plugin_id: String,
    workspace_id: String,
    rel_path: String,
    base64_data: String,
) -> Result<(), String> {
    require_plugin_permission(&plugin_id, "fs:workspace-write")?;
    let bytes = decode_plugin_base64_bytes(&base64_data)?;
    let ws_root = {
        let conn = state.db.lock().map_err(|_| "Database lock poisoned".to_string())?;
        let stored: String = conn
            .query_row(
                "SELECT path FROM workspaces WHERE id = ?1",
                params![workspace_id],
                |row| row.get(0),
            )
            .map_err(|_| "Workspace not found".to_string())?;
        resolve_stored_path(&stored)
    };
    let target = ensure_within_workspace_write(&ws_root, &rel_path)?;
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed to create parent dir: {e}"))?;
    }
    fs::write(&target, bytes).map_err(|e| format!("Failed to write file: {e}"))
}

fn decode_plugin_base64_bytes(base64_data: &str) -> Result<Vec<u8>, String> {
    // Reject absurdly large encoded strings before decoding
    if base64_data.len() > MAX_FS_WRITE_BYTES * 2 {
        return Err("Binary write exceeds 8 MiB limit".to_string());
    }
    let bytes = BASE64
        .decode(base64_data.trim())
        .map_err(|e| format!("Invalid base64 payload: {e}"))?;
    if bytes.len() > MAX_FS_WRITE_BYTES {
        return Err("Binary write exceeds 8 MiB limit".to_string());
    }
    Ok(bytes)
}

#[tauri::command]
pub fn plugin_data_read_bytes(plugin_id: String, rel_path: String) -> Result<String, String> {
    require_plugin_permission(&plugin_id, "storage:files")?;
    let files_root = plugin_private_files_dir(&plugin_id)?;
    if !files_root.is_dir() {
        return Err("File not found".to_string());
    }
    let target = ensure_within_workspace_read(&files_root, &rel_path)
        .map_err(|e| e.replace("workspace root", "plugin data root"))?;
    let meta = fs::metadata(&target).map_err(|e| format!("Failed to stat plugin file: {e}"))?;
    if meta.len() > MAX_FS_WRITE_BYTES as u64 {
        return Err("Plugin file read exceeds 8 MiB limit".to_string());
    }
    let bytes = fs::read(&target).map_err(|e| format!("Failed to read plugin file: {e}"))?;
    Ok(BASE64.encode(bytes))
}

#[tauri::command]
pub fn plugin_data_write_bytes(
    plugin_id: String,
    rel_path: String,
    base64_data: String,
) -> Result<(), String> {
    require_plugin_permission(&plugin_id, "storage:files")?;
    let bytes = decode_plugin_base64_bytes(&base64_data)?;
    let files_root = plugin_private_files_dir(&plugin_id)?;
    fs::create_dir_all(&files_root)
        .map_err(|e| format!("Failed to create plugin files dir: {e}"))?;
    let target = ensure_within_workspace_write(&files_root, &rel_path)
        .map_err(|e| e.replace("workspace root", "plugin data root"))?;
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed to create parent dir: {e}"))?;
    }
    fs::write(&target, bytes).map_err(|e| format!("Failed to write plugin file: {e}"))
}

// ============================================================================
// Plugin-Private File Storage (storage:files -> .atelier/plugin_data/<id>/files/)
// ============================================================================

#[tauri::command]
pub fn plugin_data_read_text(plugin_id: String, rel_path: String) -> Result<String, String> {
    require_plugin_permission(&plugin_id, "storage:files")?;
    let files_root = plugin_private_files_dir(&plugin_id)?;
    if !files_root.is_dir() {
        return Err("File not found".to_string());
    }
    let target = ensure_within_workspace_read(&files_root, &rel_path)
        .map_err(|e| e.replace("workspace root", "plugin data root"))?;
    fs::read_to_string(&target).map_err(|e| format!("Failed to read plugin file: {e}"))
}

#[tauri::command]
pub fn plugin_data_write_text(
    plugin_id: String,
    rel_path: String,
    content: String,
) -> Result<(), String> {
    require_plugin_permission(&plugin_id, "storage:files")?;
    if content.len() > MAX_FS_WRITE_BYTES {
        return Err("Plugin file write exceeds 8 MiB limit".to_string());
    }
    let files_root = plugin_private_files_dir(&plugin_id)?;
    fs::create_dir_all(&files_root)
        .map_err(|e| format!("Failed to create plugin files dir: {e}"))?;
    let target = ensure_within_workspace_write(&files_root, &rel_path)
        .map_err(|e| e.replace("workspace root", "plugin data root"))?;
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed to create parent dir: {e}"))?;
    }
    fs::write(&target, content).map_err(|e| format!("Failed to write plugin file: {e}"))
}

#[tauri::command]
pub fn plugin_data_delete(plugin_id: String, rel_path: String) -> Result<(), String> {
    require_plugin_permission(&plugin_id, "storage:files")?;
    let files_root = plugin_private_files_dir(&plugin_id)?;
    if !files_root.is_dir() {
        return Ok(());
    }
    let target = match ensure_within_workspace_read(&files_root, &rel_path) {
        Ok(p) => p,
        Err(e) if e.starts_with("Failed to resolve file:") => return Ok(()),
        Err(e) => return Err(e.replace("workspace root", "plugin data root")),
    };
    if target.is_file() {
        fs::remove_file(&target).map_err(|e| format!("Failed to delete plugin file: {e}"))?;
    }
    Ok(())
}

#[tauri::command]
pub fn plugin_data_list(
    plugin_id: String,
    rel_dir: Option<String>,
) -> Result<Vec<String>, String> {
    require_plugin_permission(&plugin_id, "storage:files")?;
    let files_root = plugin_private_files_dir(&plugin_id)?;
    if !files_root.is_dir() {
        return Ok(Vec::new());
    }
    let canonical_root = canonicalize_dir(&files_root);
    let search_dir = match rel_dir.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        Some(sub) => {
            let candidate = ensure_within_workspace_read(&canonical_root, sub)
                .map_err(|e| e.replace("workspace root", "plugin data root"))?;
            if !candidate.is_dir() {
                return Ok(Vec::new());
            }
            candidate
        }
        None => canonical_root.clone(),
    };

    let mut out = Vec::new();
    let entries =
        fs::read_dir(&search_dir).map_err(|e| format!("Failed to list plugin files: {e}"))?;
    for entry in entries.flatten() {
        let p = entry.path();
        let canonical = canonicalize_dir(&p);
        if let Ok(rel) = canonical.strip_prefix(&canonical_root) {
            let norm = rel.to_string_lossy().replace('\\', "/");
            if !norm.is_empty() {
                out.push(norm);
            }
        }
    }
    out.sort();
    Ok(out)
}

// ============================================================================
// Per-Plugin Isolated SQLite (storage:sqlite -> .atelier/plugin_data/<id>/plugin.db)
// ============================================================================

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginDbStatement {
    pub sql: String,
    #[serde(default)]
    pub params: Vec<serde_json::Value>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginDbExecResult {
    pub rows_affected: usize,
    pub last_insert_rowid: i64,
}

/// Strips SQL comments and single/double-quoted literals to inspect top-level SQL keywords safely.
fn strip_sql_comments_and_literals(sql: &str) -> String {
    let bytes = sql.as_bytes();
    let len = bytes.len();
    let mut i = 0;
    let mut out = String::with_capacity(len);
    while i < len {
        // Line comment --
        if bytes[i] == b'-' && i + 1 < len && bytes[i + 1] == b'-' {
            out.push(' ');
            i += 2;
            while i < len && bytes[i] != b'\n' {
                i += 1;
            }
            continue;
        }
        // Block comment /* ... */
        if bytes[i] == b'/' && i + 1 < len && bytes[i + 1] == b'*' {
            out.push(' ');
            i += 2;
            while i + 1 < len && !(bytes[i] == b'*' && bytes[i + 1] == b'/') {
                i += 1;
            }
            i = (i + 2).min(len);
            continue;
        }
        // Single-quoted string literal
        if bytes[i] == b'\'' {
            out.push(' ');
            i += 1;
            while i < len {
                if bytes[i] == b'\'' {
                    i += 1;
                    if i < len && bytes[i] == b'\'' {
                        i += 1;
                        continue;
                    }
                    break;
                }
                i += 1;
            }
            continue;
        }
        out.push(bytes[i] as char);
        i += 1;
    }
    out
}

fn validate_plugin_sql(sql: &str) -> Result<&str, String> {
    let trimmed = sql.trim();
    if trimmed.is_empty() {
        return Err("SQL statement cannot be empty".to_string());
    }
    if trimmed.len() > MAX_DB_SQL_BYTES {
        return Err("SQL statement exceeds 64 KiB limit".to_string());
    }

    let cleaned = strip_sql_comments_and_literals(trimmed);
    let tokens: Vec<String> = cleaned
        .split(|c: char| !c.is_ascii_alphanumeric() && c != '_')
        .filter(|t| !t.is_empty())
        .map(|t| t.to_ascii_uppercase())
        .collect();

    if tokens.is_empty() {
        return Err("SQL statement contains no executable tokens".to_string());
    }

    for tok in &tokens {
        match tok.as_str() {
            "ATTACH" | "DETACH" | "PRAGMA" | "LOAD_EXTENSION" => {
                return Err(format!("SQL keyword '{tok}' is not permitted in plugin databases"));
            }
            _ => {}
        }
    }
    if tokens.first().map(String::as_str) == Some("VACUUM")
        && tokens.iter().any(|t| t == "INTO")
    {
        return Err("VACUUM INTO is not permitted in plugin databases".to_string());
    }

    Ok(trimmed)
}

fn open_plugin_sqlite(db_path: &Path) -> Result<Connection, String> {
    if let Some(parent) = db_path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create plugin data directory: {e}"))?;
    }
    let conn = Connection::open(db_path)
        .map_err(|e| format!("Failed to open plugin SQLite database: {e}"))?;
    conn.execute_batch(
        "PRAGMA journal_mode = WAL;
         PRAGMA synchronous = NORMAL;
         PRAGMA busy_timeout = 5000;
         PRAGMA temp_store = MEMORY;
         PRAGMA foreign_keys = ON;",
    )
    .map_err(|e| format!("Failed to initialize plugin SQLite pragmas: {e}"))?;
    conn.set_db_config(DbConfig::SQLITE_DBCONFIG_DEFENSIVE, true)
        .map_err(|e| format!("Failed to enable defensive SQLite mode: {e}"))?;
    conn.set_limit(Limit::SQLITE_LIMIT_ATTACHED, 0);
    Ok(conn)
}

fn json_to_sql_value(v: &serde_json::Value) -> Result<SqlValue, String> {
    match v {
        serde_json::Value::Null => Ok(SqlValue::Null),
        serde_json::Value::Bool(b) => Ok(SqlValue::Integer(if *b { 1 } else { 0 })),
        serde_json::Value::Number(n) => {
            if let Some(i) = n.as_i64() {
                Ok(SqlValue::Integer(i))
            } else if let Some(u) = n.as_u64() {
                i64::try_from(u)
                    .map(SqlValue::Integer)
                    .or_else(|_| Ok(SqlValue::Real(u as f64)))
            } else if let Some(f) = n.as_f64() {
                Ok(SqlValue::Real(f))
            } else {
                Err("Unsupported numeric parameter value".to_string())
            }
        }
        serde_json::Value::String(s) => Ok(SqlValue::Text(s.clone())),
        serde_json::Value::Array(_) | serde_json::Value::Object(_) => {
            Ok(SqlValue::Text(v.to_string()))
        }
    }
}

fn convert_json_params(params: &[serde_json::Value]) -> Result<Vec<SqlValue>, String> {
    params.iter().map(json_to_sql_value).collect()
}

fn execute_plugin_db_statement(
    conn: &Connection,
    sql: &str,
    params: &[serde_json::Value],
) -> Result<PluginDbExecResult, String> {
    let valid_sql = validate_plugin_sql(sql)?;
    let bound = convert_json_params(params)?;
    let mut stmt = conn
        .prepare(valid_sql)
        .map_err(|e| format!("Plugin SQL prepare error: {e}"))?;
    let rows_affected = stmt
        .execute(params_from_iter(bound.iter()))
        .map_err(|e| format!("Plugin SQL execute error: {e}"))?;
    Ok(PluginDbExecResult {
        rows_affected,
        last_insert_rowid: conn.last_insert_rowid(),
    })
}

fn query_plugin_db_rows(
    conn: &Connection,
    sql: &str,
    params: &[serde_json::Value],
) -> Result<Vec<serde_json::Map<String, serde_json::Value>>, String> {
    let valid_sql = validate_plugin_sql(sql)?;
    let bound = convert_json_params(params)?;
    let mut stmt = conn
        .prepare(valid_sql)
        .map_err(|e| format!("Plugin SQL prepare error: {e}"))?;
    let col_names: Vec<String> = stmt.column_names().iter().map(|s| s.to_string()).collect();

    let mut rows = stmt
        .query(params_from_iter(bound.iter()))
        .map_err(|e| format!("Plugin SQL query error: {e}"))?;

    let mut out = Vec::new();
    while let Some(row) = rows
        .next()
        .map_err(|e| format!("Plugin SQL row read error: {e}"))?
    {
        if out.len() >= MAX_DB_QUERY_ROWS {
            return Err(format!(
                "Plugin SQL query exceeded maximum row limit ({MAX_DB_QUERY_ROWS})"
            ));
        }
        let mut map = serde_json::Map::with_capacity(col_names.len());
        for (idx, name) in col_names.iter().enumerate() {
            let val = match row.get_ref(idx).map_err(|e| e.to_string())? {
                rusqlite::types::ValueRef::Null => serde_json::Value::Null,
                rusqlite::types::ValueRef::Integer(i) => serde_json::json!(i),
                rusqlite::types::ValueRef::Real(f) => serde_json::json!(f),
                rusqlite::types::ValueRef::Text(t) => {
                    serde_json::Value::String(String::from_utf8_lossy(t).into_owned())
                }
                rusqlite::types::ValueRef::Blob(b) => serde_json::Value::Array(
                    b.iter().map(|byte| serde_json::json!(*byte)).collect(),
                ),
            };
            map.insert(name.clone(), val);
        }
        out.push(map);
    }
    Ok(out)
}

fn run_plugin_db_transaction(
    conn: &Connection,
    statements: &[PluginDbStatement],
) -> Result<Vec<PluginDbExecResult>, String> {
    if statements.len() > MAX_DB_TX_STATEMENTS {
        return Err(format!(
            "Plugin SQL transaction exceeds limit ({MAX_DB_TX_STATEMENTS} statements)"
        ));
    }
    conn.execute_batch("BEGIN IMMEDIATE;")
        .map_err(|e| format!("Failed to begin plugin SQL transaction: {e}"))?;

    let mut results = Vec::with_capacity(statements.len());
    for st in statements {
        match execute_plugin_db_statement(conn, &st.sql, &st.params) {
            Ok(res) => results.push(res),
            Err(e) => {
                let _ = conn.execute_batch("ROLLBACK;");
                return Err(e);
            }
        }
    }

    conn.execute_batch("COMMIT;")
        .map_err(|e| format!("Failed to commit plugin SQL transaction: {e}"))?;
    Ok(results)
}

#[tauri::command]
pub fn plugin_db_execute(
    plugin_id: String,
    sql: String,
    params: Option<Vec<serde_json::Value>>,
) -> Result<PluginDbExecResult, String> {
    require_plugin_permission(&plugin_id, "storage:sqlite")?;
    let db_path = plugin_sqlite_path(&plugin_id)?;
    let conn = open_plugin_sqlite(&db_path)?;
    execute_plugin_db_statement(&conn, &sql, params.as_deref().unwrap_or(&[]))
}

#[tauri::command]
pub fn plugin_db_query(
    plugin_id: String,
    sql: String,
    params: Option<Vec<serde_json::Value>>,
) -> Result<Vec<serde_json::Map<String, serde_json::Value>>, String> {
    require_plugin_permission(&plugin_id, "storage:sqlite")?;
    let db_path = plugin_sqlite_path(&plugin_id)?;
    let conn = open_plugin_sqlite(&db_path)?;
    query_plugin_db_rows(&conn, &sql, params.as_deref().unwrap_or(&[]))
}

#[tauri::command]
pub fn plugin_db_transaction(
    plugin_id: String,
    statements: Vec<PluginDbStatement>,
) -> Result<Vec<PluginDbExecResult>, String> {
    require_plugin_permission(&plugin_id, "storage:sqlite")?;
    let db_path = plugin_sqlite_path(&plugin_id)?;
    let conn = open_plugin_sqlite(&db_path)?;
    run_plugin_db_transaction(&conn, &statements)
}

#[cfg(test)]
mod plugin_host_binary_tests {
    use super::*;

    #[test]
    fn test_decode_plugin_base64_bytes_roundtrip_and_limit() {
        let sample = vec![0u8, 1, 2, 127, 128, 254, 255];
        let encoded = BASE64.encode(&sample);
        let decoded = decode_plugin_base64_bytes(&encoded).unwrap();
        assert_eq!(decoded, sample);

        assert!(decode_plugin_base64_bytes("!!!not-base64!!!").is_err());

        let too_large = BASE64.encode(vec![42u8; MAX_FS_WRITE_BYTES + 1]);
        assert!(decode_plugin_base64_bytes(&too_large).is_err());
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    #[test]
    fn validates_plugin_ids() {
        assert!(is_valid_plugin_id("com.example.pomodoro"));
        assert!(is_valid_plugin_id("my_plugin-1"));
        assert!(!is_valid_plugin_id(""));
        assert!(!is_valid_plugin_id("../escape"));
        assert!(!is_valid_plugin_id("bad/slash"));
        assert!(!is_valid_plugin_id("bad space"));
    }

    #[test]
    fn blocks_path_traversal() {
        let base = PathBuf::from("C:/workspace");
        assert!(resolve_safe_relative(&base, "notes/todo.md").is_ok());
        assert!(resolve_safe_relative(&base, "../secret.txt").is_err());
        assert!(resolve_safe_relative(&base, "a/../../secret.txt").is_err());
        assert!(resolve_safe_relative(&base, "C:/Windows/System32").is_err());
    }

    #[test]
    fn extracts_zip_plugin_package() {
        let tmp = std::env::temp_dir().join(format!("atelier_plugin_test_{}", Utc::now().timestamp_nanos_opt().unwrap_or(0)));
        fs::create_dir_all(&tmp).unwrap();
        let zip_path = tmp.join("demo.atelier-plugin");
        {
            let file = fs::File::create(&zip_path).unwrap();
            let mut zip = zip::ZipWriter::new(file);
            let opts = zip::write::SimpleFileOptions::default();
            zip.start_file("manifest.json", opts).unwrap();
            zip.write_all(br#"{"id":"demo.zip","name":"Demo Zip","apiVersion":1,"entry":"index.js"}"#).unwrap();
            zip.start_file("index.js", opts).unwrap();
            zip.write_all(b"export default { id: 'demo.zip' };").unwrap();
            zip.finish().unwrap();
        }

        let manifest = inspect_plugin_package(zip_path.to_string_lossy().to_string()).unwrap();
        assert_eq!(manifest.id, "demo.zip");

        let dest = tmp.join("extracted");
        extract_zip_plugin(&zip_path, &dest).unwrap();
        let dto = read_manifest_from_dir(&dest).unwrap();
        assert_eq!(dto.manifest.name, "Demo Zip");

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn validates_plugin_sql_guardrails() {
        assert!(validate_plugin_sql("CREATE TABLE IF NOT EXISTS items (id INTEGER PRIMARY KEY, name TEXT)").is_ok());
        assert!(validate_plugin_sql("INSERT INTO items (name) VALUES ('ATTACH PRAGMA DETACH')").is_ok());
        assert!(validate_plugin_sql("SELECT * FROM items WHERE id = ?1").is_ok());

        assert!(validate_plugin_sql("").is_err());
        assert!(validate_plugin_sql("ATTACH DATABASE 'other.db' AS other").is_err());
        assert!(validate_plugin_sql("/* sneaky */ attach database 'x' as y").is_err());
        assert!(validate_plugin_sql("DETACH DATABASE other").is_err());
        assert!(validate_plugin_sql("PRAGMA foreign_keys = OFF").is_err());
        assert!(validate_plugin_sql("SELECT load_extension('evil.dll')").is_err());
        assert!(validate_plugin_sql("VACUUM INTO 'escape.db'").is_err());
    }

    #[test]
    fn plugin_sqlite_exec_query_and_transaction_rollback() {
        let tmp = std::env::temp_dir().join(format!(
            "atelier_plugin_db_test_{}",
            Utc::now().timestamp_nanos_opt().unwrap_or(0)
        ));
        let db_path = tmp.join("plugin.db");
        let conn = open_plugin_sqlite(&db_path).unwrap();

        execute_plugin_db_statement(
            &conn,
            "CREATE TABLE notes (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, score REAL)",
            &[],
        )
        .unwrap();

        let res = execute_plugin_db_statement(
            &conn,
            "INSERT INTO notes (title, score) VALUES (?1, ?2)",
            &[serde_json::json!("First"), serde_json::json!(9.5)],
        )
        .unwrap();
        assert_eq!(res.rows_affected, 1);
        assert_eq!(res.last_insert_rowid, 1);

        // Transaction that succeeds
        run_plugin_db_transaction(
            &conn,
            &[
                PluginDbStatement {
                    sql: "INSERT INTO notes (title, score) VALUES (?1, ?2)".into(),
                    params: vec![serde_json::json!("Second"), serde_json::json!(8.0)],
                },
                PluginDbStatement {
                    sql: "INSERT INTO notes (title, score) VALUES (?1, ?2)".into(),
                    params: vec![serde_json::json!("Third"), serde_json::json!(7.25)],
                },
            ],
        )
        .unwrap();

        // Transaction that fails mid-way must roll back completely
        let tx_err = run_plugin_db_transaction(
            &conn,
            &[
                PluginDbStatement {
                    sql: "INSERT INTO notes (title, score) VALUES (?1, ?2)".into(),
                    params: vec![serde_json::json!("ShouldRollback"), serde_json::json!(1.0)],
                },
                PluginDbStatement {
                    sql: "INSERT INTO notes (title, score) VALUES (?1, ?2)".into(),
                    params: vec![serde_json::Value::Null, serde_json::json!(2.0)], // NOT NULL violation
                },
            ],
        );
        assert!(tx_err.is_err());

        // Multi-statement injection in prepare() must be rejected by rusqlite
        assert!(execute_plugin_db_statement(
            &conn,
            "SELECT 1; DROP TABLE notes;",
            &[],
        )
        .is_err());

        let rows = query_plugin_db_rows(&conn, "SELECT title, score FROM notes ORDER BY id ASC", &[]).unwrap();
        assert_eq!(rows.len(), 3);
        assert_eq!(rows[0].get("title").unwrap(), "First");
        assert_eq!(rows[2].get("title").unwrap(), "Third");

        drop(conn);
        let _ = fs::remove_dir_all(&tmp);
    }
}
