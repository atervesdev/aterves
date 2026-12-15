use std::path::PathBuf;
use std::process::Command;

use rusqlite::params;
use serde::Serialize;
use tauri::{AppHandle, Manager, State};

use crate::core::db::AppState;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitFileStatusDto {
    pub rel_path: String,
    pub index_status: String,
    pub worktree_status: String,
    pub badge: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitStatusDto {
    pub is_repo: bool,
    pub git_available: bool,
    pub branch: String,
    pub ahead: i64,
    pub behind: i64,
    pub staged_count: usize,
    pub modified_count: usize,
    pub untracked_count: usize,
    pub files: Vec<GitFileStatusDto>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitCommitDto {
    pub hash: String,
    pub short_hash: String,
    pub author: String,
    pub date: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitStashDto {
    pub stash_ref: String,
    pub date: String,
    pub message: String,
}

fn get_ws_root(state: &State<'_, AppState>, workspace_id: &str) -> Result<PathBuf, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let root: String = conn
        .query_row(
            "SELECT path FROM workspaces WHERE id = ?1",
            params![workspace_id],
            |r| r.get(0),
        )
        .map_err(|_| "workspace not found".to_string())?;
    let p = crate::core::db::resolve_stored_path(&root);
    if !p.is_dir() {
        return Err("workspace directory not found".into());
    }
    Ok(p)
}

fn run_git(cwd: &PathBuf, args: &[&str]) -> Result<(bool, String, String), String> {
    let mut cmd = Command::new("git");
    cmd.current_dir(cwd).args(args);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    match cmd.output() {
        Ok(out) => Ok((
            out.status.success(),
            String::from_utf8_lossy(&out.stdout).to_string(),
            String::from_utf8_lossy(&out.stderr).to_string(),
        )),
        Err(e) => Err(format!("git unavailable: {e}")),
    }
}

#[tauri::command]
pub async fn get_git_status(
    app: AppHandle,
    workspace_id: String,
) -> Result<GitStatusDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        get_git_status_sync(&state, workspace_id)
    })
    .await
    .map_err(|e| format!("git status task failed: {e}"))?
}

fn get_git_status_sync(
    state: &State<'_, AppState>,
    workspace_id: String,
) -> Result<GitStatusDto, String> {
    let root = get_ws_root(state, &workspace_id)?;
    let res = run_git(&root, &["status", "--porcelain=v1", "-b", "-uall"]);
    let (ok, stdout, _) = match res {
        Ok(v) => v,
        Err(_) => {
            return Ok(GitStatusDto {
                is_repo: false,
                git_available: false,
                branch: String::new(),
                ahead: 0,
                behind: 0,
                staged_count: 0,
                modified_count: 0,
                untracked_count: 0,
                files: Vec::new(),
            });
        }
    };

    if !ok {
        return Ok(GitStatusDto {
            is_repo: false,
            git_available: true,
            branch: String::new(),
            ahead: 0,
            behind: 0,
            staged_count: 0,
            modified_count: 0,
            untracked_count: 0,
            files: Vec::new(),
        });
    }

    let mut branch = String::new();
    let mut ahead = 0i64;
    let mut behind = 0i64;
    let mut staged_count = 0usize;
    let mut modified_count = 0usize;
    let mut untracked_count = 0usize;
    let mut files = Vec::new();

    for (idx, line) in stdout.lines().enumerate() {
        if idx == 0 && line.starts_with("## ") {
            let header = &line[3..];
            let main_part = header.split("...").next().unwrap_or(header);
            branch = main_part
                .strip_prefix("No commits yet on ")
                .unwrap_or(main_part)
                .trim()
                .to_string();
            if let Some(bracket_start) = header.find('[') {
                if let Some(bracket_end) = header[bracket_start..].find(']') {
                    let info = &header[bracket_start + 1..bracket_start + bracket_end];
                    for part in info.split(',') {
                        let p = part.trim();
                        if let Some(n) = p.strip_prefix("ahead ") {
                            ahead = n.trim().parse().unwrap_or(0);
                        } else if let Some(n) = p.strip_prefix("behind ") {
                            behind = n.trim().parse().unwrap_or(0);
                        }
                    }
                }
            }
            continue;
        }
        if line.len() < 4 {
            continue;
        }
        let bytes = line.as_bytes();
        let x = bytes[0] as char;
        let y = bytes[1] as char;
        let raw_path = line[3..].trim();
        let rel_path = raw_path
            .rsplit(" -> ")
            .next()
            .unwrap_or(raw_path)
            .trim_matches('"')
            .replace('\\', "/");

        let badge = if x == '?' && y == '?' {
            untracked_count += 1;
            "?"
        } else {
            if x != ' ' && x != '?' {
                staged_count += 1;
            }
            if y != ' ' && y != '?' {
                modified_count += 1;
            }
            if x == 'D' || y == 'D' {
                "D"
            } else if x == 'A' {
                "A"
            } else if x == 'R' {
                "R"
            } else if x == 'U' || y == 'U' {
                "U"
            } else {
                "M"
            }
        };

        files.push(GitFileStatusDto {
            rel_path,
            index_status: x.to_string(),
            worktree_status: y.to_string(),
            badge: badge.to_string(),
        });
    }

    Ok(GitStatusDto {
        is_repo: true,
        git_available: true,
        branch,
        ahead,
        behind,
        staged_count,
        modified_count,
        untracked_count,
        files,
    })
}

