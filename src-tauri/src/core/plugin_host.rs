use std::fs;
use std::io::Read;
use std::path::{Component, Path, PathBuf};

use chrono::Utc;
use rusqlite::params;
use serde::{Deserialize, Serialize};
use tauri::State;
use zip::ZipArchive;

use super::db::{canonicalize_dir, require_active_root_dir, resolve_stored_path, AppState};
use super::fs_ops::copy_path_recursive;

const MAX_KV_KEY_LEN: usize = 128;
const MAX_KV_VALUE_BYTES: usize = 2 * 1024 * 1024; // 2 MiB
const MAX_FS_WRITE_BYTES: usize = 8 * 1024 * 1024; // 8 MiB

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
) -> Result<(), String> {
    if !is_valid_plugin_id(&plugin_id) {
        return Err("Invalid plugin id".to_string());
    }
    let dest = plugins_root_dir()?.join(&plugin_id);
    if dest.is_dir() {
        fs::remove_dir_all(&dest)
            .map_err(|e| format!("Failed to remove plugin directory: {e}"))?;
    }
    let conn = state.db.lock().map_err(|_| "Database lock poisoned".to_string())?;
    conn.execute(
        "DELETE FROM plugin_kv WHERE plugin_id = ?1",
        params![plugin_id],
    )
    .map_err(|e| format!("Failed to clean up plugin storage: {e}"))?;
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
}
