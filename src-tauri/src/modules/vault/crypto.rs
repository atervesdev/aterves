use argon2::{Algorithm, Argon2, Params, Version};
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use chacha20poly1305::aead::{Aead, KeyInit, Payload};
use chacha20poly1305::{XChaCha20Poly1305, XNonce};
use hkdf::Hkdf;
use rand::rngs::OsRng;
use rand::RngCore;
use sha2::Sha256;
use zeroize::Zeroizing;

use super::dto::{VaultMetaRow, CROCKFORD_ALPHABET, RECOVERY_KEY_LEN};

pub(super) fn random_bytes<const N: usize>() -> [u8; N] {
    let mut buf = [0u8; N];
    OsRng.fill_bytes(&mut buf);
    buf
}

pub(super) fn derive_master_key(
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

pub(super) fn aead_encrypt(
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

pub(super) fn aead_decrypt(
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

pub(super) fn generate_recovery_code() -> String {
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

pub(super) fn normalize_recovery_code(input: &str) -> Result<String, String> {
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

pub(super) fn derive_recovery_wrap_key(
    normalized_code: &str,
    salt: &[u8],
) -> Result<Zeroizing<[u8; 32]>, String> {
    let hk = Hkdf::<Sha256>::new(Some(salt), normalized_code.as_bytes());
    let mut out = Zeroizing::new([0u8; 32]);
    hk.expand(b"aterves-vault-recovery-wrap-v1", out.as_mut())
        .map_err(|_| "HKDF expansion failed".to_string())?;
    Ok(out)
}

pub(super) fn derive_file_subkey(
    dek: &[u8; 32],
    salt: &[u8],
) -> Result<Zeroizing<[u8; 32]>, String> {
    let hk = Hkdf::<Sha256>::new(Some(salt), dek);
    let mut out = Zeroizing::new([0u8; 32]);
    hk.expand(b"aterves-vault-file-key-v1", out.as_mut())
        .map_err(|_| "file subkey derivation failed".to_string())?;
    Ok(out)
}

pub(super) fn unwrap_dek_with_password(
    meta: &VaultMetaRow,
    password: &str,
) -> Result<Zeroizing<[u8; 32]>, String> {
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

pub(super) fn validate_master_password(pw: &str) -> Result<(), String> {
    if pw.chars().count() < 10 {
        return Err("Master Password must be at least 10 characters long.".into());
    }
    if pw.len() > 512 {
        return Err("Master Password is too long (max 512 bytes).".into());
    }
    Ok(())
}

pub(super) fn format_recovery_kit_text(
    vault_id: &str,
    codes: &[String],
    regenerated: bool,
) -> String {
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
        format!(
            "Key Count  : {} single-use recovery keys (160-bit entropy each)",
            codes.len()
        ),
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
