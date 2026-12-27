use std::fs;
use std::path::{Path, PathBuf};
#[cfg(target_os = "windows")]
use std::process::Command;

use tauri::{AppHandle, Emitter, State};

use crate::core::db::{require_active_root_dir, AppState};
use crate::core::fs_ops::unique_path_in_dir;
use crate::core::media_core::JobProgressEvent;
use crate::core::plugin_host::{
    is_valid_plugin_id, require_any_plugin_permission, require_plugin_permission,
};
use crate::modules::explorer::open_in_browser;
use crate::modules::workspaces::{register_workspace_dir, sanitize_workspace_name, WorkspaceDto};

use super::workspace_fs::{
    find_enclosing_marker_dir, resolve_workspace_sub_dir, workspace_root_for_id,
};
#[cfg(target_os = "windows")]
use super::CREATE_NO_WINDOW;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

const ALLOWED_PKG_MANAGERS: &[&str] = &["bun", "pnpm", "yarn", "npm"];

// ============================================================================
// Sibling Output, Temp Files, Shell, Terminal, Workspace Manage & Job Progress
// ============================================================================

pub(crate) fn compute_unique_sibling_path(
    input_path: &Path,
    desired_filename: &str,
    force_unique: bool,
) -> Result<PathBuf, String> {
    let clean = desired_filename.trim();
    if clean.is_empty()
        || clean.contains('/')
        || clean.contains('\\')
        || clean == "."
        || clean == ".."
    {
        return Err("Output filename must not contain folder separators".to_string());
    }
    let parent = input_path
        .parent()
        .ok_or_else(|| "Cannot resolve parent directory".to_string())?;
    let candidate = if force_unique {
        unique_path_in_dir(parent, clean, "").1
    } else {
        parent.join(clean)
    };
    if candidate == input_path {
        return Err("Output filename must differ from the input file".to_string());
    }
    Ok(candidate)
}

#[tauri::command]
pub fn plugin_path_sibling_output(
    plugin_id: String,
    input_path: String,
    output_filename: String,
    force_unique: Option<bool>,
) -> Result<String, String> {
    require_any_plugin_permission(&plugin_id, &["process:ffmpeg", "process:waifu2x"])?;
    let in_p = PathBuf::from(input_path.trim());
    if !in_p.is_file() {
        return Err(format!("Input file not found: {input_path}"));
    }
    let out = compute_unique_sibling_path(&in_p, &output_filename, force_unique.unwrap_or(false))?;
    Ok(out.to_string_lossy().to_string())
}

#[tauri::command]
pub fn plugin_path_file_size(plugin_id: String, path: String) -> Result<Option<u64>, String> {
    require_any_plugin_permission(
        &plugin_id,
        &["process:ffmpeg", "process:waifu2x", "process:yt-dlp"],
    )?;
    let p = Path::new(path.trim());
    if p.is_file() {
        Ok(fs::metadata(p).ok().map(|m| m.len()))
    } else {
        Ok(None)
    }
}

#[tauri::command]
pub fn plugin_temp_file_path(plugin_id: String, filename: String) -> Result<String, String> {
    require_any_plugin_permission(&plugin_id, &["process:ffmpeg", "process:waifu2x"])?;
    if !is_valid_plugin_id(&plugin_id) {
        return Err("Invalid plugin id".to_string());
    }
    let clean = filename.trim();
    if clean.is_empty()
        || clean.contains('/')
        || clean.contains('\\')
        || clean.contains("..")
    {
        return Err("Invalid temporary filename".to_string());
    }
    let dir = std::env::temp_dir().join(format!("aterves-plugin-{plugin_id}"));
    fs::create_dir_all(&dir).map_err(|e| format!("Failed creating plugin temp dir: {e}"))?;
    Ok(dir.join(clean).to_string_lossy().to_string())
}

#[tauri::command]
pub fn plugin_temp_file_remove(plugin_id: String, filename: String) -> Result<(), String> {
    require_any_plugin_permission(&plugin_id, &["process:ffmpeg", "process:waifu2x"])?;
    if !is_valid_plugin_id(&plugin_id) {
        return Err("Invalid plugin id".to_string());
    }
    let clean = filename.trim();
    if clean.is_empty()
        || clean.contains('/')
        || clean.contains('\\')
        || clean.contains("..")
    {
        return Err("Invalid temporary filename".to_string());
    }
    let target = std::env::temp_dir()
        .join(format!("aterves-plugin-{plugin_id}"))
        .join(clean);
    if target.is_file() {
        let _ = fs::remove_file(target);
    }
    Ok(())
}

