use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::PathBuf;

use rusqlite::{params, Connection};
use tauri::{AppHandle, Manager};

use crate::core::db::{new_id, now_unix, AppState};

use super::super::db::{
    decrypt_folder_row, decrypt_item_row, encrypt_folder_payload, encrypt_item_payload,
    require_dek, validate_folder_name, with_vault_db,
};
use super::super::dto::{
    VaultFolderDto, VaultFolderPayload, VaultImportPreviewDto, VaultImportPreviewItemDto,
    VaultImportResultDto, MAX_IMPORT_FILE_BYTES,
};
use super::csv_parser::build_item_dedup_key;
use super::json_parser::parse_import_content;
use super::ParsedImportBundle;

type ExistingDedupEntry = (String, String, String, i64, i64, String, String);

fn read_import_file(source_path: &str) -> Result<String, String> {
    let path = PathBuf::from(source_path.trim());
    if path.as_os_str().is_empty() {
        return Err("Import file path is empty.".into());
    }
    let meta = fs::metadata(&path).map_err(|e| format!("Could not access import file: {e}"))?;
    if !meta.is_file() {
        return Err("Selected import path is not a file.".into());
    }
    if meta.len() > MAX_IMPORT_FILE_BYTES {
        return Err("Import file exceeds the 25 MiB limit.".into());
    }
    fs::read_to_string(&path).map_err(|e| format!("Failed to read import file as UTF-8 text: {e}"))
}

fn load_existing_for_import(
    conn: &Connection,
    dek: &[u8; 32],
) -> Result<(Vec<VaultFolderDto>, HashMap<String, ExistingDedupEntry>), String> {
    let mut fstmt = conn
        .prepare("SELECT id, nonce, ciphertext, created_at, updated_at FROM vault_folders")
        .map_err(|e| format!("failed to read vault folders: {e}"))?;
    let frows: Vec<(String, String, String, i64, i64)> = fstmt
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)))
        .map_err(|e| e.to_string())?
        .filter_map(Result::ok)
        .collect();
    drop(fstmt);

    let mut folders = Vec::with_capacity(frows.len());
    for (id, nonce_b64, ct_b64, created_at, updated_at) in frows {
        folders.push(decrypt_folder_row(
            dek,
            id,
            &nonce_b64,
            &ct_b64,
            created_at,
            updated_at,
        )?);
    }

    let mut istmt = conn
        .prepare(
            "SELECT id, item_type, workspace_id, pinned, blob_size_bytes, nonce, ciphertext, created_at, updated_at
             FROM vault_items",
        )
        .map_err(|e| format!("failed to read vault items: {e}"))?;
    let irows: Vec<(String, String, String, i64, i64, String, String, i64, i64)> = istmt
        .query_map([], |r| {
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
        })
        .map_err(|e| e.to_string())?
        .filter_map(Result::ok)
        .collect();
    drop(istmt);

    let mut dedup_map = HashMap::with_capacity(irows.len());
    for (id, item_type, ws_id, pinned, blob_sz, nonce_b64, ct_b64, created_at, updated_at) in irows
    {
        if let Ok(dto) = decrypt_item_row(
            dek,
            id.clone(),
            item_type.clone(),
            ws_id.clone(),
            pinned != 0,
            blob_sz.max(0) as u64,
            &nonce_b64,
            &ct_b64,
            created_at,
            updated_at,
        ) {
            let key = build_item_dedup_key(&dto.item_type, &dto.payload);
            dedup_map.insert(
                key,
                (id, item_type, ws_id, pinned, blob_sz, nonce_b64, ct_b64),
            );
        }
    }

    Ok((folders, dedup_map))
}

