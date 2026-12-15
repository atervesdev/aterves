use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::path::Path;
use std::time::UNIX_EPOCH;

use base64::Engine;
use lopdf::{Bookmark, Document, Object, ObjectId};
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use tauri::{AppHandle, Manager};

use crate::core::db::{now_unix, AppState};
use crate::core::fs_ops::unique_path_in_dir;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfTextResultDto {
    pub page_count: usize,
    pub text: String,
    pub pages: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfOperationResultDto {
    pub output_path: String,
    pub page_count: usize,
    pub size_bytes: u64,
}

fn file_mtime_unix(path: &Path) -> i64 {
    fs::metadata(path)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

fn extract_pages_text_from_doc(doc: &Document) -> (usize, Vec<String>, String) {
    let page_map = doc.get_pages();
    let page_count = page_map.len();
    let mut pages = Vec::with_capacity(page_count);
    let mut full = String::new();
    for (&page_num, _) in &page_map {
        let text = doc
            .extract_text(&[page_num])
            .unwrap_or_default()
            .replace('\0', " ");
        let trimmed = text.trim().to_string();
        if !trimmed.is_empty() {
            if !full.is_empty() {
                full.push_str("\n\n");
            }
            full.push_str(&trimmed);
        }
        pages.push(trimmed);
    }
    (page_count, pages, full)
}

/// Fast cached PDF text extraction for search_workspace_files & global_search.
/// Caps file size at 25MB so huge scanned PDFs never stall search.
pub fn extract_pdf_text_cached(conn: &Connection, path: &Path, max_chars: usize) -> Option<String> {
    let meta = fs::metadata(path).ok()?;
    if meta.len() > 25 * 1024 * 1024 {
        return None;
    }
    let mtime = file_mtime_unix(path);
    let path_str = path.to_string_lossy().to_string();

    if let Ok(Some((cached_mtime, cached_text))) = conn
        .query_row(
            "SELECT mtime, text_content FROM pdf_text_cache WHERE file_path = ?1",
            params![&path_str],
            |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)),
        )
        .optional()
    {
        if cached_mtime == mtime {
            return Some(cached_text.chars().take(max_chars).collect());
        }
    }

    let doc = Document::load(path).ok()?;
    let (page_count, _, full) = extract_pages_text_from_doc(&doc);
    let stored: String = full.chars().take(120_000).collect();
    let _ = conn.execute(
        "INSERT INTO pdf_text_cache (file_path, mtime, page_count, text_content, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT(file_path) DO UPDATE SET
           mtime = excluded.mtime,
           page_count = excluded.page_count,
           text_content = excluded.text_content,
           updated_at = excluded.updated_at",
        params![&path_str, mtime, page_count as i64, &stored, now_unix()],
    );

    Some(stored.chars().take(max_chars).collect())
}

#[tauri::command]
pub async fn read_pdf_base64(path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let p = Path::new(&path);
        if !p.is_file() {
            return Err("PDF file not found".into());
        }
        let meta = fs::metadata(p).map_err(|e| format!("failed to stat PDF: {e}"))?;
        if meta.len() > 120 * 1024 * 1024 {
            return Err("PDF exceeds 120 MB inline limit".into());
        }
        let bytes = fs::read(p).map_err(|e| format!("failed to read PDF: {e}"))?;
        Ok(base64::engine::general_purpose::STANDARD.encode(bytes))
    })
    .await
    .map_err(|e| format!("PDF read task failed: {e}"))?
}

#[tauri::command]
pub async fn extract_pdf_text(
    app: AppHandle,
    path: String,
) -> Result<PdfTextResultDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let p = Path::new(&path);
        if !p.is_file() {
            return Err("PDF file not found".into());
        }
        let doc = Document::load(p).map_err(|e| format!("failed to parse PDF: {e}"))?;
        let (page_count, pages, full) = extract_pages_text_from_doc(&doc);
        let mtime = file_mtime_unix(p);
        let stored: String = full.chars().take(120_000).collect();

        if let Ok(conn) = state.db.lock() {
            let _ = conn.execute(
                "INSERT INTO pdf_text_cache (file_path, mtime, page_count, text_content, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5)
                 ON CONFLICT(file_path) DO UPDATE SET
                   mtime = excluded.mtime,
                   page_count = excluded.page_count,
                   text_content = excluded.text_content,
                   updated_at = excluded.updated_at",
                params![&path, mtime, page_count as i64, &stored, now_unix()],
            );
        }

        Ok(PdfTextResultDto {
            page_count,
            text: full,
            pages,
        })
    })
    .await
    .map_err(|e| format!("PDF extract task failed: {e}"))?
}

