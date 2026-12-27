use std::path::PathBuf;
use std::time::{Duration, Instant};

use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use rusqlite::{params, Connection, OptionalExtension};
use zeroize::Zeroizing;

use crate::core::db::{new_id, AppState};
use crate::core::module_db::ModuleDbRegistry;

use super::crypto::{
    aead_decrypt, aead_encrypt, derive_recovery_wrap_key, generate_recovery_code,
    normalize_recovery_code, random_bytes,
};
use super::dto::{
    VaultFolderDto, VaultFolderPayload, VaultItemDto, VaultItemPayload, VaultMetaRow,
    VaultStatusDto, RECOVERY_KEY_COUNT, VAULT_MODULE_ID,
};

// ============================================================================
// DB & Runtime Helpers (Isolated .aterves/plugin_data/vault/plugin.db)
// ============================================================================

pub(super) fn vault_db_dir(state: &AppState) -> PathBuf {
    ModuleDbRegistry::module_data_dir(state, VAULT_MODULE_ID)
}

pub(super) fn vault_db_path(state: &AppState) -> PathBuf {
    ModuleDbRegistry::db_path(state, VAULT_MODULE_ID)
}

pub(super) fn uninitialized_vault_status() -> VaultStatusDto {
    VaultStatusDto {
        initialized: false,
        unlocked: false,
        vault_id: String::new(),
        item_count: 0,
        recovery_keys_remaining: 0,
        auto_lock_minutes: 15,
        clipboard_clear_seconds: 25,
        lockout_remaining_seconds: 0,
    }
}

