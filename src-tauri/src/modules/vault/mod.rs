use std::fs::{self, File};
use std::io::{BufReader, BufWriter, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, Instant};

use argon2::{Algorithm, Argon2, Params, Version};
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use chacha20poly1305::aead::{Aead, KeyInit, Payload};
use chacha20poly1305::{XChaCha20Poly1305, XNonce};
use hkdf::Hkdf;
use hmac::{Hmac, Mac};
use rand::rngs::OsRng;
use rand::RngCore;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use sha1::Sha1;
use sha2::{Digest, Sha256, Sha512};
use tauri::{AppHandle, Manager, State};
use zeroize::Zeroizing;

use crate::core::db::{new_id, now_unix, resolve_stored_path, AppState};
use crate::core::module_db::{csv_escape, ModuleDbRegistry, PluginDataExportResultDto};

// ============================================================================
// Constants
// ============================================================================

const KDF_DEFAULT_MEM_KIB: u32 = 65_536; // 64 MiB
const KDF_DEFAULT_ITERATIONS: u32 = 3;
const KDF_DEFAULT_PARALLELISM: u32 = 4;
const RECOVERY_KEY_COUNT: usize = 6;
const RECOVERY_KEY_LEN: usize = 32; // 32 Crockford Base32 chars = 160 bits of entropy
const FILE_MAGIC: &[u8; 6] = b"ATVF01";
const FILE_CHUNK_SIZE: usize = 64 * 1024;
const MAX_TEXT_PREVIEW_BYTES: u64 = 1024 * 1024; // 1 MiB
const MAX_IMAGE_PREVIEW_BYTES: u64 = 10 * 1024 * 1024; // 10 MiB

const CROCKFORD_ALPHABET: &[u8; 32] = b"0123456789ABCDEFGHJKMNPQRSTVWXYZ";

static CLIPBOARD_GENERATION: AtomicU64 = AtomicU64::new(0);

