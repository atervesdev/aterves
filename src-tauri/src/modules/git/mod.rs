mod gitignore_templates;

use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

use rusqlite::params;
use serde::Serialize;
use tauri::{AppHandle, Manager, State};

use crate::core::db::{now_unix, require_active_root_dir, AppState};
use crate::modules::workspaces::{register_workspace_dir, sanitize_workspace_name, WorkspaceDto};

pub use gitignore_templates::GitignoreTemplateDto;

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
    pub repo_root: String,
    pub branch: String,
    pub upstream: String,
    pub has_remote: bool,
    pub remote_url: String,
    pub sync_state: String,
    pub ahead: i64,
    pub behind: i64,
    pub staged_count: usize,
    pub modified_count: usize,
    pub untracked_count: usize,
    pub last_checked_unix: Option<i64>,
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

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GlobalGitConfigDto {
    pub git_available: bool,
    pub version: String,
    pub user_name: String,
    pub user_email: String,
    pub default_branch: String,
    pub credential_helper: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitPushResultDto {
    pub output: String,
    pub status: GitStatusDto,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitCommitResultDto {
    pub output: String,
    pub push_output: Option<String>,
    pub push_error: Option<String>,
    pub status: GitStatusDto,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitignoreUpdateDto {
    pub content: String,
    pub added_count: usize,
}

fn empty_git_status(git_available: bool) -> GitStatusDto {
    GitStatusDto {
        is_repo: false,
        git_available,
        repo_root: String::new(),
        branch: String::new(),
        upstream: String::new(),
        has_remote: false,
        remote_url: String::new(),
        sync_state: "no_remote".to_string(),
        ahead: 0,
        behind: 0,
        staged_count: 0,
        modified_count: 0,
        untracked_count: 0,
        last_checked_unix: None,
        files: Vec::new(),
    }
}

fn find_enclosing_git_root(start: &Path, stop_at: &Path) -> Option<PathBuf> {
    let mut cur = start.to_path_buf();
    loop {
        if cur.join(".git").exists() {
            return Some(cur);
        }
        if cur == stop_at {
            break;
        }
        if !cur.pop() || !cur.starts_with(stop_at) {
            break;
        }
    }
    None
}

fn resolve_target_dir(ws_root: &Path, rel_dir: Option<&str>) -> PathBuf {
    let Some(raw) = rel_dir else {
        return ws_root.to_path_buf();
    };
    let clean = raw.trim().replace('\\', "/");
    if clean.is_empty() {
        return ws_root.to_path_buf();
    }
    let mut target = ws_root.to_path_buf();
    for seg in clean.split('/') {
        if seg.is_empty() || seg == "." || seg == ".." {
            continue;
        }
        target.push(seg);
    }
    if target.is_dir() {
        target
    } else {
        ws_root.to_path_buf()
    }
}

fn to_rel_posix(ws_root: &Path, path: &Path) -> String {
    path.strip_prefix(ws_root)
        .ok()
        .map(|p| p.to_string_lossy().replace('\\', "/"))
        .unwrap_or_default()
}

fn compute_sync_state(has_remote: bool, upstream: &str, ahead: i64, behind: i64) -> String {
    if !has_remote {
        "no_remote".to_string()
    } else if upstream.is_empty() {
        "no_upstream".to_string()
    } else if ahead > 0 && behind > 0 {
        "diverged".to_string()
    } else if ahead > 0 {
        "ahead".to_string()
    } else if behind > 0 {
        "behind".to_string()
    } else {
        "synced".to_string()
    }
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

fn run_git(cwd: Option<&Path>, args: &[&str]) -> Result<(bool, String, String), String> {
    let mut cmd = Command::new("git");
    if let Some(dir) = cwd {
        cmd.current_dir(dir);
    }
    cmd.env("GIT_TERMINAL_PROMPT", "0");
    cmd.args(args);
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

fn extract_repo_name_from_url(url: &str) -> Result<String, String> {
    let trimmed = url.trim().trim_end_matches(['/', '\\']);
    if trimmed.is_empty() {
        return Err("Repository URL cannot be empty".into());
    }

    let valid_scheme = trimmed.starts_with("https://")
        || trimmed.starts_with("http://")
        || trimmed.starts_with("ssh://")
        || trimmed.starts_with("git://")
        || trimmed.starts_with("git@");
    if !valid_scheme {
        return Err("URL must start with https://, http://, ssh://, git://, or git@".into());
    }

    // Handle both SCP-style (git@host:owner/repo.git) and URL-style (https://host/owner/repo.git)
    let after_colon_or_slash = trimmed
        .rsplit(['/', ':'])
        .next()
        .unwrap_or("")
        .trim();
    let without_git = after_colon_or_slash
        .strip_suffix(".git")
        .unwrap_or(after_colon_or_slash);
    sanitize_workspace_name(without_git)
}

fn read_global_config_key(key: &str) -> String {
    match run_git(None, &["config", "--global", "--get", key]) {
        Ok((true, stdout, _)) => stdout.trim().to_string(),
        _ => String::new(),
    }
}

fn write_global_config_key(key: &str, value: &str) -> Result<(), String> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        let _ = run_git(None, &["config", "--global", "--unset", key]);
        return Ok(());
    }
    let (ok, _, stderr) = run_git(None, &["config", "--global", key, trimmed])?;
    if !ok {
        return Err(if stderr.trim().is_empty() {
            format!("Failed to set git config {key}")
        } else {
            stderr.trim().to_string()
        });
    }
    Ok(())
}

#[tauri::command]
pub async fn get_global_git_config() -> Result<GlobalGitConfigDto, String> {
    tauri::async_runtime::spawn_blocking(get_global_git_config_sync)
        .await
        .map_err(|e| format!("git config task failed: {e}"))?
}

fn get_global_git_config_sync() -> Result<GlobalGitConfigDto, String> {
    let ver_res = run_git(None, &["--version"]);
    let (git_available, version) = match ver_res {
        Ok((true, stdout, _)) => (true, stdout.trim().to_string()),
        Ok((false, _, _)) => (true, String::new()),
        Err(_) => (false, String::new()),
    };

    if !git_available {
        return Ok(GlobalGitConfigDto {
            git_available: false,
            version: String::new(),
            user_name: String::new(),
            user_email: String::new(),
            default_branch: String::new(),
            credential_helper: String::new(),
        });
    }

    Ok(GlobalGitConfigDto {
        git_available: true,
        version,
        user_name: read_global_config_key("user.name"),
        user_email: read_global_config_key("user.email"),
        default_branch: read_global_config_key("init.defaultBranch"),
        credential_helper: read_global_config_key("credential.helper"),
    })
}

#[tauri::command]
pub async fn set_global_git_config(
    user_name: String,
    user_email: String,
    default_branch: String,
) -> Result<GlobalGitConfigDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        write_global_config_key("user.name", &user_name)?;
        write_global_config_key("user.email", &user_email)?;
        write_global_config_key("init.defaultBranch", &default_branch)?;
        get_global_git_config_sync()
    })
    .await
    .map_err(|e| format!("set git config task failed: {e}"))?
}

