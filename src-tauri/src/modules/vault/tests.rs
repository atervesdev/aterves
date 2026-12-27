use std::fs;

use rusqlite::Connection;
use zeroize::Zeroizing;

use crate::core::db::{new_id, AppState};

use super::crypto::{
    aead_decrypt, aead_encrypt, derive_master_key, derive_recovery_wrap_key,
    generate_recovery_code, normalize_recovery_code, random_bytes,
};
use super::db::{
    decrypt_folder_row, decrypt_item_row, encrypt_folder_payload, encrypt_item_payload,
    init_vault_schema, normalize_item_type, vault_db_path, vault_storage_exists, with_vault_db,
};
use super::dto::{
    PasswordGenOptions, VaultFolderDto, VaultFolderPayload, VaultItemDto, VaultItemPayload,
    VaultRecoveryCodeEntry, FILE_CHUNK_SIZE, RECOVERY_KEY_LEN,
};
use super::file_storage::{decrypt_blob_to_writer, encrypt_reader_to_blob};
use super::import_export::csv_parser::parse_rfc4180_csv;
use super::import_export::export::format_vault_export_payload;
use super::import_export::importers::execute_vault_import;
use super::import_export::json_parser::parse_import_content;
use super::import_export::{ParsedImportBundle, ParsedImportFolder, ParsedImportItem};
use super::password_gen::generate_secret_value;
use super::totp::{compute_totp_at, decode_base32_rfc4648, parse_totp_input};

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

    let uri =
        "otpauth://totp/Aterves:test?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&digits=8&period=30";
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
    state.configure_root(&root_a.to_string_lossy()).unwrap();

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
    state.configure_root(&root_b.to_string_lossy()).unwrap();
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
    let bw_csv = format_vault_export_payload("bitwarden_csv", "vid-1", &folders, &items).unwrap();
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
    let full_json = format_vault_export_payload("json", "vid-1", &folders, &items).unwrap();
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

#[test]
fn test_totp_sha256_sha512_leading_zeros_and_edge_cases() {
    // Leading-zero RFC 6238 SHA1 vector at t = 1111111109
    let sha1_lead6 = compute_totp_at("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", 1_111_111_109).unwrap();
    assert_eq!(sha1_lead6.code, "081804");
    assert_eq!(sha1_lead6.period, 30);
    assert_eq!(sha1_lead6.remaining_seconds, 1);

    let sha1_lead8 = compute_totp_at(
        "otpauth://totp/Test?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&digits=8&period=30",
        1_111_111_109,
    )
    .unwrap();
    assert_eq!(sha1_lead8.code, "07081804");

    // RFC 6238 SHA256 vector (32-byte ASCII "12345678901234567890123456789012") at t = 59
    let sha256_uri = "otpauth://totp/Aterves:s256?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZA====&algorithm=SHA256&digits=8&period=30";
    let res256 = compute_totp_at(sha256_uri, 59).unwrap();
    assert_eq!(res256.code, "46119246");

    // RFC 6238 SHA512 vector (64-byte ASCII "1234567890" x 6 + "1234") at t = 59
    let sha512_uri = "otpauth://totp/Aterves:s512?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNA&algorithm=SHA512&digits=8&period=30";
    let res512 = compute_totp_at(sha512_uri, 59).unwrap();
    assert_eq!(res512.code, "90693936");

    // Custom 60s period & period boundary remaining_seconds
    let custom_p = compute_totp_at(
        "OTPAUTH://totp/Custom?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&period=60",
        120,
    )
    .unwrap();
    assert_eq!(custom_p.code, "359152");
    assert_eq!(custom_p.period, 60);
    assert_eq!(custom_p.remaining_seconds, 60);

    // Whitespace, hyphens, lowercase, and padding in Base32 secret are normalized
    let noisy = compute_totp_at("gezd-gnbv gy3t qojq gezd-gnbv gy3t qojq====", 59).unwrap();
    assert_eq!(noisy.code, "287082");

    // Boundary timestamps for default 30s period
    assert_eq!(
        compute_totp_at("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", 0)
            .unwrap()
            .remaining_seconds,
        30
    );
    assert_eq!(
        compute_totp_at("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", 29)
            .unwrap()
            .remaining_seconds,
        1
    );
    assert_eq!(
        compute_totp_at("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", 30)
            .unwrap()
            .remaining_seconds,
        30
    );

    // Out-of-range digits & period fall back to defaults (6 digits, 30s period)
    let (_, _, digits_bad, period_low) =
        parse_totp_input("otpauth://totp/Test?secret=JBSWY3DPEHPK3PXP&digits=7&period=5");
    assert_eq!(digits_bad, 6);
    assert_eq!(period_low, 30);
    let (_, _, _, period_high) =
        parse_totp_input("otpauth://totp/Test?secret=JBSWY3DPEHPK3PXP&period=999");
    assert_eq!(period_high, 30);

    // Invalid / empty Base32 secrets fail cleanly
    assert!(decode_base32_rfc4648("").is_err());
    assert!(decode_base32_rfc4648("   --- ===  ").is_err());
    assert!(decode_base32_rfc4648("INVALID0189!").is_err());
    assert!(compute_totp_at("", 59).is_err());
}

