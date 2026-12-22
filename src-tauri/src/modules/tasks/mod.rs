use std::collections::HashSet;
use std::fs;
use std::path::PathBuf;

use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::core::db::{new_id, now_unix, AppState};

const TASKS_MODULE_ID: &str = "tasks";

fn init_tasks_schema(conn: &Connection) -> Result<(), String> {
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
        );
        CREATE INDEX IF NOT EXISTS idx_tasks_workspace ON tasks(workspace_id, status, position);",
    )
    .map_err(|e| format!("failed to initialize tasks plugin.db schema: {e}"))
}

pub(crate) fn with_tasks_db<T>(
    state: &AppState,
    f: impl FnOnce(&Connection) -> Result<T, String>,
) -> Result<T, String> {
    state
        .module_dbs
        .with_db(state, TASKS_MODULE_ID, init_tasks_schema, f)
}

pub(crate) fn with_tasks_db_if_exists<T>(
    state: &AppState,
    f: impl FnOnce(&Connection) -> Result<T, String>,
) -> Result<Option<T>, String> {
    state
        .module_dbs
        .with_db_if_exists(state, TASKS_MODULE_ID, init_tasks_schema, f)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskItemDto {
    pub id: String,
    pub workspace_id: String,
    pub title: String,
    pub description: String,
    pub status: String,
    pub priority: String,
    pub due_date: String,
    pub tags: Vec<String>,
    pub position: i64,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateTaskInput {
    pub workspace_id: String,
    pub title: String,
    pub description: Option<String>,
    pub status: Option<String>,
    pub priority: Option<String>,
    pub due_date: Option<String>,
    pub tags: Option<Vec<String>>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateTaskInput {
    pub id: String,
    pub title: Option<String>,
    pub description: Option<String>,
    pub status: Option<String>,
    pub priority: Option<String>,
    pub due_date: Option<String>,
    pub tags: Option<Vec<String>>,
    pub position: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TodoSyncResultDto {
    pub file_path: String,
    pub count: usize,
}

fn normalize_status(s: &str) -> String {
    match s.trim().to_lowercase().as_str() {
        "doing" | "in_progress" | "in-progress" => "doing".into(),
        "done" | "completed" => "done".into(),
        _ => "todo".into(),
    }
}

fn normalize_priority(s: &str) -> String {
    match s.trim().to_lowercase().as_str() {
        "high" | "p1" => "high".into(),
        "low" | "p3" => "low".into(),
        _ => "med".into(),
    }
}

fn map_task_row(r: &rusqlite::Row<'_>) -> rusqlite::Result<TaskItemDto> {
    let tags_json: String = r.get(7)?;
    let tags: Vec<String> = serde_json::from_str(&tags_json).unwrap_or_default();
    Ok(TaskItemDto {
        id: r.get(0)?,
        workspace_id: r.get(1)?,
        title: r.get(2)?,
        description: r.get(3)?,
        status: r.get(4)?,
        priority: r.get(5)?,
        due_date: r.get(6)?,
        tags,
        position: r.get(8)?,
        created_at: r.get(9)?,
        updated_at: r.get(10)?,
    })
}

#[tauri::command]
pub fn list_tasks(
    state: State<'_, AppState>,
    workspace_id: Option<String>,
    scope: Option<String>,
) -> Result<Vec<TaskItemDto>, String> {
    let all = scope.as_deref() == Some("all")
        || workspace_id.as_deref().unwrap_or("").trim().is_empty();

    Ok(with_tasks_db_if_exists(&state, |conn| {
        let mut out = Vec::new();
        if all {
            let mut stmt = conn
                .prepare(
                    "SELECT id, workspace_id, title, description, status, priority, due_date, tags_json, position, created_at, updated_at
                     FROM tasks
                     ORDER BY CASE status WHEN 'doing' THEN 0 WHEN 'todo' THEN 1 ELSE 2 END, position ASC, updated_at DESC",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map([], map_task_row)
                .map_err(|e| e.to_string())?;
            for r in rows.flatten() {
                out.push(r);
            }
        } else {
            let ws = workspace_id.unwrap_or_default();
            let mut stmt = conn
                .prepare(
                    "SELECT id, workspace_id, title, description, status, priority, due_date, tags_json, position, created_at, updated_at
                     FROM tasks
                     WHERE workspace_id = ?1
                     ORDER BY CASE status WHEN 'doing' THEN 0 WHEN 'todo' THEN 1 ELSE 2 END, position ASC, updated_at DESC",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![ws], map_task_row)
                .map_err(|e| e.to_string())?;
            for r in rows.flatten() {
                out.push(r);
            }
        }
        Ok(out)
    })?
    .unwrap_or_default())
}

#[tauri::command]
pub fn create_task(
    state: State<'_, AppState>,
    input: CreateTaskInput,
) -> Result<TaskItemDto, String> {
    let title = input.title.trim().to_string();
    if title.is_empty() {
        return Err("task title cannot be empty".into());
    }
    with_tasks_db(&state, |conn| {
        let id = new_id();
        let now = now_unix();
        let status = normalize_status(input.status.as_deref().unwrap_or("todo"));
        let priority = normalize_priority(input.priority.as_deref().unwrap_or("med"));
        let description = input.description.unwrap_or_default();
        let due_date = input.due_date.unwrap_or_default().trim().to_string();
        let tags = input.tags.unwrap_or_default();
        let tags_json = serde_json::to_string(&tags).unwrap_or_else(|_| "[]".into());

        let next_pos: i64 = conn
            .query_row(
                "SELECT COALESCE(MAX(position), -1) + 1 FROM tasks WHERE workspace_id = ?1 AND status = ?2",
                params![&input.workspace_id, &status],
                |r| r.get(0),
            )
            .unwrap_or(0);

        conn.execute(
            "INSERT INTO tasks (id, workspace_id, title, description, status, priority, due_date, tags_json, position, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
            params![
                &id,
                &input.workspace_id,
                &title,
                &description,
                &status,
                &priority,
                &due_date,
                &tags_json,
                next_pos,
                now,
                now
            ],
        )
        .map_err(|e| format!("failed to create task: {e}"))?;

        Ok(TaskItemDto {
            id,
            workspace_id: input.workspace_id,
            title,
            description,
            status,
            priority,
            due_date,
            tags,
            position: next_pos,
            created_at: now,
            updated_at: now,
        })
    })
}

#[tauri::command]
pub fn update_task(
    state: State<'_, AppState>,
    input: UpdateTaskInput,
) -> Result<TaskItemDto, String> {
    with_tasks_db(&state, |conn| {
        let existing = conn
            .query_row(
                "SELECT id, workspace_id, title, description, status, priority, due_date, tags_json, position, created_at, updated_at
                 FROM tasks WHERE id = ?1",
                params![&input.id],
                map_task_row,
            )
            .map_err(|_| "task not found".to_string())?;

        let title = input
            .title
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or(existing.title);
        let description = input.description.unwrap_or(existing.description);
        let status = input
            .status
            .map(|s| normalize_status(&s))
            .unwrap_or(existing.status);
        let priority = input
            .priority
            .map(|s| normalize_priority(&s))
            .unwrap_or(existing.priority);
        let due_date = input
            .due_date
            .map(|s| s.trim().to_string())
            .unwrap_or(existing.due_date);
        let tags = input.tags.unwrap_or(existing.tags);
        let position = input.position.unwrap_or(existing.position);
        let tags_json = serde_json::to_string(&tags).unwrap_or_else(|_| "[]".into());
        let now = now_unix();

        conn.execute(
            "UPDATE tasks
             SET title = ?1, description = ?2, status = ?3, priority = ?4, due_date = ?5, tags_json = ?6, position = ?7, updated_at = ?8
             WHERE id = ?9",
            params![
                &title,
                &description,
                &status,
                &priority,
                &due_date,
                &tags_json,
                position,
                now,
                &input.id
            ],
        )
        .map_err(|e| format!("failed to update task: {e}"))?;

        Ok(TaskItemDto {
            id: existing.id,
            workspace_id: existing.workspace_id,
            title,
            description,
            status,
            priority,
            due_date,
            tags,
            position,
            created_at: existing.created_at,
            updated_at: now,
        })
    })
}

#[tauri::command]
pub fn delete_task(state: State<'_, AppState>, id: String) -> Result<(), String> {
    with_tasks_db_if_exists(&state, |conn| {
        conn.execute("DELETE FROM tasks WHERE id = ?1", params![id])
            .map_err(|e| format!("failed to delete task: {e}"))?;
        Ok(())
    })?;
    Ok(())
}

fn workspace_todo_path(conn: &rusqlite::Connection, workspace_id: &str) -> Result<PathBuf, String> {
    let root: String = conn
        .query_row(
            "SELECT path FROM workspaces WHERE id = ?1",
            params![workspace_id],
            |r| r.get(0),
        )
        .map_err(|_| "workspace not found".to_string())?;
    Ok(crate::core::db::resolve_stored_path(&root).join("TODO.md"))
}

#[tauri::command]
pub fn export_tasks_to_todo_md(
    state: State<'_, AppState>,
    workspace_id: String,
) -> Result<TodoSyncResultDto, String> {
    let todo_path = {
        let main_conn = state.db.lock().map_err(|e| e.to_string())?;
        workspace_todo_path(&main_conn, &workspace_id)?
    };

    let tasks: Vec<TaskItemDto> = with_tasks_db_if_exists(&state, |conn| {
        let mut stmt = conn
            .prepare(
                "SELECT id, workspace_id, title, description, status, priority, due_date, tags_json, position, created_at, updated_at
                 FROM tasks WHERE workspace_id = ?1
                 ORDER BY position ASC, created_at ASC",
            )
            .map_err(|e| e.to_string())?;
        let out = stmt
            .query_map(params![&workspace_id], map_task_row)
            .map_err(|e| e.to_string())?
            .flatten()
            .collect();
        Ok(out)
    })?
    .unwrap_or_default();

    let mut md = String::from("# TODO\n\n");
    for (heading, status_key) in [
        ("## In Progress", "doing"),
        ("## To Do", "todo"),
        ("## Done", "done"),
    ] {
        let group: Vec<&TaskItemDto> = tasks.iter().filter(|t| t.status == status_key).collect();
        md.push_str(heading);
        md.push_str("\n\n");
        if group.is_empty() {
            md.push_str("_Empty_\n\n");
            continue;
        }
        for t in group {
            let mark = if t.status == "done" { "x" } else { " " };
            let mut meta = Vec::new();
            if t.priority == "high" {
                meta.push("!high".to_string());
            } else if t.priority == "low" {
                meta.push("!low".to_string());
            }
            if !t.due_date.is_empty() {
                meta.push(format!("@{}", t.due_date));
            }
            for tag in &t.tags {
                meta.push(format!("#{tag}"));
            }
            if meta.is_empty() {
                md.push_str(&format!("- [{mark}] {}\n", t.title));
            } else {
                md.push_str(&format!("- [{mark}] {} ({})\n", t.title, meta.join(" ")));
            }
            if !t.description.trim().is_empty() {
                for line in t.description.trim().lines() {
                    md.push_str(&format!("  > {line}\n"));
                }
            }
        }
        md.push('\n');
    }

    fs::write(&todo_path, md).map_err(|e| format!("failed to write TODO.md: {e}"))?;
    Ok(TodoSyncResultDto {
        file_path: todo_path.to_string_lossy().to_string(),
        count: tasks.len(),
    })
}

#[tauri::command]
pub fn import_tasks_from_todo_md(
    state: State<'_, AppState>,
    workspace_id: String,
) -> Result<TodoSyncResultDto, String> {
    let todo_path = {
        let main_conn = state.db.lock().map_err(|e| e.to_string())?;
        workspace_todo_path(&main_conn, &workspace_id)?
    };
    if !todo_path.is_file() {
        return Err("TODO.md not found in workspace root".into());
    }
    let content = fs::read_to_string(&todo_path).map_err(|e| format!("failed to read TODO.md: {e}"))?;

    with_tasks_db(&state, |conn| {
        let mut existing_titles: HashSet<String> = HashSet::new();
        {
            let mut stmt = conn
                .prepare("SELECT title FROM tasks WHERE workspace_id = ?1")
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![&workspace_id], |r| r.get::<_, String>(0))
                .map_err(|e| e.to_string())?;
            for title in rows.flatten() {
                existing_titles.insert(title.trim().to_lowercase());
            }
        }

        let mut section_status = "todo";
        let mut imported = 0usize;
        let now = now_unix();

        for raw_line in content.lines() {
            let line = raw_line.trim();
            let lower = line.to_lowercase();
            if lower.starts_with("## ") {
                if lower.contains("progress") || lower.contains("doing") {
                    section_status = "doing";
                } else if lower.contains("done") || lower.contains("complete") {
                    section_status = "done";
                } else {
                    section_status = "todo";
                }
                continue;
            }
            let (checked, rest) = if let Some(r) = line.strip_prefix("- [x] ").or_else(|| line.strip_prefix("- [X] ")) {
                (true, r)
            } else if let Some(r) = line.strip_prefix("- [ ] ") {
                (false, r)
            } else {
                continue;
            };

            let mut priority = "med".to_string();
            let mut due_date = String::new();
            let mut tags = Vec::new();

            let mut clean_title = rest.trim().to_string();
            if let Some(open_idx) = clean_title.rfind(" (") {
                if clean_title.ends_with(')') {
                    let meta_str = &clean_title[open_idx + 2..clean_title.len() - 1];
                    let mut recognized = false;
                    for tok in meta_str.split_whitespace() {
                        if tok == "!high" {
                            priority = "high".into();
                            recognized = true;
                        } else if tok == "!low" {
                            priority = "low".into();
                            recognized = true;
                        } else if let Some(d) = tok.strip_prefix('@') {
                            due_date = d.to_string();
                            recognized = true;
                        } else if let Some(tg) = tok.strip_prefix('#') {
                            if !tg.is_empty() {
                                tags.push(tg.to_string());
                                recognized = true;
                            }
                        }
                    }
                    if recognized {
                        clean_title = clean_title[..open_idx].trim().to_string();
                    }
                }
            }

            if clean_title.is_empty() || existing_titles.contains(&clean_title.to_lowercase()) {
                continue;
            }
            existing_titles.insert(clean_title.to_lowercase());

            let status = if checked { "done" } else { section_status };
            let tags_json = serde_json::to_string(&tags).unwrap_or_else(|_| "[]".into());
            let id = new_id();
            conn.execute(
                "INSERT INTO tasks (id, workspace_id, title, description, status, priority, due_date, tags_json, position, created_at, updated_at)
                 VALUES (?1, ?2, ?3, '', ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
                params![
                    &id,
                    &workspace_id,
                    &clean_title,
                    status,
                    &priority,
                    &due_date,
                    &tags_json,
                    imported as i64,
                    now,
                    now
                ],
            )
            .map_err(|e| format!("failed to import task: {e}"))?;
            imported += 1;
        }

        Ok(TodoSyncResultDto {
            file_path: todo_path.to_string_lossy().to_string(),
            count: imported,
        })
    })
}
