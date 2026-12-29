use std::fs;

use rusqlite::params;

use crate::core::db::test_support::TestEnv;
use crate::core::db::now_unix;

use super::export::export_workspace_backup_impl;
use super::import::import_workspace_backup_sync;

#[test]
fn backup_json_and_zip_roundtrip_preserves_metadata_and_excludes_vault() {
    let env = TestEnv::new("backup_roundtrip");
    let (ws_id, ws_dir) = env.create_workspace("archive_ws", "folder");
    env.write_file(&ws_dir, "hello.md", b"hi");
    env.insert_file_record(&ws_id, "hello.md", r#"["tag1","tag2"]"#, "saved note", "");

    {
        let conn = env.state.db.lock().unwrap();
        conn.execute(
            "INSERT INTO notes (id, workspace_id, title, content, pinned, color, created_at, updated_at)
             VALUES ('n1', ?1, 'My Note', 'body text', 1, 'default', ?2, ?2)",
            params![&ws_id, now_unix()],
        )
        .unwrap();
        // Generic plugin KV should be backed up; vault must be excluded
        conn.execute(
            "INSERT INTO plugin_kv (plugin_id, key, value_json, updated_at)
             VALUES ('aterves.focus', 'goal', '120', ?1), ('vault', 'secret', '\"hidden\"', ?1)",
            params![now_unix()],
        )
        .unwrap();
    }

    let json_path = env.base_dir.join("backup.json");
    let zip_path = env.base_dir.join("backup.zip");

    let json_res = export_workspace_backup_impl(
        &env.state,
        None,
        json_path.to_string_lossy().to_string(),
        Some("json".into()),
    )
    .expect("json export should succeed");
    assert_eq!(json_res.counts.workspaces, 1);
    assert_eq!(json_res.counts.files, 1);
    assert_eq!(json_res.counts.notes, 1);

    let json_text = fs::read_to_string(&json_path).unwrap();
    assert!(!json_text.contains("\"vault\""), "vault KV must never be exported");

    let zip_res = export_workspace_backup_impl(
        &env.state,
        None,
        zip_path.to_string_lossy().to_string(),
        Some("zip".into()),
    )
    .expect("zip export should succeed");
    assert!(zip_res.size_bytes > 0);

    // Clear data and re-import from zip backup
    {
        let conn = env.state.db.lock().unwrap();
        conn.execute_batch("DELETE FROM notes; DELETE FROM files; DELETE FROM plugin_kv; DELETE FROM workspaces;").unwrap();
    }

    let imported = import_workspace_backup_sync(
        &env.state,
        zip_path.to_string_lossy().to_string(),
    )
    .expect("zip import should succeed");
    assert_eq!(imported.workspaces, 1);
    assert_eq!(imported.files, 1);
    assert_eq!(imported.notes, 1);

    let conn = env.state.db.lock().unwrap();
    let note_title: String = conn
        .query_row("SELECT title FROM notes WHERE id = 'n1'", [], |r| r.get(0))
        .unwrap();
    let file_note: String = conn
        .query_row("SELECT note FROM files WHERE workspace_id = ?1", params![&ws_id], |r| r.get(0))
        .unwrap();
    let vault_kv_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM plugin_kv WHERE plugin_id = 'vault'", [], |r| r.get(0))
        .unwrap();
    let focus_kv_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM plugin_kv WHERE plugin_id = 'aterves.focus'", [], |r| r.get(0))
        .unwrap();

    assert_eq!(note_title, "My Note");
    assert_eq!(file_note, "saved note");
    assert_eq!(vault_kv_count, 0);
    assert_eq!(focus_kv_count, 1);
}
