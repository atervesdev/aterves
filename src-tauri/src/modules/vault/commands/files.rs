use std::fs::{self, File};
use std::io::BufWriter;
use std::path::{Path, PathBuf};

use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use rusqlite::{params, OptionalExtension};
use tauri::{AppHandle, Manager, State};

use crate::core::db::{new_id, now_unix, resolve_stored_path, AppState};

use super::super::db::{decrypt_item_row, encrypt_item_payload, require_dek, with_vault_db};
use super::super::dto::{
    VaultFilePreviewDto, VaultItemDto, VaultItemPayload, MAX_IMAGE_PREVIEW_BYTES,
    MAX_TEXT_PREVIEW_BYTES,
};
use super::super::file_storage::{
    decrypt_blob_to_writer, encrypt_reader_to_blob, infer_mime_and_kind, is_probably_utf8_text,
    vault_files_dir,
};

#[tauri::command]
pub async fn vault_import_file(
    app: AppHandle,
    source_path: String,
    workspace_id: Option<String>,
    folder_id: Option<String>,
    title: Option<String>,
    notes: Option<String>,
    tags: Option<Vec<String>>,
    delete_original: Option<bool>,
) -> Result<VaultItemDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let src = PathBuf::from(source_path.trim());
        if !src.is_file() {
            return Err("Source file does not exist.".into());
        }

        // Briefly lock DB to verify unlocked DEK, then drop lock BEFORE encrypting the file
        let dek = with_vault_db(&state, |conn| require_dek(&state, conn))?;

        let file_name = src
            .file_name()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_else(|| "file".into());
        let file_ext = src
            .extension()
            .map(|s| s.to_string_lossy().to_ascii_lowercase())
            .unwrap_or_default();
        let (mime_type, _) = infer_mime_and_kind(&file_ext);

        let id = new_id();
        let blob_name = format!("{id}.enc");
        let blob_abs = vault_files_dir(&state).join(&blob_name);
        let blob_rel = format!(".aterves/vault_files/{blob_name}");

        let in_file = File::open(&src).map_err(|e| format!("failed to open source file: {e}"))?;
        let (orig_size, sha256) = encrypt_reader_to_blob(in_file, &blob_abs, &*dek, &id)?;

        let now = now_unix();
        let ws_id = workspace_id.unwrap_or_default().trim().to_string();
        let display_title = title
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| file_name.clone());

        let payload = VaultItemPayload {
            title: display_title,
            folder_id: folder_id.unwrap_or_default().trim().to_string(),
            file_name,
            file_ext,
            mime_type: mime_type.to_string(),
            original_size_bytes: orig_size,
            sha256,
            notes: notes.unwrap_or_default(),
            tags: tags.unwrap_or_default(),
            ..Default::default()
        };

        let (nonce_b64, ct_b64) = encrypt_item_payload(&*dek, &id, "file", &payload)?;

        with_vault_db(&state, |conn| {
            if let Err(e) = conn.execute(
                "INSERT INTO vault_items (id, item_type, workspace_id, pinned, blob_rel_path, blob_size_bytes, nonce, ciphertext, created_at, updated_at)
                 VALUES (?1, 'file', ?2, 0, ?3, ?4, ?5, ?6, ?7, ?7)",
                params![id, ws_id, blob_rel, orig_size as i64, nonce_b64, ct_b64, now],
            ) {
                let _ = fs::remove_file(&blob_abs);
                return Err(format!("failed to save encrypted file record: {e}"));
            }
            Ok(())
        })?;

        if delete_original.unwrap_or(false) {
            let _ = fs::remove_file(&src);
        }

        Ok(VaultItemDto {
            id,
            item_type: "file".into(),
            workspace_id: ws_id,
            pinned: false,
            blob_size_bytes: orig_size,
            payload,
            created_at: now,
            updated_at: now,
        })
    })
    .await
    .map_err(|e| format!("vault import task failed: {e}"))?
}

