use rusqlite::params;

use crate::core::db::now_unix;
use crate::core::db::test_support::TestEnv;

use super::global_search_sync;

#[test]
fn global_search_matches_files_tags_notes_and_respects_scope() {
    let env = TestEnv::new("global_search");
    let (ws_a, ws_a_dir) = env.create_workspace("alpha", "folder");
    let (ws_b, ws_b_dir) = env.create_workspace("beta", "folder");

    env.write_file(&ws_a_dir, "specs/roadmap.md", b"Stabilize the core file OS layer");
    env.insert_file_record(&ws_a, "specs/roadmap.md", r#"["priority"]"#, "core milestone", "");

    env.write_file(&ws_b_dir, "other.txt", b"unrelated zeppelin content");

    {
        let conn = env.state.db.lock().unwrap();
        conn.execute(
            "INSERT INTO notes (id, workspace_id, title, content, pinned, color, created_at, updated_at)
             VALUES ('n1', ?1, 'Release Checklist', 'Verify stabilize gate passes', 1, 'default', ?2, ?2)",
            params![&ws_a, now_unix()],
        )
        .unwrap();
    }

    // Active workspace scope finds file + note in ws_a
    let hits_a = global_search_sync(
        &env.state,
        "stabilize".into(),
        Some("workspace".into()),
        Some(ws_a.clone()),
        None,
        Some(20),
    )
    .expect("search should succeed");
    assert!(hits_a.iter().any(|h| h.kind == "file" && h.title == "roadmap.md"));
    assert!(hits_a.iter().any(|h| h.kind == "note" && h.title == "Release Checklist"));

    // Active workspace scope does NOT leak hits from ws_b
    let hits_b_from_a = global_search_sync(
        &env.state,
        "zeppelin".into(),
        Some("workspace".into()),
        Some(ws_a),
        None,
        Some(20),
    )
    .expect("scoped search should succeed");
    assert!(hits_b_from_a.is_empty());

    // Scope "all" finds ws_b file
    let hits_all = global_search_sync(
        &env.state,
        "zeppelin".into(),
        Some("all".into()),
        None,
        None,
        Some(20),
    )
    .expect("all-workspace search should succeed");
    assert_eq!(hits_all.len(), 1);
    assert_eq!(hits_all[0].workspace_id, ws_b);
    assert_eq!(hits_all[0].title, "other.txt");
}

#[test]
fn global_search_empty_query_returns_no_hits() {
    let env = TestEnv::new("global_search_empty");
    let hits = global_search_sync(&env.state, "   ".into(), Some("all".into()), None, None, None)
        .expect("empty search should succeed");
    assert!(hits.is_empty());
}
