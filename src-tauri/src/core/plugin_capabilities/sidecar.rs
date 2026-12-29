use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::{Mutex, OnceLock};
use std::thread;

use serde::Serialize;
use tauri::{AppHandle, Emitter};

use crate::core::db::{canonicalize_dir, normalize_win_path};
use crate::core::plugin_host::{
    plugin_managed_dir, plugins_root_dir, read_manifest_from_dir, require_plugin_permission,
    resolve_safe_relative,
};

#[cfg(target_os = "windows")]
use super::CREATE_NO_WINDOW;
#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

struct SidecarEntry {
    child: Child,
    stdin: Option<ChildStdin>,
}

type SidecarKey = (String, String);

fn registry() -> &'static Mutex<HashMap<SidecarKey, SidecarEntry>> {
    static REGISTRY: OnceLock<Mutex<HashMap<SidecarKey, SidecarEntry>>> = OnceLock::new();
    REGISTRY.get_or_init(|| Mutex::new(HashMap::new()))
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginSidecarEvent {
    pub plugin_id: String,
    pub sidecar: String,
    pub kind: String, // "stdout" | "stderr" | "exit" | "error"
    pub line: Option<String>,
    pub exit_code: Option<i32>,
    pub message: Option<String>,
}

pub(crate) fn resolve_sidecar_binary(plugin_id: &str, name: &str) -> Result<PathBuf, String> {
    let plugin_dir = plugins_root_dir()?.join(plugin_id);
    if !plugin_dir.is_dir() {
        return Err(format!("Plugin '{plugin_id}' is not installed"));
    }
    let dto = read_manifest_from_dir(&plugin_dir)?;
    let rel = dto
        .manifest
        .sidecars
        .get(name)
        .ok_or_else(|| format!("Sidecar '{name}' is not declared in '{plugin_id}' manifest"))?;

    let bin_root = canonicalize_dir(&plugin_dir.join("bin"));
    let candidate = resolve_safe_relative(&plugin_dir, rel)?;
    if !candidate.is_file() {
        return Err(format!(
            "Sidecar binary '{}' not found for plugin '{plugin_id}'",
            rel
        ));
    }
    let canonical = PathBuf::from(normalize_win_path(
        &candidate
            .canonicalize()
            .map_err(|e| format!("Failed to resolve sidecar binary: {e}"))?,
    ));
    if !canonical.starts_with(&bin_root) {
        return Err("Sidecar binary must reside strictly inside plugin bin/ directory".to_string());
    }
    Ok(canonical)
}

pub(crate) fn stop_all_sidecars_for_plugin(plugin_id: &str) {
    let mut entries = match registry().lock() {
        Ok(guard) => guard,
        Err(_) => return,
    };
    let keys: Vec<SidecarKey> = entries
        .keys()
        .filter(|(pid, _)| pid == plugin_id)
        .cloned()
        .collect();
    for key in keys {
        if let Some(mut entry) = entries.remove(&key) {
            drop(entry.stdin.take());
            let _ = entry.child.kill();
            let _ = entry.child.wait();
        }
    }
}

pub(crate) fn stop_all_sidecars() {
    let mut entries = match registry().lock() {
        Ok(guard) => guard,
        Err(_) => return,
    };
    for (_, mut entry) in entries.drain() {
        drop(entry.stdin.take());
        let _ = entry.child.kill();
        let _ = entry.child.wait();
    }
}

