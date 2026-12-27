use std::fs;

use rusqlite::{params, OptionalExtension};
use tauri::State;

use crate::core::db::{new_id, now_unix, resolve_stored_path, AppState};

use super::super::db::{
    decrypt_item_row, encrypt_item_payload, normalize_item_type, require_dek, with_vault_db,
};
use super::super::dto::{
    CreateVaultItemInput, UpdateVaultItemInput, VaultHistoryDto, VaultItemDto,
};

#[tauri::command]
pub fn vault_list_items(state: State<'_, AppState>) -> Result<Vec<VaultItemDto>, String> {
    with_vault_db(&state, |conn| {
        let dek = require_dek(&state, conn)?;

        let mut stmt = conn
            .prepare(
                "SELECT id, item_type, workspace_id, pinned, blob_size_bytes, nonce, ciphertext, created_at, updated_at
                 FROM vault_items
                 ORDER BY pinned DESC, updated_at DESC",
            )
            .map_err(|e| format!("failed to list vault items: {e}"))?;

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

        let mut items = Vec::with_capacity(rows.len());
        for (id, item_type, ws_id, pinned, blob_sz, nonce_b64, ct_b64, created_at, updated_at) in
            rows
        {
            let dto = decrypt_item_row(
                &*dek,
                id,
                item_type,
                ws_id,
                pinned != 0,
                blob_sz.max(0) as u64,
                &nonce_b64,
                &ct_b64,
                created_at,
                updated_at,
            )?;
            items.push(dto);
        }

        Ok(items)
    })
}

#[tauri::command]
pub fn vault_create_item(
    state: State<'_, AppState>,
    input: CreateVaultItemInput,
) -> Result<VaultItemDto, String> {
    let item_type = normalize_item_type(&input.item_type)?;
    if item_type == "file" {
        return Err("Use vault_import_file or vault_create_text_file for file items.".into());
    }
    with_vault_db(&state, |conn| {
        let dek = require_dek(&state, conn)?;

        let id = new_id();
        let now = now_unix();
        let ws_id = input.workspace_id.unwrap_or_default().trim().to_string();
        let pinned = input.pinned.unwrap_or(false);
        let mut payload = input.payload;
        if payload.title.trim().is_empty() {
            payload.title = "Untitled".into();
        }

        let (nonce_b64, ct_b64) = encrypt_item_payload(&*dek, &id, &item_type, &payload)?;

        conn.execute(
            "INSERT INTO vault_items (id, item_type, workspace_id, pinned, blob_rel_path, blob_size_bytes, nonce, ciphertext, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, '', 0, ?5, ?6, ?7, ?7)",
            params![
                id,
                item_type,
                ws_id,
                if pinned { 1i64 } else { 0i64 },
                nonce_b64,
                ct_b64,
                now
            ],
        )
        .map_err(|e| format!("failed to insert vault item: {e}"))?;

        Ok(VaultItemDto {
            id,
            item_type,
            workspace_id: ws_id,
            pinned,
            blob_size_bytes: 0,
            payload,
            created_at: now,
            updated_at: now,
        })
    })
}

#[tauri::command]
pub fn vault_update_item(
    state: State<'_, AppState>,
    input: UpdateVaultItemInput,
) -> Result<VaultItemDto, String> {
    with_vault_db(&state, |conn| {
        let dek = require_dek(&state, conn)?;

        let existing: Option<(String, String, i64, i64, i64, String, String)> = conn
            .query_row(
                "SELECT item_type, workspace_id, pinned, blob_size_bytes, created_at, nonce, ciphertext FROM vault_items WHERE id = ?1",
                params![input.id],
                |r| {
                    Ok((
                        r.get(0)?,
                        r.get(1)?,
                        r.get(2)?,
                        r.get(3)?,
                        r.get(4)?,
                        r.get(5)?,
                        r.get(6)?,
                    ))
                },
            )
            .optional()
            .map_err(|e| e.to_string())?;

        let Some((cur_type, cur_ws, cur_pinned, blob_sz, created_at, old_nonce, old_ciphertext)) =
            existing
        else {
            return Err("Vault item not found.".into());
        };

        let item_type = if cur_type == "file" {
            "file".to_string()
        } else if let Some(t) = input.item_type {
            normalize_item_type(&t)?
        } else {
            cur_type.clone()
        };
        let ws_id = input
            .workspace_id
            .map(|s| s.trim().to_string())
            .unwrap_or(cur_ws.clone());
        let pinned = input.pinned.unwrap_or(cur_pinned != 0);
        let now = now_unix();

        let mut payload = input.payload;
        if payload.title.trim().is_empty() {
            payload.title = if !payload.file_name.is_empty() {
                payload.file_name.clone()
            } else {
                "Untitled".into()
            };
        }

        let (nonce_b64, ct_b64) = encrypt_item_payload(&*dek, &input.id, &item_type, &payload)?;

        if cur_type != "file" {
            conn.execute(
                "INSERT INTO vault_item_history (id,item_id,item_type,workspace_id,pinned,blob_size_bytes,nonce,ciphertext,created_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9)",
                params![new_id(), input.id, cur_type, cur_ws, cur_pinned, blob_sz, old_nonce, old_ciphertext, now],
            )
            .map_err(|e| format!("failed to save encrypted Vault history: {e}"))?;
            conn.execute(
                "DELETE FROM vault_item_history WHERE id IN (SELECT id FROM vault_item_history WHERE item_id=?1 ORDER BY created_at DESC LIMIT -1 OFFSET 30)",
                params![input.id],
            )
            .map_err(|e| e.to_string())?;
        }

        conn.execute(
            "UPDATE vault_items
             SET item_type = ?1, workspace_id = ?2, pinned = ?3, nonce = ?4, ciphertext = ?5, updated_at = ?6
             WHERE id = ?7",
            params![
                item_type,
                ws_id,
                if pinned { 1i64 } else { 0i64 },
                nonce_b64,
                ct_b64,
                now,
                input.id
            ],
        )
        .map_err(|e| format!("failed to update vault item: {e}"))?;

        Ok(VaultItemDto {
            id: input.id,
            item_type,
            workspace_id: ws_id,
            pinned,
            blob_size_bytes: blob_sz.max(0) as u64,
            payload,
            created_at,
            updated_at: now,
        })
    })
}