#[tauri::command]
pub fn plugin_shell_open_external(plugin_id: String, url: String) -> Result<(), String> {
    require_plugin_permission(&plugin_id, "shell:open-external")?;
    let trimmed = url.trim();
    if !trimmed.starts_with("http://") && !trimmed.starts_with("https://") {
        return Err("Only http:// and https:// URLs can be opened externally".to_string());
    }
    open_in_browser(trimmed.to_string())
}

pub(crate) fn format_ps_arg(arg: &str) -> String {
    format!("'{}'", arg.replace('\'', "''"))
}

#[tauri::command]
pub fn plugin_shell_open_terminal(
    state: State<'_, AppState>,
    plugin_id: String,
    workspace_id: String,
    rel_dir: Option<String>,
    enclosing_marker: Option<String>,
    tool: String,
    args: Vec<String>,
) -> Result<String, String> {
    require_plugin_permission(&plugin_id, "shell:terminal")?;
    require_plugin_permission(&plugin_id, "process:pkg-managers")?;

    let clean_tool = tool.trim().to_ascii_lowercase();
    if !ALLOWED_PKG_MANAGERS.contains(&clean_tool.as_str()) {
        return Err(format!("Unsupported terminal tool '{clean_tool}'"));
    }
    for a in &args {
        if a.contains('\n') || a.contains('\r') || a.contains('\0') {
            return Err("Terminal arguments cannot contain control characters".to_string());
        }
    }

    let ws_root = workspace_root_for_id(&state, &workspace_id)?;
    let target = resolve_workspace_sub_dir(&ws_root, rel_dir.as_deref());
    let dir = if let Some(marker) = enclosing_marker
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        find_enclosing_marker_dir(&target, &ws_root, marker)
            .ok_or_else(|| format!("Enclosing '{marker}' directory not found"))?
    } else {
        target
    };

    let escaped_args = args
        .iter()
        .map(|a| {
            if a.chars()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.' | ':'))
            {
                a.clone()
            } else {
                format_ps_arg(a)
            }
        })
        .collect::<Vec<_>>()
        .join(" ");

    let command_line = if escaped_args.is_empty() {
        clean_tool.clone()
    } else {
        format!("{clean_tool} {escaped_args}")
    };
    let display_cmd = if args.is_empty() {
        clean_tool
    } else {
        format!("{clean_tool} {}", args.join(" "))
    };

    #[cfg(target_os = "windows")]
    {
        let dir_str = dir.to_string_lossy().to_string();
        if Command::new("wt.exe")
            .args([
                "-d",
                &dir_str,
                "--",
                "powershell.exe",
                "-NoExit",
                "-Command",
                &command_line,
            ])
            .spawn()
            .is_ok()
        {
            return Ok(display_cmd);
        }

        let ps_command = format!(
            "Set-Location -LiteralPath {}; {}",
            format_ps_arg(&dir_str),
            command_line
        );
        Command::new("cmd")
            .current_dir(&dir)
            .args([
                "/C",
                "start",
                "powershell.exe",
                "-NoExit",
                "-Command",
                &ps_command,
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("Failed to open terminal: {e}"))?;
        Ok(display_cmd)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (dir, command_line, display_cmd);
        Err("Opening an OS terminal is currently supported on Windows only".to_string())
    }
}

#[tauri::command]
pub fn plugin_workspace_register_cloned(
    app: AppHandle,
    state: State<'_, AppState>,
    plugin_id: String,
    folder_name: String,
) -> Result<WorkspaceDto, String> {
    require_plugin_permission(&plugin_id, "workspace:manage")?;
    let clean_name = sanitize_workspace_name(&folder_name)?;
    let root = require_active_root_dir()?;
    let target_dir = root.join("Workspaces").join(&clean_name);
    if !target_dir.is_dir() {
        return Err(format!(
            "Cloned workspace folder '{}' does not exist",
            clean_name
        ));
    }
    register_workspace_dir(&app, &state, &target_dir, &clean_name)
}

#[tauri::command]
pub fn plugin_emit_job_progress(
    app: AppHandle,
    plugin_id: String,
    event: JobProgressEvent,
) -> Result<(), String> {
    require_any_plugin_permission(
        &plugin_id,
        &[
            "jobs:progress",
            "process:ffmpeg",
            "process:waifu2x",
            "process:yt-dlp",
            "process:git",
        ],
    )?;
    app.emit("aterves://job-progress", event)
        .map_err(|e| format!("Failed emitting job progress: {e}"))
}
