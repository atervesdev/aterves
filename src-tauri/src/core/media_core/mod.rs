mod probe;
mod subtitles;
mod thumbnails;

use serde::{Deserialize, Serialize};

#[cfg(target_os = "windows")]
pub(super) const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JobProgressEvent {
    pub id: String,
    pub target_file: String,
    pub output_path: String,
    pub progress: u8,
    pub status: String, // "running" | "done" | "error"
    pub detail: Option<String>,
}

pub use probe::*;
pub use subtitles::*;
pub use thumbnails::*;