// ============================================================================
// DTOs
// ============================================================================

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultStatusDto {
    pub initialized: bool,
    pub unlocked: bool,
    pub vault_id: String,
    pub item_count: i64,
    pub recovery_keys_remaining: i64,
    pub auto_lock_minutes: i64,
    pub clipboard_clear_seconds: i64,
    pub lockout_remaining_seconds: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultRecoveryKitDto {
    pub status: VaultStatusDto,
    pub recovery_codes: Vec<String>,
    pub recovery_kit_text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultEnvEntry {
    pub key: String,
    pub value: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct VaultRecoveryCodeEntry {
    pub code: String,
    #[serde(default)]
    pub used: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct VaultFolderPayload {
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultFolderDto {
    pub id: String,
    pub name: String,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct VaultItemPayload {
    pub title: String,
    #[serde(default)]
    pub folder_id: String,
    #[serde(default)]
    pub username: String,
    #[serde(default)]
    pub password: String,
    #[serde(default)]
    pub urls: Vec<String>,
    #[serde(default)]
    pub totp_secret: String,
    #[serde(default)]
    pub recovery_key: String,
    #[serde(default)]
    pub recovery_codes: Vec<VaultRecoveryCodeEntry>,
    #[serde(default)]
    pub provider: String,
    #[serde(default)]
    pub api_key: String,
    #[serde(default)]
    pub env_entries: Vec<VaultEnvEntry>,
    #[serde(default)]
    pub license_key: String,
    #[serde(default)]
    pub registered_email: String,
    #[serde(default)]
    pub expires_at: String,
    #[serde(default)]
    pub file_name: String,
    #[serde(default)]
    pub file_ext: String,
    #[serde(default)]
    pub mime_type: String,
    #[serde(default)]
    pub original_size_bytes: u64,
    #[serde(default)]
    pub sha256: String,
    #[serde(default)]
    pub notes: String,
    #[serde(default)]
    pub tags: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultItemDto {
    pub id: String,
    pub item_type: String,
    pub workspace_id: String,
    pub pinned: bool,
    pub blob_size_bytes: u64,
    pub payload: VaultItemPayload,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateVaultItemInput {
    pub item_type: String,
    pub workspace_id: Option<String>,
    pub pinned: Option<bool>,
    pub payload: VaultItemPayload,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateVaultItemInput {
    pub id: String,
    pub item_type: Option<String>,
    pub workspace_id: Option<String>,
    pub pinned: Option<bool>,
    pub payload: VaultItemPayload,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultFilePreviewDto {
    pub kind: String, // "text" | "image" | "binary"
    pub file_name: String,
    pub file_ext: String,
    pub mime_type: String,
    pub original_size_bytes: u64,
    pub sha256: String,
    pub text_content: Option<String>,
    pub image_data_url: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TotpCodeDto {
    pub code: String,
    pub period: u64,
    pub remaining_seconds: u64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PasswordGenOptions {
    pub mode: String, // "password" | "passphrase"
    pub length: Option<usize>,
    pub uppercase: Option<bool>,
    pub lowercase: Option<bool>,
    pub digits: Option<bool>,
    pub symbols: Option<bool>,
    pub avoid_ambiguous: Option<bool>,
    pub word_count: Option<usize>,
    pub separator: Option<String>,
    pub capitalize: Option<bool>,
    pub include_number: Option<bool>,
}

struct VaultMetaRow {
    vault_id: String,
    kdf_mem_kib: u32,
    kdf_iterations: u32,
    kdf_parallelism: u32,
    master_salt: String,
    wrapped_dek_nonce: String,
    wrapped_dek_ciphertext: String,
    auto_lock_minutes: i64,
    clipboard_clear_seconds: i64,
}

// ============================================================================
// Crypto Primitives
// ============================================================================

fn random_bytes<const N: usize>() -> [u8; N] {
    let mut buf = [0u8; N];
    OsRng.fill_bytes(&mut buf);
    buf
}

fn derive_master_key(
    password: &str,
    salt: &[u8],
    mem_kib: u32,
    iterations: u32,
    parallelism: u32,
) -> Result<Zeroizing<[u8; 32]>, String> {
    let params = Params::new(mem_kib, iterations, parallelism, Some(32))
        .map_err(|e| format!("invalid Argon2id params: {e}"))?;
    let argon2 = Argon2::new(Algorithm::Argon2id, Version::V0x13, params);
    let mut out = Zeroizing::new([0u8; 32]);
    argon2
        .hash_password_into(password.as_bytes(), salt, out.as_mut())
        .map_err(|e| format!("Argon2id derivation failed: {e}"))?;
    Ok(out)
}

fn aead_encrypt(
    key: &[u8; 32],
    plaintext: &[u8],
    aad: &[u8],
) -> Result<([u8; 24], Vec<u8>), String> {
    let cipher = XChaCha20Poly1305::new(key.into());
    let nonce_bytes = random_bytes::<24>();
    let nonce = XNonce::from_slice(&nonce_bytes);
    let ct = cipher
        .encrypt(nonce, Payload { msg: plaintext, aad })
        .map_err(|_| "encryption failed".to_string())?;
    Ok((nonce_bytes, ct))
}

fn aead_decrypt(
    key: &[u8; 32],
    nonce_bytes: &[u8],
    ciphertext: &[u8],
    aad: &[u8],
) -> Result<Zeroizing<Vec<u8>>, String> {
    if nonce_bytes.len() != 24 {
        return Err("invalid nonce length".into());
    }
    let cipher = XChaCha20Poly1305::new(key.into());
    let nonce = XNonce::from_slice(nonce_bytes);
    let pt = cipher
        .decrypt(nonce, Payload { msg: ciphertext, aad })
        .map_err(|_| "decryption failed".to_string())?;
    Ok(Zeroizing::new(pt))
}

fn generate_recovery_code() -> String {
    let mut chars = Vec::with_capacity(RECOVERY_KEY_LEN);
    let mut raw = [0u8; RECOVERY_KEY_LEN];
    OsRng.fill_bytes(&mut raw);
    for b in raw {
        chars.push(CROCKFORD_ALPHABET[(b & 0x1F) as usize] as char);
    }
    let mut formatted = String::from("ATRV");
    for chunk in chars.chunks(4) {
        formatted.push('-');
        for ch in chunk {
            formatted.push(*ch);
        }
    }
    formatted
}

fn normalize_recovery_code(input: &str) -> Result<String, String> {
    let mut cleaned = String::new();
    for ch in input.trim().chars() {
        if ch == '-' || ch == ' ' || ch == '\t' || ch == '\r' || ch == '\n' {
            continue;
        }
        cleaned.push(ch.to_ascii_uppercase());
    }
    let stripped = cleaned.strip_prefix("ATRV").unwrap_or(&cleaned);
    let mut normalized = String::with_capacity(stripped.len());
    for ch in stripped.chars() {
        let mapped = match ch {
            'O' => '0',
            'I' | 'L' => '1',
            c => c,
        };
        if !CROCKFORD_ALPHABET.contains(&(mapped as u8)) {
            return Err("Recovery key contains invalid characters".into());
        }
        normalized.push(mapped);
    }
    if normalized.len() != RECOVERY_KEY_LEN {
        return Err("Invalid recovery key length".into());
    }
    Ok(normalized)
}

fn derive_recovery_wrap_key(normalized_code: &str, salt: &[u8]) -> Result<Zeroizing<[u8; 32]>, String> {
    let hk = Hkdf::<Sha256>::new(Some(salt), normalized_code.as_bytes());
    let mut out = Zeroizing::new([0u8; 32]);
    hk.expand(b"aterves-vault-recovery-wrap-v1", out.as_mut())
        .map_err(|_| "HKDF expansion failed".to_string())?;
    Ok(out)
}

fn derive_file_subkey(dek: &[u8; 32], salt: &[u8]) -> Result<Zeroizing<[u8; 32]>, String> {
    let hk = Hkdf::<Sha256>::new(Some(salt), dek);
    let mut out = Zeroizing::new([0u8; 32]);
    hk.expand(b"aterves-vault-file-key-v1", out.as_mut())
        .map_err(|_| "file subkey derivation failed".to_string())?;
    Ok(out)
}

fn format_recovery_kit_text(vault_id: &str, codes: &[String], regenerated: bool) -> String {
    let timestamp = chrono::Utc::now().format("%Y-%m-%d %H:%M:%S UTC");
    let header_action = if regenerated {
        "REGENERATED RECOVERY KIT (Previous keys are permanently invalidated)"
    } else {
        "INITIAL RECOVERY KIT"
    };

    let mut lines = vec![
        "========================================================================".to_string(),
        "  ATERVES VAULT — EMERGENCY RECOVERY KIT  //  アテルヴェス金庫・復旧鍵".to_string(),
        "========================================================================".to_string(),
        format!("Status     : {header_action}"),
        format!("Vault ID   : {vault_id}"),
        format!("Generated  : {timestamp}"),
        format!("Key Count  : {} single-use recovery keys (160-bit entropy each)", codes.len()),
        "------------------------------------------------------------------------".to_string(),
        "IMPORTANT — ZERO-KNOWLEDGE ENCRYPTION:".to_string(),
        "  * Store this file offline (USB drive, printed paper, or separate safe).".to_string(),
        "  * Any ONE key below lets you reset a forgotten Master Password.".to_string(),
        "  * Each key is PERMANENTLY BURNED after one use.".to_string(),
        "  * If you forget your Master Password AND lose all keys below,".to_string(),
        "    your Vault data is mathematically unrecoverable.".to_string(),
        "------------------------------------------------------------------------".to_string(),
        String::new(),
    ];

    for (idx, code) in codes.iter().enumerate() {
        lines.push(format!("  [{:02}]  {code}", idx + 1));
    }

    lines.push(String::new());
    lines.push("========================================================================".to_string());
    lines.join("\r\n")
}

// ============================================================================
// Chunked Encrypted File Storage (.aterves/vault_files/<uuid>.enc)
// ============================================================================

fn vault_files_dir(state: &AppState) -> PathBuf {
    state.current_app_data_dir().join("vault_files")
}

fn encrypt_reader_to_blob<R: Read>(
    mut reader: R,
    dest_path: &Path,
    dek: &[u8; 32],
    item_id: &str,
) -> Result<(u64, String), String> {
    if let Some(parent) = dest_path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("failed to create vault_files directory: {e}"))?;
    }

    let file_salt = random_bytes::<16>();
    let nonce_prefix = random_bytes::<20>();
    let subkey = derive_file_subkey(dek, &file_salt)?;
    let cipher = XChaCha20Poly1305::new((&*subkey).into());

    let tmp_path = dest_path.with_extension("enc.tmp");
    let out_file =
        File::create(&tmp_path).map_err(|e| format!("failed to create encrypted blob: {e}"))?;
    let mut writer = BufWriter::new(out_file);

    writer
        .write_all(FILE_MAGIC)
        .map_err(|e| format!("write header failed: {e}"))?;
    writer
        .write_all(&file_salt)
        .map_err(|e| format!("write salt failed: {e}"))?;
    writer
        .write_all(&nonce_prefix)
        .map_err(|e| format!("write nonce prefix failed: {e}"))?;

    let mut hasher = Sha256::new();
    let mut total_plain: u64 = 0;
    let mut chunk_idx: u32 = 0;
    let mut buf = vec![0u8; FILE_CHUNK_SIZE];
    let mut next_buf = vec![0u8; FILE_CHUNK_SIZE];

    let mut curr_len = read_full_chunk(&mut reader, &mut buf)?;
    loop {
        let next_len = if curr_len == FILE_CHUNK_SIZE {
            read_full_chunk(&mut reader, &mut next_buf)?
        } else {
            0
        };
        let is_final: u8 = if next_len == 0 { 1 } else { 0 };

        let slice = &buf[..curr_len];
        hasher.update(slice);
        total_plain += curr_len as u64;

        let mut full_nonce = [0u8; 24];
        full_nonce[..20].copy_from_slice(&nonce_prefix);
        full_nonce[20..24].copy_from_slice(&chunk_idx.to_be_bytes());
        let aad = format!("aterves-vault-file-v1:{item_id}:{chunk_idx}:{is_final}");

        let ct = cipher
            .encrypt(
                XNonce::from_slice(&full_nonce),
                Payload {
                    msg: slice,
                    aad: aad.as_bytes(),
                },
            )
            .map_err(|_| "file chunk encryption failed".to_string())?;

        let ct_len = ct.len() as u32;
        writer
            .write_all(&ct_len.to_le_bytes())
            .map_err(|e| format!("write chunk len failed: {e}"))?;
        writer
            .write_all(&ct)
            .map_err(|e| format!("write chunk failed: {e}"))?;

        if is_final == 1 {
            break;
        }

        std::mem::swap(&mut buf, &mut next_buf);
        curr_len = next_len;
        chunk_idx = chunk_idx
            .checked_add(1)
            .ok_or_else(|| "file too large for chunk counter".to_string())?;
    }

    writer.flush().map_err(|e| format!("flush failed: {e}"))?;
    drop(writer);

    fs::rename(&tmp_path, dest_path).map_err(|e| {
        let _ = fs::remove_file(&tmp_path);
        format!("failed to finalize encrypted blob: {e}")
    })?;

    let digest = hasher.finalize();
    let sha_hex = digest.iter().map(|b| format!("{b:02x}")).collect::<String>();
    Ok((total_plain, sha_hex))
}

fn read_full_chunk<R: Read>(reader: &mut R, buf: &mut [u8]) -> Result<usize, String> {
    let mut filled = 0;
    while filled < buf.len() {
        match reader.read(&mut buf[filled..]) {
            Ok(0) => break,
            Ok(n) => filled += n,
            Err(e) if e.kind() == std::io::ErrorKind::Interrupted => continue,
            Err(e) => return Err(format!("read error: {e}")),
        }
    }
    Ok(filled)
}

fn decrypt_blob_to_writer<W: Write>(
    blob_path: &Path,
    mut writer: W,
    dek: &[u8; 32],
    item_id: &str,
    max_bytes: Option<u64>,
) -> Result<u64, String> {
    let file =
        File::open(blob_path).map_err(|e| format!("encrypted vault file not found: {e}"))?;
    let mut reader = BufReader::new(file);

    let mut magic = [0u8; 6];
    reader
        .read_exact(&mut magic)
        .map_err(|_| "corrupt vault file header".to_string())?;
    if &magic != FILE_MAGIC {
        return Err("unsupported vault file format".into());
    }

    let mut file_salt = [0u8; 16];
    reader
        .read_exact(&mut file_salt)
        .map_err(|_| "corrupt vault file salt".to_string())?;

    let mut nonce_prefix = [0u8; 20];
    reader
        .read_exact(&mut nonce_prefix)
        .map_err(|_| "corrupt vault file nonce".to_string())?;

    let subkey = derive_file_subkey(dek, &file_salt)?;
    let cipher = XChaCha20Poly1305::new((&*subkey).into());

    let mut chunk_idx: u32 = 0;
    let mut total_written: u64 = 0;
    let mut len_buf = [0u8; 4];

    loop {
        reader
            .read_exact(&mut len_buf)
            .map_err(|_| "vault file truncated unexpectedly".to_string())?;
        let ct_len = u32::from_le_bytes(len_buf) as usize;
        if ct_len < 16 || ct_len > FILE_CHUNK_SIZE + 64 {
            return Err("corrupt vault file chunk length".into());
        }
        let mut ct = vec![0u8; ct_len];
        reader
            .read_exact(&mut ct)
            .map_err(|_| "vault file chunk truncated".to_string())?;

        // Peek whether there is another chunk after this one
        let mut peek = [0u8; 1];
        let has_more = match reader.read(&mut peek) {
            Ok(0) => false,
            Ok(1) => true,
            Ok(_) => true,
            Err(e) => return Err(format!("read error: {e}")),
        };
        let is_final: u8 = if has_more { 0 } else { 1 };

        let mut full_nonce = [0u8; 24];
        full_nonce[..20].copy_from_slice(&nonce_prefix);
        full_nonce[20..24].copy_from_slice(&chunk_idx.to_be_bytes());
        let aad = format!("aterves-vault-file-v1:{item_id}:{chunk_idx}:{is_final}");

        let pt = cipher
            .decrypt(
                XNonce::from_slice(&full_nonce),
                Payload {
                    msg: &ct,
                    aad: aad.as_bytes(),
                },
            )
            .map_err(|_| "vault file decryption failed (integrity check mismatch)".to_string())?;

        total_written += pt.len() as u64;
        if let Some(limit) = max_bytes {
            if total_written > limit {
                return Err("file exceeds preview limit".into());
            }
        }
        writer
            .write_all(&pt)
            .map_err(|e| format!("failed to write decrypted data: {e}"))?;

        if !has_more {
            break;
        }

        // Put back the peeked first byte of the next chunk's length
        len_buf[0] = peek[0];
        reader
            .read_exact(&mut len_buf[1..4])
            .map_err(|_| "vault file truncated on next chunk header".to_string())?;
        let next_ct_len = u32::from_le_bytes(len_buf) as usize;
        if next_ct_len < 16 || next_ct_len > FILE_CHUNK_SIZE + 64 {
            return Err("corrupt vault file chunk length".into());
        }
        // Continue with a helper tail read to keep code clean
        chunk_idx = chunk_idx
            .checked_add(1)
            .ok_or_else(|| "chunk index overflow".to_string())?;
        let mut next_ct = vec![0u8; next_ct_len];
        reader
            .read_exact(&mut next_ct)
            .map_err(|_| "vault file chunk truncated".to_string())?;

        // Loop inner chunk chain cleanly
        let mut curr_ct = next_ct;
        loop {
            let mut peek2 = [0u8; 1];
            let more2 = match reader.read(&mut peek2) {
                Ok(0) => false,
                Ok(_) => true,
                Err(e) => return Err(format!("read error: {e}")),
            };
            let fin2: u8 = if more2 { 0 } else { 1 };
            let mut n2 = [0u8; 24];
            n2[..20].copy_from_slice(&nonce_prefix);
            n2[20..24].copy_from_slice(&chunk_idx.to_be_bytes());
            let aad2 = format!("aterves-vault-file-v1:{item_id}:{chunk_idx}:{fin2}");

            let pt2 = cipher
                .decrypt(
                    XNonce::from_slice(&n2),
                    Payload {
                        msg: &curr_ct,
                        aad: aad2.as_bytes(),
                    },
                )
                .map_err(|_| "vault file decryption failed (integrity check mismatch)".to_string())?;

            total_written += pt2.len() as u64;
            if let Some(limit) = max_bytes {
                if total_written > limit {
                    return Err("file exceeds preview limit".into());
                }
            }
            writer
                .write_all(&pt2)
                .map_err(|e| format!("failed to write decrypted data: {e}"))?;

            if !more2 {
                return Ok(total_written);
            }

            len_buf[0] = peek2[0];
            reader
                .read_exact(&mut len_buf[1..4])
                .map_err(|_| "vault file truncated on chunk header".to_string())?;
            let l2 = u32::from_le_bytes(len_buf) as usize;
            if l2 < 16 || l2 > FILE_CHUNK_SIZE + 64 {
                return Err("corrupt vault file chunk length".into());
            }
            curr_ct = vec![0u8; l2];
            reader
                .read_exact(&mut curr_ct)
                .map_err(|_| "vault file chunk truncated".to_string())?;
            chunk_idx = chunk_idx
                .checked_add(1)
                .ok_or_else(|| "chunk index overflow".to_string())?;
        }
    }

    Ok(total_written)
}

// ============================================================================
// DB & Runtime Helpers (Isolated .aterves/plugin_data/vault/plugin.db)
// ============================================================================

const VAULT_MODULE_ID: &str = "vault";

fn vault_db_dir(state: &AppState) -> PathBuf {
    ModuleDbRegistry::module_data_dir(state, VAULT_MODULE_ID)
}

fn vault_db_path(state: &AppState) -> PathBuf {
    ModuleDbRegistry::db_path(state, VAULT_MODULE_ID)
}


fn uninitialized_vault_status() -> VaultStatusDto {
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

fn init_vault_schema(conn: &Connection) -> Result<(), String> {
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

fn vault_storage_exists(state: &AppState) -> Result<bool, String> {
    if state.module_dbs.is_open(VAULT_MODULE_ID) {
        return Ok(true);
    }
    if state.current_root_dir().is_none() {
        return Ok(false);
    }
    Ok(vault_db_path(state).is_file())
}

fn with_vault_db<T>(
    state: &AppState,
    f: impl FnOnce(&Connection) -> Result<T, String>,
) -> Result<T, String> {
    state
        .module_dbs
        .with_db(state, VAULT_MODULE_ID, init_vault_schema, f)
}

fn load_vault_meta(conn: &Connection) -> Result<Option<VaultMetaRow>, String> {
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

fn check_auto_lock(state: &AppState, meta: Option<&VaultMetaRow>) {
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

fn build_status(state: &AppState, conn: &Connection) -> Result<VaultStatusDto, String> {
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

fn require_dek(state: &AppState, conn: &Connection) -> Result<Zeroizing<[u8; 32]>, String> {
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

fn check_rate_limit(state: &AppState) -> Result<(), String> {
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

fn record_auth_failure(state: &AppState) {
    if let Ok(mut guard) = state.vault.lock() {
        guard.failed_attempts = guard.failed_attempts.saturating_add(1);
        if guard.failed_attempts >= 3 {
            let exp = (guard.failed_attempts - 3).min(4);
            let secs = (1u64 << exp).min(15);
            guard.lockout_until = Some(Instant::now() + Duration::from_secs(secs));
        }
    }
}

fn record_auth_success(state: &AppState, dek: Zeroizing<[u8; 32]>) {
    if let Ok(mut guard) = state.vault.lock() {
        guard.dek = Some(dek);
        guard.unlocked_at = Some(Instant::now());
        guard.last_activity = Some(Instant::now());
        guard.failed_attempts = 0;
        guard.lockout_until = None;
    }
}

fn unwrap_dek_with_password(meta: &VaultMetaRow, password: &str) -> Result<Zeroizing<[u8; 32]>, String> {
    let salt = BASE64
        .decode(&meta.master_salt)
        .map_err(|_| "corrupt master salt".to_string())?;
    let nonce = BASE64
        .decode(&meta.wrapped_dek_nonce)
        .map_err(|_| "corrupt dek nonce".to_string())?;
    let ct = BASE64
        .decode(&meta.wrapped_dek_ciphertext)
        .map_err(|_| "corrupt dek ciphertext".to_string())?;

    let master_key = derive_master_key(
        password,
        &salt,
        meta.kdf_mem_kib,
        meta.kdf_iterations,
        meta.kdf_parallelism,
    )?;
    let aad = format!("aterves-vault-dek-v1:{}", meta.vault_id);
    let dek_vec = aead_decrypt(&master_key, &nonce, &ct, aad.as_bytes())
        .map_err(|_| "Incorrect Master Password".to_string())?;
    if dek_vec.len() != 32 {
        return Err("corrupt vault key length".into());
    }
    let mut dek = Zeroizing::new([0u8; 32]);
    dek.copy_from_slice(&dek_vec);
    Ok(dek)
}

fn generate_and_store_recovery_keys(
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

fn validate_master_password(pw: &str) -> Result<(), String> {
    if pw.chars().count() < 10 {
        return Err("Master Password must be at least 10 characters long.".into());
    }
    if pw.len() > 512 {
        return Err("Master Password is too long (max 512 bytes).".into());
    }
    Ok(())
}

fn normalize_item_type(raw: &str) -> Result<String, String> {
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

fn encrypt_folder_payload(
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

fn decrypt_folder_row(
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

fn validate_folder_name(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("Folder name cannot be empty.".into());
    }
    if trimmed.chars().count() > 80 {
        return Err("Folder name is too long (max 80 characters).".into());
    }
    Ok(trimmed.to_string())
}

fn encrypt_item_payload(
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

fn decrypt_item_row(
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

fn infer_mime_and_kind(ext: &str) -> (&'static str, &'static str) {
    match ext.to_ascii_lowercase().as_str() {
        "txt" | "md" | "markdown" | "log" | "csv" | "tsv" | "env" | "ini" | "cfg" | "conf"
        | "toml" | "yaml" | "yml" | "json" | "xml" | "html" | "css" | "js" | "ts" | "tsx"
        | "jsx" | "rs" | "py" | "go" | "sh" | "ps1" | "bat" | "sql" | "pem" | "key" | "pub"
        | "crt" | "cer" | "asc" | "gpg" | "ssh" | "gitignore" | "dockerignore" => {
            ("text/plain; charset=utf-8", "text")
        }
        "png" => ("image/png", "image"),
        "jpg" | "jpeg" => ("image/jpeg", "image"),
        "webp" => ("image/webp", "image"),
        "gif" => ("image/gif", "image"),
        "bmp" => ("image/bmp", "image"),
        "svg" => ("image/svg+xml", "image"),
        "pdf" => ("application/pdf", "binary"),
        "docx" => (
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            "binary",
        ),
        "zip" => ("application/zip", "binary"),
        "p12" | "pfx" => ("application/x-pkcs12", "binary"),
        _ => ("application/octet-stream", "binary"),
    }
}

fn is_probably_utf8_text(bytes: &[u8]) -> bool {
    if bytes.is_empty() {
        return true;
    }
    if bytes.iter().take(4096).any(|&b| b == 0) {
        return false;
    }
    std::str::from_utf8(bytes).is_ok()
}

// ============================================================================
// TOTP (RFC 6238 / RFC 4226)
// ============================================================================

fn decode_base32_rfc4648(input: &str) -> Result<Vec<u8>, String> {
    let mut bits: u64 = 0;
    let mut bit_count: u32 = 0;
    let mut out = Vec::new();
    for ch in input.chars() {
        if ch.is_ascii_whitespace() || ch == '-' || ch == '=' {
            continue;
        }
        let val: u8 = match ch.to_ascii_uppercase() {
            'A'..='Z' => (ch.to_ascii_uppercase() as u8) - b'A',
            '2'..='7' => (ch.to_ascii_uppercase() as u8) - b'2' + 26,
            _ => return Err("Invalid Base32 character in TOTP secret".into()),
        };
        bits = (bits << 5) | (val as u64);
        bit_count += 5;
        if bit_count >= 8 {
            bit_count -= 8;
            out.push(((bits >> bit_count) & 0xFF) as u8);
        }
    }
    if out.is_empty() {
        return Err("Empty TOTP secret".into());
    }
    Ok(out)
}

fn parse_totp_input(raw: &str) -> (String, String, u32, u64) {
    let trimmed = raw.trim();
    let mut secret = trimmed.to_string();
    let mut alg = "SHA1".to_string();
    let mut digits: u32 = 6;
    let mut period: u64 = 30;

    if trimmed.to_ascii_lowercase().starts_with("otpauth://") {
        if let Some((_, query)) = trimmed.split_once('?') {
            for pair in query.split('&') {
                if let Some((k, v)) = pair.split_once('=') {
                    match k.to_ascii_lowercase().as_str() {
                        "secret" => secret = v.to_string(),
                        "algorithm" => alg = v.to_ascii_uppercase(),
                        "digits" => {
                            if let Ok(d) = v.parse::<u32>() {
                                if d == 6 || d == 8 {
                                    digits = d;
                                }
                            }
                        }
                        "period" => {
                            if let Ok(p) = v.parse::<u64>() {
                                if p >= 10 && p <= 300 {
                                    period = p;
                                }
                            }
                        }
                        _ => {}
                    }
                }
            }
        }
    }

    (secret, alg, digits, period)
}

fn compute_totp_at(raw_secret: &str, unix_secs: u64) -> Result<TotpCodeDto, String> {
    let (secret_b32, alg, digits, period) = parse_totp_input(raw_secret);
    let key = decode_base32_rfc4648(&secret_b32)?;
    let counter = unix_secs / period;
    let msg = counter.to_be_bytes();

    let hash: Vec<u8> = match alg.as_str() {
        "SHA256" => {
            let mut mac = <Hmac<Sha256> as Mac>::new_from_slice(&key)
                .map_err(|_| "HMAC init error".to_string())?;
            mac.update(&msg);
            mac.finalize().into_bytes().to_vec()
        }
        "SHA512" => {
            let mut mac = <Hmac<Sha512> as Mac>::new_from_slice(&key)
                .map_err(|_| "HMAC init error".to_string())?;
            mac.update(&msg);
            mac.finalize().into_bytes().to_vec()
        }
        _ => {
            let mut mac = <Hmac<Sha1> as Mac>::new_from_slice(&key)
                .map_err(|_| "HMAC init error".to_string())?;
            mac.update(&msg);
            mac.finalize().into_bytes().to_vec()
        }
    };

    let offset = (hash[hash.len() - 1] & 0x0F) as usize;
    let bin_code: u32 = (((hash[offset] & 0x7F) as u32) << 24)
        | ((hash[offset + 1] as u32) << 16)
        | ((hash[offset + 2] as u32) << 8)
        | (hash[offset + 3] as u32);
    let modulo = 10u32.pow(digits);
    let otp = bin_code % modulo;
    let code = format!("{:0width$}", otp, width = digits as usize);
    let remaining_seconds = period - (unix_secs % period);

    Ok(TotpCodeDto {
        code,
        period,
        remaining_seconds,
    })
}

// ============================================================================
// Password & Passphrase Generator
// ============================================================================

const PASSPHRASE_WORDS: &[&str] = &[
    "amber", "anchor", "anise", "arcade", "arbor", "ash", "atlas", "autumn", "bamboo", "vesper",
    "basalt", "beacon", "birch", "bistro", "brass", "breeze", "bridge", "bronze", "cairn", "camphor",
    "candle", "canopy", "canyon", "carbon", "cedar", "chalk", "cinder", "cipher", "citron", "clay",
    "clover", "cobalt", "coffee", "compass", "copper", "coral", "cotton", "craft", "crane", "creek",
    "cypress", "dawn", "delta", "drift", "dune", "dusk", "echo", "ember", "enamel", "fable",
    "falcon", "fern", "fiddle", "fjord", "flint", "folio", "forest", "forge", "frost", "gable",
    "garden", "garnet", "ginger", "glacier", "glass", "grain", "granite", "grove", "harbor", "hazel",
    "hearth", "indigo", "ink", "iron", "island", "ivory", "jade", "jasmine", "juniper", "kaolin",
    "kelp", "kettle", "kiln", "koto", "lacquer", "lantern", "larch", "laurel", "ledger", "lichen",
    "linen", "lotus", "lumen", "maple", "marble", "marsh", "matcha", "meadow", "mercury", "mica",
    "mist", "monolith", "moss", "moth", "nebula", "nectar", "needle", "nickel", "nocturne", "nori",
    "oak", "obsidian", "ochre", "olive", "onyx", "opal", "orbit", "orchid", "origami", "osprey",
    "otter", "paper", "patina", "pebble", "peony", "pepper", "pewter", "pine", "plaster", "plum",
    "porcelain", "prism", "quartz", "quill", "rain", "raven", "reed", "resin", "ridge", "river",
    "rosemary", "saffron", "sage", "sakura", "sand", "sapphire", "satchel", "satin", "sequoia", "shade",
    "shale", "shell", "shoji", "sienna", "silk", "silver", "slate", "smoke", "sorrel", "sparrow",
    "spruce", "starling", "steel", "stone", "studio", "sumi", "summit", "sundial", "tallow", "tangerine",
    "tatami", "teak", "thistle", "timber", "topaz", "torii", "tsuba", "tundra", "umber", "velvet",
    "verbena", "vermilion", "vessel", "violet", "walnut", "washi", "willow", "wisteria", "yarrow", "zenith",
];

fn rng_usize(max: usize) -> usize {
    if max <= 1 {
        return 0;
    }
    // Rejection sampling for uniform distribution
    let limit = u64::MAX - (u64::MAX % (max as u64));
    loop {
        let mut buf = [0u8; 8];
        OsRng.fill_bytes(&mut buf);
        let val = u64::from_le_bytes(buf);
        if val < limit {
            return (val % (max as u64)) as usize;
        }
    }
}

fn generate_secret_value(opts: &PasswordGenOptions) -> Result<String, String> {
    if opts.mode.eq_ignore_ascii_case("passphrase") {
        let count = opts.word_count.unwrap_or(5).clamp(3, 10);
        let sep = opts.separator.as_deref().unwrap_or("-");
        let capitalize = opts.capitalize.unwrap_or(true);
        let include_num = opts.include_number.unwrap_or(true);
        let num_idx = if include_num { rng_usize(count) } else { usize::MAX };

        let mut words = Vec::with_capacity(count);
        for i in 0..count {
            let raw = PASSPHRASE_WORDS[rng_usize(PASSPHRASE_WORDS.len())];
            let mut w = if capitalize {
                let mut c = raw.chars();
                match c.next() {
                    Some(first) => format!("{}{}", first.to_ascii_uppercase(), c.as_str()),
                    None => String::new(),
                }
            } else {
                raw.to_string()
            };
            if i == num_idx {
                w.push_str(&rng_usize(100).to_string());
            }
            words.push(w);
        }
        return Ok(words.join(sep));
    }

    let length = opts.length.unwrap_or(20).clamp(8, 128);
    let avoid = opts.avoid_ambiguous.unwrap_or(false);
    let use_upper = opts.uppercase.unwrap_or(true);
    let use_lower = opts.lowercase.unwrap_or(true);
    let use_digits = opts.digits.unwrap_or(true);
    let use_symbols = opts.symbols.unwrap_or(true);

    let mut classes: Vec<Vec<char>> = Vec::new();
    let filter_chars = |s: &str| -> Vec<char> {
        s.chars()
            .filter(|c| !avoid || !matches!(c, '0' | 'O' | '1' | 'l' | 'I'))
            .collect()
    };

    if use_upper {
        classes.push(filter_chars("ABCDEFGHIJKLMNOPQRSTUVWXYZ"));
    }
    if use_lower {
        classes.push(filter_chars("abcdefghijklmnopqrstuvwxyz"));
    }
    if use_digits {
        classes.push(filter_chars("0123456789"));
    }
    if use_symbols {
        classes.push(filter_chars("!@#$%^&*()-_=+[]{};:,.?"));
    }

    if classes.is_empty() {
        classes.push(filter_chars("abcdefghijklmnopqrstuvwxyz"));
    }

    let pool: Vec<char> = classes.iter().flatten().copied().collect();
    let mut chars: Vec<char> = Vec::with_capacity(length);

    // Guarantee at least one character from each enabled class
    for class in &classes {
        if chars.len() < length && !class.is_empty() {
            chars.push(class[rng_usize(class.len())]);
        }
    }
    while chars.len() < length {
        chars.push(pool[rng_usize(pool.len())]);
    }

    // Fisher-Yates shuffle
    for i in (1..chars.len()).rev() {
        let j = rng_usize(i + 1);
        chars.swap(i, j);
    }

    Ok(chars.into_iter().collect())
}

// ============================================================================
// Secure Clipboard (Windows Clipboard History & Cloud Sync Exclusion)
// ============================================================================

#[cfg(windows)]
mod win_clipboard {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use std::ptr;

    use windows_sys::Win32::Foundation::HGLOBAL;
    use windows_sys::Win32::System::DataExchange::{
        CloseClipboard, EmptyClipboard, GetClipboardData, OpenClipboard, RegisterClipboardFormatW,
        SetClipboardData,
    };
    use windows_sys::Win32::System::Memory::{GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE};

    const CF_UNICODETEXT: u32 = 13;

    fn to_wide_null(s: &str) -> Vec<u16> {
        OsStr::new(s).encode_wide().chain(std::iter::once(0)).collect()
    }

    unsafe fn alloc_and_copy(bytes: &[u8]) -> Result<HGLOBAL, String> {
        let hmem = GlobalAlloc(GMEM_MOVEABLE, bytes.len());
        if hmem.is_null() {
            return Err("GlobalAlloc failed".into());
        }
        let ptr = GlobalLock(hmem);
        if ptr.is_null() {
            return Err("GlobalLock failed".into());
        }
        ptr::copy_nonoverlapping(bytes.as_ptr(), ptr as *mut u8, bytes.len());
        GlobalUnlock(hmem);
        Ok(hmem)
    }

    unsafe fn set_dword_format(name: &str, value: u32) {
        let wide = to_wide_null(name);
        let fmt = RegisterClipboardFormatW(wide.as_ptr());
        if fmt != 0 {
            if let Ok(hmem) = alloc_and_copy(&value.to_le_bytes()) {
                let _ = SetClipboardData(fmt, hmem);
            }
        }
    }

    pub fn write_secret(text: &str) -> Result<(), String> {
        unsafe {
            // Brief retry in case another app holds the clipboard momentarily
            let mut opened = false;
            for _ in 0..5 {
                if OpenClipboard(ptr::null_mut()) != 0 {
                    opened = true;
                    break;
                }
                std::thread::sleep(std::time::Duration::from_millis(15));
            }
            if !opened {
                return Err("Could not open Windows clipboard".into());
            }

            let res = (|| -> Result<(), String> {
                if EmptyClipboard() == 0 {
                    return Err("EmptyClipboard failed".into());
                }
                let wide = to_wide_null(text);
                let byte_slice = std::slice::from_raw_parts(
                    wide.as_ptr() as *const u8,
                    wide.len() * std::mem::size_of::<u16>(),
                );
                let hmem = alloc_and_copy(byte_slice)?;
                if SetClipboardData(CF_UNICODETEXT, hmem).is_null() {
                    return Err("SetClipboardData failed".into());
                }

                // Prevent Windows Win+V Clipboard History, Cloud Sync, and third-party monitors
                set_dword_format("ExcludeClipboardContentFromMonitorProcessing", 1);
                set_dword_format("CanIncludeInClipboardHistory", 0);
                set_dword_format("CanUploadClipboardDataToCloud", 0);
                Ok(())
            })();

            CloseClipboard();
            res
        }
    }

    pub fn clear_if_matches(expected: &str) {
        unsafe {
            if OpenClipboard(ptr::null_mut()) == 0 {
                return;
            }
            let matches = (|| -> bool {
                let handle = GetClipboardData(CF_UNICODETEXT);
                if handle.is_null() {
                    return false;
                }
                let ptr = GlobalLock(handle) as *const u16;
                if ptr.is_null() {
                    return false;
                }
                let mut len = 0usize;
                while *ptr.add(len) != 0 && len < 1_000_000 {
                    len += 1;
                }
                let slice = std::slice::from_raw_parts(ptr, len);
                let current = String::from_utf16_lossy(slice);
                GlobalUnlock(handle);
                current == expected
            })();

            if matches {
                let _ = EmptyClipboard();
            }
            CloseClipboard();
        }
    }
}

#[cfg(not(windows))]
mod win_clipboard {
    pub fn write_secret(_text: &str) -> Result<(), String> {
        Err("Native secure clipboard is only available on Windows".into())
    }
    pub fn clear_if_matches(_expected: &str) {}
}

// ============================================================================
// Tauri Commands
// ============================================================================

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
        let (new_nonce, new_wrapped) = aead_encrypt(&new_master_key, dek.as_ref(), aad.as_bytes())?;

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
        let (new_nonce, new_wrapped) = aead_encrypt(&new_master_key, dek.as_ref(), aad.as_bytes())?;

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
        for (item_id, item_type, ws_id, pinned, blob_sz, nonce_b64, ct_b64, created_at, updated_at) in
            rows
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
        for (id, item_type, ws_id, pinned, blob_sz, nonce_b64, ct_b64, created_at, updated_at) in rows {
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
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?)),
            )
            .optional()
            .map_err(|e| e.to_string())?;

        let Some((cur_type, cur_ws, cur_pinned, blob_sz, created_at, old_nonce, old_ciphertext)) = existing else {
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
            conn.execute("INSERT INTO vault_item_history (id,item_id,item_type,workspace_id,pinned,blob_size_bytes,nonce,ciphertext,created_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9)", params![new_id(),input.id,cur_type,cur_ws,cur_pinned,blob_sz,old_nonce,old_ciphertext,now]).map_err(|e|format!("failed to save encrypted Vault history: {e}"))?;
            conn.execute("DELETE FROM vault_item_history WHERE id IN (SELECT id FROM vault_item_history WHERE item_id=?1 ORDER BY created_at DESC LIMIT -1 OFFSET 30)",params![input.id]).map_err(|e|e.to_string())?;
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
pub fn vault_list_item_history(state: State<'_, AppState>, item_id: String) -> Result<Vec<VaultHistoryDto>, String> {
    with_vault_db(&state, |conn| {
        let dek=require_dek(&state,conn)?;
        let mut stmt=conn.prepare("SELECT id,item_type,workspace_id,pinned,blob_size_bytes,nonce,ciphertext,created_at FROM vault_item_history WHERE item_id=?1 ORDER BY created_at DESC").map_err(|e|e.to_string())?;
        let rows=stmt.query_map(params![item_id],|r|Ok((r.get::<_,String>(0)?,r.get::<_,String>(1)?,r.get::<_,String>(2)?,r.get::<_,i64>(3)?,r.get::<_,i64>(4)?,r.get::<_,String>(5)?,r.get::<_,String>(6)?,r.get::<_,i64>(7)?))).map_err(|e|e.to_string())?;
        let mut out=Vec::new();
        for row in rows { let (history_id,ty,ws,pin,size,nonce,ct,at)=row.map_err(|e|e.to_string())?; out.push(VaultHistoryDto { id:history_id, item:decrypt_item_row(&*dek,item_id.clone(),ty,ws,pin!=0,size.max(0) as u64,&nonce,&ct,at,at)? }); }
        Ok(out)
    })
}

#[derive(Debug,Clone,Serialize)]
#[serde(rename_all="camelCase")]
pub struct VaultHistoryDto { pub id:String, pub item:VaultItemDto }

#[tauri::command]
pub fn vault_restore_item_history(state: State<'_, AppState>, item_id: String, history_id: String) -> Result<VaultItemDto, String> {
    with_vault_db(&state, |conn| {
        let dek=require_dek(&state,conn)?;
        let current:Option<(String,String,i64,i64,String,String)>=conn.query_row("SELECT item_type,workspace_id,pinned,blob_size_bytes,nonce,ciphertext FROM vault_items WHERE id=?1",params![item_id],|r|Ok((r.get(0)?,r.get(1)?,r.get(2)?,r.get(3)?,r.get(4)?,r.get(5)?))).optional().map_err(|e|e.to_string())?;
        let row:(String,String,i64,i64,String,String,i64)=conn.query_row("SELECT item_type,workspace_id,pinned,blob_size_bytes,nonce,ciphertext,created_at FROM vault_item_history WHERE id=?1 AND item_id=?2",params![history_id,item_id],|r|Ok((r.get(0)?,r.get(1)?,r.get(2)?,r.get(3)?,r.get(4)?,r.get(5)?,r.get(6)?))).map_err(|e|e.to_string())?;
        if let Some((ty,ws,pin,size,nonce,ct))=current { let now=now_unix(); conn.execute("INSERT INTO vault_item_history(id,item_id,item_type,workspace_id,pinned,blob_size_bytes,nonce,ciphertext,created_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9)",params![new_id(),item_id,ty,ws,pin,size,nonce,ct,now]).map_err(|e|e.to_string())?; conn.execute("DELETE FROM vault_item_history WHERE id IN (SELECT id FROM vault_item_history WHERE item_id=?1 ORDER BY created_at DESC LIMIT -1 OFFSET 30)",params![item_id]).map_err(|e|e.to_string())?; }
        let restored=decrypt_item_row(&*dek,item_id.clone(),row.0.clone(),row.1.clone(),row.2!=0,row.3.max(0) as u64,&row.4,&row.5,row.6,row.6)?;
        let (nonce,ct)=encrypt_item_payload(&*dek,&item_id,&row.0,&restored.payload)?;
        let now=now_unix();
        conn.execute("UPDATE vault_items SET item_type=?1,workspace_id=?2,pinned=?3,nonce=?4,ciphertext=?5,updated_at=?6 WHERE id=?7",params![row.0,row.1,row.2,nonce,ct,now,item_id]).map_err(|e|e.to_string())?;
        Ok(VaultItemDto { updated_at:now,..restored })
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
        conn.execute("DELETE FROM vault_item_history WHERE item_id = ?1", params![id])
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

        let Some((item_type, ws_id, pinned, blob_rel, blob_sz, nonce_b64, ct_b64, created_at, updated_at)) = row else {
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

        if inferred_kind == "image" && item.payload.original_size_bytes <= MAX_IMAGE_PREVIEW_BYTES {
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

        let Some((item_type, ws_id, pinned, blob_rel, blob_sz, nonce_b64, ct_b64, created_at, updated_at)) = row else {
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

#[tauri::command]
pub fn vault_copy_secret(state: State<'_, AppState>, secret: String) -> Result<i64, String> {
    let clear_secs = with_vault_db(&state, |conn| {
        let _ = require_dek(&state, conn)?;
        Ok(load_vault_meta(conn)?
            .map(|m| m.clipboard_clear_seconds)
            .unwrap_or(25))
    })?;

    win_clipboard::write_secret(&secret)?;

    let gen_id = CLIPBOARD_GENERATION.fetch_add(1, Ordering::SeqCst) + 1;
    if clear_secs > 0 {
        let secret_copy = Zeroizing::new(secret);
        let delay = Duration::from_secs(clear_secs as u64);
        std::thread::spawn(move || {
            std::thread::sleep(delay);
            if CLIPBOARD_GENERATION.load(Ordering::SeqCst) == gen_id {
                win_clipboard::clear_if_matches(&secret_copy);
            }
        });
    }

    Ok(clear_secs)
}

#[tauri::command]
pub fn vault_generate_totp(secret: String) -> Result<TotpCodeDto, String> {
    let now = now_unix().max(0) as u64;
    compute_totp_at(&secret, now)
}

#[tauri::command]
pub fn vault_generate_password(options: PasswordGenOptions) -> Result<String, String> {
    generate_secret_value(&options)
}

fn build_vault_extra_fields(item: &VaultItemDto) -> Vec<(String, String, u8)> {
    // Returns (name, value, bitwarden_field_type: 0=text, 1=hidden)
    let p = &item.payload;
    let mut fields = Vec::new();
    if !p.provider.trim().is_empty() {
        fields.push(("Provider".into(), p.provider.trim().to_string(), 0));
    }
    if !p.api_key.trim().is_empty() {
        fields.push(("API Key".into(), p.api_key.clone(), 1));
    }
    for env in &p.env_entries {
        if !env.key.trim().is_empty() {
            fields.push((format!("ENV: {}", env.key.trim()), env.value.clone(), 1));
        }
    }
    if !p.license_key.trim().is_empty() {
        fields.push(("License Key".into(), p.license_key.clone(), 1));
    }
    if !p.registered_email.trim().is_empty() {
        fields.push((
            "Registered Email".into(),
            p.registered_email.trim().to_string(),
            0,
        ));
    }
    if !p.expires_at.trim().is_empty() {
        fields.push(("Expires At".into(), p.expires_at.trim().to_string(), 0));
    }
    if !p.recovery_key.trim().is_empty() {
        fields.push(("Recovery Key".into(), p.recovery_key.clone(), 1));
    }
    if !p.recovery_codes.is_empty() {
        let codes = p
            .recovery_codes
            .iter()
            .map(|c| {
                if c.used {
                    format!("{} (used)", c.code)
                } else {
                    c.code.clone()
                }
            })
            .collect::<Vec<_>>()
            .join(", ");
        fields.push(("Recovery Codes".into(), codes, 1));
    }
    if !p.file_name.trim().is_empty() {
        fields.push(("Encrypted File".into(), p.file_name.clone(), 0));
    }
    if !p.sha256.trim().is_empty() {
        fields.push(("File SHA-256".into(), p.sha256.clone(), 0));
    }
    if !p.tags.is_empty() {
        fields.push(("Tags".into(), p.tags.join(", "), 0));
    }
    fields
}

fn format_vault_export_payload(
    format: &str,
    vault_id: &str,
    folders: &[VaultFolderDto],
    items: &[VaultItemDto],
) -> Result<String, String> {
    match format {
        "json" => {
            let doc = serde_json::json!({
                "format": "aterves-vault-export-v1",
                "exportedAt": now_unix(),
                "vaultId": vault_id,
                "folders": folders,
                "items": items,
            });
            serde_json::to_string_pretty(&doc)
                .map_err(|e| format!("failed to serialize Vault JSON export: {e}"))
        }
        "bitwarden_json" => {
            let bw_folders: Vec<serde_json::Value> = folders
                .iter()
                .map(|f| serde_json::json!({ "id": f.id, "name": f.name }))
                .collect();

            let bw_items: Vec<serde_json::Value> = items
                .iter()
                .map(|item| {
                    let p = &item.payload;
                    let extra_fields = build_vault_extra_fields(item);
                    let bw_fields: Vec<serde_json::Value> = extra_fields
                        .into_iter()
                        .map(|(name, value, ftype)| {
                            serde_json::json!({
                                "name": name,
                                "value": value,
                                "type": ftype,
                                "linkedId": serde_json::Value::Null
                            })
                        })
                        .collect();

                    let folder_id_val = if p.folder_id.trim().is_empty() {
                        serde_json::Value::Null
                    } else {
                        serde_json::Value::String(p.folder_id.clone())
                    };
                    let notes_val = if p.notes.trim().is_empty() {
                        serde_json::Value::Null
                    } else {
                        serde_json::Value::String(p.notes.clone())
                    };

                    let mut obj = serde_json::Map::new();
                    obj.insert("id".into(), serde_json::json!(item.id));
                    obj.insert("organizationId".into(), serde_json::Value::Null);
                    obj.insert("folderId".into(), folder_id_val);
                    obj.insert("reprompt".into(), serde_json::json!(0));
                    obj.insert("name".into(), serde_json::json!(p.title));
                    obj.insert("notes".into(), notes_val);
                    obj.insert("favorite".into(), serde_json::json!(item.pinned));
                    if !bw_fields.is_empty() {
                        obj.insert("fields".into(), serde_json::Value::Array(bw_fields));
                    }

                    if item.item_type == "login" {
                        obj.insert("type".into(), serde_json::json!(1));
                        let uris: Vec<serde_json::Value> = p
                            .urls
                            .iter()
                            .filter(|u| !u.trim().is_empty())
                            .map(|u| {
                                serde_json::json!({
                                    "match": serde_json::Value::Null,
                                    "uri": u.trim()
                                })
                            })
                            .collect();
                        let opt_str = |s: &str| -> serde_json::Value {
                            if s.is_empty() {
                                serde_json::Value::Null
                            } else {
                                serde_json::Value::String(s.to_string())
                            }
                        };
                        obj.insert(
                            "login".into(),
                            serde_json::json!({
                                "uris": uris,
                                "username": opt_str(&p.username),
                                "password": opt_str(&p.password),
                                "totp": opt_str(&p.totp_secret),
                            }),
                        );
                    } else {
                        obj.insert("type".into(), serde_json::json!(2));
                        obj.insert("secureNote".into(), serde_json::json!({ "type": 0 }));
                    }

                    serde_json::Value::Object(obj)
                })
                .collect();

            let doc = serde_json::json!({
                "encrypted": false,
                "folders": bw_folders,
                "items": bw_items,
            });
            serde_json::to_string_pretty(&doc)
                .map_err(|e| format!("failed to serialize Bitwarden JSON export: {e}"))
        }
        "bitwarden_csv" => {
            let folder_map: std::collections::HashMap<&str, &str> = folders
                .iter()
                .map(|f| (f.id.as_str(), f.name.as_str()))
                .collect();

            let mut lines = vec![
                "folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp".to_string(),
            ];

            for item in items {
                let p = &item.payload;
                let folder_name = folder_map
                    .get(p.folder_id.as_str())
                    .copied()
                    .unwrap_or("");
                let favorite = if item.pinned { "1" } else { "" };
                let bw_type = if item.item_type == "login" {
                    "login"
                } else {
                    "note"
                };
                let fields_str = build_vault_extra_fields(item)
                    .into_iter()
                    .map(|(k, v, _)| format!("{k}: {v}"))
                    .collect::<Vec<_>>()
                    .join("\n");
                let (uri, user, pass, totp) = if item.item_type == "login" {
                    (
                        p.urls
                            .iter()
                            .map(|u| u.trim())
                            .filter(|u| !u.is_empty())
                            .collect::<Vec<_>>()
                            .join(","),
                        p.username.as_str(),
                        p.password.as_str(),
                        p.totp_secret.as_str(),
                    )
                } else {
                    (String::new(), "", "", "")
                };

                lines.push(
                    [
                        csv_escape(folder_name),
                        csv_escape(favorite),
                        csv_escape(bw_type),
                        csv_escape(&p.title),
                        csv_escape(&p.notes),
                        csv_escape(&fields_str),
                        csv_escape("0"),
                        csv_escape(&uri),
                        csv_escape(user),
                        csv_escape(pass),
                        csv_escape(totp),
                    ]
                    .join(","),
                );
            }

            Ok(lines.join("\r\n"))
        }
        other => Err(format!(
            "Unsupported Vault export format '{other}' (use 'bitwarden_json', 'bitwarden_csv', or 'json')"
        )),
    }
}

#[tauri::command]
pub async fn vault_export_data(
    app: AppHandle,
    master_password: String,
    format: String,
    dest_path: String,
) -> Result<PluginDataExportResultDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let fmt = format.trim().to_ascii_lowercase();
        if !matches!(fmt.as_str(), "bitwarden_json" | "bitwarden_csv" | "json") {
            return Err(format!(
                "Unsupported Vault export format '{fmt}' (use 'bitwarden_json', 'bitwarden_csv', or 'json')"
            ));
        }
        let dest = PathBuf::from(dest_path.trim());
        if dest.as_os_str().is_empty() {
            return Err("Export destination path is empty.".into());
        }

        check_rate_limit(&state)?;
        if !vault_storage_exists(&state)? {
            return Err("Vault is not initialized.".into());
        }

        let meta = with_vault_db(&state, |conn| {
            load_vault_meta(conn)?.ok_or_else(|| "Vault is not initialized.".to_string())
        })?;

        // Always re-verify Master Password (runs Argon2id without holding SQLite lock)
        let dek = match unwrap_dek_with_password(&meta, &master_password) {
            Ok(d) => d,
            Err(e) => {
                record_auth_failure(&state);
                return Err(e);
            }
        };

        let (folders, items) = with_vault_db(&state, |conn| {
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
                    &*dek,
                    id,
                    &nonce_b64,
                    &ct_b64,
                    created_at,
                    updated_at,
                )?);
            }
            folders.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));

            let mut istmt = conn
                .prepare(
                    "SELECT id, item_type, workspace_id, pinned, blob_size_bytes, nonce, ciphertext, created_at, updated_at
                     FROM vault_items
                     ORDER BY pinned DESC, updated_at DESC",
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

            let mut items = Vec::with_capacity(irows.len());
            for (id, item_type, ws_id, pinned, blob_sz, nonce_b64, ct_b64, created_at, updated_at) in
                irows
            {
                items.push(decrypt_item_row(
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
                )?);
            }

            Ok((folders, items))
        })?;

        let output = format_vault_export_payload(&fmt, &meta.vault_id, &folders, &items)?;
        if let Some(parent) = dest.parent() {
            if !parent.as_os_str().is_empty() {
                fs::create_dir_all(parent)
                    .map_err(|e| format!("failed to create export directory: {e}"))?;
            }
        }
        fs::write(&dest, output.as_bytes())
            .map_err(|e| format!("failed to write Vault export file: {e}"))?;

        Ok(PluginDataExportResultDto {
            path: dest.to_string_lossy().to_string(),
            format: fmt,
            record_count: items.len(),
            size_bytes: output.len() as u64,
        })
    })
    .await
    .map_err(|e| format!("vault export task failed: {e}"))?
}

// ============================================================================
// Password Import (Google Password Manager CSV, Bitwarden JSON/CSV, Aterves JSON)
// ============================================================================

const MAX_IMPORT_FILE_BYTES: u64 = 25 * 1024 * 1024; // 25 MiB

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultImportPreviewItemDto {
    pub item_type: String,
    pub title: String,
    pub username: String,
    pub primary_url: String,
    pub folder_name: String,
    pub is_duplicate: bool,
    pub existing_item_id: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultImportPreviewDto {
    pub detected_format: String,
    pub total_records: usize,
    pub login_count: usize,
    pub note_count: usize,
    pub other_count: usize,
    pub duplicate_count: usize,
    pub new_folders: Vec<String>,
    pub skipped_count: usize,
    pub warnings: Vec<String>,
    pub sample_items: Vec<VaultImportPreviewItemDto>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultImportResultDto {
    pub detected_format: String,
    pub imported_count: usize,
    pub updated_count: usize,
    pub skipped_count: usize,
    pub created_folders_count: usize,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone)]
struct ParsedImportFolder {
    name: String,
}

#[derive(Debug, Clone)]
struct ParsedImportItem {
    item_type: String,
    pinned: bool,
    /// Folder name (resolved case-insensitively on import)
    folder_name: String,
    payload: VaultItemPayload,
}

#[derive(Debug, Clone)]
struct ParsedImportBundle {
    detected_format: String,
    folders: Vec<ParsedImportFolder>,
    items: Vec<ParsedImportItem>,
    skipped_count: usize,
    warnings: Vec<String>,
}

fn strip_utf8_bom(s: &str) -> &str {
    s.strip_prefix('\u{feff}').unwrap_or(s)
}

fn parse_rfc4180_csv(input: &str) -> Result<Vec<Vec<String>>, String> {
    let text = strip_utf8_bom(input);
    let bytes = text.as_bytes();
    let mut rows: Vec<Vec<String>> = Vec::new();
    let mut row: Vec<String> = Vec::new();
    let mut field = String::new();
    let mut i = 0usize;
    let mut in_quotes = false;
    let mut chars = text.char_indices().peekable();

    let _ = bytes;
    while let Some((idx, ch)) = chars.next() {
        i = idx;
        if in_quotes {
            if ch == '"' {
                if let Some(&(_, '"')) = chars.peek() {
                    field.push('"');
                    chars.next();
                } else {
                    in_quotes = false;
                }
            } else {
                field.push(ch);
            }
        } else {
            match ch {
                '"' if field.is_empty() => {
                    in_quotes = true;
                }
                ',' => {
                    row.push(std::mem::take(&mut field));
                }
                '\r' => {
                    if let Some(&(_, '\n')) = chars.peek() {
                        chars.next();
                    }
                    row.push(std::mem::take(&mut field));
                    if !(row.len() == 1 && row[0].is_empty()) {
                        rows.push(std::mem::take(&mut row));
                    } else {
                        row.clear();
                    }
                }
                '\n' => {
                    row.push(std::mem::take(&mut field));
                    if !(row.len() == 1 && row[0].is_empty()) {
                        rows.push(std::mem::take(&mut row));
                    } else {
                        row.clear();
                    }
                }
                other => {
                    field.push(other);
                }
            }
        }
    }
    let _ = i;

    if in_quotes {
        return Err("Malformed CSV: unterminated quoted field.".into());
    }

    if !field.is_empty() || !row.is_empty() {
        row.push(field);
        if !(row.len() == 1 && row[0].is_empty()) {
            rows.push(row);
        }
    }

    Ok(rows)
}

fn extract_totp_secret(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    if trimmed.to_ascii_lowercase().starts_with("otpauth://") {
        if let Some(q_idx) = trimmed.find('?') {
            let query = &trimmed[q_idx + 1..];
            for part in query.split('&') {
                if let Some((k, v)) = part.split_once('=') {
                    if k.eq_ignore_ascii_case("secret") {
                        return v.trim().to_string();
                    }
                }
            }
        }
    }
    trimmed.to_string()
}

fn primary_url_host(urls: &[String]) -> String {
    let Some(first) = urls.iter().map(|u| u.trim()).find(|u| !u.is_empty()) else {
        return String::new();
    };
    let without_scheme = first
        .strip_prefix("https://")
        .or_else(|| first.strip_prefix("http://"))
        .or_else(|| {
            first
                .find("://")
                .map(|idx| &first[idx + 3..])
        })
        .unwrap_or(first);
    let host_part = without_scheme
        .split(['/', '?', '#'])
        .next()
        .unwrap_or(without_scheme);
    host_part
        .trim()
        .trim_start_matches("www.")
        .to_ascii_lowercase()
}

fn build_item_dedup_key(item_type: &str, payload: &VaultItemPayload) -> String {
    let title = payload.title.trim().to_ascii_lowercase();
    if item_type == "login" {
        let user = payload.username.trim().to_ascii_lowercase();
        let host = primary_url_host(&payload.urls);
        format!("login|{title}|{user}|{host}")
    } else {
        format!("{}|{title}", item_type.trim().to_ascii_lowercase())
    }
}

fn apply_bitwarden_extra_fields(
    item_type: &mut String,
    payload: &mut VaultItemPayload,
    fields: &[(String, String)],
) {
    let mut has_api = false;
    let mut has_license = false;
    let mut has_recovery = false;

    for (raw_name, value) in fields {
        let name = raw_name.trim();
        let lower = name.to_ascii_lowercase();
        if lower == "provider" {
            payload.provider = value.trim().to_string();
        } else if lower == "api key" {
            payload.api_key = value.clone();
            has_api = true;
        } else if let Some(env_key) = name.strip_prefix("ENV: ").or_else(|| name.strip_prefix("env: ")) {
            let ek = env_key.trim();
            if !ek.is_empty() {
                payload.env_entries.push(VaultEnvEntry {
                    key: ek.to_string(),
                    value: value.clone(),
                });
                has_api = true;
            }
        } else if lower == "license key" {
            payload.license_key = value.clone();
            has_license = true;
        } else if lower == "registered email" {
            payload.registered_email = value.trim().to_string();
        } else if lower == "expires at" {
            payload.expires_at = value.trim().to_string();
        } else if lower == "recovery key" {
            payload.recovery_key = value.clone();
            has_recovery = true;
        } else if lower == "recovery codes" {
            let codes: Vec<VaultRecoveryCodeEntry> = value
                .split(',')
                .map(|c| c.trim())
                .filter(|c| !c.is_empty())
                .map(|c| {
                    if let Some(stripped) = c.strip_suffix("(used)") {
                        VaultRecoveryCodeEntry {
                            code: stripped.trim().to_string(),
                            used: true,
                        }
                    } else {
                        VaultRecoveryCodeEntry {
                            code: c.to_string(),
                            used: false,
                        }
                    }
                })
                .collect();
            if !codes.is_empty() {
                payload.recovery_codes = codes;
                has_recovery = true;
            }
        } else if lower == "tags" {
            let tags: Vec<String> = value
                .split(',')
                .map(|t| t.trim().to_string())
                .filter(|t| !t.is_empty())
                .collect();
            if !tags.is_empty() {
                payload.tags = tags;
            }
        } else if lower == "encrypted file" || lower == "file sha-256" {
            // Skip read-only file metadata exported from Aterves
        } else if !name.is_empty() && !value.is_empty() {
            let line = format!("{name}: {value}");
            if payload.notes.is_empty() {
                payload.notes = line;
            } else {
                payload.notes.push('\n');
                payload.notes.push_str(&line);
            }
        }
    }

    if *item_type == "note" {
        if has_api {
            *item_type = "api_key".into();
        } else if has_license {
            *item_type = "license".into();
        } else if has_recovery {
            *item_type = "recovery_key".into();
        }
    }
}

fn detect_import_format(content: &str, format_hint: Option<&str>) -> Result<String, String> {
    let hint = format_hint
        .map(|s| s.trim().to_ascii_lowercase())
        .unwrap_or_else(|| "auto".into());
    if !hint.is_empty() && hint != "auto" {
        return match hint.as_str() {
            "bitwarden_json" | "bitwarden_csv" | "browser_csv" | "aterves_json" => Ok(hint),
            other => Err(format!(
                "Unsupported import format '{other}' (use 'auto', 'bitwarden_json', 'bitwarden_csv', 'browser_csv', or 'aterves_json')."
            )),
        };
    }

    let trimmed = strip_utf8_bom(content).trim_start();
    if trimmed.is_empty() {
        return Err("The selected import file is empty.".into());
    }

    if trimmed.starts_with('{') {
        let val: serde_json::Value = serde_json::from_str(trimmed)
            .map_err(|e| format!("Invalid JSON import file: {e}"))?;
        if val.get("format").and_then(|v| v.as_str()) == Some("aterves-vault-export-v1") {
            return Ok("aterves_json".into());
        }
        if val.get("encrypted").and_then(|v| v.as_bool()) == Some(true) {
            return Err("Encrypted Bitwarden JSON exports are not supported yet. Please export an unencrypted JSON or CSV file and try again.".into());
        }
        if val.get("items").and_then(|v| v.as_array()).is_some() {
            return Ok("bitwarden_json".into());
        }
        return Err("Unrecognized JSON structure. Expected a Bitwarden JSON export or Aterves Vault JSON backup.".into());
    }

    let rows = parse_rfc4180_csv(trimmed)?;
    let Some(header) = rows.first() else {
        return Err("The selected CSV file has no header row.".into());
    };
    let cols: Vec<String> = header
        .iter()
        .map(|c| c.trim().to_ascii_lowercase())
        .collect();

    if cols.iter().any(|c| c == "login_username") && cols.iter().any(|c| c == "login_password") {
        return Ok("bitwarden_csv".into());
    }
    if cols.iter().any(|c| c == "password" || c == "pass")
        && cols.iter().any(|c| {
            matches!(
                c.as_str(),
                "url" | "origin" | "uri" | "login_uri" | "username" | "user" | "email" | "name" | "title"
            )
        })
    {
        return Ok("browser_csv".into());
    }

    Err("Unrecognized CSV format. Expected a Google Password Manager / Chrome CSV, Firefox CSV, Safari CSV, or Bitwarden CSV export.".into())
}

fn parse_aterves_json(content: &str) -> Result<ParsedImportBundle, String> {
    let trimmed = strip_utf8_bom(content).trim_start();
    let doc: serde_json::Value = serde_json::from_str(trimmed)
        .map_err(|e| format!("Invalid Aterves Vault JSON: {e}"))?;
    if doc.get("format").and_then(|v| v.as_str()) != Some("aterves-vault-export-v1") {
        return Err("This file is not an Aterves Vault export (aterves-vault-export-v1).".into());
    }

    let folders: Vec<VaultFolderDto> = doc
        .get("folders")
        .cloned()
        .map(serde_json::from_value)
        .transpose()
        .map_err(|e| format!("Invalid folders array in Aterves Vault JSON: {e}"))?
        .unwrap_or_default();

    let raw_items: Vec<VaultItemDto> = doc
        .get("items")
        .cloned()
        .map(serde_json::from_value)
        .transpose()
        .map_err(|e| format!("Invalid items array in Aterves Vault JSON: {e}"))?
        .unwrap_or_default();

    let mut folder_id_to_name = std::collections::HashMap::new();
    let parsed_folders: Vec<ParsedImportFolder> = folders
        .into_iter()
        .filter(|f| !f.name.trim().is_empty())
        .map(|f| {
            let clean = f.name.trim().to_string();
            folder_id_to_name.insert(f.id.clone(), clean.clone());
            ParsedImportFolder {
                name: clean,
            }
        })
        .collect();

    let mut items = Vec::with_capacity(raw_items.len());
    let mut skipped_count = 0usize;
    let mut skipped_files = 0usize;
    let mut warnings = Vec::new();

    for it in raw_items {
        let Ok(item_type) = normalize_item_type(&it.item_type) else {
            skipped_count += 1;
            continue;
        };
        if item_type == "file" {
            skipped_count += 1;
            skipped_files += 1;
            continue;
        }
        let mut payload = it.payload;
        let folder_name = folder_id_to_name
            .get(payload.folder_id.trim())
            .cloned()
            .unwrap_or_default();
        payload.folder_id.clear();
        if payload.title.trim().is_empty() {
            payload.title = primary_url_host(&payload.urls);
            if payload.title.is_empty() {
                payload.title = "Untitled".into();
            }
        }
        payload.totp_secret = extract_totp_secret(&payload.totp_secret);
        items.push(ParsedImportItem {
            item_type,
            pinned: it.pinned,
            folder_name,
            payload,
        });
    }

    if skipped_files > 0 {
        warnings.push(format!(
            "Skipped {skipped_files} encrypted file metadata record(s); Aterves JSON exports do not include binary .enc file blobs."
        ));
    }

    Ok(ParsedImportBundle {
        detected_format: "aterves_json".into(),
        folders: parsed_folders,
        items,
        skipped_count,
        warnings,
    })
}

fn parse_bitwarden_json(content: &str) -> Result<ParsedImportBundle, String> {
    let trimmed = strip_utf8_bom(content).trim_start();
    let doc: serde_json::Value = serde_json::from_str(trimmed)
        .map_err(|e| format!("Invalid Bitwarden JSON: {e}"))?;

    if doc.get("encrypted").and_then(|v| v.as_bool()) == Some(true) {
        return Err("Encrypted Bitwarden JSON exports are not supported yet. Please export an unencrypted JSON or CSV file and try again.".into());
    }

    let Some(raw_items) = doc.get("items").and_then(|v| v.as_array()) else {
        return Err("Bitwarden JSON is missing an 'items' array.".into());
    };

    let mut folder_id_to_name = std::collections::HashMap::new();
    let mut parsed_folders = Vec::new();
    if let Some(raw_folders) = doc.get("folders").and_then(|v| v.as_array()) {
        for rf in raw_folders {
            let id = rf
                .get("id")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .to_string();
            let name = rf
                .get("name")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .to_string();
            if !name.is_empty() {
                if !id.is_empty() {
                    folder_id_to_name.insert(id.clone(), name.clone());
                }
                parsed_folders.push(ParsedImportFolder { name });
            }
        }
    }

    let mut items = Vec::with_capacity(raw_items.len());
    let mut skipped_count = 0usize;
    let mut warnings = Vec::new();
    let mut skipped_other_types = 0usize;

    for ri in raw_items {
        let bw_type = ri.get("type").and_then(|v| v.as_i64()).unwrap_or(1);
        let mut item_type = match bw_type {
            1 => "login".to_string(),
            2 => "note".to_string(),
            3 | 4 => {
                // Card (3) or Identity (4) -> import as secure note so no data is lost
                "note".to_string()
            }
            _ => {
                skipped_count += 1;
                skipped_other_types += 1;
                continue;
            }
        };

        let title = ri
            .get("name")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        let notes = ri
            .get("notes")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let pinned = ri
            .get("favorite")
            .and_then(|v| v.as_bool())
            .unwrap_or(false);
        let folder_id = ri
            .get("folderId")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim();
        let folder_name = folder_id_to_name
            .get(folder_id)
            .cloned()
            .unwrap_or_default();

        let mut payload = VaultItemPayload {
            title,
            notes,
            ..Default::default()
        };

        if bw_type == 1 {
            if let Some(login) = ri.get("login").and_then(|v| v.as_object()) {
                payload.username = login
                    .get("username")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string();
                payload.password = login
                    .get("password")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string();
                payload.totp_secret = login
                    .get("totp")
                    .and_then(|v| v.as_str())
                    .map(extract_totp_secret)
                    .unwrap_or_default();
                if let Some(uris) = login.get("uris").and_then(|v| v.as_array()) {
                    for u in uris {
                        if let Some(uri_str) = u.get("uri").and_then(|v| v.as_str()) {
                            let clean = uri_str.trim();
                            if !clean.is_empty() {
                                payload.urls.push(clean.to_string());
                            }
                        }
                    }
                }
            }
        }

        if let Some(raw_fields) = ri.get("fields").and_then(|v| v.as_array()) {
            let pairs: Vec<(String, String)> = raw_fields
                .iter()
                .filter_map(|f| {
                    let k = f.get("name").and_then(|v| v.as_str())?.to_string();
                    let v = f
                        .get("value")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string();
                    Some((k, v))
                })
                .collect();
            apply_bitwarden_extra_fields(&mut item_type, &mut payload, &pairs);
        }

        if payload.title.trim().is_empty() {
            let host = primary_url_host(&payload.urls);
            payload.title = if !host.is_empty() {
                host
            } else {
                "Untitled".into()
            };
        }

        items.push(ParsedImportItem {
            item_type,
            pinned,
            folder_name,
            payload,
        });
    }

    if skipped_other_types > 0 {
        warnings.push(format!(
            "Skipped {skipped_other_types} unsupported Bitwarden item(s)."
        ));
    }

    Ok(ParsedImportBundle {
        detected_format: "bitwarden_json".into(),
        folders: parsed_folders,
        items,
        skipped_count,
        warnings,
    })
}

fn parse_bitwarden_csv(content: &str) -> Result<ParsedImportBundle, String> {
    let rows = parse_rfc4180_csv(content)?;
    if rows.is_empty() {
        return Err("Bitwarden CSV is empty.".into());
    }

    let header: std::collections::HashMap<String, usize> = rows[0]
        .iter()
        .enumerate()
        .map(|(idx, h)| (h.trim().to_ascii_lowercase(), idx))
        .collect();

    let get_col = |row: &[String], name: &str| -> String {
        header
            .get(name)
            .and_then(|&idx| row.get(idx))
            .map(|s| s.clone())
            .unwrap_or_default()
    };

    let mut folder_seen = std::collections::HashSet::new();
    let mut parsed_folders = Vec::new();
    let mut items = Vec::new();
    let mut skipped_count = 0usize;

    for row in rows.iter().skip(1) {
        let folder_name = get_col(row, "folder").trim().to_string();
        let favorite_raw = get_col(row, "favorite");
        let pinned = matches!(
            favorite_raw.trim().to_ascii_lowercase().as_str(),
            "1" | "true" | "yes"
        );
        let type_raw = get_col(row, "type").trim().to_ascii_lowercase();
        let mut item_type = if type_raw == "note" || type_raw == "securenote" || type_raw == "secure_note" {
            "note".to_string()
        } else {
            "login".to_string()
        };

        let title = get_col(row, "name").trim().to_string();
        let notes = get_col(row, "notes");
        let fields_raw = get_col(row, "fields");
        let uri_raw = get_col(row, "login_uri");
        let username = get_col(row, "login_username");
        let password = get_col(row, "login_password");
        let totp = extract_totp_secret(&get_col(row, "login_totp"));

        let urls: Vec<String> = uri_raw
            .split([',', '\n', ';'])
            .map(|u| u.trim().to_string())
            .filter(|u| !u.is_empty())
            .collect();

        if title.is_empty()
            && username.trim().is_empty()
            && password.is_empty()
            && urls.is_empty()
            && notes.trim().is_empty()
            && fields_raw.trim().is_empty()
        {
            skipped_count += 1;
            continue;
        }

        if !folder_name.is_empty() {
            let key = folder_name.to_ascii_lowercase();
            if folder_seen.insert(key) {
                parsed_folders.push(ParsedImportFolder {
                    name: folder_name.clone(),
                });
            }
        }

        let mut payload = VaultItemPayload {
            title,
            username,
            password,
            urls,
            totp_secret: totp,
            notes,
            ..Default::default()
        };

        if !fields_raw.trim().is_empty() {
            let mut pairs = Vec::new();
            for line in fields_raw.lines() {
                if let Some((k, v)) = line.split_once(':') {
                    pairs.push((k.trim().to_string(), v.trim().to_string()));
                }
            }
            apply_bitwarden_extra_fields(&mut item_type, &mut payload, &pairs);
        }

        if payload.title.trim().is_empty() {
            let host = primary_url_host(&payload.urls);
            payload.title = if !host.is_empty() {
                host
            } else {
                "Untitled".into()
            };
        }

        items.push(ParsedImportItem {
            item_type,
            pinned,
            folder_name,
            payload,
        });
    }

    Ok(ParsedImportBundle {
        detected_format: "bitwarden_csv".into(),
        folders: parsed_folders,
        items,
        skipped_count,
        warnings: Vec::new(),
    })
}

fn parse_browser_csv(content: &str) -> Result<ParsedImportBundle, String> {
    let rows = parse_rfc4180_csv(content)?;
    if rows.is_empty() {
        return Err("CSV file is empty.".into());
    }

    let header: std::collections::HashMap<String, usize> = rows[0]
        .iter()
        .enumerate()
        .map(|(idx, h)| (h.trim().to_ascii_lowercase(), idx))
        .collect();

    let find_col = |aliases: &[&str]| -> Option<usize> {
        aliases.iter().find_map(|a| header.get(*a).copied())
    };

    let idx_title = find_col(&["name", "title", "account", "website"]);
    let idx_url = find_col(&["url", "origin", "uri", "login_uri", "website"]);
    let idx_user = find_col(&["username", "user", "email", "login_username", "login"]);
    let idx_pass = find_col(&["password", "pass", "login_password"]);
    let idx_notes = find_col(&["note", "notes", "comment", "comments", "extra"]);
    let idx_totp = find_col(&["otpauth", "totp", "login_totp", "otp"]);
    let idx_folder = find_col(&["folder", "group", "category"]);

    if idx_pass.is_none() {
        return Err("CSV is missing a 'password' column.".into());
    }

    let get_opt = |row: &[String], idx: Option<usize>| -> String {
        idx.and_then(|i| row.get(i))
            .cloned()
            .unwrap_or_default()
    };

    let mut folder_seen = std::collections::HashSet::new();
    let mut parsed_folders = Vec::new();
    let mut items = Vec::new();
    let mut skipped_count = 0usize;

    for row in rows.iter().skip(1) {
        let mut title = get_opt(row, idx_title).trim().to_string();
        let url_raw = get_opt(row, idx_url).trim().to_string();
        let username = get_opt(row, idx_user);
        let password = get_opt(row, idx_pass);
        let notes = get_opt(row, idx_notes);
        let totp_secret = extract_totp_secret(&get_opt(row, idx_totp));
        let folder_name = get_opt(row, idx_folder).trim().to_string();

        let urls: Vec<String> = if url_raw.is_empty() {
            Vec::new()
        } else {
            vec![url_raw]
        };

        if title.is_empty() && username.trim().is_empty() && password.is_empty() && urls.is_empty() {
            skipped_count += 1;
            continue;
        }

        if title.is_empty() {
            let host = primary_url_host(&urls);
            title = if !host.is_empty() {
                host
            } else {
                "Untitled".into()
            };
        }

        if !folder_name.is_empty() {
            let key = folder_name.to_ascii_lowercase();
            if folder_seen.insert(key) {
                parsed_folders.push(ParsedImportFolder {
                    name: folder_name.clone(),
                });
            }
        }

        items.push(ParsedImportItem {
            item_type: "login".into(),
            pinned: false,
            folder_name,
            payload: VaultItemPayload {
                title,
                username,
                password,
                urls,
                totp_secret,
                notes,
                ..Default::default()
            },
        });
    }

    Ok(ParsedImportBundle {
        detected_format: "browser_csv".into(),
        folders: parsed_folders,
        items,
        skipped_count,
        warnings: Vec::new(),
    })
}

fn parse_import_content(content: &str, format_hint: Option<&str>) -> Result<ParsedImportBundle, String> {
    let fmt = detect_import_format(content, format_hint)?;
    match fmt.as_str() {
        "aterves_json" => parse_aterves_json(content),
        "bitwarden_json" => parse_bitwarden_json(content),
        "bitwarden_csv" => parse_bitwarden_csv(content),
        "browser_csv" => parse_browser_csv(content),
        other => Err(format!("Unsupported import format: {other}")),
    }
}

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
) -> Result<(Vec<VaultFolderDto>, std::collections::HashMap<String, (String, String, String, i64, i64, String, String)>), String> {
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
        folders.push(decrypt_folder_row(&*dek, id, &nonce_b64, &ct_b64, created_at, updated_at)?);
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

    let mut dedup_map = std::collections::HashMap::with_capacity(irows.len());
    for (id, item_type, ws_id, pinned, blob_sz, nonce_b64, ct_b64, created_at, updated_at) in irows {
        if let Ok(dto) = decrypt_item_row(
            &*dek,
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
            dedup_map.insert(key, (id, item_type, ws_id, pinned, blob_sz, nonce_b64, ct_b64));
        }
    }

    Ok((folders, dedup_map))
}

fn execute_vault_import(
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
    let mut folder_name_to_id: std::collections::HashMap<String, String> = existing_folders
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
            if let Some((existing_id, old_type, old_ws, old_pinned, old_blob_sz, old_nonce, old_ct)) =
                dedup_map.get(&dedup_key).cloned()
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
                                params![new_id(), existing_id, old_type, old_ws, old_pinned, old_blob_sz, old_nonce, old_ct, now],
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
                            (existing_id, item.item_type, old_ws, if item.pinned { 1 } else { 0 }, old_blob_sz, nonce_b64, ct_b64),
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

        let existing_folder_names: std::collections::HashSet<String> = existing_folders
            .into_iter()
            .map(|f| f.name.trim().to_ascii_lowercase())
            .collect();

        let mut new_folders = Vec::new();
        let mut seen_new = std::collections::HashSet::new();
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

// ============================================================================
// Unit Tests
// ============================================================================

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_envelope_and_recovery_roundtrip() {
        let vault_id = new_id();
        let dek = Zeroizing::new(random_bytes::<32>());
        let salt = random_bytes::<16>();
        let mk = derive_master_key("correct-horse-battery-staple", &salt, 16_384, 1, 1).unwrap();
        let aad = format!("aterves-vault-dek-v1:{vault_id}");
        let (nonce, ct) = aead_encrypt(&mk, dek.as_ref(), aad.as_bytes()).unwrap();

        let unwrapped = aead_decrypt(&mk, &nonce, &ct, aad.as_bytes()).unwrap();
        assert_eq!(unwrapped.as_slice(), dek.as_ref());

        // Wrong AAD must fail
        assert!(aead_decrypt(&mk, &nonce, &ct, b"wrong-aad").is_err());

        // Recovery code format & normalization (O->0, I/L->1)
        let code = generate_recovery_code();
        assert!(code.starts_with("ATRV-"));
        let norm = normalize_recovery_code(&code).unwrap();
        assert_eq!(norm.len(), RECOVERY_KEY_LEN);

        let rec_salt = random_bytes::<16>();
        let wk = derive_recovery_wrap_key(&norm, &rec_salt).unwrap();
        let (rn, rct) = aead_encrypt(&wk, dek.as_ref(), b"rec-aad").unwrap();
        let recovered = aead_decrypt(&wk, &rn, &rct, b"rec-aad").unwrap();
        assert_eq!(recovered.as_slice(), dek.as_ref());
    }

    #[test]
    fn test_chunked_file_encryption_empty_and_multichunk() {
        let dek = random_bytes::<32>();
        let tmp_dir = std::env::temp_dir().join(format!("aterves_vault_test_{}", new_id()));
        fs::create_dir_all(&tmp_dir).unwrap();

        // 1. Empty file
        let empty_blob = tmp_dir.join("empty.enc");
        let (sz0, _) = encrypt_reader_to_blob(&b""[..], &empty_blob, &dek, "item-empty").unwrap();
        assert_eq!(sz0, 0);
        let mut out0 = Vec::new();
        decrypt_blob_to_writer(&empty_blob, &mut out0, &dek, "item-empty", None).unwrap();
        assert!(out0.is_empty());

        // 2. Multi-chunk file (> 3 chunks)
        let payload: Vec<u8> = (0..(FILE_CHUNK_SIZE * 3 + 1234))
            .map(|i| (i % 251) as u8)
            .collect();
        let big_blob = tmp_dir.join("big.enc");
        let (sz1, _) = encrypt_reader_to_blob(payload.as_slice(), &big_blob, &dek, "item-big").unwrap();
        assert_eq!(sz1 as usize, payload.len());
        let mut out1 = Vec::new();
        decrypt_blob_to_writer(&big_blob, &mut out1, &dek, "item-big", None).unwrap();
        assert_eq!(out1, payload);

        // 3. Wrong item_id AAD must fail
        let mut out_bad = Vec::new();
        assert!(decrypt_blob_to_writer(&big_blob, &mut out_bad, &dek, "wrong-id", None).is_err());

        // 4. Bit flip detection
        let mut raw = fs::read(&big_blob).unwrap();
        let last = raw.len() - 1;
        raw[last] ^= 0x01;
        fs::write(&big_blob, &raw).unwrap();
        let mut out_tampered = Vec::new();
        assert!(decrypt_blob_to_writer(&big_blob, &mut out_tampered, &dek, "item-big", None).is_err());

        let _ = fs::remove_dir_all(&tmp_dir);
    }

    #[test]
    fn test_totp_rfc6238_sha1_vector() {
        // RFC 6238 SHA1 secret "12345678901234567890" = Base32 "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"
        // At t = 59s, 8-digit SHA1 TOTP is 94287082, 6-digit is 287082
        let res = compute_totp_at("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", 59).unwrap();
        assert_eq!(res.code, "287082");
        assert_eq!(res.remaining_seconds, 1);

        let uri = "otpauth://totp/Aterves:test?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&digits=8&period=30";
        let res8 = compute_totp_at(uri, 59).unwrap();
        assert_eq!(res8.code, "94287082");
    }

    #[test]
    fn test_recovery_key_payload_roundtrip_and_compat() {
        assert_eq!(normalize_item_type("recovery_key").unwrap(), "recovery_key");
        assert_eq!(normalize_item_type("recovery").unwrap(), "recovery_key");
        assert_eq!(normalize_item_type("backup_codes").unwrap(), "recovery_key");

        // Legacy payload JSON without recoveryKey / recoveryCodes still deserializes cleanly
        let legacy_json = r#"{"title":"Legacy Login","username":"u","password":"p"}"#;
        let legacy: VaultItemPayload = serde_json::from_str(legacy_json).unwrap();
        assert_eq!(legacy.title, "Legacy Login");
        assert!(legacy.recovery_key.is_empty());
        assert!(legacy.recovery_codes.is_empty());

        // Full encrypt/decrypt round-trip with both raw recovery key and structured codes
        let dek = random_bytes::<32>();
        let payload = VaultItemPayload {
            title: "GitHub".into(),
            recovery_key: "APPLE-XXXX-YYYY-ZZZZ".into(),
            recovery_codes: vec![
                VaultRecoveryCodeEntry {
                    code: "1234 5678".into(),
                    used: false,
                },
                VaultRecoveryCodeEntry {
                    code: "abcd-efgh".into(),
                    used: true,
                },
            ],
            ..Default::default()
        };
        let (nonce, ct) = encrypt_item_payload(&dek, "item-rec-1", "recovery_key", &payload).unwrap();
        let dto = decrypt_item_row(
            &dek,
            "item-rec-1".into(),
            "recovery_key".into(),
            String::new(),
            false,
            0,
            &nonce,
            &ct,
            100,
            100,
        )
        .unwrap();
        assert_eq!(dto.item_type, "recovery_key");
        assert_eq!(dto.payload.recovery_key, "APPLE-XXXX-YYYY-ZZZZ");
        assert_eq!(dto.payload.recovery_codes.len(), 2);
        assert_eq!(dto.payload.recovery_codes[0].code, "1234 5678");
        assert!(!dto.payload.recovery_codes[0].used);
        assert_eq!(dto.payload.recovery_codes[1].code, "abcd-efgh");
        assert!(dto.payload.recovery_codes[1].used);
    }

    #[test]
    fn test_encrypted_folder_roundtrip_and_item_folder_compat() {
        let dek = random_bytes::<32>();
        let folder_id = new_id();
        let folder_payload = VaultFolderPayload {
            name: "Work Account".into(),
        };
        let (nonce, ct) = encrypt_folder_payload(&dek, &folder_id, &folder_payload).unwrap();

        // Ciphertext must not leak plaintext folder name
        assert!(!ct.contains("Work Account"));

        // Correct AAD decrypts cleanly
        let dto = decrypt_folder_row(&dek, folder_id.clone(), &nonce, &ct, 100, 100).unwrap();
        assert_eq!(dto.id, folder_id);
        assert_eq!(dto.name, "Work Account");

        // Wrong folder ID AAD must fail
        assert!(decrypt_folder_row(&dek, "wrong-id".into(), &nonce, &ct, 100, 100).is_err());

        // Item payload with folder_id round-trips cleanly
        let item_payload = VaultItemPayload {
            title: "Work GitHub".into(),
            folder_id: folder_id.clone(),
            ..Default::default()
        };
        let (inonce, ict) = encrypt_item_payload(&dek, "item-f1", "login", &item_payload).unwrap();
        let item_dto = decrypt_item_row(
            &dek,
            "item-f1".into(),
            "login".into(),
            String::new(),
            false,
            0,
            &inonce,
            &ict,
            100,
            100,
        )
        .unwrap();
        assert_eq!(item_dto.payload.folder_id, folder_id);
    }

    #[test]
    fn test_app_state_vault_db_isolated_and_resets_on_root_switch() {
        let _root_guard = crate::core::db::lock_active_root_for_test();
        let base = std::env::temp_dir().join(format!("aterves_vault_iso_{}", new_id()));
        let bootstrap = base.join("bootstrap");
        let root_a = base.join("root_a");
        let root_b = base.join("root_b");
        fs::create_dir_all(&bootstrap).unwrap();

        let state = AppState::init(bootstrap).unwrap();
        state
            .configure_root(&root_a.to_string_lossy(), false)
            .unwrap();

        // Before Vault is initialized, vault.db should not exist on disk
        assert!(!vault_storage_exists(&state).unwrap());
        assert!(!vault_db_path(&state).exists());

        // Writing through with_vault_db creates isolated .aterves/vault/vault.db
        with_vault_db(&state, |conn| {
            conn.execute(
                "INSERT INTO vault_meta (
                    id, vault_id, kdf_alg, kdf_mem_kib, kdf_iterations, kdf_parallelism,
                    master_salt, wrapped_dek_nonce, wrapped_dek_ciphertext,
                    auto_lock_minutes, clipboard_clear_seconds, created_at, updated_at
                 ) VALUES (1, 'vault-a', 'argon2id', 16384, 1, 1, 's', 'n', 'w', 15, 25, 1, 1)",
                [],
            )
            .map_err(|e| e.to_string())?;
            Ok(())
        })
        .unwrap();

        assert!(root_a
            .join(".aterves")
            .join("plugin_data")
            .join("vault")
            .join("plugin.db")
            .is_file());

        // Switching to Root B must release Root A's vault_db handle and see an uninitialized Vault
        state
            .configure_root(&root_b.to_string_lossy(), false)
            .unwrap();
        assert!(!vault_storage_exists(&state).unwrap());
        assert!(!root_b
            .join(".aterves")
            .join("plugin_data")
            .join("vault")
            .join("plugin.db")
            .exists());

        // Drop handles before cleanup on Windows
        drop(state);
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn test_vault_bitwarden_json_csv_and_aterves_json_formatting() {
        let folders = vec![VaultFolderDto {
            id: "f-work".into(),
            name: "Work".into(),
            created_at: 10,
            updated_at: 10,
        }];
        let items = vec![
            VaultItemDto {
                id: "i-login".into(),
                item_type: "login".into(),
                workspace_id: String::new(),
                pinned: true,
                blob_size_bytes: 0,
                payload: VaultItemPayload {
                    title: "GitHub".into(),
                    folder_id: "f-work".into(),
                    username: "kur".into(),
                    password: "p@ss,word\"1".into(),
                    urls: vec!["https://github.com".into()],
                    totp_secret: "JBSWY3DPEHPK3PXP".into(),
                    notes: "Primary dev account".into(),
                    tags: vec!["dev".into(), "git".into()],
                    ..Default::default()
                },
                created_at: 10,
                updated_at: 20,
            },
            VaultItemDto {
                id: "i-api".into(),
                item_type: "api_key".into(),
                workspace_id: String::new(),
                pinned: false,
                blob_size_bytes: 0,
                payload: VaultItemPayload {
                    title: "OpenAI Key".into(),
                    provider: "OpenAI".into(),
                    api_key: "sk-test-123".into(),
                    ..Default::default()
                },
                created_at: 10,
                updated_at: 20,
            },
        ];

        // 1. Bitwarden JSON
        let bw_json_str =
            format_vault_export_payload("bitwarden_json", "vid-1", &folders, &items).unwrap();
        let bw: serde_json::Value = serde_json::from_str(&bw_json_str).unwrap();
        assert_eq!(bw["encrypted"], false);
        assert_eq!(bw["folders"][0]["name"], "Work");
        assert_eq!(bw["items"][0]["type"], 1);
        assert_eq!(bw["items"][0]["favorite"], true);
        assert_eq!(bw["items"][0]["login"]["username"], "kur");
        assert_eq!(bw["items"][0]["login"]["password"], "p@ss,word\"1");
        assert_eq!(bw["items"][0]["login"]["totp"], "JBSWY3DPEHPK3PXP");
        assert_eq!(bw["items"][0]["login"]["uris"][0]["uri"], "https://github.com");
        assert_eq!(bw["items"][1]["type"], 2);
        assert_eq!(bw["items"][1]["fields"][1]["name"], "API Key");
        assert_eq!(bw["items"][1]["fields"][1]["type"], 1); // hidden field

        // 2. Bitwarden CSV
        let bw_csv =
            format_vault_export_payload("bitwarden_csv", "vid-1", &folders, &items).unwrap();
        assert!(bw_csv.starts_with(
            "folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp"
        ));
        assert!(bw_csv.contains("Work,1,login,GitHub,Primary dev account,"));
        assert!(bw_csv.contains("\"p@ss,word\"\"1\""));
        assert!(bw_csv.contains("API Key: sk-test-123"));

        // 3. Full Aterves JSON
        let full_str = format_vault_export_payload("json", "vid-1", &folders, &items).unwrap();
        let full: serde_json::Value = serde_json::from_str(&full_str).unwrap();
        assert_eq!(full["format"], "aterves-vault-export-v1");
        assert_eq!(full["vaultId"], "vid-1");
        assert_eq!(full["items"].as_array().unwrap().len(), 2);
    }

    #[test]
    fn test_parse_rfc4180_csv_edge_cases() {
        let raw = "\u{feff}name,url,username,password,note\r\n\
\"My, Site\",https://example.com,user,\"p\"\"a,ss\",\"line1\r\nline2\"\r\n\r\n";
        let rows = parse_rfc4180_csv(raw).unwrap();
        assert_eq!(rows.len(), 2);
        assert_eq!(rows[0][0], "name");
        assert_eq!(rows[1][0], "My, Site");
        assert_eq!(rows[1][3], "p\"a,ss");
        assert_eq!(rows[1][4], "line1\r\nline2");
    }

    #[test]
    fn test_vault_import_google_password_manager_and_browser_csv() {
        let gpm_csv = "\u{feff}name,url,username,password,note\r\n\
github.com,https://github.com/login,kur@example.com,\"s3cr3t,pass\",dev acct\r\n\
,https://www.linear.app/login,kur,lin-pw,\r\n";
        let bundle = parse_import_content(gpm_csv, Some("auto")).unwrap();
        assert_eq!(bundle.detected_format, "browser_csv");
        assert_eq!(bundle.items.len(), 2);
        assert_eq!(bundle.items[0].item_type, "login");
        assert_eq!(bundle.items[0].payload.title, "github.com");
        assert_eq!(bundle.items[0].payload.password, "s3cr3t,pass");
        assert_eq!(bundle.items[1].payload.title, "linear.app");

        let safari_csv = "Title,URL,Username,Password,Notes,OTPAuth\n\
AWS,https://console.aws.amazon.com,admin,aws-pw,prod,otpauth://totp/AWS:admin?secret=JBSWY3DPEHPK3PXP&issuer=AWS\n";
        let safari = parse_import_content(safari_csv, None).unwrap();
        assert_eq!(safari.detected_format, "browser_csv");
        assert_eq!(safari.items[0].payload.totp_secret, "JBSWY3DPEHPK3PXP");
    }

    #[test]
    fn test_vault_import_roundtrip_bitwarden_and_aterves_json() {
        let folders = vec![VaultFolderDto {
            id: "f-work".into(),
            name: "Work".into(),
            created_at: 10,
            updated_at: 10,
        }];
        let items = vec![
            VaultItemDto {
                id: "i-login".into(),
                item_type: "login".into(),
                workspace_id: String::new(),
                pinned: true,
                blob_size_bytes: 0,
                payload: VaultItemPayload {
                    title: "GitHub".into(),
                    folder_id: "f-work".into(),
                    username: "kur".into(),
                    password: "p@ss,word\"1".into(),
                    urls: vec!["https://github.com".into()],
                    totp_secret: "JBSWY3DPEHPK3PXP".into(),
                    notes: "Primary dev account".into(),
                    tags: vec!["dev".into(), "git".into()],
                    ..Default::default()
                },
                created_at: 10,
                updated_at: 20,
            },
            VaultItemDto {
                id: "i-api".into(),
                item_type: "api_key".into(),
                workspace_id: String::new(),
                pinned: false,
                blob_size_bytes: 0,
                payload: VaultItemPayload {
                    title: "OpenAI Key".into(),
                    provider: "OpenAI".into(),
                    api_key: "sk-test-123".into(),
                    ..Default::default()
                },
                created_at: 10,
                updated_at: 20,
            },
            VaultItemDto {
                id: "i-file".into(),
                item_type: "file".into(),
                workspace_id: String::new(),
                pinned: false,
                blob_size_bytes: 128,
                payload: VaultItemPayload {
                    title: "secret.pem".into(),
                    file_name: "secret.pem".into(),
                    ..Default::default()
                },
                created_at: 10,
                updated_at: 20,
            },
        ];

        // Bitwarden JSON round-trip
        let bw_json =
            format_vault_export_payload("bitwarden_json", "vid-1", &folders, &items[..2]).unwrap();
        let bw_parsed = parse_import_content(&bw_json, None).unwrap();
        assert_eq!(bw_parsed.detected_format, "bitwarden_json");
        assert_eq!(bw_parsed.folders.len(), 1);
        assert_eq!(bw_parsed.folders[0].name, "Work");
        assert_eq!(bw_parsed.items[0].folder_name, "Work");
        assert!(bw_parsed.items[0].pinned);
        assert_eq!(bw_parsed.items[0].payload.password, "p@ss,word\"1");
        assert_eq!(bw_parsed.items[0].payload.tags, vec!["dev", "git"]);
        assert_eq!(bw_parsed.items[1].item_type, "api_key");
        assert_eq!(bw_parsed.items[1].payload.api_key, "sk-test-123");

        // Bitwarden CSV round-trip
        let bw_csv =
            format_vault_export_payload("bitwarden_csv", "vid-1", &folders, &items[..2]).unwrap();
        let csv_parsed = parse_import_content(&bw_csv, None).unwrap();
        assert_eq!(csv_parsed.detected_format, "bitwarden_csv");
        assert_eq!(csv_parsed.items[0].folder_name, "Work");
        assert_eq!(csv_parsed.items[0].payload.password, "p@ss,word\"1");
        assert_eq!(csv_parsed.items[1].item_type, "api_key");
        assert_eq!(csv_parsed.items[1].payload.api_key, "sk-test-123");

        // Aterves JSON round-trip skips file metadata with warning
        let full_json =
            format_vault_export_payload("json", "vid-1", &folders, &items).unwrap();
        let full_parsed = parse_import_content(&full_json, None).unwrap();
        assert_eq!(full_parsed.detected_format, "aterves_json");
        assert_eq!(full_parsed.items.len(), 2);
        assert_eq!(full_parsed.skipped_count, 1);
        assert!(!full_parsed.warnings.is_empty());
    }

    #[test]
    fn test_vault_import_rejects_encrypted_bitwarden_json() {
        let enc = r#"{"encrypted": true, "encKeyValidation_DO_NOT_EDIT": "abc", "items": []}"#;
        let err = parse_import_content(enc, None).unwrap_err();
        assert!(err.to_lowercase().contains("encrypted"));
    }

    #[test]
    fn test_vault_import_duplicate_strategies_in_sqlite() {
        let conn = Connection::open_in_memory().unwrap();
        init_vault_schema(&conn).unwrap();
        let dek = random_bytes::<32>();

        let make_bundle = |pw: &str| ParsedImportBundle {
            detected_format: "browser_csv".into(),
            folders: vec![ParsedImportFolder {
                name: "Work".into(),
            }],
            items: vec![ParsedImportItem {
                item_type: "login".into(),
                pinned: false,
                folder_name: "Work".into(),
                payload: VaultItemPayload {
                    title: "GitHub".into(),
                    username: "kur".into(),
                    password: pw.into(),
                    urls: vec!["https://github.com".into()],
                    ..Default::default()
                },
            }],
            skipped_count: 0,
            warnings: Vec::new(),
        };

        // First import
        let r1 = execute_vault_import(&conn, &dek, make_bundle("pw-1"), "skip", None, "").unwrap();
        assert_eq!(r1.imported_count, 1);
        assert_eq!(r1.created_folders_count, 1);

        // Skip duplicate
        let r2 = execute_vault_import(&conn, &dek, make_bundle("pw-2"), "skip", None, "").unwrap();
        assert_eq!(r2.imported_count, 0);
        assert_eq!(r2.skipped_count, 1);
        assert_eq!(r2.created_folders_count, 0);

        // Overwrite duplicate (creates history snapshot)
        let r3 =
            execute_vault_import(&conn, &dek, make_bundle("pw-3"), "overwrite", None, "").unwrap();
        assert_eq!(r3.updated_count, 1);
        let hist_count: i64 = conn
            .query_row("SELECT COUNT(*) FROM vault_item_history", [], |r| r.get(0))
            .unwrap();
        assert_eq!(hist_count, 1);

        // Keep both
        let r4 =
            execute_vault_import(&conn, &dek, make_bundle("pw-4"), "keep_both", None, "").unwrap();
        assert_eq!(r4.imported_count, 1);
        let total: i64 = conn
            .query_row("SELECT COUNT(*) FROM vault_items", [], |r| r.get(0))
            .unwrap();
        assert_eq!(total, 2);
    }
}
