use std::fs::{self, File};
use std::io::Read;
use std::path::Path;
use std::time::UNIX_EPOCH;

use base64::Engine;
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use tauri::{AppHandle, Manager};
use zip::ZipArchive;

use crate::core::db::{now_unix, AppState};

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DocxMetadataDto {
    pub title: Option<String>,
    pub creator: Option<String>,
    pub last_modified_by: Option<String>,
    pub subject: Option<String>,
    pub description: Option<String>,
    pub created: Option<String>,
    pub modified: Option<String>,
    pub pages: Option<u32>,
    pub application: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DocxInfoDto {
    pub text: String,
    pub paragraphs: Vec<String>,
    pub word_count: usize,
    pub char_count: usize,
    pub paragraph_count: usize,
    pub metadata: DocxMetadataDto,
}

fn file_mtime_unix(path: &Path) -> i64 {
    fs::metadata(path)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

fn decode_xml_entities(input: &str) -> String {
    if !input.contains('&') {
        return input.to_string();
    }
    let mut out = String::with_capacity(input.len());
    let bytes = input.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'&' {
            if let Some(semi_rel) = input[i..].find(';') {
                let entity = &input[i + 1..i + semi_rel];
                let decoded = match entity {
                    "amp" => Some('&'),
                    "lt" => Some('<'),
                    "gt" => Some('>'),
                    "quot" => Some('"'),
                    "apos" => Some('\''),
                    _ if entity.starts_with("#x") || entity.starts_with("#X") => {
                        u32::from_str_radix(&entity[2..], 16)
                            .ok()
                            .and_then(char::from_u32)
                    }
                    _ if entity.starts_with('#') => entity[1..]
                        .parse::<u32>()
                        .ok()
                        .and_then(char::from_u32),
                    _ => None,
                };
                if let Some(ch) = decoded {
                    out.push(ch);
                    i += semi_rel + 1;
                    continue;
                }
            }
        }
        if let Some(ch) = input[i..].chars().next() {
            out.push(ch);
            i += ch.len_utf8();
        } else {
            break;
        }
    }
    out
}

/// Extract clean readable paragraphs from WordprocessingML (`word/document.xml`).
fn extract_paragraphs_from_document_xml(xml: &str) -> Vec<String> {
    let mut paragraphs: Vec<String> = Vec::new();
    let mut current = String::new();
    let mut in_text_node = false;
    let mut skip_depth: usize = 0;

    let mut rest = xml;
    while !rest.is_empty() {
        if let Some(lt) = rest.find('<') {
            if lt > 0 && in_text_node && skip_depth == 0 {
                let chunk = decode_xml_entities(&rest[..lt]);
                current.push_str(&chunk);
            }
            let after_lt = &rest[lt + 1..];
            let Some(gt) = after_lt.find('>') else {
                break;
            };
            let raw_tag = after_lt[..gt].trim();
            rest = &after_lt[gt + 1..];

            if raw_tag.is_empty()
                || raw_tag.starts_with('?')
                || raw_tag.starts_with('!')
            {
                continue;
            }

            let is_closing = raw_tag.starts_with('/');
            let is_self_closing = raw_tag.ends_with('/');
            let tag_inner = raw_tag
                .trim_start_matches('/')
                .trim_end_matches('/')
                .trim();
            let full_name = tag_inner
                .split(|c: char| c.is_whitespace())
                .next()
                .unwrap_or("");
            let local_name = full_name.rsplit(':').next().unwrap_or(full_name);

            if is_closing {
                match local_name {
                    "t" => in_text_node = false,
                    "del" | "delText" | "instrText" | "fallback" => {
                        skip_depth = skip_depth.saturating_sub(1);
                    }
                    "tc" => {
                        if !current.ends_with('\t') && !current.is_empty() {
                            current.push('\t');
                        }
                    }
                    "p" | "tr" => {
                        let trimmed = current.trim().to_string();
                        if !trimmed.is_empty() {
                            paragraphs.push(trimmed);
                        }
                        current.clear();
                    }
                    _ => {}
                }
            } else {
                match local_name {
                    "t" if !is_self_closing => in_text_node = true,
                    "del" | "delText" | "instrText" | "fallback" if !is_self_closing => {
                        skip_depth += 1;
                    }
                    "tab" if skip_depth == 0 => current.push('\t'),
                    "br" | "cr" if skip_depth == 0 => current.push('\n'),
                    _ => {}
                }
            }
        } else {
            if in_text_node && skip_depth == 0 {
                current.push_str(&decode_xml_entities(rest));
            }
            break;
        }
    }

    let trailing = current.trim().to_string();
    if !trailing.is_empty() {
        paragraphs.push(trailing);
    }
    paragraphs
}

/// Extract inner text of a simple XML tag by local name (e.g. `title`, `creator`, `Pages`).
fn extract_xml_tag_value(xml: &str, target_local: &str) -> Option<String> {
    let mut rest = xml;
    while let Some(lt) = rest.find('<') {
        let after_lt = &rest[lt + 1..];
        let Some(gt) = after_lt.find('>') else {
            break;
        };
        let raw_tag = after_lt[..gt].trim();
        rest = &after_lt[gt + 1..];

        if raw_tag.is_empty()
            || raw_tag.starts_with('/')
            || raw_tag.starts_with('?')
            || raw_tag.starts_with('!')
            || raw_tag.ends_with('/')
        {
            continue;
        }
        let full_name = raw_tag
            .split(|c: char| c.is_whitespace())
            .next()
            .unwrap_or("");
        let local_name = full_name.rsplit(':').next().unwrap_or(full_name);
        if local_name.eq_ignore_ascii_case(target_local) {
            if let Some(end_lt) = rest.find('<') {
                let val = decode_xml_entities(rest[..end_lt].trim());
                if !val.is_empty() {
                    return Some(val);
                }
            }
        }
    }
    None
}

fn read_zip_entry_string(archive: &mut ZipArchive<File>, name: &str, max_bytes: usize) -> Option<String> {
    let file = archive.by_name(name).ok()?;
    let mut buf = String::new();
    file.take(max_bytes as u64).read_to_string(&mut buf).ok()?;
    Some(buf)
}

fn parse_docx_file(path: &Path) -> Result<DocxInfoDto, String> {
    let file = File::open(path).map_err(|e| format!("failed to open DOCX: {e}"))?;
    let mut archive = ZipArchive::new(file).map_err(|e| format!("invalid DOCX archive: {e}"))?;

    let doc_xml = read_zip_entry_string(&mut archive, "word/document.xml", 24 * 1024 * 1024)
        .ok_or_else(|| "word/document.xml not found in DOCX archive".to_string())?;

    let paragraphs = extract_paragraphs_from_document_xml(&doc_xml);
    let text = paragraphs.join("\n\n");
    let word_count = text.split_whitespace().count();
    let char_count = text.chars().count();
    let paragraph_count = paragraphs.len();

    let mut metadata = DocxMetadataDto::default();
    if let Some(core_xml) = read_zip_entry_string(&mut archive, "docProps/core.xml", 512 * 1024) {
        metadata.title = extract_xml_tag_value(&core_xml, "title");
        metadata.creator = extract_xml_tag_value(&core_xml, "creator");
        metadata.last_modified_by = extract_xml_tag_value(&core_xml, "lastModifiedBy");
        metadata.subject = extract_xml_tag_value(&core_xml, "subject");
        metadata.description = extract_xml_tag_value(&core_xml, "description");
        metadata.created = extract_xml_tag_value(&core_xml, "created");
        metadata.modified = extract_xml_tag_value(&core_xml, "modified");
    }
    if let Some(app_xml) = read_zip_entry_string(&mut archive, "docProps/app.xml", 512 * 1024) {
        metadata.pages = extract_xml_tag_value(&app_xml, "Pages").and_then(|s| s.parse::<u32>().ok());
        metadata.application = extract_xml_tag_value(&app_xml, "Application");
    }

    Ok(DocxInfoDto {
        text,
        paragraphs,
        word_count,
        char_count,
        paragraph_count,
        metadata,
    })
}

/// Fast cached DOCX text extraction for workspace search, AI file preview, and global_search.
/// Caps file size at 25MB so massive media-heavy DOCX files never stall search.
pub fn extract_docx_text_cached(conn: &Connection, path: &Path, max_chars: usize) -> Option<String> {
    let meta = fs::metadata(path).ok()?;
    if meta.len() > 25 * 1024 * 1024 {
        return None;
    }
    let mtime = file_mtime_unix(path);
    let path_str = path.to_string_lossy().to_string();

    if let Ok(Some((cached_mtime, cached_text))) = conn
        .query_row(
            "SELECT mtime, text_content FROM docx_text_cache WHERE file_path = ?1",
            params![&path_str],
            |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)),
        )
        .optional()
    {
        if cached_mtime == mtime {
            return Some(cached_text.chars().take(max_chars).collect());
        }
    }

    let info = parse_docx_file(path).ok()?;
    let stored: String = info.text.chars().take(120_000).collect();
    let _ = conn.execute(
        "INSERT INTO docx_text_cache (file_path, mtime, word_count, text_content, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT(file_path) DO UPDATE SET
           mtime = excluded.mtime,
           word_count = excluded.word_count,
           text_content = excluded.text_content,
           updated_at = excluded.updated_at",
        params![&path_str, mtime, info.word_count as i64, &stored, now_unix()],
    );

    Some(stored.chars().take(max_chars).collect())
}