#[tauri::command]
pub async fn get_git_status(
    app: AppHandle,
    workspace_id: String,
    rel_dir: Option<String>,
) -> Result<GitStatusDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        get_git_status_sync(&state, workspace_id, rel_dir.as_deref(), None)
    })
    .await
    .map_err(|e| format!("git status task failed: {e}"))?
}

fn get_git_status_sync(
    state: &State<'_, AppState>,
    workspace_id: String,
    rel_dir: Option<&str>,
    last_checked_unix: Option<i64>,
) -> Result<GitStatusDto, String> {
    let ws_root = get_ws_root(state, &workspace_id)?;
    let target = resolve_target_dir(&ws_root, rel_dir);
    let Some(root) = find_enclosing_git_root(&target, &ws_root) else {
        return Ok(empty_git_status(true));
    };
    let repo_root_rel = to_rel_posix(&ws_root, &root);

    let res = run_git(Some(&root), &["status", "--porcelain=v1", "-b", "-uall"]);
    let (ok, stdout, _) = match res {
        Ok(v) => v,
        Err(_) => return Ok(empty_git_status(false)),
    };

    if !ok {
        return Ok(empty_git_status(true));
    }

    let has_remote = match run_git(Some(&root), &["remote"]) {
        Ok((true, rem_out, _)) => !rem_out.trim().is_empty(),
        _ => false,
    };

    let remote_url = if has_remote {
        match run_git(Some(&root), &["remote", "get-url", "origin"]) {
            Ok((true, url_out, _)) => url_out.trim().to_string(),
            _ => String::new(),
        }
    } else {
        String::new()
    };

    let mut branch = String::new();
    let mut upstream = String::new();
    let mut ahead = 0i64;
    let mut behind = 0i64;
    let mut staged_count = 0usize;
    let mut modified_count = 0usize;
    let mut untracked_count = 0usize;
    let mut files = Vec::new();

    for (idx, line) in stdout.lines().enumerate() {
        if idx == 0 && line.starts_with("## ") {
            let header = &line[3..];
            let mut split_iter = header.split("...");
            let main_part = split_iter.next().unwrap_or(header);
            if let Some(rest) = split_iter.next() {
                upstream = rest.split(" [").next().unwrap_or(rest).trim().to_string();
            }
            branch = main_part
                .strip_prefix("No commits yet on ")
                .unwrap_or(main_part)
                .trim()
                .to_string();
            let mut upstream_gone = false;
            if let Some(bracket_start) = header.find('[') {
                if let Some(bracket_end) = header[bracket_start..].find(']') {
                    let info = &header[bracket_start + 1..bracket_start + bracket_end];
                    for part in info.split(',') {
                        let p = part.trim();
                        if p == "gone" {
                            upstream_gone = true;
                        } else if let Some(n) = p.strip_prefix("ahead ") {
                            ahead = n.trim().parse().unwrap_or(0);
                        } else if let Some(n) = p.strip_prefix("behind ") {
                            behind = n.trim().parse().unwrap_or(0);
                        }
                    }
                }
            }
            if upstream_gone {
                upstream.clear();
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

    let sync_state = compute_sync_state(has_remote, &upstream, ahead, behind);

    Ok(GitStatusDto {
        is_repo: true,
        git_available: true,
        repo_root: repo_root_rel,
        branch,
        upstream,
        has_remote,
        remote_url,
        sync_state,
        ahead,
        behind,
        staged_count,
        modified_count,
        untracked_count,
        last_checked_unix,
        files,
    })
}

#[tauri::command]
pub async fn git_check_remote(
    app: AppHandle,
    workspace_id: String,
    rel_dir: Option<String>,
) -> Result<GitStatusDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let ws_root = get_ws_root(&state, &workspace_id)?;
        let target = resolve_target_dir(&ws_root, rel_dir.as_deref());
        let Some(root) = find_enclosing_git_root(&target, &ws_root) else {
            return Ok(empty_git_status(true));
        };

        let (rem_ok, rem_out, _) = run_git(Some(&root), &["remote"])?;
        if !rem_ok || rem_out.trim().is_empty() {
            return get_git_status_sync(&state, workspace_id, rel_dir.as_deref(), Some(now_unix()));
        }

        let (ok, _, stderr) = run_git(Some(&root), &["fetch", "--prune"])?;
        if !ok {
            return Err(if stderr.trim().is_empty() {
                "git fetch failed".into()
            } else {
                stderr.trim().to_string()
            });
        }
        get_git_status_sync(&state, workspace_id, rel_dir.as_deref(), Some(now_unix()))
    })
    .await
    .map_err(|e| format!("git check remote task failed: {e}"))?
}

