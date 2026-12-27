use std::collections::{HashMap, HashSet};

use super::super::dto::{VaultEnvEntry, VaultItemPayload, VaultRecoveryCodeEntry};
use super::{ParsedImportBundle, ParsedImportFolder, ParsedImportItem};

pub(super) fn strip_utf8_bom(s: &str) -> &str {
    s.strip_prefix('\u{feff}').unwrap_or(s)
}

pub(in crate::modules::vault) fn parse_rfc4180_csv(input: &str) -> Result<Vec<Vec<String>>, String> {
    let text = strip_utf8_bom(input);
    let mut rows: Vec<Vec<String>> = Vec::new();
    let mut row: Vec<String> = Vec::new();
    let mut field = String::new();
    let mut in_quotes = false;
    let mut chars = text.char_indices().peekable();

    while let Some((_, ch)) = chars.next() {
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

pub(super) fn extract_totp_secret(raw: &str) -> String {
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

pub(super) fn primary_url_host(urls: &[String]) -> String {
    let Some(first) = urls.iter().map(|u| u.trim()).find(|u| !u.is_empty()) else {
        return String::new();
    };
    let without_scheme = first
        .strip_prefix("https://")
        .or_else(|| first.strip_prefix("http://"))
        .or_else(|| first.find("://").map(|idx| &first[idx + 3..]))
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

pub(super) fn build_item_dedup_key(item_type: &str, payload: &VaultItemPayload) -> String {
    let title = payload.title.trim().to_ascii_lowercase();
    if item_type == "login" {
        let user = payload.username.trim().to_ascii_lowercase();
        let host = primary_url_host(&payload.urls);
        format!("login|{title}|{user}|{host}")
    } else {
        format!("{}|{title}", item_type.trim().to_ascii_lowercase())
    }
}

pub(super) fn apply_bitwarden_extra_fields(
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
        } else if let Some(env_key) = name
            .strip_prefix("ENV: ")
            .or_else(|| name.strip_prefix("env: "))
        {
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

pub(super) fn parse_bitwarden_csv(content: &str) -> Result<ParsedImportBundle, String> {
    let rows = parse_rfc4180_csv(content)?;
    if rows.is_empty() {
        return Err("Bitwarden CSV is empty.".into());
    }

    let header: HashMap<String, usize> = rows[0]
        .iter()
        .enumerate()
        .map(|(idx, h)| (h.trim().to_ascii_lowercase(), idx))
        .collect();

    let get_col = |row: &[String], name: &str| -> String {
        header
            .get(name)
            .and_then(|&idx| row.get(idx))
            .cloned()
            .unwrap_or_default()
    };

    let mut folder_seen = HashSet::new();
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
        let mut item_type =
            if type_raw == "note" || type_raw == "securenote" || type_raw == "secure_note" {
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

pub(super) fn parse_browser_csv(content: &str) -> Result<ParsedImportBundle, String> {
    let rows = parse_rfc4180_csv(content)?;
    if rows.is_empty() {
        return Err("CSV file is empty.".into());
    }

    let header: HashMap<String, usize> = rows[0]
        .iter()
        .enumerate()
        .map(|(idx, h)| (h.trim().to_ascii_lowercase(), idx))
        .collect();

    let find_col =
        |aliases: &[&str]| -> Option<usize> { aliases.iter().find_map(|a| header.get(*a).copied()) };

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
        idx.and_then(|i| row.get(i)).cloned().unwrap_or_default()
    };

    let mut folder_seen = HashSet::new();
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

        if title.is_empty()
            && username.trim().is_empty()
            && password.is_empty()
            && urls.is_empty()
        {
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
