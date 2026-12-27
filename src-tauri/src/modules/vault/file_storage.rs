use std::fs::{self, File};
use std::io::{BufReader, BufWriter, Read, Write};
use std::path::{Path, PathBuf};

use chacha20poly1305::aead::{Aead, KeyInit, Payload};
use chacha20poly1305::{XChaCha20Poly1305, XNonce};
use sha2::{Digest, Sha256};

use crate::core::db::AppState;

use super::crypto::{derive_file_subkey, random_bytes};
use super::dto::{FILE_CHUNK_SIZE, FILE_MAGIC};

// ============================================================================
// Chunked Encrypted File Storage (.aterves/vault_files/<uuid>.enc)
// ============================================================================

pub(super) fn vault_files_dir(state: &AppState) -> PathBuf {
    state.current_app_data_dir().join("vault_files")
}

pub(super) fn encrypt_reader_to_blob<R: Read>(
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

pub(super) fn decrypt_blob_to_writer<W: Write>(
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
                .map_err(|_| {
                    "vault file decryption failed (integrity check mismatch)".to_string()
                })?;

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

pub(super) fn infer_mime_and_kind(ext: &str) -> (&'static str, &'static str) {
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

pub(super) fn is_probably_utf8_text(bytes: &[u8]) -> bool {
    if bytes.is_empty() {
        return true;
    }
    if bytes.iter().take(4096).any(|&b| b == 0) {
        return false;
    }
    std::str::from_utf8(bytes).is_ok()
}