#[tauri::command]
pub async fn git_init_repo(
    app: AppHandle,
    workspace_id: String,
    rel_dir: Option<String>,
    default_branch: Option<String>,
    remote_url: Option<String>,
    use_global_config: Option<bool>,
    local_user_name: Option<String>,
    local_user_email: Option<String>,
) -> Result<GitStatusDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let ws_root = get_ws_root(&state, &workspace_id)?;
        let target = resolve_target_dir(&ws_root, rel_dir.as_deref());
        let branch = default_branch
            .unwrap_or_else(|| "main".to_string())
            .trim()
            .to_string();
        let branch_name = if branch.is_empty() { "main" } else { branch.as_str() };

        let (ok, _, stderr) = run_git(Some(&target), &["init", "-b", branch_name])?;
        if !ok {
            let (ok2, _, stderr2) = run_git(Some(&target), &["init"])?;
            if !ok2 {
                return Err(if stderr2.trim().is_empty() {
                    stderr.trim().to_string()
                } else {
                    stderr2.trim().to_string()
                });
            }
            let _ = run_git(Some(&target), &["symbolic-ref", "HEAD", &format!("refs/heads/{branch_name}")]);
        }

        if let Some(url) = remote_url {
            let clean_url = url.trim();
            if !clean_url.is_empty() {
                let (rok, _, rerr) = run_git(Some(&target), &["remote", "add", "origin", clean_url])?;
                if !rok {
                    return Err(if rerr.trim().is_empty() {
                        "Failed to add remote origin".into()
                    } else {
                        rerr.trim().to_string()
                    });
                }
            }
        }

        if !use_global_config.unwrap_or(true) {
            if let Some(name) = local_user_name {
                let n = name.trim();
                if !n.is_empty() {
                    let _ = run_git(Some(&target), &["config", "--local", "user.name", n]);
                }
            }
            if let Some(email) = local_user_email {
                let e = email.trim();
                if !e.is_empty() {
                    let _ = run_git(Some(&target), &["config", "--local", "user.email", e]);
                }
            }
        }

        get_git_status_sync(&state, workspace_id, rel_dir.as_deref(), None)
    })
    .await
    .map_err(|e| format!("git init task failed: {e}"))?
}

