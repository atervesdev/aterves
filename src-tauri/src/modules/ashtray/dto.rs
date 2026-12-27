use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AshtrayItemDto {
    pub id: String,
    pub file_id: String,
    pub workspace_id: String,
    pub original_rel_path: String,
    pub name: String,
    pub ext: String,
    pub category: String,
    pub size_bytes: u64,
    pub size_label: String,
    pub tags: Vec<String>,
    pub note: String,
    pub deleted_at: String,
    pub source_kind: String,
    pub moodboard_id: Option<String>,
    pub moodboard_name: Option<String>,
    pub library_bucket: Option<String>,
    pub payload_json: Option<String>,
    pub trash_path: Option<String>,
}