#[tauri::command]
pub async fn read_docx_base64(path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let p = Path::new(&path);
        if !p.is_file() {
            return Err("DOCX file not found".into());
        }
        let meta = fs::metadata(p).map_err(|e| format!("failed to stat DOCX: {e}"))?;
        if meta.len() > 100 * 1024 * 1024 {
            return Err("DOCX exceeds 100 MB inline limit".into());
        }
        let bytes = fs::read(p).map_err(|e| format!("failed to read DOCX: {e}"))?;
        Ok(base64::engine::general_purpose::STANDARD.encode(bytes))
    })
    .await
    .map_err(|e| format!("DOCX read task failed: {e}"))?
}

#[tauri::command]
pub async fn extract_docx_info(
    app: AppHandle,
    path: String,
) -> Result<DocxInfoDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let p = Path::new(&path);
        if !p.is_file() {
            return Err("DOCX file not found".into());
        }
        let info = parse_docx_file(p)?;
        let mtime = file_mtime_unix(p);
        let stored: String = info.text.chars().take(120_000).collect();

        if let Ok(conn) = state.db.lock() {
            let _ = conn.execute(
                "INSERT INTO docx_text_cache (file_path, mtime, word_count, text_content, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5)
                 ON CONFLICT(file_path) DO UPDATE SET
                   mtime = excluded.mtime,
                   word_count = excluded.word_count,
                   text_content = excluded.text_content,
                   updated_at = excluded.updated_at",
                params![&path, mtime, info.word_count as i64, &stored, now_unix()],
            );
        }

        Ok(info)
    })
    .await
    .map_err(|e| format!("DOCX extract task failed: {e}"))?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extracts_paragraphs_entities_and_skips_deleted_text() {
        let xml = r#"<?xml version="1.0" encoding="UTF-8"?>
        <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
          <w:body>
            <w:p>
              <w:r><w:t>Hello &amp; </w:t></w:r>
              <w:del><w:r><w:delText>removed</w:delText></w:r></w:del>
              <w:r><w:t xml:space="preserve">World&#33;</w:t></w:r>
            </w:p>
            <w:p>
              <w:r><w:instrText>HYPERLINK "https://example.com"</w:instrText></w:r>
              <w:r><w:t>Line 1</w:t><w:br/><w:t>Line 2</w:t></w:r>
            </w:p>
          </w:body>
        </w:document>"#;

        let paras = extract_paragraphs_from_document_xml(xml);
        assert_eq!(paras, vec!["Hello & World!", "Line 1\nLine 2"]);
    }

    #[test]
    fn extracts_core_metadata_tags() {
        let core = r#"<cp:coreProperties xmlns:dc="http://purl.org/dc/elements/1.1/">
            <dc:title>Atelier Spec &amp; Notes</dc:title>
            <dc:creator>Kur</dc:creator>
        </cp:coreProperties>"#;
        assert_eq!(
            extract_xml_tag_value(core, "title").as_deref(),
            Some("Atelier Spec & Notes")
        );
        assert_eq!(extract_xml_tag_value(core, "creator").as_deref(), Some("Kur"));
    }
}