#[tauri::command]
pub async fn git_set_remote(
    app: AppHandle,
    workspace_id: String,
    rel_dir: Option<String>,
    remote_name: Option<String>,
    url: String,
) -> Result<GitStatusDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let ws_root = get_ws_root(&state, &workspace_id)?;
        let target = resolve_target_dir(&ws_root, rel_dir.as_deref());
        let root = find_enclosing_git_root(&target, &ws_root)
            .ok_or_else(|| "Not inside a Git repository".to_string())?;
        let clean_url = url.trim();
        if clean_url.is_empty() {
            return Err("Remote URL cannot be empty".into());
        }
        let name = remote_name
            .unwrap_or_else(|| "origin".to_string())
            .trim()
            .to_string();
        let rem = if name.is_empty() { "origin" } else { name.as_str() };

        let (exists, old_url, _) = run_git(Some(&root), &["remote", "get-url", rem])?;
        let url_changed = exists && old_url.trim() != clean_url;
        let action = if exists { "set-url" } else { "add" };
        let (ok, _, stderr) = run_git(Some(&root), &["remote", action, rem, clean_url])?;
        if !ok {
            return Err(if stderr.trim().is_empty() {
                "Failed to configure remote".into()
            } else {
                stderr.trim().to_string()
            });
        }
        if url_changed {
            let prefix = format!("refs/remotes/{rem}");
            if let Ok((true, refs_out, _)) =
                run_git(Some(&root), &["for-each-ref", "--format=%(refname)", &prefix])
            {
                for r in refs_out.lines().map(str::trim).filter(|s| !s.is_empty()) {
                    let _ = run_git(Some(&root), &["update-ref", "-d", r]);
                }
            }
        }
        get_git_status_sync(&state, workspace_id, rel_dir.as_deref(), None)
    })
    .await
    .map_err(|e| format!("git set remote task failed: {e}"))?
}

