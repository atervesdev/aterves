use std::fs;
use std::path::PathBuf;
use std::time::Instant;

use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use rusqlite::params;
use tauri::{AppHandle, Manager, State};
use zeroize::Zeroizing;

use crate::core::db::{new_id, now_unix, AppState};

use super::super::crypto::{
    aead_decrypt, aead_encrypt, derive_master_key, derive_recovery_wrap_key,
    format_recovery_kit_text, normalize_recovery_code, random_bytes, unwrap_dek_with_password,
    validate_master_password,
};
use super::super::db::{
    build_status, check_auto_lock, check_rate_limit, generate_and_store_recovery_keys,
    load_vault_meta, record_auth_failure, record_auth_success, require_dek,
    uninitialized_vault_status, vault_db_dir, vault_storage_exists, with_vault_db,
};
use super::super::dto::{
    VaultRecoveryKitDto, VaultStatusDto, KDF_DEFAULT_ITERATIONS, KDF_DEFAULT_MEM_KIB,
    KDF_DEFAULT_PARALLELISM, VAULT_MODULE_ID,
};
use super::super::file_storage::vault_files_dir;

#[tauri::command]
pub fn vault_get_status(state: State<'_, AppState>) -> Result<VaultStatusDto, String> {
    if !vault_storage_exists(&state)? {
        return Ok(uninitialized_vault_status());
    }
    with_vault_db(&state, |conn| build_status(&state, conn))
}

#[tauri::command]
pub async fn vault_setup(
    app: AppHandle,
    master_password: String,
) -> Result<VaultRecoveryKitDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        vault_setup_sync(state, master_password)
    })
    .await
    .map_err(|e| format!("vault setup task failed: {e}"))?
}

fn vault_setup_sync(
    state: State<'_, AppState>,
    master_password: String,
) -> Result<VaultRecoveryKitDto, String> {
    validate_master_password(&master_password)?;
    with_vault_db(&state, |conn| {
        if load_vault_meta(conn)?.is_some() {
            return Err("Vault is already initialized.".into());
        }

        let now = now_unix();
        let vault_id = new_id();
        let master_salt = random_bytes::<16>();
        let dek = Zeroizing::new(random_bytes::<32>());

        let master_key = derive_master_key(
            &master_password,
            &master_salt,
            KDF_DEFAULT_MEM_KIB,
            KDF_DEFAULT_ITERATIONS,
            KDF_DEFAULT_PARALLELISM,
        )?;
        let aad = format!("aterves-vault-dek-v1:{vault_id}");
        let (dek_nonce, wrapped_dek) = aead_encrypt(&master_key, dek.as_ref(), aad.as_bytes())?;

        conn.execute_batch("BEGIN IMMEDIATE;")
            .map_err(|e| format!("tx begin failed: {e}"))?;

        let tx_res: Result<Vec<String>, String> = (|| {
            conn.execute(
                "INSERT INTO vault_meta (
                    id, vault_id, kdf_alg, kdf_mem_kib, kdf_iterations, kdf_parallelism,
                    master_salt, wrapped_dek_nonce, wrapped_dek_ciphertext,
                    auto_lock_minutes, clipboard_clear_seconds, created_at, updated_at
                 ) VALUES (1, ?1, 'argon2id', ?2, ?3, ?4, ?5, ?6, ?7, 15, 25, ?8, ?8)",
                params![
                    vault_id,
                    KDF_DEFAULT_MEM_KIB as i64,
                    KDF_DEFAULT_ITERATIONS as i64,
                    KDF_DEFAULT_PARALLELISM as i64,
                    BASE64.encode(master_salt),
                    BASE64.encode(dek_nonce),
                    BASE64.encode(wrapped_dek),
                    now
                ],
            )
            .map_err(|e| format!("failed to create vault_meta: {e}"))?;

            generate_and_store_recovery_keys(conn, &vault_id, &*dek, now)
        })();

        let recovery_codes = match tx_res {
            Ok(codes) => {
                conn.execute_batch("COMMIT;")
                    .map_err(|e| format!("tx commit failed: {e}"))?;
                codes
            }
            Err(e) => {
                let _ = conn.execute_batch("ROLLBACK;");
                return Err(e);
            }
        };

        record_auth_success(&state, dek);
        let status = build_status(&state, conn)?;
        let recovery_kit_text = format_recovery_kit_text(&vault_id, &recovery_codes, false);

        Ok(VaultRecoveryKitDto {
            status,
            recovery_codes,
            recovery_kit_text,
        })
    })
}