fn parse_page_spec(spec: &str, max_page: u32) -> Result<HashSet<u32>, String> {
    let mut keep = HashSet::new();
    for part in spec.split(',') {
        let trimmed = part.trim();
        if trimmed.is_empty() {
            continue;
        }
        if let Some((a, b)) = trimmed.split_once('-') {
            let start: u32 = a
                .trim()
                .parse()
                .map_err(|_| format!("invalid page number: {a}"))?;
            let end: u32 = b
                .trim()
                .parse()
                .map_err(|_| format!("invalid page number: {b}"))?;
            if start == 0 || end == 0 || start > end || end > max_page {
                return Err(format!(
                    "page range {start}-{end} is out of bounds (1..={max_page})"
                ));
            }
            for n in start..=end {
                keep.insert(n);
            }
        } else {
            let n: u32 = trimmed
                .parse()
                .map_err(|_| format!("invalid page number: {trimmed}"))?;
            if n == 0 || n > max_page {
                return Err(format!("page {n} is out of bounds (1..={max_page})"));
            }
            keep.insert(n);
        }
    }
    if keep.is_empty() {
        return Err("specify at least one page (e.g. 1-3, 5)".into());
    }
    Ok(keep)
}

#[tauri::command]
pub async fn extract_pdf_pages(
    source_path: String,
    pages_spec: String,
    output_name: Option<String>,
) -> Result<PdfOperationResultDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        extract_pdf_pages_sync(source_path, pages_spec, output_name)
    })
    .await
    .map_err(|e| format!("PDF page extract task failed: {e}"))?
}

fn extract_pdf_pages_sync(
    source_path: String,
    pages_spec: String,
    output_name: Option<String>,
) -> Result<PdfOperationResultDto, String> {
    let src = Path::new(&source_path);
    if !src.is_file() {
        return Err("source PDF not found".into());
    }
    let mut doc = Document::load(src).map_err(|e| format!("failed to load PDF: {e}"))?;
    let all_pages = doc.get_pages();
    let max_page = all_pages.keys().copied().max().unwrap_or(0);
    if max_page == 0 {
        return Err("PDF has no pages".into());
    }

    let keep = parse_page_spec(&pages_spec, max_page)?;
    let to_delete: Vec<u32> = all_pages
        .keys()
        .copied()
        .filter(|p| !keep.contains(p))
        .collect();

    if !to_delete.is_empty() {
        doc.delete_pages(&to_delete);
        doc.prune_objects();
    }

    let parent = src.parent().unwrap_or_else(|| Path::new("."));
    let stem = src
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "document".into());
    let desired = output_name
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .map(|s| {
            if s.to_lowercase().ends_with(".pdf") {
                s
            } else {
                format!("{s}.pdf")
            }
        })
        .unwrap_or_else(|| format!("{stem}_pages.pdf"));

    let (_, dest_path) = unique_path_in_dir(parent, &desired, "extracted");
    doc.save(&dest_path)
        .map_err(|e| format!("failed to write extracted PDF: {e}"))?;

    let size_bytes = fs::metadata(&dest_path).map(|m| m.len()).unwrap_or(0);
    Ok(PdfOperationResultDto {
        output_path: dest_path.to_string_lossy().to_string(),
        page_count: keep.len(),
        size_bytes,
    })
}

#[tauri::command]
pub async fn merge_pdf_files(
    source_paths: Vec<String>,
    output_dir: Option<String>,
    output_name: Option<String>,
) -> Result<PdfOperationResultDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        merge_pdf_files_sync(source_paths, output_dir, output_name)
    })
    .await
    .map_err(|e| format!("PDF merge task failed: {e}"))?
}