#[tauri::command]
pub async fn git_commit(
    app: AppHandle,
    workspace_id: String,
    rel_dir: Option<String>,
    message: String,
    stage_all: Option<bool>,
    push_after: Option<bool>,
) -> Result<GitCommitResultDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let ws_root = get_ws_root(&state, &workspace_id)?;
        let target = resolve_target_dir(&ws_root, rel_dir.as_deref());
        let root = find_enclosing_git_root(&target, &ws_root)
            .ok_or_else(|| "Not inside a Git repository".to_string())?;

        let msg = message.trim();
        if msg.is_empty() {
            return Err("Commit message cannot be empty".into());
        }

        if stage_all.unwrap_or(true) {
            let (aok, _, aerr) = run_git(Some(&root), &["add", "-A"])?;
            if !aok {
                return Err(if aerr.trim().is_empty() {
                    "git add failed".into()
                } else {
                    aerr.trim().to_string()
                });
            }
        }

        let (cok, cout, cerr) = run_git(Some(&root), &["commit", "-m", msg])?;
        if !cok {
            return Err(if cerr.trim().is_empty() {
                if cout.trim().is_empty() {
                    "git commit failed".into()
                } else {
                    cout.trim().to_string()
                }
            } else {
                cerr.trim().to_string()
            });
        }

        let mut push_output = None;
        let mut push_error = None;
        if push_after.unwrap_or(false) {
            let pre_status = get_git_status_sync(&state, workspace_id.clone(), rel_dir.as_deref(), None)?;
            let needs_upstream = pre_status.has_remote && pre_status.upstream.is_empty();
            let push_args: Vec<&str> = if needs_upstream {
                vec!["push", "-u", "origin", "HEAD"]
            } else {
                vec!["push"]
            };
            match run_git(Some(&root), &push_args) {
                Ok((true, pout, perr)) => {
                    let combined = [pout.trim(), perr.trim()]
                        .into_iter()
                        .filter(|s| !s.is_empty())
                        .collect::<Vec<_>>()
                        .join("\n");
                    push_output = Some(if combined.is_empty() {
                        "Push completed".into()
                    } else {
                        combined
                    });
                }
                Ok((false, pout, perr)) => {
                    push_error = Some(if perr.trim().is_empty() {
                        pout.trim().to_string()
                    } else {
                        perr.trim().to_string()
                    });
                }
                Err(e) => {
                    push_error = Some(e);
                }
            }
        }

        let status = get_git_status_sync(&state, workspace_id, rel_dir.as_deref(), None)?;
        let output = [cout.trim(), cerr.trim()]
            .into_iter()
            .filter(|s| !s.is_empty())
            .collect::<Vec<_>>()
            .join("\n");

        Ok(GitCommitResultDto {
            output: if output.is_empty() {
                "Commit created".into()
            } else {
                output
            },
            push_output,
            push_error,
            status,
        })
    })
    .await
    .map_err(|e| format!("git commit task failed: {e}"))?
}

#[tauri::command]
pub async fn git_push(
    app: AppHandle,
    workspace_id: String,
    rel_dir: Option<String>,
    set_upstream: Option<bool>,
) -> Result<GitPushResultDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let ws_root = get_ws_root(&state, &workspace_id)?;
        let target = resolve_target_dir(&ws_root, rel_dir.as_deref());
        let root = find_enclosing_git_root(&target, &ws_root)
            .ok_or_else(|| "Not inside a Git repository".to_string())?;
        let args: Vec<&str> = if set_upstream.unwrap_or(false) {
            vec!["push", "-u", "origin", "HEAD"]
        } else {
            vec!["push"]
        };
        let (ok, stdout, stderr) = run_git(Some(&root), &args)?;
        if !ok {
            return Err(if stderr.trim().is_empty() {
                if stdout.trim().is_empty() {
                    "git push failed".into()
                } else {
                    stdout.trim().to_string()
                }
            } else {
                stderr.trim().to_string()
            });
        }
        let combined = [stdout.trim(), stderr.trim()]
            .into_iter()
            .filter(|s| !s.is_empty())
            .collect::<Vec<_>>()
            .join("\n");
        let status = get_git_status_sync(&state, workspace_id, rel_dir.as_deref(), Some(now_unix()))?;
        Ok(GitPushResultDto {
            output: if combined.is_empty() {
                "Push completed".into()
            } else {
                combined
            },
            status,
        })
    })
    .await
    .map_err(|e| format!("git push task failed: {e}"))?
}

#[tauri::command]
pub async fn git_clone_into_dir(
    app: AppHandle,
    workspace_id: String,
    rel_dir: Option<String>,
    url: String,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let clean_url = url.trim().to_string();
        let repo_name = extract_repo_name_from_url(&clean_url)?;
        let state = app.state::<AppState>();
        let ws_root = get_ws_root(&state, &workspace_id)?;
        let parent_dir = resolve_target_dir(&ws_root, rel_dir.as_deref());
        let target_dir = parent_dir.join(&repo_name);
        if target_dir.exists() {
            return Err(format!("A folder named \"{repo_name}\" already exists here"));
        }
        let target_str = target_dir.to_string_lossy().to_string();
        let (ok, stdout, stderr) = run_git(
            Some(&parent_dir),
            &["clone", "--", &clean_url, &target_str],
        )?;
        if !ok {
            if target_dir.is_dir() {
                if fs::read_dir(&target_dir)
                    .map(|mut rd| rd.next().is_none())
                    .unwrap_or(false)
                {
                    let _ = fs::remove_dir(&target_dir);
                }
            }
            return Err(if stderr.trim().is_empty() {
                if stdout.trim().is_empty() {
                    "git clone failed".into()
                } else {
                    stdout.trim().to_string()
                }
            } else {
                stderr.trim().to_string()
            });
        }
        Ok(to_rel_posix(&ws_root, &target_dir))
    })
    .await
    .map_err(|e| format!("git clone into dir task failed: {e}"))?
}