#[test]
fn test_password_gen_password_mode_edge_cases() {
    let default_opts = PasswordGenOptions {
        mode: "password".into(),
        length: None,
        uppercase: None,
        lowercase: None,
        digits: None,
        symbols: None,
        avoid_ambiguous: None,
        word_count: None,
        separator: None,
        capitalize: None,
        include_number: None,
    };
    let pw = generate_secret_value(&default_opts).unwrap();
    assert_eq!(pw.len(), 20);
    assert!(pw.chars().any(|c| c.is_ascii_uppercase()));
    assert!(pw.chars().any(|c| c.is_ascii_lowercase()));
    assert!(pw.chars().any(|c| c.is_ascii_digit()));
    assert!(pw.chars().any(|c| !c.is_ascii_alphanumeric()));

    // Length clamping: min 8, max 128
    let short = generate_secret_value(&PasswordGenOptions {
        length: Some(1),
        ..default_opts.clone()
    })
    .unwrap();
    assert_eq!(short.len(), 8);

    let long = generate_secret_value(&PasswordGenOptions {
        length: Some(500),
        ..default_opts.clone()
    })
    .unwrap();
    assert_eq!(long.len(), 128);

    // Single class (digits only)
    let digits_only = generate_secret_value(&PasswordGenOptions {
        length: Some(32),
        uppercase: Some(false),
        lowercase: Some(false),
        digits: Some(true),
        symbols: Some(false),
        ..default_opts.clone()
    })
    .unwrap();
    assert_eq!(digits_only.len(), 32);
    assert!(digits_only.chars().all(|c| c.is_ascii_digit()));

    // All character classes disabled falls back to lowercase ASCII letters
    let fallback = generate_secret_value(&PasswordGenOptions {
        length: Some(24),
        uppercase: Some(false),
        lowercase: Some(false),
        digits: Some(false),
        symbols: Some(false),
        avoid_ambiguous: Some(true),
        ..default_opts.clone()
    })
    .unwrap();
    assert_eq!(fallback.len(), 24);
    assert!(fallback.chars().all(|c| c.is_ascii_lowercase() && c != 'l'));

    // Avoid ambiguous characters across all classes
    let unambiguous = generate_secret_value(&PasswordGenOptions {
        length: Some(128),
        avoid_ambiguous: Some(true),
        ..default_opts
    })
    .unwrap();
    assert_eq!(unambiguous.len(), 128);
    assert!(!unambiguous
        .chars()
        .any(|c| matches!(c, '0' | 'O' | '1' | 'l' | 'I')));
}

#[test]
fn test_password_gen_passphrase_mode_edge_cases() {
    let base_opts = PasswordGenOptions {
        mode: "passphrase".into(),
        length: None,
        uppercase: None,
        lowercase: None,
        digits: None,
        symbols: None,
        avoid_ambiguous: None,
        word_count: None,
        separator: None,
        capitalize: None,
        include_number: None,
    };

    // Default passphrase: 5 capitalized words joined by '-', exactly 1 word with a number
    let phrase = generate_secret_value(&base_opts).unwrap();
    let parts: Vec<&str> = phrase.split('-').collect();
    assert_eq!(parts.len(), 5);
    assert!(parts
        .iter()
        .all(|w| w.chars().next().is_some_and(|c| c.is_ascii_uppercase())));
    assert_eq!(
        parts
            .iter()
            .filter(|w| w.chars().any(|c| c.is_ascii_digit()))
            .count(),
        1
    );

    // Word count clamping: min 3, max 10, case-insensitive mode
    let min_phrase = generate_secret_value(&PasswordGenOptions {
        mode: "PassPhrase".into(),
        word_count: Some(1),
        ..base_opts.clone()
    })
    .unwrap();
    assert_eq!(min_phrase.split('-').count(), 3);

    let max_phrase = generate_secret_value(&PasswordGenOptions {
        word_count: Some(99),
        ..base_opts.clone()
    })
    .unwrap();
    assert_eq!(max_phrase.split('-').count(), 10);

    // Custom separator, lowercase, no digits
    let custom = generate_secret_value(&PasswordGenOptions {
        word_count: Some(4),
        separator: Some("_".into()),
        capitalize: Some(false),
        include_number: Some(false),
        ..base_opts
    })
    .unwrap();
    let custom_parts: Vec<&str> = custom.split('_').collect();
    assert_eq!(custom_parts.len(), 4);
    assert!(custom_parts
        .iter()
        .all(|w| !w.is_empty() && w.chars().all(|c| c.is_ascii_lowercase())));
}