#[tauri::command]
pub fn vault_list_item_history(
    state: State<'_, AppState>,
    item_id: String,
) -> Result<Vec<VaultHistoryDto>, String> {
    with_vault_db(&state, |conn| {
        let dek = require_dek(&state, conn)?;
        let mut stmt = conn
            .prepare("SELECT id,item_type,workspace_id,pinned,blob_size_bytes,nonce,ciphertext,created_at FROM vault_item_history WHERE item_id=?1 ORDER BY created_at DESC")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![item_id], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, i64>(3)?,
                    r.get::<_, i64>(4)?,
                    r.get::<_, String>(5)?,
                    r.get::<_, String>(6)?,
                    r.get::<_, i64>(7)?,
                ))
            })
            .map_err(|e| e.to_string())?;
        let mut out = Vec::new();
        for row in rows {
            let (history_id, ty, ws, pin, size, nonce, ct, at) =
                row.map_err(|e| e.to_string())?;
            out.push(VaultHistoryDto {
                id: history_id,
                item: decrypt_item_row(
                    &*dek,
                    item_id.clone(),
                    ty,
                    ws,
                    pin != 0,
                    size.max(0) as u64,
                    &nonce,
                    &ct,
                    at,
                    at,
                )?,
            });
        }
        Ok(out)
    })
}

#[tauri::command]
pub fn vault_restore_item_history(
    state: State<'_, AppState>,
    item_id: String,
    history_id: String,
) -> Result<VaultItemDto, String> {
    with_vault_db(&state, |conn| {
        let dek = require_dek(&state, conn)?;
        let current: Option<(String, String, i64, i64, String, String)> = conn
            .query_row(
                "SELECT item_type,workspace_id,pinned,blob_size_bytes,nonce,ciphertext FROM vault_items WHERE id=?1",
                params![item_id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?)),
            )
            .optional()
            .map_err(|e| e.to_string())?;
        let row: (String, String, i64, i64, String, String, i64) = conn
            .query_row(
                "SELECT item_type,workspace_id,pinned,blob_size_bytes,nonce,ciphertext,created_at FROM vault_item_history WHERE id=?1 AND item_id=?2",
                params![history_id, item_id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?)),
            )
            .map_err(|e| e.to_string())?;
        if let Some((ty, ws, pin, size, nonce, ct)) = current {
            let now = now_unix();
            conn.execute(
                "INSERT INTO vault_item_history(id,item_id,item_type,workspace_id,pinned,blob_size_bytes,nonce,ciphertext,created_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9)",
                params![new_id(), item_id, ty, ws, pin, size, nonce, ct, now],
            )
            .map_err(|e| e.to_string())?;
            conn.execute(
                "DELETE FROM vault_item_history WHERE id IN (SELECT id FROM vault_item_history WHERE item_id=?1 ORDER BY created_at DESC LIMIT -1 OFFSET 30)",
                params![item_id],
            )
            .map_err(|e| e.to_string())?;
        }
        let restored = decrypt_item_row(
            &*dek,
            item_id.clone(),
            row.0.clone(),
            row.1.clone(),
            row.2 != 0,
            row.3.max(0) as u64,
            &row.4,
            &row.5,
            row.6,
            row.6,
        )?;
        let (nonce, ct) = encrypt_item_payload(&*dek, &item_id, &row.0, &restored.payload)?;
        let now = now_unix();
        conn.execute(
            "UPDATE vault_items SET item_type=?1,workspace_id=?2,pinned=?3,nonce=?4,ciphertext=?5,updated_at=?6 WHERE id=?7",
            params![row.0, row.1, row.2, nonce, ct, now, item_id],
        )
        .map_err(|e| e.to_string())?;
        Ok(VaultItemDto {
            updated_at: now,
            ..restored
        })
    })
}

#[tauri::command]
pub fn vault_delete_item(state: State<'_, AppState>, id: String) -> Result<(), String> {
    with_vault_db(&state, |conn| {
        let _ = require_dek(&state, conn)?;

        let blob_rel: Option<String> = conn
            .query_row(
                "SELECT blob_rel_path FROM vault_items WHERE id = ?1",
                params![id],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;

        conn.execute("DELETE FROM vault_items WHERE id = ?1", params![id])
            .map_err(|e| format!("failed to delete vault item: {e}"))?;
        conn.execute(
            "DELETE FROM vault_item_history WHERE item_id = ?1",
            params![id],
        )
        .map_err(|e| format!("failed to delete Vault history: {e}"))?;

        if let Some(rel) = blob_rel {
            if !rel.trim().is_empty() {
                let abs = resolve_stored_path(&rel);
                if abs.is_file() {
                    let _ = fs::remove_file(&abs);
                }
            }
        }

        Ok(())
    })
}
