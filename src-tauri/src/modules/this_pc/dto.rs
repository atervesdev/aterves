use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DriveInfoDto {
    pub letter: String,
    pub path: String,
    pub label: String,
    pub drive_type: String, // "fixed" | "removable" | "network" | "optical" | "ram" | "unknown"
    pub total_bytes: u64,
    pub free_bytes: u64,
    pub used_bytes: u64,
    pub used_percent: f64,
    pub total_label: String,
    pub free_label: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QuickLocationDto {
    pub id: String,
    pub name: String,
    pub path: String,
    pub exists: bool,
    pub kind: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PinnedFolderDto {
    pub path: String,
    pub label: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PcOverviewDto {
    pub drives: Vec<DriveInfoDto>,
    pub quick_access: Vec<QuickLocationDto>,
    pub pinned_folders: Vec<PinnedFolderDto>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PcBatchRenameEntry {
    pub old_path: String,
    pub new_name: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PcBatchRenameResultDto {
    pub renamed_count: usize,
    pub errors: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TransferPcItemResultDto {
    pub status: String,
    pub dest_path: Option<String>,
    pub existing_name: Option<String>,
    pub suggested_name: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PcBreadcrumbDto {
    pub label: String,
    pub path: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PcEntryDto {
    pub name: String,
    pub ext: String,
    pub category: String,
    pub path: String,
    pub is_dir: bool,
    pub is_hidden: bool,
    pub size_bytes: u64,
    pub size_label: String,
    pub modified: String,
    pub modified_unix: i64,
    pub library_bucket: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PcDirectorySnapshotDto {
    pub path: String,
    pub parent_path: Option<String>,
    pub breadcrumbs: Vec<PcBreadcrumbDto>,
    pub items: Vec<PcEntryDto>,
    pub hidden_count: usize,
    pub skipped_unreadable: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TransferPcToWorkspaceResultDto {
    pub status: String, // "ok" | "conflict"
    pub rel_path: Option<String>,
    pub existing_name: Option<String>,
    pub suggested_name: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PcBatchOpResultDto {
    pub ok_count: usize,
    pub errors: Vec<String>,
}
