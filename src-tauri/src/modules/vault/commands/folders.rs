use rusqlite::{params, OptionalExtension};
use tauri::State;

use crate::core::db::{new_id, now_unix, AppState};

use super::super::db::{
    decrypt_folder_row, decrypt_item_row, encrypt_folder_payload, encrypt_item_payload,
    require_dek, validate_folder_name, with_vault_db,
};
use super::super::dto::{VaultFolderDto, VaultFolderPayload};

#[tauri::command]
pub fn vault_list_folders(state: State<'_, AppState>) -> Result<Vec<VaultFolderDto>, String> {
    with_vault_db(&state, |conn| {
        let dek = require_dek(&state, conn)?;

        let mut stmt = conn
            .prepare("SELECT id, nonce, ciphertext, created_at, updated_at FROM vault_folders")
            .map_err(|e| format!("failed to list vault folders: {e}"))?;

        let rows: Vec<(String, String, String, i64, i64)> = stmt
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)))
            .map_err(|e| e.to_string())?
            .filter_map(Result::ok)
            .collect();

        let mut folders = Vec::with_capacity(rows.len());
        for (id, nonce_b64, ct_b64, created_at, updated_at) in rows {
            let dto = decrypt_folder_row(&*dek, id, &nonce_b64, &ct_b64, created_at, updated_at)?;
            folders.push(dto);
        }

        folders.sort_by(|a, b| {
            a.name
                .to_lowercase()
                .cmp(&b.name.to_lowercase())
                .then_with(|| a.created_at.cmp(&b.created_at))
        });
        Ok(folders)
    })
}

#[tauri::command]
pub fn vault_create_folder(
    state: State<'_, AppState>,
    name: String,
) -> Result<VaultFolderDto, String> {
    let clean_name = validate_folder_name(&name)?;
    with_vault_db(&state, |conn| {
        let dek = require_dek(&state, conn)?;

        let id = new_id();
        let now = now_unix();
        let payload = VaultFolderPayload {
            name: clean_name.clone(),
        };
        let (nonce_b64, ct_b64) = encrypt_folder_payload(&*dek, &id, &payload)?;

        conn.execute(
            "INSERT INTO vault_folders (id, nonce, ciphertext, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?4)",
            params![id, nonce_b64, ct_b64, now],
        )
        .map_err(|e| format!("failed to create vault folder: {e}"))?;

        Ok(VaultFolderDto {
            id,
            name: clean_name,
            created_at: now,
            updated_at: now,
        })
    })
}

#[tauri::command]
pub fn vault_rename_folder(
    state: State<'_, AppState>,
    id: String,
    name: String,
) -> Result<VaultFolderDto, String> {
    let clean_name = validate_folder_name(&name)?;
    with_vault_db(&state, |conn| {
        let dek = require_dek(&state, conn)?;

        let created_at: Option<i64> = conn
            .query_row(
                "SELECT created_at FROM vault_folders WHERE id = ?1",
                params![id],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;

        let Some(created_at) = created_at else {
            return Err("Vault folder not found.".into());
        };

        let now = now_unix();
        let payload = VaultFolderPayload {
            name: clean_name.clone(),
        };
        let (nonce_b64, ct_b64) = encrypt_folder_payload(&*dek, &id, &payload)?;

        conn.execute(
            "UPDATE vault_folders SET nonce = ?1, ciphertext = ?2, updated_at = ?3 WHERE id = ?4",
            params![nonce_b64, ct_b64, now, id],
        )
        .map_err(|e| format!("failed to rename vault folder: {e}"))?;

        Ok(VaultFolderDto {
            id,
            name: clean_name,
            created_at,
            updated_at: now,
        })
    })
}

#[tauri::command]
pub fn vault_delete_folder(state: State<'_, AppState>, id: String) -> Result<u64, String> {
    with_vault_db(&state, |conn| {
        let dek = require_dek(&state, conn)?;
        let now = now_unix();

        // Find and unfile any items currently referencing this folder (never deletes items)
        let mut stmt = conn
            .prepare(
                "SELECT id, item_type, workspace_id, pinned, blob_size_bytes, nonce, ciphertext, created_at, updated_at
                 FROM vault_items",
            )
            .map_err(|e| format!("failed to scan vault items: {e}"))?;
        let rows: Vec<(String, String, String, i64, i64, String, String, i64, i64)> = stmt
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
        drop(stmt);

        let mut reencrypted: Vec<(String, String, String)> = Vec::new();
        for (item_id, item_type, ws_id, pinned, blob_sz, nonce_b64, ct_b64, created_at, updated_at)
            in rows
        {
            if let Ok(mut dto) = decrypt_item_row(
                &*dek,
                item_id.clone(),
                item_type.clone(),
                ws_id,
                pinned != 0,
                blob_sz.max(0) as u64,
                &nonce_b64,
                &ct_b64,
                created_at,
                updated_at,
            ) {
                if dto.payload.folder_id == id {
                    dto.payload.folder_id.clear();
                    let (new_nonce, new_ct) =
                        encrypt_item_payload(&*dek, &item_id, &item_type, &dto.payload)?;
                    reencrypted.push((item_id, new_nonce, new_ct));
                }
            }
        }

        let unfiled_count = reencrypted.len() as u64;

        conn.execute_batch("BEGIN IMMEDIATE;")
            .map_err(|e| format!("tx begin failed: {e}"))?;
        let tx_res: Result<(), String> = (|| {
            for (item_id, new_nonce, new_ct) in reencrypted {
                conn.execute(
                    "UPDATE vault_items SET nonce = ?1, ciphertext = ?2, updated_at = ?3 WHERE id = ?4",
                    params![new_nonce, new_ct, now, item_id],
                )
                .map_err(|e| format!("failed to unfile vault item: {e}"))?;
            }
            conn.execute("DELETE FROM vault_folders WHERE id = ?1", params![id])
                .map_err(|e| format!("failed to delete vault folder: {e}"))?;
            Ok(())
        })();

        if let Err(e) = tx_res {
            let _ = conn.execute_batch("ROLLBACK;");
            return Err(e);
        }
        conn.execute_batch("COMMIT;")
            .map_err(|e| format!("tx commit failed: {e}"))?;

        Ok(unfiled_count)
    })
}