fn merge_pdf_files_sync(
    source_paths: Vec<String>,
    output_dir: Option<String>,
    output_name: Option<String>,
) -> Result<PdfOperationResultDto, String> {
    if source_paths.len() < 2 {
        return Err("select at least 2 PDF files to merge".into());
    }

    let mut documents = Vec::with_capacity(source_paths.len());
    for p in &source_paths {
        let path = Path::new(p);
        if !path.is_file() {
            return Err(format!("PDF not found: {p}"));
        }
        let doc = Document::load(path).map_err(|e| format!("failed to load {p}: {e}"))?;
        documents.push(doc);
    }

    let mut max_id = 1u32;
    let mut documents_pages: BTreeMap<ObjectId, Object> = BTreeMap::new();
    let mut documents_objects: BTreeMap<ObjectId, Object> = BTreeMap::new();
    let mut merged = Document::with_version("1.5");

    for mut doc in documents {
        let mut first = false;
        doc.renumber_objects_with(max_id);
        max_id = doc.max_id + 1;

        for (_, object_id) in doc.get_pages() {
            if !first {
                let bookmark = Bookmark::new(
                    format!("Page {}", documents_pages.len() + 1),
                    [0.0, 0.0, 1.0],
                    0,
                    object_id,
                );
                merged.add_bookmark(bookmark, None);
                first = true;
            }
            if let Ok(obj) = doc.get_object(object_id) {
                documents_pages.insert(object_id, obj.to_owned());
            }
        }
        documents_objects.extend(doc.objects);
    }

    let mut catalog_object: Option<(ObjectId, Object)> = None;
    let mut pages_object: Option<(ObjectId, Object)> = None;

    for (object_id, object) in documents_objects.iter() {
        match object.type_name().unwrap_or("") {
            "Catalog" => {
                catalog_object = Some((
                    if let Some((id, _)) = catalog_object {
                        id
                    } else {
                        *object_id
                    },
                    object.clone(),
                ));
            }
            "Pages" => {
                if let Ok(dictionary) = object.as_dict() {
                    let mut dictionary = dictionary.clone();
                    if let Some((_, ref existing)) = pages_object {
                        if let Ok(old_dict) = existing.as_dict() {
                            dictionary.extend(old_dict);
                        }
                    }
                    pages_object = Some((
                        if let Some((id, _)) = pages_object {
                            id
                        } else {
                            *object_id
                        },
                        Object::Dictionary(dictionary),
                    ));
                }
            }
            "Page" | "Outlines" | "Outline" => {}
            _ => {
                merged.objects.insert(*object_id, object.clone());
            }
        }
    }

    let pages_object = pages_object.ok_or_else(|| "failed to build merged Pages root".to_string())?;
    let catalog_object =
        catalog_object.ok_or_else(|| "failed to build merged Catalog root".to_string())?;

    for (object_id, object) in documents_pages.iter() {
        if let Ok(dictionary) = object.as_dict() {
            let mut dictionary = dictionary.clone();
            dictionary.set("Parent", pages_object.0);
            merged
                .objects
                .insert(*object_id, Object::Dictionary(dictionary));
        }
    }

    if let Ok(dictionary) = pages_object.1.as_dict() {
        let mut dictionary = dictionary.clone();
        dictionary.set("Count", documents_pages.len() as u32);
        dictionary.set(
            "Kids",
            documents_pages
                .keys()
                .map(|&id| Object::Reference(id))
                .collect::<Vec<_>>(),
        );
        merged
            .objects
            .insert(pages_object.0, Object::Dictionary(dictionary));
    }

    if let Ok(dictionary) = catalog_object.1.as_dict() {
        let mut dictionary = dictionary.clone();
        dictionary.set("Pages", pages_object.0);
        dictionary.remove(b"Outlines");
        merged
            .objects
            .insert(catalog_object.0, Object::Dictionary(dictionary));
    }

    merged.trailer.set("Root", catalog_object.0);
    merged.max_id = merged.objects.len() as u32 + max_id;
    merged.renumber_objects();
    merged.adjust_zero_pages();

    let first_src = Path::new(&source_paths[0]);
    let target_dir = output_dir
        .map(std::path::PathBuf::from)
        .filter(|p| p.is_dir())
        .unwrap_or_else(|| {
            first_src
                .parent()
                .unwrap_or_else(|| Path::new("."))
                .to_path_buf()
        });

    let desired = output_name
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .map(|s| {
            if s.to_lowercase().ends_with(".pdf") {
                s
            } else {
                format!("{s}.pdf")
            }
        })
        .unwrap_or_else(|| "merged.pdf".into());

    let (_, dest_path) = unique_path_in_dir(&target_dir, &desired, "merged");
    merged
        .save(&dest_path)
        .map_err(|e| format!("failed to write merged PDF: {e}"))?;

    let size_bytes = fs::metadata(&dest_path).map(|m| m.len()).unwrap_or(0);
    Ok(PdfOperationResultDto {
        output_path: dest_path.to_string_lossy().to_string(),
        page_count: documents_pages.len(),
        size_bytes,
    })
}
