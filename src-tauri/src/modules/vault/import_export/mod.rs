pub(super) mod csv_parser;
pub(super) mod export;
pub(super) mod importers;
pub(super) mod json_parser;

pub use export::*;
pub use importers::*;

use super::dto::VaultItemPayload;

#[derive(Debug, Clone)]
pub(super) struct ParsedImportFolder {
    pub(super) name: String,
}

#[derive(Debug, Clone)]
pub(super) struct ParsedImportItem {
    pub(super) item_type: String,
    pub(super) pinned: bool,
    /// Folder name (resolved case-insensitively on import)
    pub(super) folder_name: String,
    pub(super) payload: VaultItemPayload,
}

#[derive(Debug, Clone)]
pub(super) struct ParsedImportBundle {
    pub(super) detected_format: String,
    pub(super) folders: Vec<ParsedImportFolder>,
    pub(super) items: Vec<ParsedImportItem>,
    pub(super) skipped_count: usize,
    pub(super) warnings: Vec<String>,
}