#[tauri::command]
pub async fn git_clone_workspace(
    app: AppHandle,
    url: String,
) -> Result<WorkspaceDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let clean_url = url.trim().to_string();
        let repo_name = extract_repo_name_from_url(&clean_url)?;
        let root = require_active_root_dir()?;
        let workspaces_dir = root.join("Workspaces");
        fs::create_dir_all(&workspaces_dir)
            .map_err(|e| format!("failed to prepare Workspaces directory: {e}"))?;

        let target_dir = workspaces_dir.join(&repo_name);
        if target_dir.exists() {
            return Err(format!(
                "A workspace folder named \"{repo_name}\" already exists"
            ));
        }

        let target_str = target_dir.to_string_lossy().to_string();
        let (ok, stdout, stderr) = run_git(
            Some(&workspaces_dir),
            &["clone", "--", &clean_url, &target_str],
        )?;
        if !ok {
            // If git created an empty directory before failing, don't leave clutter if empty
            if target_dir.is_dir() {
                if fs::read_dir(&target_dir)
                    .map(|mut rd| rd.next().is_none())
                    .unwrap_or(false)
                {
                    let _ = fs::remove_dir(&target_dir);
                }
            }
            return Err(if stderr.trim().is_empty() {
                if stdout.trim().is_empty() {
                    "git clone failed".into()
                } else {
                    stdout.trim().to_string()
                }
            } else {
                stderr.trim().to_string()
            });
        }

        let state = app.state::<AppState>();
        register_workspace_dir(&app, &state, &target_dir, &repo_name)
    })
    .await
    .map_err(|e| format!("git clone task failed: {e}"))?
}

#[tauri::command]
pub async fn get_git_diff(
    app: AppHandle,
    workspace_id: String,
    rel_dir: Option<String>,
    rel_path: Option<String>,
    staged: Option<bool>,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        get_git_diff_sync(&state, workspace_id, rel_dir.as_deref(), rel_path, staged)
    })
    .await
    .map_err(|e| format!("git diff task failed: {e}"))?
}

fn get_git_diff_sync(
    state: &State<'_, AppState>,
    workspace_id: String,
    rel_dir: Option<&str>,
    rel_path: Option<String>,
    staged: Option<bool>,
) -> Result<String, String> {
    let ws_root = get_ws_root(state, &workspace_id)?;
    let target = resolve_target_dir(&ws_root, rel_dir);
    let root = find_enclosing_git_root(&target, &ws_root)
        .ok_or_else(|| "Not inside a Git repository".to_string())?;
    let mut args: Vec<&str> = vec!["diff"];
    if staged.unwrap_or(false) {
        args.push("--cached");
    }
    let cleaned = rel_path.unwrap_or_default().trim().to_string();
    if !cleaned.is_empty() {
        args.push("--");
        args.push(&cleaned);
    }

    let (ok, stdout, stderr) = run_git(Some(&root), &args)?;
    if !ok {
        return Err(if stderr.trim().is_empty() {
            "git diff failed".into()
        } else {
            stderr.trim().to_string()
        });
    }

    if stdout.trim().is_empty() && !cleaned.is_empty() && !staged.unwrap_or(false) {
        let full = root.join(&cleaned);
        if full.is_file() {
            if let Ok(meta) = fs::metadata(&full) {
                if meta.len() <= 200_000 {
                    if let Ok(text) = fs::read_to_string(&full) {
                        let mut fake = format!(
                            "--- /dev/null\n+++ b/{cleaned}\n@@ -0,0 +1,{} @@\n",
                            text.lines().count()
                        );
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
    rel_dir: Option<String>,
    limit: Option<usize>,
) -> Result<Vec<GitCommitDto>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        get_git_log_sync(&state, workspace_id, rel_dir.as_deref(), limit)
    })
    .await
    .map_err(|e| format!("git log task failed: {e}"))?
}

fn get_git_log_sync(
    state: &State<'_, AppState>,
    workspace_id: String,
    rel_dir: Option<&str>,
    limit: Option<usize>,
) -> Result<Vec<GitCommitDto>, String> {
    let ws_root = get_ws_root(state, &workspace_id)?;
    let target = resolve_target_dir(&ws_root, rel_dir);
    let Some(root) = find_enclosing_git_root(&target, &ws_root) else {
        return Ok(Vec::new());
    };
    let lim = limit.unwrap_or(40).clamp(5, 200).to_string();
    let (ok, stdout, _) = run_git(
        Some(&root),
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
pub async fn get_git_commit_diff(
    app: AppHandle,
    workspace_id: String,
    rel_dir: Option<String>,
    commit_hash: String,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let ws_root = get_ws_root(&state, &workspace_id)?;
        let target = resolve_target_dir(&ws_root, rel_dir.as_deref());
        let root = find_enclosing_git_root(&target, &ws_root)
            .ok_or_else(|| "Not inside a Git repository".to_string())?;
        let cleaned = commit_hash.trim();
        if cleaned.len() < 7
            || cleaned.len() > 40
            || !cleaned.chars().all(|c| c.is_ascii_hexdigit())
        {
            return Err("Invalid commit hash".into());
        }
        let (ok, stdout, stderr) = run_git(
            Some(&root),
            &["show", "--stat", "--patch", cleaned],
        )?;
        if !ok {
            return Err(if stderr.trim().is_empty() {
                "git show failed".into()
            } else {
                stderr.trim().to_string()
            });
        }
        Ok(stdout)
    })
    .await
    .map_err(|e| format!("git commit diff task failed: {e}"))?
}

#[tauri::command]
pub async fn list_git_stashes(
    app: AppHandle,
    workspace_id: String,
    rel_dir: Option<String>,
) -> Result<Vec<GitStashDto>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        list_git_stashes_sync(&state, workspace_id, rel_dir.as_deref())
    })
    .await
    .map_err(|e| format!("git stash list task failed: {e}"))?
}