pub(in crate::modules::vault) fn execute_vault_import(
    conn: &Connection,
    dek: &[u8; 32],
    bundle: ParsedImportBundle,
    duplicate_strategy: &str,
    target_folder_id: Option<&str>,
    workspace_id: &str,
) -> Result<VaultImportResultDto, String> {
    let strategy = match duplicate_strategy.trim().to_ascii_lowercase().as_str() {
        "skip" => "skip",
        "overwrite" => "overwrite",
        "keep_both" => "keep_both",
        other => {
            return Err(format!(
                "Unsupported duplicate strategy '{other}' (use 'skip', 'overwrite', or 'keep_both')."
            ))
        }
    };

    let (existing_folders, mut dedup_map) = load_existing_for_import(conn, dek)?;
    let mut folder_name_to_id: HashMap<String, String> = existing_folders
        .into_iter()
        .map(|f| (f.name.trim().to_ascii_lowercase(), f.id))
        .collect();

    let override_folder = target_folder_id
        .map(|s| s.trim())
        .filter(|s| !s.is_empty());

    let now = now_unix();
    let ws_id = workspace_id.trim().to_string();
    let mut created_folders_count = 0usize;
    let mut imported_count = 0usize;
    let mut updated_count = 0usize;
    let mut skipped_count = bundle.skipped_count;

    conn.execute_batch("BEGIN IMMEDIATE;")
        .map_err(|e| format!("tx begin failed: {e}"))?;

    let tx_res: Result<(), String> = (|| {
        // Create missing folders only when preserving imported folder structure
        if override_folder.is_none() {
            for pf in &bundle.folders {
                let clean = match validate_folder_name(&pf.name) {
                    Ok(n) => n,
                    Err(_) => continue,
                };
                let key = clean.to_ascii_lowercase();
                if folder_name_to_id.contains_key(&key) {
                    continue;
                }
                let fid = new_id();
                let fpayload = VaultFolderPayload { name: clean };
                let (fn_b64, fct_b64) = encrypt_folder_payload(dek, &fid, &fpayload)?;
                conn.execute(
                    "INSERT INTO vault_folders (id, nonce, ciphertext, created_at, updated_at)
                     VALUES (?1, ?2, ?3, ?4, ?4)",
                    params![fid, fn_b64, fct_b64, now],
                )
                .map_err(|e| format!("failed to create imported folder: {e}"))?;
                folder_name_to_id.insert(key, fid);
                created_folders_count += 1;
            }
        }

        for item in bundle.items {
            let mut payload = item.payload;
            payload.folder_id = if let Some(ov) = override_folder {
                if ov == "__unfiled__" {
                    String::new()
                } else {
                    ov.to_string()
                }
            } else if !item.folder_name.trim().is_empty() {
                folder_name_to_id
                    .get(&item.folder_name.trim().to_ascii_lowercase())
                    .cloned()
                    .unwrap_or_default()
            } else {
                String::new()
            };

            let dedup_key = build_item_dedup_key(&item.item_type, &payload);
            if let Some((
                existing_id,
                old_type,
                old_ws,
                old_pinned,
                old_blob_sz,
                old_nonce,
                old_ct,
            )) = dedup_map.get(&dedup_key).cloned()
            {
                match strategy {
                    "skip" => {
                        skipped_count += 1;
                        continue;
                    }
                    "overwrite" => {
                        if old_type != "file" {
                            conn.execute(
                                "INSERT INTO vault_item_history (id,item_id,item_type,workspace_id,pinned,blob_size_bytes,nonce,ciphertext,created_at)
                                 VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9)",
                                params![
                                    new_id(),
                                    existing_id,
                                    old_type,
                                    old_ws,
                                    old_pinned,
                                    old_blob_sz,
                                    old_nonce,
                                    old_ct,
                                    now
                                ],
                            )
                            .map_err(|e| format!("failed to snapshot item history: {e}"))?;
                            let _ = conn.execute(
                                "DELETE FROM vault_item_history WHERE id IN (SELECT id FROM vault_item_history WHERE item_id=?1 ORDER BY created_at DESC LIMIT -1 OFFSET 30)",
                                params![existing_id],
                            );
                        }
                        let (nonce_b64, ct_b64) =
                            encrypt_item_payload(dek, &existing_id, &item.item_type, &payload)?;
                        conn.execute(
                            "UPDATE vault_items
                             SET item_type = ?1, pinned = ?2, nonce = ?3, ciphertext = ?4, updated_at = ?5
                             WHERE id = ?6",
                            params![
                                item.item_type,
                                if item.pinned { 1i64 } else { 0i64 },
                                nonce_b64,
                                ct_b64,
                                now,
                                existing_id
                            ],
                        )
                        .map_err(|e| format!("failed to overwrite vault item: {e}"))?;
                        dedup_map.insert(
                            dedup_key,
                            (
                                existing_id,
                                item.item_type,
                                old_ws,
                                if item.pinned { 1 } else { 0 },
                                old_blob_sz,
                                nonce_b64,
                                ct_b64,
                            ),
                        );
                        updated_count += 1;
                        continue;
                    }
                    _ => {
                        // keep_both falls through to insert
                    }
                }
            }

            let new_item_id = new_id();
            let (nonce_b64, ct_b64) =
                encrypt_item_payload(dek, &new_item_id, &item.item_type, &payload)?;
            conn.execute(
                "INSERT INTO vault_items (id, item_type, workspace_id, pinned, blob_rel_path, blob_size_bytes, nonce, ciphertext, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, '', 0, ?5, ?6, ?7, ?7)",
                params![
                    new_item_id,
                    item.item_type,
                    ws_id,
                    if item.pinned { 1i64 } else { 0i64 },
                    nonce_b64,
                    ct_b64,
                    now
                ],
            )
            .map_err(|e| format!("failed to insert imported vault item: {e}"))?;
            dedup_map.insert(
                dedup_key,
                (
                    new_item_id,
                    item.item_type,
                    ws_id.clone(),
                    if item.pinned { 1 } else { 0 },
                    0,
                    nonce_b64,
                    ct_b64,
                ),
            );
            imported_count += 1;
        }

        Ok(())
    })();

    if let Err(e) = tx_res {
        let _ = conn.execute_batch("ROLLBACK;");
        return Err(e);
    }
    conn.execute_batch("COMMIT;")
        .map_err(|e| format!("tx commit failed: {e}"))?;

    Ok(VaultImportResultDto {
        detected_format: bundle.detected_format,
        imported_count,
        updated_count,
        skipped_count,
        created_folders_count,
        warnings: bundle.warnings,
    })
}