#[tauri::command]
pub async fn vault_unlock(
    app: AppHandle,
    master_password: String,
) -> Result<VaultStatusDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        check_rate_limit(&state)?;
        let meta = with_vault_db(&state, |conn| {
            let Some(meta) = load_vault_meta(conn)? else {
                return Err("Vault is not set up yet.".into());
            };
            Ok(meta)
        })?;

        // Run Argon2id KDF WITHOUT holding the SQLite lock
        match unwrap_dek_with_password(&meta, &master_password) {
            Ok(dek) => {
                record_auth_success(&state, dek);
                with_vault_db(&state, |conn| build_status(&state, conn))
            }
            Err(e) => {
                record_auth_failure(&state);
                Err(e)
            }
        }
    })
    .await
    .map_err(|e| format!("vault unlock task failed: {e}"))?
}

#[tauri::command]
pub fn vault_lock(state: State<'_, AppState>) -> Result<VaultStatusDto, String> {
    if let Ok(mut guard) = state.vault.lock() {
        guard.lock();
    }
    if !vault_storage_exists(&state)? {
        return Ok(uninitialized_vault_status());
    }
    with_vault_db(&state, |conn| build_status(&state, conn))
}

#[tauri::command]
pub fn vault_touch(state: State<'_, AppState>) -> Result<VaultStatusDto, String> {
    if !vault_storage_exists(&state)? {
        return Ok(uninitialized_vault_status());
    }
    with_vault_db(&state, |conn| {
        let meta = load_vault_meta(conn)?;
        check_auto_lock(&state, meta.as_ref());
        if let Ok(mut guard) = state.vault.lock() {
            if guard.dek.is_some() {
                guard.last_activity = Some(Instant::now());
            }
        }
        build_status(&state, conn)
    })
}

#[tauri::command]
pub async fn vault_recover_with_code(
    app: AppHandle,
    recovery_code: String,
    new_master_password: String,
) -> Result<VaultStatusDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        vault_recover_with_code_sync(state, recovery_code, new_master_password)
    })
    .await
    .map_err(|e| format!("vault recovery task failed: {e}"))?
}

