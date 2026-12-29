use std::fs;

use rusqlite::params;

use crate::core::db::test_support::TestEnv;

use super::commands::flick_to_ashtray_impl;
use super::retrieve::retrieve_from_ashtray_impl;

#[test]
fn flick_and_retrieve_preserves_bytes_and_metadata() {
    let env = TestEnv::new("ashtray_roundtrip");
    let (ws_id, ws_dir) = env.create_workspace("studio", "folder");
    let payload = b"important creative notes";
    env.write_file(&ws_dir, "docs/brief.txt", payload);
    env.insert_file_record(&ws_id, "docs/brief.txt", r#"["client","v2"]"#, "keep this", "");

    let item = flick_to_ashtray_impl(&env.state, ws_id.clone(), "docs/brief.txt".into())
        .expect("flick should succeed");
    assert!(!ws_dir.join("docs/brief.txt").exists());
    assert_eq!(item.tags, vec!["client", "v2"]);
    assert_eq!(item.note, "keep this");

    // Delete the original parent directory to verify retrieve recreates it cleanly
    fs::remove_dir_all(ws_dir.join("docs")).unwrap();
    assert!(!ws_dir.join("docs").exists());

    let restored_rel = retrieve_from_ashtray_impl(&env.state, item.id)
        .expect("retrieve should recreate parent and restore file");
    assert_eq!(restored_rel, "docs/brief.txt");
    assert_eq!(fs::read(ws_dir.join("docs/brief.txt")).unwrap(), payload);

    let conn = env.state.db.lock().unwrap();
    let (tags_json, note): (String, String) = conn
        .query_row(
            "SELECT tags_json, note FROM files WHERE workspace_id = ?1 AND rel_path = ?2",
            params![&ws_id, "docs/brief.txt"],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .unwrap();
    assert_eq!(tags_json, r#"["client","v2"]"#);
    assert_eq!(note, "keep this");
    let ashtray_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM ashtray", [], |r| r.get(0))
        .unwrap();
    assert_eq!(ashtray_count, 0);
}

#[test]
fn retrieve_refuses_to_overwrite_existing_file() {
    let env = TestEnv::new("ashtray_conflict");
    let (ws_id, ws_dir) = env.create_workspace("studio", "folder");
    env.write_file(&ws_dir, "report.md", b"original");

    let item = flick_to_ashtray_impl(&env.state, ws_id, "report.md".into())
        .expect("flick should succeed");

    // A new file now occupies the original path
    env.write_file(&ws_dir, "report.md", b"replacement");

    let err = retrieve_from_ashtray_impl(&env.state, item.id)
        .expect_err("retrieve must not silently overwrite existing file");
    assert!(err.contains("Restore conflict"));
    assert_eq!(fs::read_to_string(ws_dir.join("report.md")).unwrap(), "replacement");
}