#[tauri::command]
pub async fn vault_preview_import(
    app: AppHandle,
    source_path: String,
    format_hint: Option<String>,
) -> Result<VaultImportPreviewDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let content = read_import_file(&source_path)?;
        let bundle = parse_import_content(&content, format_hint.as_deref())?;

        let (existing_folders, dedup_map) = with_vault_db(&state, |conn| {
            let dek = require_dek(&state, conn)?;
            load_existing_for_import(conn, &*dek)
        })?;

        let existing_folder_names: HashSet<String> = existing_folders
            .into_iter()
            .map(|f| f.name.trim().to_ascii_lowercase())
            .collect();

        let mut new_folders = Vec::new();
        let mut seen_new = HashSet::new();
        for pf in &bundle.folders {
            let clean = pf.name.trim();
            if clean.is_empty() {
                continue;
            }
            let lower = clean.to_ascii_lowercase();
            if !existing_folder_names.contains(&lower) && seen_new.insert(lower) {
                new_folders.push(clean.to_string());
            }
        }

        let mut login_count = 0usize;
        let mut note_count = 0usize;
        let mut other_count = 0usize;
        let mut duplicate_count = 0usize;
        let mut sample_items = Vec::with_capacity(bundle.items.len().min(200));

        for item in &bundle.items {
            match item.item_type.as_str() {
                "login" => login_count += 1,
                "note" => note_count += 1,
                _ => other_count += 1,
            }
            let key = build_item_dedup_key(&item.item_type, &item.payload);
            let existing_id = dedup_map.get(&key).map(|entry| entry.0.clone());
            let is_duplicate = existing_id.is_some();
            if is_duplicate {
                duplicate_count += 1;
            }
            if sample_items.len() < 200 {
                sample_items.push(VaultImportPreviewItemDto {
                    item_type: item.item_type.clone(),
                    title: item.payload.title.clone(),
                    username: item.payload.username.clone(),
                    primary_url: item.payload.urls.first().cloned().unwrap_or_default(),
                    folder_name: item.folder_name.clone(),
                    is_duplicate,
                    existing_item_id: existing_id,
                });
            }
        }

        Ok(VaultImportPreviewDto {
            detected_format: bundle.detected_format,
            total_records: bundle.items.len(),
            login_count,
            note_count,
            other_count,
            duplicate_count,
            new_folders,
            skipped_count: bundle.skipped_count,
            warnings: bundle.warnings,
            sample_items,
        })
    })
    .await
    .map_err(|e| format!("vault preview import task failed: {e}"))?
}

#[tauri::command]
pub async fn vault_import_passwords(
    app: AppHandle,
    source_path: String,
    format_hint: Option<String>,
    duplicate_strategy: String,
    target_folder_id: Option<String>,
    workspace_id: Option<String>,
) -> Result<VaultImportResultDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let content = read_import_file(&source_path)?;
        let bundle = parse_import_content(&content, format_hint.as_deref())?;

        with_vault_db(&state, |conn| {
            let dek = require_dek(&state, conn)?;
            execute_vault_import(
                conn,
                &*dek,
                bundle,
                &duplicate_strategy,
                target_folder_id.as_deref(),
                workspace_id.as_deref().unwrap_or(""),
            )
        })
    })
    .await
    .map_err(|e| format!("vault import task failed: {e}"))?
}