#[tauri::command]
pub fn plugin_sidecar_start(
    app: AppHandle,
    plugin_id: String,
    name: String,
    args: Option<Vec<String>>,
) -> Result<(), String> {
    require_plugin_permission(&plugin_id, "process:sidecar")?;
    let bin = resolve_sidecar_binary(&plugin_id, &name)?;

    // Stop any previous instance of the same sidecar first
    let key = (plugin_id.clone(), name.clone());
    if let Ok(mut guard) = registry().lock() {
        if let Some(mut prev) = guard.remove(&key) {
            drop(prev.stdin.take());
            let _ = prev.child.kill();
            let _ = prev.child.wait();
        }
    }

    let cwd = plugin_managed_dir(&plugin_id).ok().filter(|d| {
        let _ = std::fs::create_dir_all(d);
        d.is_dir()
    });

    let mut cmd = Command::new(&bin);
    if let Some(a) = args {
        cmd.args(a);
    }
    if let Some(ref dir) = cwd {
        cmd.current_dir(dir);
    }
    cmd.stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Failed to spawn sidecar '{name}': {e}"))?;

    let stdin = child.stdin.take();
    let stdout = child.stdout.take();
    let stderr = child.stderr.take();

    if let Some(out) = stdout {
        let app_clone = app.clone();
        let pid = plugin_id.clone();
        let sname = name.clone();
        thread::spawn(move || {
            let reader = BufReader::new(out);
            for line in reader.lines().map_while(Result::ok) {
                let _ = app_clone.emit(
                    "aterves://plugin-sidecar-event",
                    PluginSidecarEvent {
                        plugin_id: pid.clone(),
                        sidecar: sname.clone(),
                        kind: "stdout".to_string(),
                        line: Some(line),
                        exit_code: None,
                        message: None,
                    },
                );
            }
            let _ = app_clone.emit(
                "aterves://plugin-sidecar-event",
                PluginSidecarEvent {
                    plugin_id: pid,
                    sidecar: sname,
                    kind: "exit".to_string(),
                    line: None,
                    exit_code: Some(0),
                    message: None,
                },
            );
        });
    }

    if let Some(err) = stderr {
        let app_clone = app.clone();
        let pid = plugin_id.clone();
        let sname = name.clone();
        thread::spawn(move || {
            let reader = BufReader::new(err);
            for line in reader.lines().map_while(Result::ok) {
                let _ = app_clone.emit(
                    "aterves://plugin-sidecar-event",
                    PluginSidecarEvent {
                        plugin_id: pid.clone(),
                        sidecar: sname.clone(),
                        kind: "stderr".to_string(),
                        line: Some(line),
                        exit_code: None,
                        message: None,
                    },
                );
            }
        });
    }

    let mut guard = registry()
        .lock()
        .map_err(|_| "Sidecar registry lock poisoned".to_string())?;
    guard.insert(key, SidecarEntry { child, stdin });
    Ok(())
}

#[tauri::command]
pub fn plugin_sidecar_send(
    plugin_id: String,
    name: String,
    line: String,
) -> Result<(), String> {
    require_plugin_permission(&plugin_id, "process:sidecar")?;
    let key = (plugin_id, name);
    let mut guard = registry()
        .lock()
        .map_err(|_| "Sidecar registry lock poisoned".to_string())?;
    let entry = guard
        .get_mut(&key)
        .ok_or_else(|| "Sidecar is not running".to_string())?;
    let stdin = entry
        .stdin
        .as_mut()
        .ok_or_else(|| "Sidecar stdin is unavailable".to_string())?;
    writeln!(stdin, "{line}").map_err(|e| format!("Failed writing to sidecar stdin: {e}"))?;
    stdin
        .flush()
        .map_err(|e| format!("Failed flushing sidecar stdin: {e}"))?;
    Ok(())
}

#[tauri::command]
pub fn plugin_sidecar_stop(plugin_id: String, name: String) -> Result<(), String> {
    require_plugin_permission(&plugin_id, "process:sidecar")?;
    let key = (plugin_id, name);
    let mut guard = registry()
        .lock()
        .map_err(|_| "Sidecar registry lock poisoned".to_string())?;
    if let Some(mut entry) = guard.remove(&key) {
        drop(entry.stdin.take());
        let _ = entry.child.kill();
        let _ = entry.child.wait();
    }
    Ok(())
}

#[allow(dead_code)]
pub(crate) fn _ensure_bin_dir(path: &Path) -> bool {
    path.is_dir()
}
