use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;

use tauri::{AppHandle, Manager};

use crate::core::db::{now_unix, AppState};
use crate::core::module_db::{csv_escape, PluginDataExportResultDto};

use super::super::crypto::unwrap_dek_with_password;
use super::super::db::{
    check_rate_limit, decrypt_folder_row, decrypt_item_row, load_vault_meta, record_auth_failure,
    vault_storage_exists, with_vault_db,
};
use super::super::dto::{VaultFolderDto, VaultItemDto};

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

pub(in crate::modules::vault) fn format_vault_export_payload(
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
            let folder_map: HashMap<&str, &str> = folders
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
            for (id, item_type, ws_id, pinned, blob_sz, nonce_b64, ct_b64, created_at, updated_at)
                in irows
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