fn list_git_stashes_sync(
    state: &State<'_, AppState>,
    workspace_id: String,
    rel_dir: Option<&str>,
) -> Result<Vec<GitStashDto>, String> {
    let ws_root = get_ws_root(state, &workspace_id)?;
    let target = resolve_target_dir(&ws_root, rel_dir);
    let Some(root) = find_enclosing_git_root(&target, &ws_root) else {
        return Ok(Vec::new());
    };
    let (ok, stdout, _) = run_git(
        Some(&root),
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
    rel_dir: Option<String>,
    stash_ref: String,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        get_git_stash_diff_sync(&state, workspace_id, rel_dir.as_deref(), stash_ref)
    })
    .await
    .map_err(|e| format!("git stash diff task failed: {e}"))?
}

fn get_git_stash_diff_sync(
    state: &State<'_, AppState>,
    workspace_id: String,
    rel_dir: Option<&str>,
    stash_ref: String,
) -> Result<String, String> {
    let ws_root = get_ws_root(state, &workspace_id)?;
    let target = resolve_target_dir(&ws_root, rel_dir);
    let root = find_enclosing_git_root(&target, &ws_root)
        .ok_or_else(|| "Not inside a Git repository".to_string())?;
    let cleaned = stash_ref.trim();
    if !cleaned.starts_with("stash@{") {
        return Err("invalid stash ref".into());
    }
    let (ok, stdout, stderr) = run_git(Some(&root), &["stash", "show", "-p", cleaned])?;
    if !ok {
        return Err(stderr.trim().to_string());
    }
    Ok(stdout)
}

#[tauri::command]
pub fn list_gitignore_templates() -> Vec<GitignoreTemplateDto> {
    gitignore_templates::list_templates()
}

#[tauri::command]
pub async fn read_gitignore(
    app: AppHandle,
    workspace_id: String,
    rel_dir: Option<String>,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let ws_root = get_ws_root(&state, &workspace_id)?;
        let target = resolve_target_dir(&ws_root, rel_dir.as_deref());
        let root = find_enclosing_git_root(&target, &ws_root).unwrap_or(target);
        let path = root.join(".gitignore");
        if !path.is_file() {
            return Ok(String::new());
        }
        fs::read_to_string(&path).map_err(|e| format!("failed to read .gitignore: {e}"))
    })
    .await
    .map_err(|e| format!("read gitignore task failed: {e}"))?
}