#[tauri::command]
pub fn vault_create_text_file(
    state: State<'_, AppState>,
    file_name: String,
    content: String,
    workspace_id: Option<String>,
    folder_id: Option<String>,
    title: Option<String>,
    notes: Option<String>,
    tags: Option<Vec<String>>,
) -> Result<VaultItemDto, String> {
    let clean_name = file_name.trim().to_string();
    if clean_name.is_empty() {
        return Err("File name cannot be empty.".into());
    }

    with_vault_db(&state, |conn| {
        let dek = require_dek(&state, conn)?;

        let file_ext = Path::new(&clean_name)
            .extension()
            .map(|s| s.to_string_lossy().to_ascii_lowercase())
            .unwrap_or_else(|| {
                if clean_name.starts_with('.') {
                    clean_name.trim_start_matches('.').to_ascii_lowercase()
                } else {
                    "txt".into()
                }
            });

        let id = new_id();
        let blob_name = format!("{id}.enc");
        let blob_abs = vault_files_dir(&state).join(&blob_name);
        let blob_rel = format!(".aterves/vault_files/{blob_name}");

        let (orig_size, sha256) =
            encrypt_reader_to_blob(content.as_bytes(), &blob_abs, &*dek, &id)?;

        let now = now_unix();
        let ws_id = workspace_id.unwrap_or_default().trim().to_string();
        let display_title = title
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| clean_name.clone());

        let payload = VaultItemPayload {
            title: display_title,
            folder_id: folder_id.unwrap_or_default().trim().to_string(),
            file_name: clean_name,
            file_ext,
            mime_type: "text/plain; charset=utf-8".into(),
            original_size_bytes: orig_size,
            sha256,
            notes: notes.unwrap_or_default(),
            tags: tags.unwrap_or_default(),
            ..Default::default()
        };

        let (nonce_b64, ct_b64) = encrypt_item_payload(&*dek, &id, "file", &payload)?;

        if let Err(e) = conn.execute(
            "INSERT INTO vault_items (id, item_type, workspace_id, pinned, blob_rel_path, blob_size_bytes, nonce, ciphertext, created_at, updated_at)
             VALUES (?1, 'file', ?2, 0, ?3, ?4, ?5, ?6, ?7, ?7)",
            params![id, ws_id, blob_rel, orig_size as i64, nonce_b64, ct_b64, now],
        ) {
            let _ = fs::remove_file(&blob_abs);
            return Err(format!("failed to save encrypted file record: {e}"));
        }

        Ok(VaultItemDto {
            id,
            item_type: "file".into(),
            workspace_id: ws_id,
            pinned: false,
            blob_size_bytes: orig_size,
            payload,
            created_at: now,
            updated_at: now,
        })
    })
}

#[tauri::command]
pub async fn vault_read_file_preview(
    app: AppHandle,
    id: String,
) -> Result<VaultFilePreviewDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let (dek, row) = with_vault_db(&state, |conn| {
            let dek = require_dek(&state, conn)?;
            let row: Option<(String, String, i64, String, i64, String, String, i64, i64)> = conn
                .query_row(
                    "SELECT item_type, workspace_id, pinned, blob_rel_path, blob_size_bytes, nonce, ciphertext, created_at, updated_at
                     FROM vault_items WHERE id = ?1",
                    params![id],
                    |r| {
                        Ok((
                            r.get(0)?,
                            r.get(1)?,
                            r.get(2)?,
                            r.get(3)?,
                            r.get(4)?,
                            r.get(5)?,
                            r.get(6)?,
                            r.get(7)?,
                            r.get(8)?,
                        ))
                    },
                )
                .optional()
                .map_err(|e| e.to_string())?;
            Ok((dek, row))
        })?;

        let Some((
            item_type,
            ws_id,
            pinned,
            blob_rel,
            blob_sz,
            nonce_b64,
            ct_b64,
            created_at,
            updated_at,
        )) = row
        else {
            return Err("Vault file not found.".into());
        };
        if item_type != "file" || blob_rel.trim().is_empty() {
            return Err("Item is not an encrypted file.".into());
        }

        let item = decrypt_item_row(
            &*dek,
            id.clone(),
            item_type,
            ws_id,
            pinned != 0,
            blob_sz.max(0) as u64,
            &nonce_b64,
            &ct_b64,
            created_at,
            updated_at,
        )?;

        let blob_abs = resolve_stored_path(&blob_rel);
        let (inferred_mime, inferred_kind) = infer_mime_and_kind(&item.payload.file_ext);
        let mime = if item.payload.mime_type.is_empty() {
            inferred_mime.to_string()
        } else {
            item.payload.mime_type.clone()
        };

        if inferred_kind == "image" && item.payload.original_size_bytes <= MAX_IMAGE_PREVIEW_BYTES
        {
            let mut buf = Vec::new();
            decrypt_blob_to_writer(
                &blob_abs,
                &mut buf,
                &*dek,
                &id,
                Some(MAX_IMAGE_PREVIEW_BYTES),
            )?;
            let data_url = format!("data:{};base64,{}", mime, BASE64.encode(&buf));
            return Ok(VaultFilePreviewDto {
                kind: "image".into(),
                file_name: item.payload.file_name,
                file_ext: item.payload.file_ext,
                mime_type: mime,
                original_size_bytes: item.payload.original_size_bytes,
                sha256: item.payload.sha256,
                text_content: None,
                image_data_url: Some(data_url),
            });
        }

        if item.payload.original_size_bytes <= MAX_TEXT_PREVIEW_BYTES
            && (inferred_kind == "text" || item.payload.file_name.starts_with('.'))
        {
            let mut buf = Vec::new();
            decrypt_blob_to_writer(
                &blob_abs,
                &mut buf,
                &*dek,
                &id,
                Some(MAX_TEXT_PREVIEW_BYTES),
            )?;
            if is_probably_utf8_text(&buf) {
                let text =
                    String::from_utf8(buf).map_err(|_| "UTF-8 decode failed".to_string())?;
                return Ok(VaultFilePreviewDto {
                    kind: "text".into(),
                    file_name: item.payload.file_name,
                    file_ext: item.payload.file_ext,
                    mime_type: mime,
                    original_size_bytes: item.payload.original_size_bytes,
                    sha256: item.payload.sha256,
                    text_content: Some(text),
                    image_data_url: None,
                });
            }
        }

        Ok(VaultFilePreviewDto {
            kind: "binary".into(),
            file_name: item.payload.file_name,
            file_ext: item.payload.file_ext,
            mime_type: mime,
            original_size_bytes: item.payload.original_size_bytes,
            sha256: item.payload.sha256,
            text_content: None,
            image_data_url: None,
        })
    })
    .await
    .map_err(|e| format!("vault preview task failed: {e}"))?
}

