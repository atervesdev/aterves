use std::collections::HashMap;

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryItemDto {
    pub name: String,
    pub ext: String,
    pub category: String,
    pub path: String,
    pub rel_path: String,
    pub is_dir: bool,
    pub size_bytes: u64,
    pub size_label: String,
    pub modified: String,
    pub modified_unix: i64,
    pub bucket: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LibrarySnapshotDto {
    pub bucket: String,
    pub root_dir: String,
    pub current_dir: String,
    pub rel_dir: String,
    pub items: Vec<LibraryItemDto>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryCountsDto {
    pub documents: usize,
    pub pictures: usize,
    pub audio: usize,
    pub videos: usize,
    #[serde(flatten)]
    pub custom: HashMap<String, usize>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TransferLibraryResultDto {
    pub status: String,
    pub rel_path: Option<String>,
    pub existing_name: Option<String>,
    pub suggested_name: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryBatchRenameEntry {
    pub old_rel_path: String,
    pub new_name: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryBatchRenameResultDto {
    pub renamed_count: usize,
    pub errors: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MovedToLibraryDto {
    pub bucket: String,
    pub final_name: String,
    pub dest_path: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SortedItemDto {
    pub name: String,
    pub final_name: String,
    pub bucket: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SortWorkspaceResultDto {
    pub moved_count: usize,
    pub skipped_unsettled: usize,
    pub documents: usize,
    pub pictures: usize,
    pub audio: usize,
    pub videos: usize,
    pub items: Vec<SortedItemDto>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OsIntakeSourceDto {
    pub id: String,
    pub label: String,
    pub jp_label: String,
    pub path: String,
    pub exists: bool,
    pub mode: String, // "off" | "manual" | "auto"
    pub pending_count: usize,
    pub target_hint: String,
    pub inside_aterves_root: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OsIntakeSnapshotDto {
    pub sources: Vec<OsIntakeSourceDto>,
    pub total_pending_enabled: usize,
    pub auto_active_count: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OsIntakeSweepResultDto {
    pub moved_count: usize,
    pub skipped_unsettled: usize,
    pub documents: usize,
    pub pictures: usize,
    pub audio: usize,
    pub videos: usize,
    pub items: Vec<SortedItemDto>,
    pub errors: Vec<String>,
}
