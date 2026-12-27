use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MoodboardDto {
    pub id: String,
    pub workspace_id: String,
    pub name: String,
    pub pan_x: f64,
    pub pan_y: f64,
    pub zoom: f64,
    pub item_count: u64,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MoodboardItemDto {
    pub id: String,
    pub board_id: String,
    pub workspace_id: String,
    pub kind: String,
    pub title: String,
    pub content: String,
    pub asset_path: String,
    pub ext: String,
    pub size_bytes: u64,
    pub size_label: String,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub z_index: i64,
    pub meta_json: String,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArchivedMoodboardItem {
    pub id: String,
    pub board_id: String,
    pub board_name: String,
    pub kind: String,
    pub title: String,
    pub content: String,
    pub ext: String,
    pub size_bytes: u64,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub z_index: i64,
    pub meta_json: String,
    pub original_asset_name: String,
}