#[tauri::command]
pub fn vault_update_text_file_content(
    state: State<'_, AppState>,
    id: String,
    content: String,
) -> Result<VaultItemDto, String> {
    with_vault_db(&state, |conn| {
        let dek = require_dek(&state, conn)?;

        let row: Option<(String, String, i64, String, i64, String, String, i64, i64)> = conn
            .query_row(
                "SELECT item_type, workspace_id, pinned, blob_rel_path, blob_size_bytes, nonce, ciphertext, created_at, updated_at
                 FROM vault_items WHERE id = ?1",
                params![id],
                |r| {
                    Ok((
                        r.get(0)?,
                        r.get(1)?,
                        r.get(2)?,
                        r.get(3)?,
                        r.get(4)?,
                        r.get(5)?,
                        r.get(6)?,
                        r.get(7)?,
                        r.get(8)?,
                    ))
                },
            )
            .optional()
            .map_err(|e| e.to_string())?;

        let Some((
            item_type,
            ws_id,
            pinned,
            blob_rel,
            blob_sz,
            nonce_b64,
            ct_b64,
            created_at,
            updated_at,
        )) = row
        else {
            return Err("Vault file not found.".into());
        };
        if item_type != "file" || blob_rel.trim().is_empty() {
            return Err("Item is not an encrypted file.".into());
        }

        let mut item = decrypt_item_row(
            &*dek,
            id.clone(),
            item_type,
            ws_id.clone(),
            pinned != 0,
            blob_sz.max(0) as u64,
            &nonce_b64,
            &ct_b64,
            created_at,
            updated_at,
        )?;

        let blob_abs = resolve_stored_path(&blob_rel);
        let (new_size, new_sha) =
            encrypt_reader_to_blob(content.as_bytes(), &blob_abs, &*dek, &id)?;

        item.payload.original_size_bytes = new_size;
        item.payload.sha256 = new_sha;
        let now = now_unix();
        let (new_nonce_b64, new_ct_b64) =
            encrypt_item_payload(&*dek, &id, "file", &item.payload)?;

        conn.execute(
            "UPDATE vault_items SET blob_size_bytes = ?1, nonce = ?2, ciphertext = ?3, updated_at = ?4 WHERE id = ?5",
            params![new_size as i64, new_nonce_b64, new_ct_b64, now, id],
        )
        .map_err(|e| format!("failed to update vault file metadata: {e}"))?;

        item.blob_size_bytes = new_size;
        item.updated_at = now;
        Ok(item)
    })
}

#[tauri::command]
pub async fn vault_export_file(
    app: AppHandle,
    id: String,
    dest_path: String,
) -> Result<u64, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let dest = PathBuf::from(dest_path.trim());
        if dest.as_os_str().is_empty() {
            return Err("Destination path is empty.".into());
        }

        // Briefly lock DB to get DEK + blob path, then drop lock BEFORE decrypting to disk
        let (dek, rel) = with_vault_db(&state, |conn| {
            let dek = require_dek(&state, conn)?;
            let blob_rel: Option<String> = conn
                .query_row(
                    "SELECT blob_rel_path FROM vault_items WHERE id = ?1 AND item_type = 'file'",
                    params![id],
                    |r| r.get(0),
                )
                .optional()
                .map_err(|e| e.to_string())?;
            let Some(rel) = blob_rel.filter(|s| !s.trim().is_empty()) else {
                return Err("Vault file not found.".into());
            };
            Ok((dek, rel))
        })?;

        let blob_abs = resolve_stored_path(&rel);
        if let Some(parent) = dest.parent() {
            if !parent.as_os_str().is_empty() {
                let _ = fs::create_dir_all(parent);
            }
        }
        let out_file =
            File::create(&dest).map_err(|e| format!("failed to create export file: {e}"))?;
        let writer = BufWriter::new(out_file);
        decrypt_blob_to_writer(&blob_abs, writer, &*dek, &id, None)
    })
    .await
    .map_err(|e| format!("vault export task failed: {e}"))?
}