fn vault_recover_with_code_sync(
    state: State<'_, AppState>,
    recovery_code: String,
    new_master_password: String,
) -> Result<VaultStatusDto, String> {
    check_rate_limit(&state)?;
    validate_master_password(&new_master_password)?;

    let normalized = match normalize_recovery_code(&recovery_code) {
        Ok(n) => n,
        Err(e) => {
            record_auth_failure(&state);
            return Err(e);
        }
    };

    with_vault_db(&state, |conn| {
        let Some(meta) = load_vault_meta(conn)? else {
            return Err("Vault is not set up yet.".into());
        };

        let mut stmt = conn
            .prepare("SELECT id, salt, nonce, wrapped_dek FROM vault_recovery_keys")
            .map_err(|e| format!("failed to query recovery keys: {e}"))?;
        let rows: Vec<(String, String, String, String)> = stmt
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))
            .map_err(|e| e.to_string())?
            .filter_map(Result::ok)
            .collect();
        drop(stmt);

        let mut matched: Option<(String, Zeroizing<[u8; 32]>)> = None;
        for (rec_id, salt_b64, nonce_b64, wrapped_b64) in rows {
            let (Ok(salt), Ok(nonce), Ok(wrapped)) = (
                BASE64.decode(&salt_b64),
                BASE64.decode(&nonce_b64),
                BASE64.decode(&wrapped_b64),
            ) else {
                continue;
            };
            if let Ok(wrap_key) = derive_recovery_wrap_key(&normalized, &salt) {
                let aad = format!("aterves-vault-recovery-v1:{}:{rec_id}", meta.vault_id);
                if let Ok(pt) = aead_decrypt(&wrap_key, &nonce, &wrapped, aad.as_bytes()) {
                    if pt.len() == 32 {
                        let mut dek = Zeroizing::new([0u8; 32]);
                        dek.copy_from_slice(&pt);
                        matched = Some((rec_id, dek));
                        break;
                    }
                }
            }
        }

        let Some((used_rec_id, dek)) = matched else {
            record_auth_failure(&state);
            return Err("Invalid or already-used Recovery Key.".into());
        };

        // Re-wrap DEK under new Master Password and permanently burn the used recovery key
        let now = now_unix();
        let new_salt = random_bytes::<16>();
        let new_master_key = derive_master_key(
            &new_master_password,
            &new_salt,
            KDF_DEFAULT_MEM_KIB,
            KDF_DEFAULT_ITERATIONS,
            KDF_DEFAULT_PARALLELISM,
        )?;
        let aad = format!("aterves-vault-dek-v1:{}", meta.vault_id);
        let (new_nonce, new_wrapped) =
            aead_encrypt(&new_master_key, dek.as_ref(), aad.as_bytes())?;

        conn.execute_batch("BEGIN IMMEDIATE;")
            .map_err(|e| format!("tx begin failed: {e}"))?;
        let tx_res: Result<(), String> = (|| {
            conn.execute(
                "UPDATE vault_meta
                 SET kdf_mem_kib = ?1, kdf_iterations = ?2, kdf_parallelism = ?3,
                     master_salt = ?4, wrapped_dek_nonce = ?5, wrapped_dek_ciphertext = ?6,
                     updated_at = ?7
                 WHERE id = 1",
                params![
                    KDF_DEFAULT_MEM_KIB as i64,
                    KDF_DEFAULT_ITERATIONS as i64,
                    KDF_DEFAULT_PARALLELISM as i64,
                    BASE64.encode(new_salt),
                    BASE64.encode(new_nonce),
                    BASE64.encode(new_wrapped),
                    now
                ],
            )
            .map_err(|e| format!("failed to update master key: {e}"))?;

            conn.execute(
                "DELETE FROM vault_recovery_keys WHERE id = ?1",
                params![used_rec_id],
            )
            .map_err(|e| format!("failed to burn used recovery key: {e}"))?;
            Ok(())
        })();

        if let Err(e) = tx_res {
            let _ = conn.execute_batch("ROLLBACK;");
            return Err(e);
        }
        conn.execute_batch("COMMIT;")
            .map_err(|e| format!("tx commit failed: {e}"))?;

        record_auth_success(&state, dek);
        build_status(&state, conn)
    })
}

#[tauri::command]
pub fn vault_regenerate_recovery_keys(
    state: State<'_, AppState>,
    current_master_password: String,
) -> Result<VaultRecoveryKitDto, String> {
    with_vault_db(&state, |conn| {
        let _ = require_dek(&state, conn)?;
        let Some(meta) = load_vault_meta(conn)? else {
            return Err("Vault is not initialized.".into());
        };

        // Re-authenticate with current Master Password before rotating recovery keys
        let dek = unwrap_dek_with_password(&meta, &current_master_password)?;
        let now = now_unix();

        conn.execute_batch("BEGIN IMMEDIATE;")
            .map_err(|e| format!("tx begin failed: {e}"))?;
        let codes = match generate_and_store_recovery_keys(conn, &meta.vault_id, &*dek, now) {
            Ok(c) => {
                let _ = conn.execute(
                    "UPDATE vault_meta SET updated_at = ?1 WHERE id = 1",
                    params![now],
                );
                conn.execute_batch("COMMIT;")
                    .map_err(|e| format!("tx commit failed: {e}"))?;
                c
            }
            Err(e) => {
                let _ = conn.execute_batch("ROLLBACK;");
                return Err(e);
            }
        };

        let status = build_status(&state, conn)?;
        let recovery_kit_text = format_recovery_kit_text(&meta.vault_id, &codes, true);

        Ok(VaultRecoveryKitDto {
            status,
            recovery_codes: codes,
            recovery_kit_text,
        })
    })
}

#[tauri::command]
pub async fn vault_change_master_password(
    app: AppHandle,
    current_master_password: String,
    new_master_password: String,
) -> Result<VaultStatusDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        vault_change_master_password_sync(state, current_master_password, new_master_password)
    })
    .await
    .map_err(|e| format!("vault password change task failed: {e}"))?
}

