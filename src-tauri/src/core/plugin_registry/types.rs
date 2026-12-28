use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

pub(super) const DEFAULT_REGISTRY_URL: &str =
    "https://cdn.aterves.kurzagin.com/plugins/registry.json";
pub(super) const MAX_REGISTRY_BYTES: usize = 2 * 1024 * 1024; // 2 MiB
pub(super) const MAX_PLUGIN_ARCHIVE_BYTES: u64 = 32 * 1024 * 1024; // 32 MiB

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginChangelogEntry {
    pub version: String,
    #[serde(default)]
    pub date: String,
    #[serde(default)]
    pub added: Vec<String>,
    #[serde(default)]
    pub changed: Vec<String>,
    #[serde(default)]
    pub fixed: Vec<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginRegistryUpdatedRef {
    pub id: String,
    pub from: String,
    pub to: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginRegistryChangesMap {
    #[serde(default)]
    pub added: Vec<String>,
    #[serde(default)]
    pub updated: Vec<PluginRegistryUpdatedRef>,
    #[serde(default)]
    pub removed: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RegistryPluginEntry {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub jp_name: String,
    pub version: String,
    pub api_version: u32,
    #[serde(default)]
    pub min_app_version: String,
    #[serde(default = "default_category")]
    pub category: String,
    #[serde(default)]
    pub icon: Option<String>,
    #[serde(default)]
    pub author: String,
    #[serde(default)]
    pub license: String,
    #[serde(default)]
    pub homepage: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub permissions: Vec<String>,
    #[serde(default)]
    pub starter: bool,
    pub download_url: String,
    pub size: u64,
    pub sha256: String,
    pub signature: String,
    #[serde(default)]
    pub updated_at: String,
    #[serde(default)]
    pub changelog: Vec<PluginChangelogEntry>,
}

fn default_category() -> String {
    "studio".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginRegistryDocument {
    pub schema_version: u32,
    #[serde(default)]
    pub generated_at: String,
    pub registry_signature: String,
    #[serde(default)]
    pub changes: Option<PluginRegistryChangesMap>,
    pub plugins: Vec<RegistryPluginEntry>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CatalogInstallStatus {
    NotInstalled,
    Installed,
    UpdateAvailable,
    Incompatible,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogPluginItemDto {
    pub id: String,
    pub name: String,
    pub jp_name: String,
    pub version: String,
    pub installed_version: Option<String>,
    pub api_version: u32,
    pub min_app_version: String,
    pub category: String,
    pub icon: Option<String>,
    pub author: String,
    pub license: String,
    pub homepage: String,
    pub description: String,
    pub permissions: Vec<String>,
    pub starter: bool,
    pub size: u64,
    pub sha256: String,
    pub status: CatalogInstallStatus,
    pub incompatible_reason: Option<String>,
    pub updated_at: String,
    pub is_new: bool,
    pub changelog: Vec<PluginChangelogEntry>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginCatalogResponseDto {
    pub signing_configured: bool,
    pub registry_url: String,
    pub generated_at: String,
    pub fetched_at: u64,
    pub update_count: usize,
    pub changes: Option<PluginRegistryChangesMap>,
    pub plugins: Vec<CatalogPluginItemDto>,
}

#[derive(Default)]
pub struct PluginRegistryRuntimeState {
    pub last_etag: Option<String>,
    pub cached_doc: Option<PluginRegistryDocument>,
    pub fetched_at: u64,
}

pub(super) fn now_unix_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

pub(super) fn registry_url() -> String {
    if cfg!(debug_assertions) {
        if let Ok(custom) = std::env::var("ATERVES_PLUGIN_REGISTRY_URL") {
            let trimmed = custom.trim();
            if !trimmed.is_empty() {
                return trimmed.to_string();
            }
        }
    }
    DEFAULT_REGISTRY_URL.to_string()
}

pub(super) fn allow_localhost_registry() -> bool {
    cfg!(debug_assertions)
        && std::env::var("ATERVES_PLUGIN_REGISTRY_URL")
            .ok()
            .map(|v| !v.trim().is_empty())
            .unwrap_or(false)
}
