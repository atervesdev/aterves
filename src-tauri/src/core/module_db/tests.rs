use std::fs;

use rusqlite::Connection;

use crate::core::db::{new_id, AppState};

use super::*;

#[test]
fn test_fresh_root_has_no_optional_plugin_tables_and_resets_on_root_switch() {
    let _root_guard = crate::core::db::lock_active_root_for_test();
    let base = std::env::temp_dir().join(format!("aterves_mod_db_test_{}", new_id()));
    let bootstrap = base.join("bootstrap");
    let root_a = base.join("root_a");
    let root_b = base.join("root_b");
    fs::create_dir_all(&bootstrap).unwrap();

    let state = AppState::init(bootstrap).unwrap();
    state.configure_root(&root_a.to_string_lossy()).unwrap();

    let init_tasks = |conn: &Connection| -> Result<(), String> {
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS tasks (
                id TEXT PRIMARY KEY,
                workspace_id TEXT NOT NULL DEFAULT '',
                title TEXT NOT NULL DEFAULT '',
                description TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL DEFAULT 'todo',
                priority TEXT NOT NULL DEFAULT 'med',
                due_date TEXT NOT NULL DEFAULT '',
                tags_json TEXT NOT NULL DEFAULT '[]',
                position INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            );",
        )
        .map_err(|e| e.to_string())
    };

    // Read-only lookups on unused plugins must NOT create empty plugin.db files
    assert!(state
        .module_dbs
        .with_db_if_exists(&state, "tasks", init_tasks, |_| Ok(1))
        .unwrap()
        .is_none());
    assert!(!ModuleDbRegistry::db_path(&state, "tasks").exists());

    // Writing through tasks DB creates .aterves/plugin_data/tasks/plugin.db
    state
        .module_dbs
        .with_db(&state, "tasks", init_tasks, |conn| {
            conn.execute(
                "INSERT INTO tasks (id, workspace_id, title, created_at, updated_at)
                 VALUES ('t1', 'ws1', 'Ship isolated DBs', 1, 1)",
                [],
            )
            .map_err(|e| e.to_string())?;
            Ok(())
        })
        .unwrap();
    assert!(root_a
        .join(".aterves")
        .join("plugin_data")
        .join("tasks")
        .join("plugin.db")
        .is_file());

    // Calculator state.json roundtrip + path-traversal rejection
    assert!(read_builtin_plugin_state_json(&state, "../bad").is_err());
    write_builtin_plugin_state_json(&state, "calculator", r#"{"memory":42}"#).unwrap();
    assert_eq!(
        read_builtin_plugin_state_json(&state, "calculator")
            .unwrap()
            .as_deref(),
        Some(r#"{"memory":42}"#)
    );
    assert!(root_a
        .join(".aterves")
        .join("plugin_data")
        .join("calculator")
        .join("state.json")
        .is_file());

    // Root switch must drop Root A handles and see clean Root B
    state.configure_root(&root_b.to_string_lossy()).unwrap();
    assert!(state
        .module_dbs
        .with_db_if_exists(&state, "tasks", init_tasks, |_| Ok(1))
        .unwrap()
        .is_none());
    assert!(read_builtin_plugin_state_json(&state, "calculator")
        .unwrap()
        .is_none());

    drop(state);
    let _ = fs::remove_dir_all(&base);
}

#[test]
fn test_plugin_data_usage_export_and_safe_clear() {
    let _root_guard = crate::core::db::lock_active_root_for_test();
    let base = std::env::temp_dir().join(format!("aterves_usage_exp_{}", new_id()));
    let bootstrap = base.join("bootstrap");
    let root = base.join("root");
    fs::create_dir_all(&bootstrap).unwrap();

    let state = AppState::init(bootstrap).unwrap();
    state.configure_root(&root.to_string_lossy()).unwrap();

    let init_tasks = |conn: &Connection| -> Result<(), String> {
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS tasks (
                id TEXT PRIMARY KEY,
                workspace_id TEXT NOT NULL DEFAULT '',
                title TEXT NOT NULL DEFAULT '',
                description TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL DEFAULT 'todo',
                priority TEXT NOT NULL DEFAULT 'med',
                due_date TEXT NOT NULL DEFAULT '',
                tags_json TEXT NOT NULL DEFAULT '[]',
                position INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            );",
        )
        .map_err(|e| e.to_string())
    };

    // Populate tasks (SQLite), calculator (state.json), and an external KV plugin
    state
        .module_dbs
        .with_db(&state, "tasks", init_tasks, |conn| {
            conn.execute(
                "INSERT INTO tasks (id, workspace_id, title, description, status, priority, due_date, tags_json, position, created_at, updated_at)
                 VALUES ('t1', 'ws1', 'Hello, \"World\"', 'line1\nline2', 'todo', 'high', '', '[]', 0, 1, 1)",
                [],
            )
            .map_err(|e| e.to_string())?;
            Ok(())
        })
        .unwrap();

    write_builtin_plugin_state_json(
        &state,
        "calculator",
        r#"{"sheets":[{"id":"s1","title":"Budget","content":"2+2","updatedAt":10}],"history":[{"id":"h1","expression":"2+2","result":"4","timestamp":11}]}"#,
    )
    .unwrap();

    {
        let main_conn = state.db.lock().unwrap();
        main_conn
            .execute(
                "INSERT INTO plugin_kv (plugin_id, key, value_json, updated_at)
                 VALUES ('com.example.demo', 'count', '42', 100)",
                [],
            )
            .unwrap();
    }

    // 1. Usage inspection lists all three plugins with non-zero bytes
    let usage = collect_plugin_data_usage(&state).unwrap();
    let tasks_u = usage.iter().find(|u| u.id == "tasks").unwrap();
    assert!(tasks_u.has_db && tasks_u.size_bytes > 0);
    let calc_u = usage.iter().find(|u| u.id == "calculator").unwrap();
    assert!(calc_u.has_state_json && calc_u.size_bytes > 0);
    let kv_u = usage.iter().find(|u| u.id == "com.example.demo").unwrap();
    assert_eq!(kv_u.kv_entries, 1);

    // 2. Generic export refuses raw Vault export without password
    let vault_exp = export_plugin_data_impl(
        &state,
        "vault",
        "json",
        &base.join("vault.json").to_string_lossy(),
    );
    assert!(vault_exp.is_err());

    // 3. Export tasks as JSON & RFC-4180 CSV
    let tasks_json = base.join("tasks.json");
    let res_j =
        export_plugin_data_impl(&state, "tasks", "json", &tasks_json.to_string_lossy()).unwrap();
    assert_eq!(res_j.record_count, 1);
    let parsed_j: serde_json::Value =
        serde_json::from_str(&fs::read_to_string(&tasks_json).unwrap()).unwrap();
    assert_eq!(parsed_j["pluginId"], "tasks");
    assert_eq!(parsed_j["tables"]["tasks"][0]["title"], "Hello, \"World\"");

    let tasks_csv = base.join("tasks.csv");
    let res_c =
        export_plugin_data_impl(&state, "tasks", "csv", &tasks_csv.to_string_lossy()).unwrap();
    assert_eq!(res_c.record_count, 1);
    let csv_raw = fs::read_to_string(&tasks_csv).unwrap();
    assert!(csv_raw.contains("\"Hello, \"\"World\"\"\""));

    // 4. Export calculator as CSV (sheets + history)
    let calc_csv = base.join("calc.csv");
    let res_calc =
        export_plugin_data_impl(&state, "calculator", "csv", &calc_csv.to_string_lossy()).unwrap();
    assert_eq!(res_calc.record_count, 2);
    let calc_raw = fs::read_to_string(&calc_csv).unwrap();
    assert!(calc_raw.contains("sheet,s1,Budget,2+2,10"));
    assert!(calc_raw.contains("history,h1,2+2,4,11"));

    // 5. Vault clear requires exact WIPE VAULT confirmation
    assert!(clear_plugin_data_impl(&state, "vault", None).is_err());
    assert!(clear_plugin_data_impl(&state, "vault", Some("wrong")).is_err());

    // 6. Clear open SQLite plugin ("tasks") and KV plugin ("com.example.demo") cleanly on Windows
    clear_plugin_data_impl(&state, "tasks", None).unwrap();
    assert!(!ModuleDbRegistry::db_path(&state, "tasks").exists());
    clear_plugin_data_impl(&state, "com.example.demo", None).unwrap();

    let usage_after = collect_plugin_data_usage(&state).unwrap();
    assert!(usage_after
        .iter()
        .all(|u| u.id != "tasks" && u.id != "com.example.demo"));
    assert!(usage_after.iter().any(|u| u.id == "calculator"));

    drop(state);
    let _ = fs::remove_dir_all(&base);
}
