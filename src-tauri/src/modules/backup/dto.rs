use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginKvBackupEntry {
    pub key: String,
    pub value_json: String,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginTableBackupEntry {
    pub create_sql: String,
    pub rows: Vec<serde_json::Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginDataBackupEntry {
    pub plugin_id: String,
    #[serde(default)]
    pub kv: Vec<PluginKvBackupEntry>,
    #[serde(default)]
    pub tables: BTreeMap<String, PluginTableBackupEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupBundle {
    pub schema_version: u32,
    pub exported_at: i64,
    pub scope: String,
    pub workspaces: Vec<serde_json::Value>,
    pub files: Vec<serde_json::Value>,
    pub virtual_folders: Vec<serde_json::Value>,
    pub notes: Vec<serde_json::Value>,
    pub moodboards: Vec<serde_json::Value>,
    pub moodboard_items: Vec<serde_json::Value>,
    #[serde(default)]
    pub plugin_data: Vec<PluginDataBackupEntry>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupExportResultDto {
    pub path: String,
    pub format: String,
    pub size_bytes: u64,
    pub counts: BackupCountsDto,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct BackupCountsDto {
    pub workspaces: usize,
    pub files: usize,
    pub notes: usize,
    pub moodboards: usize,
    pub moodboard_items: usize,
    pub plugin_records: usize,
}

pub(super) fn is_safe_sql_ident(ident: &str) -> bool {
    !ident.is_empty()
        && ident.len() <= 128
        && ident
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_')
        && !ident.starts_with("sqlite_")
}

#[cfg(test)]
mod tests {
    use super::is_safe_sql_ident;

    #[test]
    fn sql_ident_validation_blocks_unsafe_names() {
        assert!(is_safe_sql_ident("plugin_items_1"));
        assert!(!is_safe_sql_ident(""));
        assert!(!is_safe_sql_ident("sqlite_master"));
        assert!(!is_safe_sql_ident("drop;table"));
        assert!(!is_safe_sql_ident("has space"));
    }
}
