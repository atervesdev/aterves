use std::fs;
use std::path::Path;

use serde::Serialize;

const MAX_TEXT_FILE_BYTES: u64 = 5 * 1024 * 1024; // 5 MB guard

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TextFileDto {
    pub path: String,
    pub name: String,
    pub ext: String,
    pub content: String,
    pub size_bytes: u64,
}

#[tauri::command]
pub fn read_text_file(path: String) -> Result<TextFileDto, String> {
    let p = Path::new(&path);
    if !p.is_file() {
        return Err("Target is not a readable file".into());
    }

    let meta = fs::metadata(p).map_err(|e| format!("failed to inspect file: {e}"))?;
    if meta.len() > MAX_TEXT_FILE_BYTES {
        return Err("File exceeds 5 MB limit for the built-in text editor".into());
    }

    let bytes = fs::read(p).map_err(|e| format!("failed to read file: {e}"))?;
    let content = String::from_utf8(bytes)
        .map_err(|_| "File is not valid UTF-8 text (binary file)".to_string())?;

    let name = p
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_default();
    let ext = p
        .extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .unwrap_or_else(|| "txt".to_string());

    Ok(TextFileDto {
        path,
        name,
        ext,
        content,
        size_bytes: meta.len(),
    })
}

#[tauri::command]
pub fn write_text_file(path: String, content: String) -> Result<usize, String> {
    let p = Path::new(&path);
    if p.is_dir() {
        return Err("Cannot write text to a directory".into());
    }

    let bytes = content.as_bytes();
    fs::write(p, bytes).map_err(|e| format!("failed to save file: {e}"))?;
    Ok(bytes.len())
}
