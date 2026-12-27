use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

use rusqlite::{params, Connection};
use uuid::Uuid;

use super::{
    apply_watcher_renames, capture_fingerprint, compute_quick_hash,
    reconcile_workspace_files_with_db,
};

fn make_temp_dir(label: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("aterves_fid_{label}_{}", Uuid::now_v7()));
    fs::create_dir_all(&dir).unwrap();
    dir
}

fn setup_test_db(ws_id: &str, ws_root: &Path) -> Connection {
    let conn = Connection::open_in_memory().unwrap();
    conn.execute_batch(
        "
        CREATE TABLE workspaces (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            jp_label TEXT NOT NULL DEFAULT '',
            path TEXT NOT NULL UNIQUE,
            memo TEXT NOT NULL DEFAULT '',
            created_at INTEGER NOT NULL
        );
        CREATE TABLE files (
            id TEXT PRIMARY KEY,
            workspace_id TEXT NOT NULL,
            rel_path TEXT NOT NULL,
            tags_json TEXT NOT NULL DEFAULT '[]',
            note TEXT NOT NULL DEFAULT '',
            media_json TEXT,
            updated_at INTEGER NOT NULL,
            ai_tag_status TEXT NOT NULL DEFAULT 'none',
            ai_tag_error TEXT NOT NULL DEFAULT '',
            ai_tag_attempts INTEGER NOT NULL DEFAULT 0,
            ai_tag_updated_at INTEGER NOT NULL DEFAULT 0,
            virtual_folder TEXT NOT NULL DEFAULT '',
            fs_id TEXT NOT NULL DEFAULT '',
            size_bytes INTEGER NOT NULL DEFAULT -1,
            quick_hash TEXT NOT NULL DEFAULT '',
            missing_since INTEGER NOT NULL DEFAULT 0,
            UNIQUE(workspace_id, rel_path)
        );
        CREATE TABLE pdf_text_cache (file_path TEXT PRIMARY KEY);
        CREATE TABLE docx_text_cache (file_path TEXT PRIMARY KEY);
        ",
    )
    .unwrap();
    conn.execute(
        "INSERT INTO workspaces(id, name, path, created_at) VALUES(?1, 'TestWS', ?2, 1)",
        params![ws_id, ws_root.to_string_lossy().to_string()],
    )
    .unwrap();
    conn
}