#[tauri::command]
pub async fn apply_gitignore_template(
    app: AppHandle,
    workspace_id: String,
    rel_dir: Option<String>,
    template_id: String,
    mode: String,
) -> Result<GitignoreUpdateDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let ws_root = get_ws_root(&state, &workspace_id)?;
        let target = resolve_target_dir(&ws_root, rel_dir.as_deref());
        let root = find_enclosing_git_root(&target, &ws_root).unwrap_or(target);
        let template_content = gitignore_templates::find_template(&template_id)
            .ok_or_else(|| format!("Unknown .gitignore template: {template_id}"))?;
        let path = root.join(".gitignore");
        let existing = if path.is_file() {
            fs::read_to_string(&path).unwrap_or_default()
        } else {
            String::new()
        };

        let (next_content, added_count) = if mode.eq_ignore_ascii_case("replace") {
            let count = template_content
                .lines()
                .map(|l| l.trim())
                .filter(|l| !l.is_empty() && !l.starts_with('#'))
                .count();
            (template_content.to_string(), count)
        } else {
            let additions: Vec<String> = template_content
                .lines()
                .map(|l| l.to_string())
                .collect();
            gitignore_templates::merge_gitignore_lines(&existing, &additions)
        };

        fs::write(&path, &next_content)
            .map_err(|e| format!("failed to write .gitignore: {e}"))?;
        Ok(GitignoreUpdateDto {
            content: next_content,
            added_count,
        })
    })
    .await
    .map_err(|e| format!("apply gitignore template task failed: {e}"))?
}

#[tauri::command]
pub async fn add_to_gitignore(
    app: AppHandle,
    workspace_id: String,
    rel_dir: Option<String>,
    rel_paths: Vec<String>,
) -> Result<GitignoreUpdateDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let ws_root = get_ws_root(&state, &workspace_id)?;
        let target = resolve_target_dir(&ws_root, rel_dir.as_deref());
        let root = find_enclosing_git_root(&target, &ws_root).unwrap_or(target);
        let repo_prefix = to_rel_posix(&ws_root, &root);
        let path = root.join(".gitignore");
        let existing = if path.is_file() {
            fs::read_to_string(&path).unwrap_or_default()
        } else {
            String::new()
        };

        let normalized: Vec<String> = rel_paths
            .into_iter()
            .filter_map(|raw| {
                let mut clean = raw
                    .trim()
                    .replace('\\', "/")
                    .trim_start_matches('/')
                    .to_string();
                if !repo_prefix.is_empty() {
                    let prefix_slash = format!("{repo_prefix}/");
                    if let Some(stripped) = clean.strip_prefix(&prefix_slash) {
                        clean = stripped.to_string();
                    }
                }
                if clean.is_empty() {
                    return None;
                }
                let full = root.join(&clean);
                if full.is_dir() && !clean.ends_with('/') {
                    Some(format!("{clean}/"))
                } else {
                    Some(clean)
                }
            })
            .collect();

        let (next_content, added_count) =
            gitignore_templates::merge_gitignore_lines(&existing, &normalized);
        if added_count > 0 || !path.is_file() {
            fs::write(&path, &next_content)
                .map_err(|e| format!("failed to write .gitignore: {e}"))?;
        }
        Ok(GitignoreUpdateDto {
            content: next_content,
            added_count,
        })
    })
    .await
    .map_err(|e| format!("add to gitignore task failed: {e}"))?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_https_and_ssh_urls() {
        assert_eq!(
            extract_repo_name_from_url("https://github.com/user/my-app.git").unwrap(),
            "my-app"
        );
        assert_eq!(
            extract_repo_name_from_url("https://github.com/user/my-app/").unwrap(),
            "my-app"
        );
        assert_eq!(
            extract_repo_name_from_url("git@github.com:user/aterves-notes.git").unwrap(),
            "aterves-notes"
        );
        assert!(extract_repo_name_from_url("not-a-url").is_err());
        assert!(extract_repo_name_from_url("").is_err());
    }

    #[test]
    fn sync_state_mapping() {
        assert_eq!(compute_sync_state(false, "", 0, 0), "no_remote");
        assert_eq!(compute_sync_state(true, "", 0, 0), "no_upstream");
        assert_eq!(compute_sync_state(true, "origin/main", 0, 0), "synced");
        assert_eq!(compute_sync_state(true, "origin/main", 2, 0), "ahead");
        assert_eq!(compute_sync_state(true, "origin/main", 0, 3), "behind");
        assert_eq!(compute_sync_state(true, "origin/main", 1, 2), "diverged");
    }
}
