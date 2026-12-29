use std::fs;

use rusqlite::params;

use crate::core::db::test_support::TestEnv;
use crate::core::db::now_unix;

use super::dto::BatchRenameEntry;
use super::mutations::relocate_virtual_folder_tree;
use super::reconcile::relink_file_record_impl;
use super::rename::{batch_rename_items_impl, rename_item_impl};

#[test]
fn rename_item_updates_disk_and_metadata_with_unicode() {
    let env = TestEnv::new("explorer_rename");
    let (ws_id, ws_dir) = env.create_workspace("studio", "folder");
    env.write_file(&ws_dir, "notes/draft.md", b"hello world");
    let file_id = env.insert_file_record(&ws_id, "notes/draft.md", r#"["design"]"#, "my note", "");

    let new_rel = rename_item_impl(
        &env.state,
        ws_id.clone(),
        "notes/draft.md".into(),
        "企画書 最終版.md".into(),
    )
    .expect("rename should succeed");

    assert_eq!(new_rel, "notes/企画書 最終版.md");
    assert!(!ws_dir.join("notes/draft.md").exists());
    assert!(ws_dir.join("notes/企画書 最終版.md").exists());

    let conn = env.state.db.lock().unwrap();
    let (db_rel, db_tags, db_note): (String, String, String) = conn
        .query_row(
            "SELECT rel_path, tags_json, note FROM files WHERE id = ?1",
            params![&file_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .unwrap();
    assert_eq!(db_rel, "notes/企画書 最終版.md");
    assert_eq!(db_tags, r#"["design"]"#);
    assert_eq!(db_note, "my note");
}

#[test]
fn rename_item_rejects_traversal_and_collisions() {
    let env = TestEnv::new("explorer_rename_guard");
    let (ws_id, ws_dir) = env.create_workspace("guard", "folder");
    env.write_file(&ws_dir, "a.txt", b"a");
    env.write_file(&ws_dir, "b.txt", b"b");

    assert!(rename_item_impl(&env.state, ws_id.clone(), "a.txt".into(), "../escape.txt".into()).is_err());
    assert!(rename_item_impl(&env.state, ws_id.clone(), "a.txt".into(), "sub/a.txt".into()).is_err());
    assert!(rename_item_impl(&env.state, ws_id.clone(), "a.txt".into(), "  ".into()).is_err());
    assert!(rename_item_impl(&env.state, ws_id, "a.txt".into(), "b.txt".into()).is_err());
    assert_eq!(fs::read_to_string(ws_dir.join("a.txt")).unwrap(), "a");
    assert_eq!(fs::read_to_string(ws_dir.join("b.txt")).unwrap(), "b");
}

#[test]
fn batch_rename_supports_atomic_name_swap() {
    let env = TestEnv::new("explorer_batch_swap");
    let (ws_id, ws_dir) = env.create_workspace("swap", "folder");
    env.write_file(&ws_dir, "a.txt", b"content-a");
    env.write_file(&ws_dir, "b.txt", b"content-b");
    let id_a = env.insert_file_record(&ws_id, "a.txt", r#"["tagA"]"#, "", "");
    let id_b = env.insert_file_record(&ws_id, "b.txt", r#"["tagB"]"#, "", "");

    let res = batch_rename_items_impl(
        &env.state,
        ws_id,
        vec![
            BatchRenameEntry {
                old_rel_path: "a.txt".into(),
                new_name: "b.txt".into(),
            },
            BatchRenameEntry {
                old_rel_path: "b.txt".into(),
                new_name: "a.txt".into(),
            },
        ],
    )
    .expect("batch swap should succeed");

    assert_eq!(res.renamed_count, 2);
    assert!(res.errors.is_empty());
    assert_eq!(fs::read_to_string(ws_dir.join("a.txt")).unwrap(), "content-b");
    assert_eq!(fs::read_to_string(ws_dir.join("b.txt")).unwrap(), "content-a");

    let conn = env.state.db.lock().unwrap();
    let rel_a: String = conn
        .query_row("SELECT rel_path FROM files WHERE id = ?1", params![&id_a], |r| r.get(0))
        .unwrap();
    let rel_b: String = conn
        .query_row("SELECT rel_path FROM files WHERE id = ?1", params![&id_b], |r| r.get(0))
        .unwrap();
    assert_eq!(rel_a, "b.txt");
    assert_eq!(rel_b, "a.txt");
}

#[test]
fn relocate_virtual_folder_tree_updates_descendants() {
    let env = TestEnv::new("explorer_vfolder");
    let (ws_id, _) = env.create_workspace("virtual", "virtual");
    let now = now_unix();
    {
        let conn = env.state.db.lock().unwrap();
        conn.execute(
            "INSERT INTO virtual_folders (id, workspace_id, path, created_at) VALUES ('vf1', ?1, 'design', ?2)",
            params![&ws_id, now],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO virtual_folders (id, workspace_id, path, created_at) VALUES ('vf2', ?1, 'design/icons', ?2)",
            params![&ws_id, now],
        )
        .unwrap();
    }
    let f1 = env.insert_file_record(&ws_id, "logo.svg", "[]", "", "design");
    let f2 = env.insert_file_record(&ws_id, "home.svg", "[]", "", "design/icons");

    let conn = env.state.db.lock().unwrap();
    relocate_virtual_folder_tree(&conn, &ws_id, "design", "brand", "rename").unwrap();

    let vf1: String = conn
        .query_row("SELECT path FROM virtual_folders WHERE id = 'vf1'", [], |r| r.get(0))
        .unwrap();
    let vf2: String = conn
        .query_row("SELECT path FROM virtual_folders WHERE id = 'vf2'", [], |r| r.get(0))
        .unwrap();
    let f1_vf: String = conn
        .query_row("SELECT virtual_folder FROM files WHERE id = ?1", params![&f1], |r| r.get(0))
        .unwrap();
    let f2_vf: String = conn
        .query_row("SELECT virtual_folder FROM files WHERE id = ?1", params![&f2], |r| r.get(0))
        .unwrap();

    assert_eq!(vf1, "brand");
    assert_eq!(vf2, "brand/icons");
    assert_eq!(f1_vf, "brand");
    assert_eq!(f2_vf, "brand/icons");
}

#[test]
fn relink_file_record_guards_and_merges_metadata() {
    let env = TestEnv::new("explorer_relink");
    let (ws_id, ws_dir) = env.create_workspace("relink", "folder");
    env.write_file(&ws_dir, "new.md", b"updated");
    let old_id = env.insert_file_record(&ws_id, "old.md", r#"["alpha","shared"]"#, "old note", "");
    let _new_id = env.insert_file_record(&ws_id, "new.md", r#"["Shared","beta"]"#, "new note", "");

    // Without merge_if_exists, must refuse to clobber target metadata
    let err = relink_file_record_impl(
        &env.state,
        old_id.clone(),
        ws_id.clone(),
        "new.md".into(),
        Some(false),
    )
    .unwrap_err();
    assert!(err.starts_with("TARGET_HAS_METADATA:"));

    // With merge_if_exists, combines tags (case-insensitive dedup) and notes
    let res = relink_file_record_impl(
        &env.state,
        old_id.clone(),
        ws_id.clone(),
        "new.md".into(),
        Some(true),
    )
    .expect("merge relink should succeed");
    assert_eq!(res.new_rel_path, "new.md");

    let conn = env.state.db.lock().unwrap();
    let (tags_json, note): (String, String) = conn
        .query_row(
            "SELECT tags_json, note FROM files WHERE id = ?1",
            params![&old_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .unwrap();
    assert_eq!(tags_json, r#"["alpha","shared","beta"]"#);
    assert_eq!(note, "old note\n\nnew note");
}
