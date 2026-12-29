use std::cmp::Ordering;
use std::collections::HashMap;
use std::fs;
use std::path::{Component, Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::core::db::{canonicalize_dir, normalize_win_path, require_active_root_dir};
use crate::core::updater::{compare_semver, current_app_version};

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
    pub min_app_version: Option<String>,
    #[serde(default)]
    pub author: String,
    #[serde(default)]
    pub license: String,
    #[serde(default)]
    pub homepage: String,
    #[serde(default)]
    pub description: String,
    #[serde(default = "default_entry")]
    pub entry: String,
    #[serde(default)]
    pub styles: Option<String>,
    #[serde(default)]
    pub icon: Option<String>,
    #[serde(default = "default_category")]
    pub category: String,
    #[serde(default)]
    pub permissions: Vec<String>,
    #[serde(default)]
    pub managed_dir_name: Option<String>,
    #[serde(default)]
    pub sidecars: HashMap<String, String>,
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
    #[serde(default)]
    pub styles_path: Option<String>,
}

pub(crate) const SUPPORTED_PLUGIN_API_VERSION: u32 = 1;

pub(crate) fn is_valid_plugin_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 64
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.')
        && !id.contains("..")
        && !id.starts_with('.')
        && !id.ends_with('.')
}

pub(crate) fn validate_manifest(manifest: &PluginManifest) -> Result<(), String> {
    if !is_valid_plugin_id(&manifest.id) {
        return Err(format!("Invalid plugin id '{}'", manifest.id));
    }
    if manifest.name.trim().is_empty() {
        return Err("Plugin manifest 'name' cannot be empty".to_string());
    }
    if manifest.api_version != SUPPORTED_PLUGIN_API_VERSION {
        return Err(format!(
            "Unsupported plugin apiVersion {} (expected: {SUPPORTED_PLUGIN_API_VERSION})",
            manifest.api_version
        ));
    }
    if let Some(min_ver) = manifest
        .min_app_version
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        let current = current_app_version();
        if compare_semver(&current, min_ver) == Ordering::Less {
            return Err(format!(
                "Plugin '{}' requires Aterves v{min_ver} or newer (current: v{current})",
                manifest.id
            ));
        }
    }
    if let Some(dir_name) = manifest
        .managed_dir_name
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        if !is_valid_managed_dir_name(dir_name) {
            return Err(format!(
                "Invalid managedDirName '{dir_name}' in plugin '{}'",
                manifest.id
            ));
        }
    }
    for (name, rel_bin) in &manifest.sidecars {
        if !is_valid_sidecar_name(name) {
            return Err(format!(
                "Invalid sidecar name '{name}' in plugin '{}'",
                manifest.id
            ));
        }
        let norm = rel_bin.trim().replace('\\', "/");
        if !norm.starts_with("bin/") || norm.contains("..") {
            return Err(format!(
                "Sidecar '{name}' in plugin '{}' must point to a relative path under bin/",
                manifest.id
            ));
        }
    }
    Ok(())
}

pub(crate) fn is_valid_managed_dir_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 48
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
        && !name.starts_with('.')
}

pub(crate) fn is_valid_sidecar_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 48
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

