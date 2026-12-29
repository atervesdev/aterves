use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};

use chrono::Utc;
use rusqlite::params;
use tauri::State;
use zip::ZipArchive;

use crate::core::db::AppState;
use crate::core::fs_ops::copy_path_recursive;

use super::manifest::{
    is_valid_plugin_id, plugin_data_dir, plugins_root_dir, read_manifest_from_dir,
    resolve_safe_relative, validate_manifest, InstalledPluginDto, PluginManifest,
};

fn is_archive_path(path: &Path) -> bool {
    if !path.is_file() {
        return false;
    }
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase());
    matches!(ext.as_deref(), Some("zip") | Some("aterves-plugin"))
}

fn detect_zip_prefix(
    archive: &mut ZipArchive<fs::File>,
) -> Result<(Option<String>, PluginManifest), String> {
    let mut manifest_entry_name: Option<String> = None;
    for i in 0..archive.len() {
        let file = archive.by_index(i).map_err(|e| e.to_string())?;
        let norm = file.name().replace('\\', "/");
        if norm == "manifest.json" {
            manifest_entry_name = Some(norm);
            break;
        }
        if manifest_entry_name.is_none()
            && norm.ends_with("/manifest.json")
            && norm.matches('/').count() == 1
        {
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
        return Err(format!(
            "Plugin entry '{}' not found in archive",
            manifest.entry
        ));
    }

    Ok((prefix, manifest))
}

pub(super) fn extract_zip_plugin(archive_path: &Path, dest: &Path) -> Result<(), String> {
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
    let entries =
        fs::read_dir(&root).map_err(|e| format!("Failed to read plugins directory: {e}"))?;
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
        let file =
            fs::File::open(&src).map_err(|e| format!("Failed to open plugin archive: {e}"))?;
        let mut archive =
            ZipArchive::new(file).map_err(|e| format!("Invalid plugin zip archive: {e}"))?;
        let (_prefix, manifest) = detect_zip_prefix(&mut archive)?;
        return Ok(manifest);
    }
    Err("Selected path must be a plugin folder or .aterves-plugin / .zip file".to_string())
}

/// Atomically replace `<plugins_root>/<plugin_id>` from a prepared staging directory,
/// rolling back the previous version if replacement fails. Never touches `plugin_data/`.
fn swap_staged_plugin_dir(
    root: &Path,
    plugin_id: &str,
    staged_dir: &Path,
) -> Result<InstalledPluginDto, String> {
    // Release any running bundled sidecar binaries before swapping on Windows.
    crate::core::plugin_capabilities::stop_all_sidecars_for_plugin(plugin_id);
    let dest = root.join(plugin_id);
    let backup = root.join(format!(".backup-{plugin_id}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&backup);

    let had_existing = dest.exists();
    if had_existing {
        fs::rename(&dest, &backup)
            .map_err(|e| format!("Failed to prepare existing plugin for update: {e}"))?;
    }

    if let Err(e) = fs::rename(staged_dir, &dest) {
        let _ = fs::remove_dir_all(staged_dir);
        if had_existing {
            let _ = fs::rename(&backup, &dest);
        }
        return Err(format!("Failed to activate updated plugin '{plugin_id}': {e}"));
    }

    if had_existing {
        let _ = fs::remove_dir_all(&backup);
    }

    read_manifest_from_dir(&dest)
}

/// Extract, validate, and atomically install a `.aterves-plugin` / `.zip` archive into `.aterves/plugins/<id>`.
pub(crate) fn install_archive_atomic(
    archive_path: &Path,
    expected_id: Option<&str>,
    expected_version: Option<&str>,
) -> Result<InstalledPluginDto, String> {
    let root = plugins_root_dir()?;
    fs::create_dir_all(&root).map_err(|e| format!("Failed to create plugins dir: {e}"))?;

    let file = fs::File::open(archive_path)
        .map_err(|e| format!("Failed to open plugin archive: {e}"))?;
    let mut archive =
        ZipArchive::new(file).map_err(|e| format!("Invalid plugin zip archive: {e}"))?;
    let (_prefix, manifest) = detect_zip_prefix(&mut archive)?;
    drop(archive);

    if let Some(exp_id) = expected_id {
        if manifest.id != exp_id {
            return Err(format!(
                "Archive manifest id '{}' does not match expected plugin '{}'",
                manifest.id, exp_id
            ));
        }
    }
    if let Some(exp_ver) = expected_version {
        if manifest.version != exp_ver {
            return Err(format!(
                "Archive manifest version '{}' does not match expected '{}'",
                manifest.version, exp_ver
            ));
        }
    }

    let nonce = Utc::now().timestamp_nanos_opt().unwrap_or(0);
    let staging = root.join(format!(".staging-{}-{nonce}", manifest.id));
    let _ = fs::remove_dir_all(&staging);

    if let Err(e) = extract_zip_plugin(archive_path, &staging) {
        let _ = fs::remove_dir_all(&staging);
        return Err(e);
    }
    if let Err(e) = read_manifest_from_dir(&staging) {
        let _ = fs::remove_dir_all(&staging);
        return Err(e);
    }

    swap_staged_plugin_dir(&root, &manifest.id, &staging)
}

#[tauri::command]
pub fn install_plugin_package(source_dir: String) -> Result<InstalledPluginDto, String> {
    let src = PathBuf::from(source_dir.trim());
    let root = plugins_root_dir()?;
    fs::create_dir_all(&root).map_err(|e| format!("Failed to create plugins dir: {e}"))?;

    if src.is_dir() {
        let validated = read_manifest_from_dir(&src)?;
        let nonce = Utc::now().timestamp_nanos_opt().unwrap_or(0);
        let staging = root.join(format!(".staging-{}-{nonce}", validated.manifest.id));
        let _ = fs::remove_dir_all(&staging);
        if let Err(e) = copy_path_recursive(&src, &staging) {
            let _ = fs::remove_dir_all(&staging);
            return Err(e);
        }
        return swap_staged_plugin_dir(&root, &validated.manifest.id, &staging);
    }

    if is_archive_path(&src) {
        return install_archive_atomic(&src, None, None);
    }

    Err("Selected path must be a plugin folder or .aterves-plugin / .zip file".to_string())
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
    crate::core::plugin_capabilities::stop_all_sidecars_for_plugin(&plugin_id);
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
        let conn = state
            .db
            .lock()
            .map_err(|_| "Database lock poisoned".to_string())?;
        conn.execute(
            "DELETE FROM plugin_kv WHERE plugin_id = ?1",
            params![plugin_id],
        )
        .map_err(|e| format!("Failed to clean up plugin storage: {e}"))?;
    }
    Ok(())
}
