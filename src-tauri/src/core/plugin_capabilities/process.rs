use std::fs;
use std::io::Read;
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::thread;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State};

use crate::core::binaries::{check_tools, resolve_binary, resolve_executable_dir, MediaToolsStatusDto};
use crate::core::db::{require_active_root_dir, AppState};
use crate::core::plugin_host::{require_any_plugin_permission, require_plugin_permission};

use super::workspace_fs::{
    find_enclosing_marker_dir, resolve_workspace_sub_dir, workspace_root_for_id,
};
#[cfg(target_os = "windows")]
use super::CREATE_NO_WINDOW;
use super::MAX_PROCESS_OUTPUT_BYTES;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

// ============================================================================
// 3. Scoped Process Execution (`process:*`) & Streaming Jobs
// ============================================================================

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginProcessCwd {
    pub mode: String, // "workspace" | "workspacesRoot" | "binaryDir"
    #[serde(default)]
    pub workspace_id: Option<String>,
    #[serde(default)]
    pub rel_dir: Option<String>,
    #[serde(default)]
    pub enclosing_marker: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginProcessExecResult {
    pub success: bool,
    pub exit_code: i32,
    pub stdout: String,
    pub stderr: String,
    pub binary_found: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginProcessStreamEvent {
    pub stream_id: String,
    pub plugin_id: String,
    pub kind: String, // "stdout" | "stderr" | "exit" | "error"
    pub line: Option<String>,
    pub success: Option<bool>,
    pub exit_code: Option<i32>,
    pub message: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginBinariesInfoDto {
    pub tools: MediaToolsStatusDto,
    pub waifu2x_dir: Option<String>,
}

pub(crate) fn required_permissions_for_tool(tool: &str) -> Result<&'static [&'static str], String> {
    match tool.trim().to_ascii_lowercase().as_str() {
        "ffmpeg" => Ok(&["process:ffmpeg", "process:waifu2x"]),
        "ffprobe" => Ok(&["process:ffmpeg"]),
        "waifu2x-ncnn-vulkan" => Ok(&["process:waifu2x"]),
        "yt-dlp" => Ok(&["process:yt-dlp"]),
        "git" => Ok(&["process:git"]),
        "bun" | "pnpm" | "yarn" | "npm" => Ok(&["process:pkg-managers"]),
        other => Err(format!(
            "Executable '{other}' is not in Aterves's allowlisted plugin tools"
        )),
    }
}

fn resolve_tool_executable(state: &AppState, tool: &str) -> Result<String, String> {
    let normalized = tool.trim().to_ascii_lowercase();
    match normalized.as_str() {
        "ffmpeg" => {
            let conn = state.db.lock().map_err(|_| "DB lock poisoned".to_string())?;
            Ok(resolve_binary(&conn, "ffmpegPath", "ffmpeg"))
        }
        "ffprobe" => {
            let conn = state.db.lock().map_err(|_| "DB lock poisoned".to_string())?;
            Ok(resolve_binary(&conn, "ffprobePath", "ffprobe"))
        }
        "waifu2x-ncnn-vulkan" => {
            let conn = state.db.lock().map_err(|_| "DB lock poisoned".to_string())?;
            Ok(resolve_binary(&conn, "waifu2xPath", "waifu2x-ncnn-vulkan"))
        }
        "yt-dlp" => {
            let conn = state.db.lock().map_err(|_| "DB lock poisoned".to_string())?;
            Ok(resolve_binary(&conn, "ytDlpPath", "yt-dlp"))
        }
        "git" => Ok("git".to_string()),
        "bun" => Ok(if cfg!(target_os = "windows") {
            "bun.exe".to_string()
        } else {
            "bun".to_string()
        }),
        "npm" => Ok(if cfg!(target_os = "windows") {
            "npm.cmd".to_string()
        } else {
            "npm".to_string()
        }),
        "pnpm" => Ok(if cfg!(target_os = "windows") {
            "pnpm.cmd".to_string()
        } else {
            "pnpm".to_string()
        }),
        "yarn" => Ok(if cfg!(target_os = "windows") {
            "yarn.cmd".to_string()
        } else {
            "yarn".to_string()
        }),
        other => Err(format!("Unsupported plugin executable '{other}'")),
    }
}

fn resolve_process_cwd(
    state: &AppState,
    plugin_id: &str,
    bin_path: &str,
    cwd: Option<&PluginProcessCwd>,
) -> Result<Option<PathBuf>, String> {
    let Some(spec) = cwd else {
        return Ok(None);
    };
    match spec.mode.as_str() {
        "none" | "" => Ok(None),
        "binaryDir" => {
            let dir = resolve_executable_dir(bin_path).ok_or_else(|| {
                format!("Executable directory could not be resolved for '{bin_path}'")
            })?;
            Ok(Some(dir))
        }
        "workspacesRoot" => {
            require_plugin_permission(plugin_id, "workspace:manage")?;
            let root = require_active_root_dir()?;
            let ws_dir = root.join("Workspaces");
            fs::create_dir_all(&ws_dir)
                .map_err(|e| format!("Failed preparing Workspaces folder: {e}"))?;
            Ok(Some(ws_dir))
        }
        "workspace" => {
            let ws_id = spec
                .workspace_id
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .ok_or_else(|| "Missing workspaceId for workspace cwd".to_string())?;
            let ws_root = workspace_root_for_id(state, ws_id)?;
            let target = resolve_workspace_sub_dir(&ws_root, spec.rel_dir.as_deref());
            if let Some(marker) = spec
                .enclosing_marker
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
            {
                let enclosing = find_enclosing_marker_dir(&target, &ws_root, marker)
                    .ok_or_else(|| format!("Enclosing '{marker}' directory not found"))?;
                Ok(Some(enclosing))
            } else {
                Ok(Some(target))
            }
        }
        other => Err(format!("Unsupported process cwd mode '{other}'")),
    }
}

#[tauri::command]
pub async fn plugin_process_exec(
    app: AppHandle,
    plugin_id: String,
    tool: String,
    args: Vec<String>,
    cwd: Option<PluginProcessCwd>,
) -> Result<PluginProcessExecResult, String> {
    let perms = required_permissions_for_tool(&tool)?;
    require_any_plugin_permission(&plugin_id, perms)?;
    if args.len() > 256 {
        return Err("Too many command arguments".to_string());
    }

    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let bin = resolve_tool_executable(&state, &tool)?;
        let resolved_cwd = resolve_process_cwd(&state, &plugin_id, &bin, cwd.as_ref())?;

        let mut cmd = Command::new(&bin);
        if let Some(dir) = resolved_cwd {
            cmd.current_dir(dir);
        }
        if tool.eq_ignore_ascii_case("git") {
            cmd.env("GIT_TERMINAL_PROMPT", "0");
        }
        cmd.args(&args);
        #[cfg(target_os = "windows")]
        cmd.creation_flags(CREATE_NO_WINDOW);

        match cmd.output() {
            Ok(out) => {
                let stdout_slice = &out.stdout[..out.stdout.len().min(MAX_PROCESS_OUTPUT_BYTES)];
                let stderr_slice = &out.stderr[..out.stderr.len().min(MAX_PROCESS_OUTPUT_BYTES)];
                Ok(PluginProcessExecResult {
                    success: out.status.success(),
                    exit_code: out.status.code().unwrap_or(-1),
                    stdout: String::from_utf8_lossy(stdout_slice).into_owned(),
                    stderr: String::from_utf8_lossy(stderr_slice).into_owned(),
                    binary_found: true,
                })
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(PluginProcessExecResult {
                success: false,
                exit_code: -1,
                stdout: String::new(),
                stderr: format!("Executable '{bin}' not found"),
                binary_found: false,
            }),
            Err(e) => Err(format!("Failed running '{tool}': {e}")),
        }
    })
    .await
    .map_err(|e| format!("Process task failed: {e}"))?
}

fn stream_pipe_lines(
    mut reader: impl Read,
    app: AppHandle,
    stream_id: String,
    plugin_id: String,
    kind: &'static str,
    split_cr: bool,
) {
    let mut buf = [0u8; 1024];
    let mut carry = String::new();
    while let Ok(n) = reader.read(&mut buf) {
        if n == 0 {
            break;
        }
        carry.push_str(&String::from_utf8_lossy(&buf[..n]));
        loop {
            let pos = if split_cr {
                carry.find(['\r', '\n'])
            } else {
                carry.find('\n')
            };
            let Some(idx) = pos else {
                break;
            };
            let line = carry[..idx].trim_end_matches('\r').to_string();
            carry = carry[idx + 1..].to_string();
            if !line.is_empty() {
                let _ = app.emit(
                    "aterves://plugin-process-event",
                    PluginProcessStreamEvent {
                        stream_id: stream_id.clone(),
                        plugin_id: plugin_id.clone(),
                        kind: kind.to_string(),
                        line: Some(line),
                        success: None,
                        exit_code: None,
                        message: None,
                    },
                );
            }
        }
    }
    let rem = carry.trim().to_string();
    if !rem.is_empty() {
        let _ = app.emit(
            "aterves://plugin-process-event",
            PluginProcessStreamEvent {
                stream_id,
                plugin_id,
                kind: kind.to_string(),
                line: Some(rem),
                success: None,
                exit_code: None,
                message: None,
            },
        );
    }
}

#[tauri::command]
pub fn plugin_process_spawn_stream(
    app: AppHandle,
    state: State<'_, AppState>,
    plugin_id: String,
    stream_id: String,
    tool: String,
    args: Vec<String>,
    cwd: Option<PluginProcessCwd>,
    split_cr: Option<bool>,
) -> Result<String, String> {
    let perms = required_permissions_for_tool(&tool)?;
    require_any_plugin_permission(&plugin_id, perms)?;
    if stream_id.trim().is_empty() || stream_id.len() > 128 {
        return Err("Invalid streamId".to_string());
    }
    if args.len() > 256 {
        return Err("Too many command arguments".to_string());
    }

    let bin = resolve_tool_executable(&state, &tool)?;
    let resolved_cwd = resolve_process_cwd(&state, &plugin_id, &bin, cwd.as_ref())?;
    let do_split_cr = split_cr.unwrap_or(false);
    let sid_ret = stream_id.clone();

    thread::spawn(move || {
        let mut cmd = Command::new(&bin);
        if let Some(dir) = resolved_cwd {
            cmd.current_dir(dir);
        }
        if tool.eq_ignore_ascii_case("git") {
            cmd.env("GIT_TERMINAL_PROMPT", "0");
        }
        cmd.args(&args)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        #[cfg(target_os = "windows")]
        cmd.creation_flags(CREATE_NO_WINDOW);

        let mut child = match cmd.spawn() {
            Ok(c) => c,
            Err(e) => {
                let _ = app.emit(
                    "aterves://plugin-process-event",
                    PluginProcessStreamEvent {
                        stream_id,
                        plugin_id,
                        kind: "error".to_string(),
                        line: None,
                        success: Some(false),
                        exit_code: Some(-1),
                        message: Some(format!("Failed to launch {tool} ({bin}): {e}")),
                    },
                );
                return;
            }
        };

        let out_handle = child.stdout.take().map(|stdout| {
            let app_c = app.clone();
            let sid_c = stream_id.clone();
            let pid_c = plugin_id.clone();
            thread::spawn(move || {
                stream_pipe_lines(stdout, app_c, sid_c, pid_c, "stdout", do_split_cr);
            })
        });

        let err_handle = child.stderr.take().map(|stderr| {
            let app_c = app.clone();
            let sid_c = stream_id.clone();
            let pid_c = plugin_id.clone();
            thread::spawn(move || {
                stream_pipe_lines(stderr, app_c, sid_c, pid_c, "stderr", do_split_cr);
            })
        });

        if let Some(h) = out_handle {
            let _ = h.join();
        }
        if let Some(h) = err_handle {
            let _ = h.join();
        }

        match child.wait() {
            Ok(status) => {
                let _ = app.emit(
                    "aterves://plugin-process-event",
                    PluginProcessStreamEvent {
                        stream_id,
                        plugin_id,
                        kind: "exit".to_string(),
                        line: None,
                        success: Some(status.success()),
                        exit_code: Some(status.code().unwrap_or(-1)),
                        message: None,
                    },
                );
            }
            Err(e) => {
                let _ = app.emit(
                    "aterves://plugin-process-event",
                    PluginProcessStreamEvent {
                        stream_id,
                        plugin_id,
                        kind: "error".to_string(),
                        line: None,
                        success: Some(false),
                        exit_code: Some(-1),
                        message: Some(format!("Process wait failed: {e}")),
                    },
                );
            }
        }
    });

    Ok(sid_ret)
}

#[tauri::command]
pub async fn plugin_binaries_info(
    app: AppHandle,
    plugin_id: String,
) -> Result<PluginBinariesInfoDto, String> {
    require_any_plugin_permission(
        &plugin_id,
        &[
            "process:ffmpeg",
            "process:waifu2x",
            "process:yt-dlp",
            "process:git",
            "process:pkg-managers",
        ],
    )?;
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let tools = {
            let conn = state.db.lock().map_err(|_| "DB lock poisoned".to_string())?;
            check_tools(&conn)
        };
        let waifu2x_dir = if tools.waifu2x_found {
            resolve_executable_dir(&tools.waifu2x_path).map(|p| p.to_string_lossy().to_string())
        } else {
            None
        };
        Ok(PluginBinariesInfoDto { tools, waifu2x_dir })
    })
    .await
    .map_err(|e| format!("Binaries check failed: {e}"))?
}