pub(super) fn init_vault_schema(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        "
        PRAGMA journal_mode = WAL;
        PRAGMA synchronous = NORMAL;
        PRAGMA busy_timeout = 5000;
        PRAGMA temp_store = MEMORY;
        PRAGMA foreign_keys = ON;

        CREATE TABLE IF NOT EXISTS vault_meta (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            vault_id TEXT NOT NULL,
            kdf_alg TEXT NOT NULL DEFAULT 'argon2id',
            kdf_mem_kib INTEGER NOT NULL DEFAULT 65536,
            kdf_iterations INTEGER NOT NULL DEFAULT 3,
            kdf_parallelism INTEGER NOT NULL DEFAULT 4,
            master_salt TEXT NOT NULL,
            wrapped_dek_nonce TEXT NOT NULL,
            wrapped_dek_ciphertext TEXT NOT NULL,
            auto_lock_minutes INTEGER NOT NULL DEFAULT 15,
            clipboard_clear_seconds INTEGER NOT NULL DEFAULT 25,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS vault_recovery_keys (
            id TEXT PRIMARY KEY,
            salt TEXT NOT NULL,
            nonce TEXT NOT NULL,
            wrapped_dek TEXT NOT NULL,
            created_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS vault_items (
            id TEXT PRIMARY KEY,
            item_type TEXT NOT NULL,
            workspace_id TEXT NOT NULL DEFAULT '',
            pinned INTEGER NOT NULL DEFAULT 0,
            blob_rel_path TEXT NOT NULL DEFAULT '',
            blob_size_bytes INTEGER NOT NULL DEFAULT 0,
            nonce TEXT NOT NULL,
            ciphertext TEXT NOT NULL,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_vault_items_type ON vault_items(item_type, pinned DESC, updated_at DESC);
        CREATE INDEX IF NOT EXISTS idx_vault_items_ws ON vault_items(workspace_id, pinned DESC, updated_at DESC);

        CREATE TABLE IF NOT EXISTS vault_item_history (
            id TEXT PRIMARY KEY,
            item_id TEXT NOT NULL,
            item_type TEXT NOT NULL,
            workspace_id TEXT NOT NULL DEFAULT '',
            pinned INTEGER NOT NULL DEFAULT 0,
            blob_size_bytes INTEGER NOT NULL DEFAULT 0,
            nonce TEXT NOT NULL,
            ciphertext TEXT NOT NULL,
            created_at INTEGER NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_vault_item_history_item ON vault_item_history(item_id, created_at DESC);

        CREATE TABLE IF NOT EXISTS vault_folders (
            id TEXT PRIMARY KEY,
            nonce TEXT NOT NULL,
            ciphertext TEXT NOT NULL,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
        );
        ",
    )
    .map_err(|e| format!("failed to initialize isolated vault.db schema: {e}"))
}

pub(super) fn vault_storage_exists(state: &AppState) -> Result<bool, String> {
    if state.module_dbs.is_open(VAULT_MODULE_ID) {
        return Ok(true);
    }
    if state.current_root_dir().is_none() {
        return Ok(false);
    }
    Ok(vault_db_path(state).is_file())
}

pub(super) fn with_vault_db<T>(
    state: &AppState,
    f: impl FnOnce(&Connection) -> Result<T, String>,
) -> Result<T, String> {
    state
        .module_dbs
        .with_db(state, VAULT_MODULE_ID, init_vault_schema, f)
}

pub(super) fn load_vault_meta(conn: &Connection) -> Result<Option<VaultMetaRow>, String> {
    conn.query_row(
        "SELECT vault_id, kdf_mem_kib, kdf_iterations, kdf_parallelism, master_salt,
                wrapped_dek_nonce, wrapped_dek_ciphertext, auto_lock_minutes, clipboard_clear_seconds
         FROM vault_meta WHERE id = 1",
        [],
        |r| {
            Ok(VaultMetaRow {
                vault_id: r.get(0)?,
                kdf_mem_kib: r.get::<_, i64>(1)? as u32,
                kdf_iterations: r.get::<_, i64>(2)? as u32,
                kdf_parallelism: r.get::<_, i64>(3)? as u32,
                master_salt: r.get(4)?,
                wrapped_dek_nonce: r.get(5)?,
                wrapped_dek_ciphertext: r.get(6)?,
                auto_lock_minutes: r.get(7)?,
                clipboard_clear_seconds: r.get(8)?,
            })
        },
    )
    .optional()
    .map_err(|e| format!("failed to read vault_meta: {e}"))
}

pub(super) fn check_auto_lock(state: &AppState, meta: Option<&VaultMetaRow>) {
    let auto_lock_min = meta.map(|m| m.auto_lock_minutes).unwrap_or(15);
    if auto_lock_min <= 0 {
        return;
    }
    if let Ok(mut guard) = state.vault.lock() {
        if guard.dek.is_some() {
            if let Some(last) = guard.last_activity {
                if last.elapsed() >= Duration::from_secs((auto_lock_min as u64) * 60) {
                    guard.lock();
                }
            }
        }
    }
}

pub(super) fn build_status(state: &AppState, conn: &Connection) -> Result<VaultStatusDto, String> {
    let meta = load_vault_meta(conn)?;
    check_auto_lock(state, meta.as_ref());

    let (unlocked, lockout_remaining_seconds) = {
        let guard = state.vault.lock().map_err(|e| e.to_string())?;
        let rem = guard
            .lockout_until
            .and_then(|until| until.checked_duration_since(Instant::now()))
            .map(|d| d.as_secs().max(1))
            .unwrap_or(0);
        (guard.dek.is_some(), rem)
    };

    let Some(m) = meta else {
        return Ok(uninitialized_vault_status());
    };

    let item_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM vault_items", [], |r| r.get(0))
        .unwrap_or(0);
    let recovery_keys_remaining: i64 = conn
        .query_row("SELECT COUNT(*) FROM vault_recovery_keys", [], |r| r.get(0))
        .unwrap_or(0);

    Ok(VaultStatusDto {
        initialized: true,
        unlocked,
        vault_id: m.vault_id,
        item_count,
        recovery_keys_remaining,
        auto_lock_minutes: m.auto_lock_minutes,
        clipboard_clear_seconds: m.clipboard_clear_seconds,
        lockout_remaining_seconds,
    })
}

pub(super) fn require_dek(
    state: &AppState,
    conn: &Connection,
) -> Result<Zeroizing<[u8; 32]>, String> {
    let meta = load_vault_meta(conn)?;
    if meta.is_none() {
        return Err("VAULT_NOT_INITIALIZED".into());
    }
    check_auto_lock(state, meta.as_ref());

    let mut guard = state.vault.lock().map_err(|e| e.to_string())?;
    let Some(dek) = guard.dek.as_ref() else {
        return Err("VAULT_LOCKED".into());
    };
    let copy = Zeroizing::new(**dek);
    guard.last_activity = Some(Instant::now());
    Ok(copy)
}

pub(super) fn check_rate_limit(state: &AppState) -> Result<(), String> {
    let guard = state.vault.lock().map_err(|e| e.to_string())?;
    if let Some(until) = guard.lockout_until {
        if let Some(rem) = until.checked_duration_since(Instant::now()) {
            return Err(format!(
                "Too many failed attempts. Try again in {}s.",
                rem.as_secs().max(1)
            ));
        }
    }
    Ok(())
}

pub(super) fn record_auth_failure(state: &AppState) {
    if let Ok(mut guard) = state.vault.lock() {
        guard.failed_attempts = guard.failed_attempts.saturating_add(1);
        if guard.failed_attempts >= 3 {
            let exp = (guard.failed_attempts - 3).min(4);
            let secs = (1u64 << exp).min(15);
            guard.lockout_until = Some(Instant::now() + Duration::from_secs(secs));
        }
    }
}

pub(super) fn record_auth_success(state: &AppState, dek: Zeroizing<[u8; 32]>) {
    if let Ok(mut guard) = state.vault.lock() {
        guard.dek = Some(dek);
        guard.unlocked_at = Some(Instant::now());
        guard.last_activity = Some(Instant::now());
        guard.failed_attempts = 0;
        guard.lockout_until = None;
    }
}

pub(super) fn generate_and_store_recovery_keys(
    conn: &Connection,
    vault_id: &str,
    dek: &[u8; 32],
    now: i64,
) -> Result<Vec<String>, String> {
    let mut codes = Vec::with_capacity(RECOVERY_KEY_COUNT);
    conn.execute("DELETE FROM vault_recovery_keys", [])
        .map_err(|e| format!("failed to clear old recovery keys: {e}"))?;

    for _ in 0..RECOVERY_KEY_COUNT {
        let code = generate_recovery_code();
        let norm = normalize_recovery_code(&code)?;
        let rec_id = new_id();
        let salt = random_bytes::<16>();
        let wrap_key = derive_recovery_wrap_key(&norm, &salt)?;
        let aad = format!("aterves-vault-recovery-v1:{vault_id}:{rec_id}");
        let (nonce, wrapped) = aead_encrypt(&wrap_key, dek, aad.as_bytes())?;

        conn.execute(
            "INSERT INTO vault_recovery_keys (id, salt, nonce, wrapped_dek, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            params![
                rec_id,
                BASE64.encode(salt),
                BASE64.encode(nonce),
                BASE64.encode(wrapped),
                now
            ],
        )
        .map_err(|e| format!("failed to store recovery key: {e}"))?;

        codes.push(code);
    }

    Ok(codes)
}

pub(super) fn normalize_item_type(raw: &str) -> Result<String, String> {
    match raw.trim().to_ascii_lowercase().as_str() {
        "login" => Ok("login".into()),
        "api_key" | "apikey" | "env" => Ok("api_key".into()),
        "recovery_key" | "recovery" | "backup_codes" => Ok("recovery_key".into()),
        "note" => Ok("note".into()),
        "license" => Ok("license".into()),
        "file" => Ok("file".into()),
        other => Err(format!("Unsupported vault item type: {other}")),
    }
}

pub(super) fn encrypt_folder_payload(
    dek: &[u8; 32],
    folder_id: &str,
    payload: &VaultFolderPayload,
) -> Result<(String, String), String> {
    let json =
        serde_json::to_vec(payload).map_err(|e| format!("serialize folder payload failed: {e}"))?;
    let aad = format!("aterves-vault-folder-v1:{folder_id}");
    let (nonce, ct) = aead_encrypt(dek, &json, aad.as_bytes())?;
    Ok((BASE64.encode(nonce), BASE64.encode(ct)))
}

pub(super) fn decrypt_folder_row(
    dek: &[u8; 32],
    id: String,
    nonce_b64: &str,
    ct_b64: &str,
    created_at: i64,
    updated_at: i64,
) -> Result<VaultFolderDto, String> {
    let nonce = BASE64
        .decode(nonce_b64)
        .map_err(|_| "corrupt folder nonce".to_string())?;
    let ct = BASE64
        .decode(ct_b64)
        .map_err(|_| "corrupt folder ciphertext".to_string())?;
    let aad = format!("aterves-vault-folder-v1:{id}");
    let pt = aead_decrypt(dek, &nonce, &ct, aad.as_bytes())?;
    let payload: VaultFolderPayload =
        serde_json::from_slice(&pt).map_err(|e| format!("failed to parse vault folder: {e}"))?;
    Ok(VaultFolderDto {
        id,
        name: payload.name,
        created_at,
        updated_at,
    })
}

pub(super) fn validate_folder_name(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("Folder name cannot be empty.".into());
    }
    if trimmed.chars().count() > 80 {
        return Err("Folder name is too long (max 80 characters).".into());
    }
    Ok(trimmed.to_string())
}

pub(super) fn encrypt_item_payload(
    dek: &[u8; 32],
    item_id: &str,
    item_type: &str,
    payload: &VaultItemPayload,
) -> Result<(String, String), String> {
    let json = serde_json::to_vec(payload).map_err(|e| format!("serialize payload failed: {e}"))?;
    let aad = format!("aterves-vault-item-v1:{item_id}:{item_type}");
    let (nonce, ct) = aead_encrypt(dek, &json, aad.as_bytes())?;
    Ok((BASE64.encode(nonce), BASE64.encode(ct)))
}

#[allow(clippy::too_many_arguments)]
pub(super) fn decrypt_item_row(
    dek: &[u8; 32],
    id: String,
    item_type: String,
    workspace_id: String,
    pinned: bool,
    blob_size_bytes: u64,
    nonce_b64: &str,
    ct_b64: &str,
    created_at: i64,
    updated_at: i64,
) -> Result<VaultItemDto, String> {
    let nonce = BASE64
        .decode(nonce_b64)
        .map_err(|_| "corrupt item nonce".to_string())?;
    let ct = BASE64
        .decode(ct_b64)
        .map_err(|_| "corrupt item ciphertext".to_string())?;
    let aad = format!("aterves-vault-item-v1:{id}:{item_type}");
    let pt = aead_decrypt(dek, &nonce, &ct, aad.as_bytes())?;
    let payload: VaultItemPayload =
        serde_json::from_slice(&pt).map_err(|e| format!("failed to parse vault item: {e}"))?;
    Ok(VaultItemDto {
        id,
        item_type,
        workspace_id,
        pinned,
        blob_size_bytes,
        payload,
        created_at,
        updated_at,
    })
}