pub(crate) fn resolve_safe_relative(base: &Path, rel: &str) -> Result<PathBuf, String> {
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

pub(crate) fn ensure_within_workspace_read(ws_root: &Path, rel: &str) -> Result<PathBuf, String> {
    let canonical_root = canonicalize_dir(ws_root);
    let candidate = resolve_safe_relative(&canonical_root, rel)?;
    let canonical_target = PathBuf::from(normalize_win_path(
        &candidate
            .canonicalize()
            .map_err(|e| format!("Failed to resolve file: {e}"))?,
    ));
    if !canonical_target.starts_with(&canonical_root) {
        return Err("Resolved path escapes workspace root".to_string());
    }
    Ok(canonical_target)
}

pub(super) fn ensure_within_workspace_write(ws_root: &Path, rel: &str) -> Result<PathBuf, String> {
    let canonical_root = canonicalize_dir(ws_root);
    let candidate = resolve_safe_relative(&canonical_root, rel)?;
    if candidate.exists() {
        let canonical_target = PathBuf::from(normalize_win_path(
            &candidate
                .canonicalize()
                .map_err(|e| format!("Failed to resolve target file: {e}"))?,
        ));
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

pub(crate) fn plugins_root_dir() -> Result<PathBuf, String> {
    let root = require_active_root_dir()?;
    Ok(root.join(".aterves").join("plugins"))
}

fn plugin_data_root_dir() -> Result<PathBuf, String> {
    let root = require_active_root_dir()?;
    Ok(root.join(".aterves").join("plugin_data"))
}

pub(super) fn plugin_data_dir(plugin_id: &str) -> Result<PathBuf, String> {
    if !is_valid_plugin_id(plugin_id) {
        return Err("Invalid plugin id".to_string());
    }
    Ok(plugin_data_root_dir()?.join(plugin_id))
}

pub(super) fn plugin_private_files_dir(plugin_id: &str) -> Result<PathBuf, String> {
    Ok(plugin_data_dir(plugin_id)?.join("files"))
}

pub(crate) fn plugin_managed_dir(plugin_id: &str) -> Result<PathBuf, String> {
    if !is_valid_plugin_id(plugin_id) {
        return Err("Invalid plugin id".to_string());
    }
    let root = require_active_root_dir()?;
    let plugin_dir = plugins_root_dir()?.join(plugin_id);
    let slug = if plugin_dir.is_dir() {
        read_manifest_from_dir(&plugin_dir)
            .ok()
            .and_then(|dto| dto.manifest.managed_dir_name)
            .map(|s| s.trim().to_string())
            .filter(|s| is_valid_managed_dir_name(s))
            .unwrap_or_else(|| plugin_id.to_string())
    } else {
        plugin_id.to_string()
    };
    Ok(root.join("Plugins").join(slug))
}

pub(crate) fn read_manifest_from_dir(dir: &Path) -> Result<InstalledPluginDto, String> {
    let manifest_path = dir.join("manifest.json");
    let raw = fs::read_to_string(&manifest_path)
        .map_err(|e| format!("Failed to read manifest.json: {e}"))?;
    let manifest: PluginManifest =
        serde_json::from_str(&raw).map_err(|e| format!("Invalid manifest.json: {e}"))?;
    validate_manifest(&manifest)?;
    let entry_path = resolve_safe_relative(dir, &manifest.entry)?;
    if !entry_path.is_file() {
        return Err(format!("Plugin entry '{}' not found", entry_path.display()));
    }
    let styles_path = match manifest
        .styles
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        Some(rel_styles) => {
            let resolved = resolve_safe_relative(dir, rel_styles)?;
            if !resolved.is_file() {
                return Err(format!(
                    "Plugin stylesheet '{}' not found",
                    resolved.display()
                ));
            }
            Some(resolved.to_string_lossy().to_string())
        }
        None => None,
    };
    Ok(InstalledPluginDto {
        manifest,
        plugin_dir: dir.to_string_lossy().to_string(),
        entry_path: entry_path.to_string_lossy().to_string(),
        styles_path,
    })
}

pub(crate) fn require_plugin_permission(plugin_id: &str, permission: &str) -> Result<(), String> {
    require_any_plugin_permission(plugin_id, &[permission])
}

pub(crate) fn require_any_plugin_permission(
    plugin_id: &str,
    permissions: &[&str],
) -> Result<(), String> {
    if !is_valid_plugin_id(plugin_id) {
        return Err("Invalid plugin id".to_string());
    }
    let dir = plugins_root_dir()?.join(plugin_id);
    if !dir.is_dir() {
        return Err(format!("Plugin '{plugin_id}' is not installed"));
    }
    let dto = read_manifest_from_dir(&dir)?;
    if permissions
        .iter()
        .any(|perm| dto.manifest.permissions.iter().any(|p| p == perm))
    {
        Ok(())
    } else {
        Err(format!(
            "Plugin '{plugin_id}' lacks required permission ({})",
            permissions.join(" or ")
        ))
    }
}
