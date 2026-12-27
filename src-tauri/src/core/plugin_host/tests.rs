use std::fs;
use std::io::Write;
use std::path::PathBuf;

use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use chrono::Utc;

use super::package_install::extract_zip_plugin;
use super::storage_fs::decode_plugin_base64_bytes;
use super::storage_sqlite::{
    execute_plugin_db_statement, open_plugin_sqlite, query_plugin_db_rows,
    run_plugin_db_transaction,
};
use super::*;

#[test]
fn test_decode_plugin_base64_bytes_roundtrip_and_limit() {
    let sample = vec![0u8, 1, 2, 127, 128, 254, 255];
    let encoded = BASE64.encode(&sample);
    let decoded = decode_plugin_base64_bytes(&encoded).unwrap();
    assert_eq!(decoded, sample);

    assert!(decode_plugin_base64_bytes("!!!not-base64!!!").is_err());

    let too_large = BASE64.encode(vec![42u8; MAX_FS_WRITE_BYTES + 1]);
    assert!(decode_plugin_base64_bytes(&too_large).is_err());
}

#[test]
fn validates_plugin_ids() {
    assert!(is_valid_plugin_id("com.example.pomodoro"));
    assert!(is_valid_plugin_id("my_plugin-1"));
    assert!(!is_valid_plugin_id(""));
    assert!(!is_valid_plugin_id("../escape"));
    assert!(!is_valid_plugin_id("bad/slash"));
    assert!(!is_valid_plugin_id("bad space"));
}

#[test]
fn blocks_path_traversal() {
    let base = PathBuf::from("C:/workspace");
    assert!(resolve_safe_relative(&base, "notes/todo.md").is_ok());
    assert!(resolve_safe_relative(&base, "../secret.txt").is_err());
    assert!(resolve_safe_relative(&base, "a/../../secret.txt").is_err());
    assert!(resolve_safe_relative(&base, "C:/Windows/System32").is_err());
}

#[test]
fn extracts_zip_plugin_package() {
    let tmp = std::env::temp_dir().join(format!(
        "aterves_plugin_test_{}",
        Utc::now().timestamp_nanos_opt().unwrap_or(0)
    ));
    fs::create_dir_all(&tmp).unwrap();
    let zip_path = tmp.join("demo.aterves-plugin");
    {
        let file = fs::File::create(&zip_path).unwrap();
        let mut zip = zip::ZipWriter::new(file);
        let opts = zip::write::SimpleFileOptions::default();
        zip.start_file("manifest.json", opts).unwrap();
        zip.write_all(
            br#"{"id":"demo.zip","name":"Demo Zip","apiVersion":1,"entry":"index.js"}"#,
        )
        .unwrap();
        zip.start_file("index.js", opts).unwrap();
        zip.write_all(b"export default { id: 'demo.zip' };")
            .unwrap();
        zip.finish().unwrap();
    }

    let manifest = inspect_plugin_package(zip_path.to_string_lossy().to_string()).unwrap();
    assert_eq!(manifest.id, "demo.zip");

    let dest = tmp.join("extracted");
    extract_zip_plugin(&zip_path, &dest).unwrap();
    let dto = read_manifest_from_dir(&dest).unwrap();
    assert_eq!(dto.manifest.name, "Demo Zip");

    let _ = fs::remove_dir_all(&tmp);
}

#[test]
fn validates_plugin_sql_guardrails() {
    assert!(validate_plugin_sql(
        "CREATE TABLE IF NOT EXISTS items (id INTEGER PRIMARY KEY, name TEXT)"
    )
    .is_ok());
    assert!(validate_plugin_sql(
        "INSERT INTO items (name) VALUES ('ATTACH PRAGMA DETACH')"
    )
    .is_ok());
    assert!(validate_plugin_sql("SELECT * FROM items WHERE id = ?1").is_ok());

    assert!(validate_plugin_sql("").is_err());
    assert!(validate_plugin_sql("ATTACH DATABASE 'other.db' AS other").is_err());
    assert!(validate_plugin_sql("/* sneaky */ attach database 'x' as y").is_err());
    assert!(validate_plugin_sql("DETACH DATABASE other").is_err());
    assert!(validate_plugin_sql("PRAGMA foreign_keys = OFF").is_err());
    assert!(validate_plugin_sql("SELECT load_extension('evil.dll')").is_err());
    assert!(validate_plugin_sql("VACUUM INTO 'escape.db'").is_err());
}

#[test]
fn plugin_sqlite_exec_query_and_transaction_rollback() {
    let tmp = std::env::temp_dir().join(format!(
        "aterves_plugin_db_test_{}",
        Utc::now().timestamp_nanos_opt().unwrap_or(0)
    ));
    let db_path = tmp.join("plugin.db");
    let conn = open_plugin_sqlite(&db_path).unwrap();

    execute_plugin_db_statement(
        &conn,
        "CREATE TABLE notes (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, score REAL)",
        &[],
    )
    .unwrap();

    let res = execute_plugin_db_statement(
        &conn,
        "INSERT INTO notes (title, score) VALUES (?1, ?2)",
        &[serde_json::json!("First"), serde_json::json!(9.5)],
    )
    .unwrap();
    assert_eq!(res.rows_affected, 1);
    assert_eq!(res.last_insert_rowid, 1);

    // Transaction that succeeds
    run_plugin_db_transaction(
        &conn,
        &[
            PluginDbStatement {
                sql: "INSERT INTO notes (title, score) VALUES (?1, ?2)".into(),
                params: vec![serde_json::json!("Second"), serde_json::json!(8.0)],
            },
            PluginDbStatement {
                sql: "INSERT INTO notes (title, score) VALUES (?1, ?2)".into(),
                params: vec![serde_json::json!("Third"), serde_json::json!(7.25)],
            },
        ],
    )
    .unwrap();

    // Transaction that fails mid-way must roll back completely
    let tx_err = run_plugin_db_transaction(
        &conn,
        &[
            PluginDbStatement {
                sql: "INSERT INTO notes (title, score) VALUES (?1, ?2)".into(),
                params: vec![serde_json::json!("ShouldRollback"), serde_json::json!(1.0)],
            },
            PluginDbStatement {
                sql: "INSERT INTO notes (title, score) VALUES (?1, ?2)".into(),
                params: vec![serde_json::Value::Null, serde_json::json!(2.0)], // NOT NULL violation
            },
        ],
    );
    assert!(tx_err.is_err());

    // Multi-statement injection in prepare() must be rejected by rusqlite
    assert!(execute_plugin_db_statement(&conn, "SELECT 1; DROP TABLE notes;", &[]).is_err());

    let rows =
        query_plugin_db_rows(&conn, "SELECT title, score FROM notes ORDER BY id ASC", &[]).unwrap();
    assert_eq!(rows.len(), 3);
    assert_eq!(rows[0].get("title").unwrap(), "First");
    assert_eq!(rows[2].get("title").unwrap(), "Third");

    drop(conn);
    let _ = fs::remove_dir_all(&tmp);
}
