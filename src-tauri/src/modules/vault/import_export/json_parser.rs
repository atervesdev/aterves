use std::collections::HashMap;

use super::super::db::normalize_item_type;
use super::super::dto::{VaultFolderDto, VaultItemDto, VaultItemPayload};
use super::csv_parser::{
    apply_bitwarden_extra_fields, extract_totp_secret, parse_bitwarden_csv, parse_browser_csv,
    parse_rfc4180_csv, primary_url_host, strip_utf8_bom,
};
use super::{ParsedImportBundle, ParsedImportFolder, ParsedImportItem};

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
                "url"
                    | "origin"
                    | "uri"
                    | "login_uri"
                    | "username"
                    | "user"
                    | "email"
                    | "name"
                    | "title"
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

    let mut folder_id_to_name = HashMap::new();
    let parsed_folders: Vec<ParsedImportFolder> = folders
        .into_iter()
        .filter(|f| !f.name.trim().is_empty())
        .map(|f| {
            let clean = f.name.trim().to_string();
            folder_id_to_name.insert(f.id.clone(), clean.clone());
            ParsedImportFolder { name: clean }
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

    let mut folder_id_to_name = HashMap::new();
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

pub(in crate::modules::vault) fn parse_import_content(
    content: &str,
    format_hint: Option<&str>,
) -> Result<ParsedImportBundle, String> {
    let fmt = detect_import_format(content, format_hint)?;
    match fmt.as_str() {
        "aterves_json" => parse_aterves_json(content),
        "bitwarden_json" => parse_bitwarden_json(content),
        "bitwarden_csv" => parse_bitwarden_csv(content),
        "browser_csv" => parse_browser_csv(content),
        other => Err(format!("Unsupported import format: {other}")),
    }
}