#[test]
fn quick_hash_skips_tiny_files_and_hashes_normal_and_large() {
    let dir = make_temp_dir("qhash");
    let tiny = dir.join("tiny.txt");
    fs::write(&tiny, b"short").unwrap();
    assert!(compute_quick_hash(&tiny, 5).is_none());

    let normal = dir.join("normal.bin");
    let data = vec![42u8; 200];
    fs::write(&normal, &data).unwrap();
    let h1 = compute_quick_hash(&normal, data.len() as u64).unwrap();
    let h2 = compute_quick_hash(&normal, data.len() as u64).unwrap();
    assert_eq!(h1, h2);

    let large = dir.join("large.bin");
    let mut big = vec![7u8; 300 * 1024];
    fs::write(&large, &big).unwrap();
    let hb1 = compute_quick_hash(&large, big.len() as u64).unwrap();
    big[150 * 1024] = 99;
    fs::write(&large, &big).unwrap();
    let hb2 = compute_quick_hash(&large, big.len() as u64).unwrap();
    assert_ne!(hb1, hb2);

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn reconcile_auto_relinks_by_fs_id_and_preserves_id() {
    let dir = make_temp_dir("fsid");
    let orig = dir.join("alpha.txt");
    fs::write(
        &orig,
        "hello world this is a test file with enough bytes to fingerprint cleanly!",
    )
    .unwrap();

    let ws_id = "ws-1";
    let mut conn = setup_test_db(ws_id, &dir);
    let fp = capture_fingerprint(&orig, true).unwrap();
    conn.execute(
        "INSERT INTO files(id, workspace_id, rel_path, tags_json, note, updated_at, fs_id, size_bytes, quick_hash)
         VALUES('file-original-id', ?1, 'alpha.txt', '[\"DESIGN\"]', 'important', 1, ?2, ?3, ?4)",
        params![ws_id, fp.fs_id, fp.size_bytes, fp.quick_hash],
    )
    .unwrap();

    let sub = dir.join("nested");
    fs::create_dir_all(&sub).unwrap();
    let moved = sub.join("beta_renamed.txt");
    fs::rename(&orig, &moved).unwrap();
    {
        let mut f = fs::OpenOptions::new().append(true).open(&moved).unwrap();
        writeln!(f, "edited after external move").unwrap();
    }

    let res = reconcile_workspace_files_with_db(ws_id, |f| f(&mut conn)).unwrap();
    assert_eq!(res.relinked.len(), 1);
    assert_eq!(res.relinked[0].file_id, "file-original-id");
    assert_eq!(res.relinked[0].new_rel_path, "nested/beta_renamed.txt");
    assert_eq!(res.relinked[0].matched_by, "fs_id");
    assert!(res.unlinked.is_empty());

    let (rel, note): (String, String) = conn
        .query_row(
            "SELECT rel_path, note FROM files WHERE id = 'file-original-id'",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .unwrap();
    assert_eq!(rel, "nested/beta_renamed.txt");
    assert_eq!(note, "important");

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn reconcile_flags_ambiguous_duplicates_without_guessing() {
    let dir = make_temp_dir("dup");
    let payload = "identical content repeated across two duplicate files for safety testing 1234567890";
    let copy1 = dir.join("copy1.txt");
    let copy2 = dir.join("copy2.txt");
    fs::write(&copy1, payload).unwrap();
    fs::write(&copy2, payload).unwrap();
    let qh = compute_quick_hash(&copy1, payload.len() as u64).unwrap();

    let ws_id = "ws-dup";
    let mut conn = setup_test_db(ws_id, &dir);
    conn.execute(
        "INSERT INTO files(id, workspace_id, rel_path, tags_json, note, updated_at, fs_id, size_bytes, quick_hash)
         VALUES('file-dup-id', ?1, 'old.txt', '[\"KEEP\"]', 'do not guess', 1, 'deadbeef:00000001', ?2, ?3)",
        params![ws_id, payload.len() as i64, qh],
    )
    .unwrap();

    let res = reconcile_workspace_files_with_db(ws_id, |f| f(&mut conn)).unwrap();
    assert!(res.relinked.is_empty());
    assert_eq!(res.unlinked.len(), 1);
    assert_eq!(res.unlinked[0].reason, "ambiguous_duplicate");
    assert_eq!(res.unlinked[0].suggestions.len(), 2);

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn reconcile_suggests_cross_workspace_match_without_auto_mutating() {
    let dir_a = make_temp_dir("ws_a");
    let dir_b = make_temp_dir("ws_b");
    let orig = dir_a.join("spec.md");
    let payload = "cross workspace document content with enough bytes to compute quick hash cleanly!";
    fs::write(&orig, payload).unwrap();

    let mut conn = setup_test_db("ws-a", &dir_a);
    conn.execute(
        "INSERT INTO workspaces(id, name, path, created_at) VALUES('ws-b', 'WorkspaceB', ?1, 1)",
        params![dir_b.to_string_lossy().to_string()],
    )
    .unwrap();

    let fp = capture_fingerprint(&orig, true).unwrap();
    conn.execute(
        "INSERT INTO files(id, workspace_id, rel_path, tags_json, note, updated_at, fs_id, size_bytes, quick_hash)
         VALUES('file-xws', 'ws-a', 'spec.md', '[\"SPEC\"]', 'moved to B', 1, ?1, ?2, ?3)",
        params![fp.fs_id, fp.size_bytes, fp.quick_hash],
    )
    .unwrap();

    fs::rename(&orig, dir_b.join("spec_moved.md")).unwrap();

    let res = reconcile_workspace_files_with_db("ws-a", |f| f(&mut conn)).unwrap();
    assert!(res.relinked.is_empty());
    assert_eq!(res.unlinked.len(), 1);
    assert_eq!(res.unlinked[0].suggestions.len(), 1);
    assert!(res.unlinked[0].suggestions[0].cross_workspace);
    assert_eq!(res.unlinked[0].suggestions[0].workspace_id, "ws-b");
    assert_eq!(res.unlinked[0].suggestions[0].rel_path, "spec_moved.md");

    let _ = fs::remove_dir_all(&dir_a);
    let _ = fs::remove_dir_all(&dir_b);
}

#[test]
fn reconcile_prunes_empty_metadata_orphans_silently() {
    let dir = make_temp_dir("prune");
    let ws_id = "ws-prune";
    let mut conn = setup_test_db(ws_id, &dir);
    conn.execute(
        "INSERT INTO files(id, workspace_id, rel_path, tags_json, note, updated_at)
         VALUES('empty-orphan', ?1, 'vanished.txt', '[]', '', 1)",
        params![ws_id],
    )
    .unwrap();

    let res = reconcile_workspace_files_with_db(ws_id, |f| f(&mut conn)).unwrap();
    assert_eq!(res.pruned_empty_count, 1);
    assert!(res.unlinked.is_empty());

    let count: i64 = conn
        .query_row("SELECT COUNT(*) FROM files", [], |r| r.get(0))
        .unwrap();
    assert_eq!(count, 0);

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn reconcile_auto_relinks_by_content_hash_when_fs_id_changes() {
    let dir = make_temp_dir("qhash_relink");
    let payload = "cross-drive moved document payload with enough bytes for deterministic quick hash!";
    let moved = dir.join("archive").join("renamed_copy.txt");
    fs::create_dir_all(moved.parent().unwrap()).unwrap();
    fs::write(&moved, payload).unwrap();
    let qh = compute_quick_hash(&moved, payload.len() as u64).unwrap();

    let ws_id = "ws-xdrive";
    let mut conn = setup_test_db(ws_id, &dir);
    conn.execute(
        "INSERT INTO files(id, workspace_id, rel_path, tags_json, note, updated_at, fs_id, size_bytes, quick_hash)
         VALUES('file-xdrive-id', ?1, 'orig.txt', '[\"ARCHIVE\"]', 'cross-drive note', 1, '11111111:00000001', ?2, ?3)",
        params![ws_id, payload.len() as i64, qh],
    )
    .unwrap();

    let res = reconcile_workspace_files_with_db(ws_id, |f| f(&mut conn)).unwrap();
    assert_eq!(res.relinked.len(), 1);
    assert_eq!(res.relinked[0].file_id, "file-xdrive-id");
    assert_eq!(res.relinked[0].new_rel_path, "archive/renamed_copy.txt");
    assert_eq!(res.relinked[0].matched_by, "content_hash");
    assert!(res.unlinked.is_empty());

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn watcher_rename_updates_folder_descendants_and_refuses_to_overwrite_conflict() {
    let dir = make_temp_dir("watcher_ren");
    let old_dir = dir.join("FolderA");
    let new_dir = dir.join("FolderB");
    fs::create_dir_all(&old_dir).unwrap();
    let old_child = old_dir.join("doc.txt");
    fs::write(
        &old_child,
        "hello folder descendant file content with more than 64 bytes for hashing!",
    )
    .unwrap();

    let ws_id = "ws-watch";
    let mut conn = setup_test_db(ws_id, &dir);
    conn.execute(
        "INSERT INTO files(id, workspace_id, rel_path, tags_json, note, updated_at)
         VALUES('child-1', ?1, 'FolderA/doc.txt', '[\"TAG1\"]', 'from A', 1)",
        params![ws_id],
    )
    .unwrap();

    fs::rename(&old_dir, &new_dir).unwrap();
    let summary = apply_watcher_renames(
        &mut conn,
        ws_id,
        &dir,
        vec![(old_dir.clone(), new_dir.clone())],
    );
    assert_eq!(summary.relinked.len(), 1);
    assert_eq!(summary.relinked[0].file_id, "child-1");
    assert_eq!(summary.relinked[0].new_rel_path, "FolderB/doc.txt");
    assert!(summary.conflicts.is_empty());

    conn.execute(
        "INSERT INTO files(id, workspace_id, rel_path, tags_json, note, updated_at)
         VALUES('existing-dest', ?1, 'FolderB/taken.txt', '[\"KEEP_ME\"]', 'dest note', 1)",
        params![ws_id],
    )
    .unwrap();
    let src_file = new_dir.join("doc.txt");
    let dst_file = new_dir.join("taken.txt");
    fs::rename(&src_file, &dst_file).unwrap();

    let summary2 = apply_watcher_renames(&mut conn, ws_id, &dir, vec![(src_file, dst_file)]);
    assert!(summary2.relinked.is_empty());
    assert_eq!(summary2.conflicts.len(), 1);
    assert_eq!(summary2.conflicts[0].file_id, "child-1");

    let dest_note: String = conn
        .query_row("SELECT note FROM files WHERE id = 'existing-dest'", [], |r| r.get(0))
        .unwrap();
    assert_eq!(dest_note, "dest note");

    let _ = fs::remove_dir_all(&dir);
}