#[tauri::command]
pub async fn get_git_diff(
    app: AppHandle,
    workspace_id: String,
    rel_path: Option<String>,
    staged: Option<bool>,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        get_git_diff_sync(&state, workspace_id, rel_path, staged)
    })
    .await
    .map_err(|e| format!("git diff task failed: {e}"))?
}

fn get_git_diff_sync(
    state: &State<'_, AppState>,
    workspace_id: String,
    rel_path: Option<String>,
    staged: Option<bool>,
) -> Result<String, String> {
    let root = get_ws_root(state, &workspace_id)?;
    let mut args: Vec<&str> = vec!["diff"];
    if staged.unwrap_or(false) {
        args.push("--cached");
    }
    let cleaned = rel_path.unwrap_or_default().trim().to_string();
    if !cleaned.is_empty() {
        args.push("--");
        args.push(&cleaned);
    }

    let (ok, stdout, stderr) = run_git(&root, &args)?;
    if !ok {
        return Err(if stderr.trim().is_empty() {
            "git diff failed".into()
        } else {
            stderr.trim().to_string()
        });
    }

    if stdout.trim().is_empty() && !cleaned.is_empty() && !staged.unwrap_or(false) {
        // Might be untracked file: show preview as added lines
        let full = root.join(&cleaned);
        if full.is_file() {
            if let Ok(meta) = std::fs::metadata(&full) {
                if meta.len() <= 200_000 {
                    if let Ok(text) = std::fs::read_to_string(&full) {
                        let mut fake = format!("--- /dev/null\n+++ b/{cleaned}\n@@ -0,0 +1,{} @@\n", text.lines().count());
                        for line in text.lines() {
                            fake.push('+');
                            fake.push_str(line);
                            fake.push('\n');
                        }
                        return Ok(fake);
                    }
                }
            }
        }
    }

    Ok(stdout)
}

#[tauri::command]
pub async fn get_git_log(
    app: AppHandle,
    workspace_id: String,
    limit: Option<usize>,
) -> Result<Vec<GitCommitDto>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        get_git_log_sync(&state, workspace_id, limit)
    })
    .await
    .map_err(|e| format!("git log task failed: {e}"))?
}

fn get_git_log_sync(
    state: &State<'_, AppState>,
    workspace_id: String,
    limit: Option<usize>,
) -> Result<Vec<GitCommitDto>, String> {
    let root = get_ws_root(state, &workspace_id)?;
    let lim = limit.unwrap_or(30).clamp(5, 100).to_string();
    let (ok, stdout, _) = run_git(
        &root,
        &[
            "log",
            "-n",
            &lim,
            "--pretty=format:%H%x1f%h%x1f%an%x1f%ad%x1f%s",
            "--date=short",
        ],
    )?;
    if !ok {
        return Ok(Vec::new());
    }
    let mut out = Vec::new();
    for line in stdout.lines() {
        let parts: Vec<&str> = line.split('\x1f').collect();
        if parts.len() >= 5 {
            out.push(GitCommitDto {
                hash: parts[0].to_string(),
                short_hash: parts[1].to_string(),
                author: parts[2].to_string(),
                date: parts[3].to_string(),
                message: parts[4].to_string(),
            });
        }
    }
    Ok(out)
}

#[tauri::command]
pub async fn list_git_stashes(
    app: AppHandle,
    workspace_id: String,
) -> Result<Vec<GitStashDto>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        list_git_stashes_sync(&state, workspace_id)
    })
    .await
    .map_err(|e| format!("git stash list task failed: {e}"))?
}

fn list_git_stashes_sync(
    state: &State<'_, AppState>,
    workspace_id: String,
) -> Result<Vec<GitStashDto>, String> {
    let root = get_ws_root(state, &workspace_id)?;
    let (ok, stdout, _) = run_git(
        &root,
        &["stash", "list", "--pretty=format:%gd%x1f%ad%x1f%gs", "--date=short"],
    )?;
    if !ok {
        return Ok(Vec::new());
    }
    let mut out = Vec::new();
    for line in stdout.lines() {
        let parts: Vec<&str> = line.split('\x1f').collect();
        if parts.len() >= 3 {
            out.push(GitStashDto {
                stash_ref: parts[0].to_string(),
                date: parts[1].to_string(),
                message: parts[2].to_string(),
            });
        }
    }
    Ok(out)
}

#[tauri::command]
pub async fn get_git_stash_diff(
    app: AppHandle,
    workspace_id: String,
    stash_ref: String,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        get_git_stash_diff_sync(&state, workspace_id, stash_ref)
    })
    .await
    .map_err(|e| format!("git stash diff task failed: {e}"))?
}

fn get_git_stash_diff_sync(
    state: &State<'_, AppState>,
    workspace_id: String,
    stash_ref: String,
) -> Result<String, String> {
    let root = get_ws_root(state, &workspace_id)?;
    let cleaned = stash_ref.trim();
    if !cleaned.starts_with("stash@{") {
        return Err("invalid stash ref".into());
    }
    let (ok, stdout, stderr) = run_git(&root, &["stash", "show", "-p", cleaned])?;
    if !ok {
        return Err(stderr.trim().to_string());
    }
    Ok(stdout)
}
