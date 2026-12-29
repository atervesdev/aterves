use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaSpecsDto {
    #[serde(default)]
    pub format: Option<String>,
    #[serde(default)]
    pub audio: Option<String>,
    #[serde(default)]
    pub subtitle_tracks: Vec<String>,
    pub resolution: Option<String>,
    pub codec: String,
    pub fps: Option<String>,
    pub duration: Option<String>,
    pub bitrate: String,
    pub sample_rate: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceItemDto {
    pub id: String,
    pub index: String,
    pub name: String,
    pub ext: String,
    pub category: String,
    pub path: String,
    pub rel_path: String,
    pub size_bytes: u64,
    pub size_label: String,
    pub modified: String,
    pub tags: Vec<String>,
    pub note: String,
    pub media: Option<MediaSpecsDto>,
    pub ai_tag_status: String,
    pub ai_tag_error: String,
    pub ai_tag_attempts: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FolderNodeDto {
    pub name: String,
    pub rel_path: String,
    pub path: String,
    pub children: Vec<FolderNodeDto>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchRenameEntry {
    pub old_rel_path: String,
    pub new_name: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExplorerTransferResultDto {
    pub status: String,
    pub rel_path: Option<String>,
    pub existing_name: Option<String>,
    pub suggested_name: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchRenameResultDto {
    pub renamed_count: usize,
    pub errors: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchWorkspaceFilesRequest {
    pub workspace_id: String,
    pub root_path: Option<String>,
    pub library_bucket: Option<String>,
    pub query: Option<String>,
    pub category: Option<String>,
    pub extensions: Option<Vec<String>>,
    pub tags: Option<Vec<String>>,
    pub modified_after: Option<String>,
    pub modified_before: Option<String>,
    pub include_content: Option<bool>,
    pub limit: Option<usize>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceSearchHitDto {
    pub id: String,
    pub name: String,
    pub ext: String,
    pub category: String,
    pub path: String,
    pub rel_path: String,
    pub size_bytes: u64,
    pub size_label: String,
    pub modified: String,
    pub tags: Vec<String>,
    pub note: String,
    pub snippet: Option<String>,
    pub score: i32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceFilePreviewDto {
    pub id: String,
    pub name: String,
    pub ext: String,
    pub category: String,
    pub path: String,
    pub rel_path: String,
    pub size_bytes: u64,
    pub modified: String,
    pub tags: Vec<String>,
    pub note: String,
    pub media: Option<MediaSpecsDto>,
    pub content: Option<String>,
    pub truncated: bool,
}