fn vault_change_master_password_sync(
    state: State<'_, AppState>,
    current_master_password: String,
    new_master_password: String,
) -> Result<VaultStatusDto, String> {
    validate_master_password(&new_master_password)?;
    with_vault_db(&state, |conn| {
        let _ = require_dek(&state, conn)?;
        let Some(meta) = load_vault_meta(conn)? else {
            return Err("Vault is not initialized.".into());
        };

        let dek = unwrap_dek_with_password(&meta, &current_master_password)?;
        let now = now_unix();
        let new_salt = random_bytes::<16>();
        let new_master_key = derive_master_key(
            &new_master_password,
            &new_salt,
            KDF_DEFAULT_MEM_KIB,
            KDF_DEFAULT_ITERATIONS,
            KDF_DEFAULT_PARALLELISM,
        )?;
        let aad = format!("aterves-vault-dek-v1:{}", meta.vault_id);
        let (new_nonce, new_wrapped) =
            aead_encrypt(&new_master_key, dek.as_ref(), aad.as_bytes())?;

        conn.execute(
            "UPDATE vault_meta
             SET kdf_mem_kib = ?1, kdf_iterations = ?2, kdf_parallelism = ?3,
                 master_salt = ?4, wrapped_dek_nonce = ?5, wrapped_dek_ciphertext = ?6,
                 updated_at = ?7
             WHERE id = 1",
            params![
                KDF_DEFAULT_MEM_KIB as i64,
                KDF_DEFAULT_ITERATIONS as i64,
                KDF_DEFAULT_PARALLELISM as i64,
                BASE64.encode(new_salt),
                BASE64.encode(new_nonce),
                BASE64.encode(new_wrapped),
                now
            ],
        )
        .map_err(|e| format!("failed to update Master Password: {e}"))?;

        build_status(&state, conn)
    })
}

#[tauri::command]
pub fn vault_update_settings(
    state: State<'_, AppState>,
    auto_lock_minutes: i64,
    clipboard_clear_seconds: i64,
) -> Result<VaultStatusDto, String> {
    with_vault_db(&state, |conn| {
        let _ = require_dek(&state, conn)?;

        let lock_min = auto_lock_minutes.clamp(0, 240);
        let clip_sec = clipboard_clear_seconds.clamp(0, 300);
        let now = now_unix();

        conn.execute(
            "UPDATE vault_meta SET auto_lock_minutes = ?1, clipboard_clear_seconds = ?2, updated_at = ?3 WHERE id = 1",
            params![lock_min, clip_sec, now],
        )
        .map_err(|e| format!("failed to update vault settings: {e}"))?;

        build_status(&state, conn)
    })
}

#[tauri::command]
pub fn vault_save_recovery_kit_file(dest_path: String, content: String) -> Result<(), String> {
    let path = PathBuf::from(dest_path.trim());
    if path.as_os_str().is_empty() {
        return Err("Destination path is empty".into());
    }
    if let Some(parent) = path.parent() {
        if !parent.as_os_str().is_empty() {
            let _ = fs::create_dir_all(parent);
        }
    }
    fs::write(&path, content.as_bytes())
        .map_err(|e| format!("failed to write recovery kit file: {e}"))?;
    Ok(())
}

#[tauri::command]
pub async fn vault_wipe(
    app: AppHandle,
    confirmation: String,
) -> Result<VaultStatusDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        vault_wipe_sync(state, confirmation)
    })
    .await
    .map_err(|e| format!("vault wipe task failed: {e}"))?
}

fn vault_wipe_sync(
    state: State<'_, AppState>,
    confirmation: String,
) -> Result<VaultStatusDto, String> {
    if confirmation.trim() != "WIPE VAULT" {
        return Err("Type WIPE VAULT exactly to confirm permanent erasure.".into());
    }

    // Close & drop isolated vault plugin.db handle before deleting the folder on Windows
    state.module_dbs.close(VAULT_MODULE_ID);

    let db_dir = vault_db_dir(&state);
    if db_dir.is_dir() {
        let _ = fs::remove_dir_all(&db_dir);
    }

    let dir = vault_files_dir(&state);
    if dir.is_dir() {
        let _ = fs::remove_dir_all(&dir);
    }

    if let Ok(mut guard) = state.vault.lock() {
        guard.reset_all();
    }

    Ok(uninitialized_vault_status())
}
