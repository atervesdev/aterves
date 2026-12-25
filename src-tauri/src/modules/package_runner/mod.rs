use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

use rusqlite::params;
use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, State};

use crate::core::db::AppState;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

const SUPPORTED_MANAGERS: &[&str] = &["bun", "pnpm", "yarn", "npm"];

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PackageScriptDto {
    pub name: String,
    pub command: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PackageProjectStatusDto {
    pub is_project: bool,
    pub project_root: String,
    pub project_name: String,
    pub package_manager: String,
    pub detection_source: String,
    pub lockfile: Option<String>,
    pub pm_available: bool,
    pub has_dependencies: bool,
    pub has_node_modules: bool,
    pub missing_node_modules: bool,
    pub is_workspace_root: bool,
    pub scripts: Vec<PackageScriptDto>,
    pub available_managers: Vec<String>,
    pub child_missing_deps: Vec<String>,
}

fn empty_status(child_missing_deps: Vec<String>) -> PackageProjectStatusDto {
    PackageProjectStatusDto {
        is_project: false,
        project_root: String::new(),
        project_name: String::new(),
        package_manager: String::new(),
        detection_source: String::new(),
        lockfile: None,
        pm_available: false,
        has_dependencies: false,
        has_node_modules: false,
        missing_node_modules: false,
        is_workspace_root: false,
        scripts: Vec::new(),
        available_managers: Vec::new(),
        child_missing_deps,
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

fn find_enclosing_package_root(start: &Path, stop_at: &Path) -> Option<PathBuf> {
    let mut cur = start.to_path_buf();
    loop {
        if cur.join("package.json").is_file() {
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

fn has_non_empty_deps(pkg: &Value) -> bool {
    for key in ["dependencies", "devDependencies", "optionalDependencies"] {
        if let Some(obj) = pkg.get(key).and_then(Value::as_object) {
            if !obj.is_empty() {
                return true;
            }
        }
    }
    false
}

fn parse_package_manager_field(pkg: &Value) -> Option<String> {
    let raw = pkg.get("packageManager")?.as_str()?.trim();
    if raw.is_empty() {
        return None;
    }
    let name = raw.split('@').next().unwrap_or("").trim().to_ascii_lowercase();
    if SUPPORTED_MANAGERS.contains(&name.as_str()) {
        Some(name)
    } else {
        None
    }
}

fn detect_lockfile(project_dir: &Path) -> Option<(&'static str, &'static str)> {
    const LOCKFILES: &[(&str, &str)] = &[
        ("bun.lock", "bun"),
        ("bun.lockb", "bun"),
        ("pnpm-lock.yaml", "pnpm"),
        ("yarn.lock", "yarn"),
        ("package-lock.json", "npm"),
        ("npm-shrinkwrap.json", "npm"),
    ];
    for (file, pm) in LOCKFILES {
        if project_dir.join(file).is_file() {
            return Some((file, pm));
        }
    }
    None
}

fn detect_package_manager(project_dir: &Path, pkg: &Value) -> (String, String, Option<String>) {
    let lockfile = detect_lockfile(project_dir);
    if let Some(pm) = parse_package_manager_field(pkg) {
        return (
            pm,
            "packageManager".to_string(),
            lockfile.map(|(f, _)| f.to_string()),
        );
    }
    if let Some((file, pm)) = lockfile {
        return (pm.to_string(), "lockfile".to_string(), Some(file.to_string()));
    }
    ("npm".to_string(), "default".to_string(), None)
}

fn read_scripts(pkg: &Value) -> Vec<PackageScriptDto> {
    let mut map: BTreeMap<String, String> = BTreeMap::new();
    if let Some(scripts) = pkg.get("scripts").and_then(Value::as_object) {
        for (k, v) in scripts {
            if let Some(cmd) = v.as_str() {
                map.insert(k.clone(), cmd.to_string());
            }
        }
    }
    map.into_iter()
        .map(|(name, command)| PackageScriptDto { name, command })
        .collect()
}

fn is_pm_available(pm: &str) -> bool {
    let candidates: &[&str] = if cfg!(target_os = "windows") {
        match pm {
            "npm" => &["npm.cmd", "npm"],
            "pnpm" => &["pnpm.cmd", "pnpm"],
            "yarn" => &["yarn.cmd", "yarn"],
            "bun" => &["bun.exe", "bun"],
            _ => return false,
        }
    } else {
        match pm {
            "npm" => &["npm"],
            "pnpm" => &["pnpm"],
            "yarn" => &["yarn"],
            "bun" => &["bun"],
            _ => return false,
        }
    };

    for bin in candidates {
        let mut cmd = Command::new(bin);
        cmd.arg("--version");
        #[cfg(target_os = "windows")]
        cmd.creation_flags(CREATE_NO_WINDOW);
        if let Ok(out) = cmd.output() {
            if out.status.success() {
                return true;
            }
        }
    }
    false
}

fn detect_available_managers() -> Vec<String> {
    SUPPORTED_MANAGERS
        .iter()
        .filter(|pm| is_pm_available(pm))
        .map(|pm| (*pm).to_string())
        .collect()
}

fn scan_child_missing_deps(current_dir: &Path) -> Vec<String> {
    let Ok(entries) = fs::read_dir(current_dir) else {
        return Vec::new();
    };
    let mut missing = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        if name.starts_with('.') || name == "node_modules" {
            continue;
        }
        let pkg_path = path.join("package.json");
        if !pkg_path.is_file() || path.join("node_modules").is_dir() {
            continue;
        }
        let Ok(raw) = fs::read_to_string(&pkg_path) else {
            continue;
        };
        let Ok(pkg) = serde_json::from_str::<Value>(&raw) else {
            continue;
        };
        if has_non_empty_deps(&pkg) {
            missing.push(name.to_string());
        }
    }
    missing.sort();
    missing
}

fn inspect_project_dir(project_dir: &Path, ws_root: &Path, child_missing_deps: Vec<String>) -> PackageProjectStatusDto {
    let pkg_path = project_dir.join("package.json");
    let raw = match fs::read_to_string(&pkg_path) {
        Ok(s) => s,
        Err(_) => return empty_status(child_missing_deps),
    };
    let pkg: Value = match serde_json::from_str(&raw) {
        Ok(v) => v,
        Err(_) => return empty_status(child_missing_deps),
    };

    let (package_manager, detection_source, lockfile) = detect_package_manager(project_dir, &pkg);
    let has_dependencies = has_non_empty_deps(&pkg);
    let has_node_modules = project_dir.join("node_modules").is_dir();
    let missing_node_modules = has_dependencies && !has_node_modules;
    let is_workspace_root = pkg.get("workspaces").is_some() || project_dir.join("pnpm-workspace.yaml").is_file();
    let scripts = read_scripts(&pkg);

    let fallback_name = project_dir
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("project")
        .to_string();
    let project_name = pkg
        .get("name")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToString::to_string)
        .unwrap_or(fallback_name);

    let available_managers = detect_available_managers();
    let pm_available = available_managers.iter().any(|m| m == &package_manager);

    PackageProjectStatusDto {
        is_project: true,
        project_root: to_rel_posix(ws_root, project_dir),
        project_name,
        package_manager,
        detection_source,
        lockfile,
        pm_available,
        has_dependencies,
        has_node_modules,
        missing_node_modules,
        is_workspace_root,
        scripts,
        available_managers,
        child_missing_deps,
    }
}

fn format_ps_arg(arg: &str) -> String {
    format!("'{}'", arg.replace('\'', "''"))
}

fn launch_terminal_command(dir: &Path, command_line: &str) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let dir_str = dir.to_string_lossy().to_string();
        let ps_command = format!(
            "Set-Location -LiteralPath {}; {}",
            format_ps_arg(&dir_str),
            command_line
        );

        // Prefer Windows Terminal (wt.exe), fall back to PowerShell.
        // Avoid ';' in wt.exe args because Windows Terminal parses ';' as its own subcommand separator.
        if Command::new("wt.exe")
            .args([
                "-d",
                &dir_str,
                "--",
                "powershell.exe",
                "-NoExit",
                "-Command",
                command_line,
            ])
            .spawn()
            .is_ok()
        {
            return Ok(());
        }

        Command::new("cmd")
            .current_dir(dir)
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
            .map_err(|e| format!("failed to open terminal: {e}"))?;
        return Ok(());
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (dir, command_line);
        Err("Opening an OS terminal is currently supported on Windows only".into())
    }
}

#[tauri::command]
pub fn get_package_project_status(
    state: State<'_, AppState>,
    workspace_id: String,
    rel_dir: Option<String>,
) -> Result<PackageProjectStatusDto, String> {
    let ws_root = get_ws_root(&state, &workspace_id)?;
    let target_dir = resolve_target_dir(&ws_root, rel_dir.as_deref());
    let child_missing_deps = scan_child_missing_deps(&target_dir);

    let Some(project_root) = find_enclosing_package_root(&target_dir, &ws_root) else {
        return Ok(empty_status(child_missing_deps));
    };

    Ok(inspect_project_dir(&project_root, &ws_root, child_missing_deps))
}

#[tauri::command]
pub fn run_package_command(
    _app: AppHandle,
    state: State<'_, AppState>,
    workspace_id: String,
    rel_dir: Option<String>,
    action: String,
    script: Option<String>,
    override_pm: Option<String>,
) -> Result<String, String> {
    let ws_root = get_ws_root(&state, &workspace_id)?;
    let target_dir = resolve_target_dir(&ws_root, rel_dir.as_deref());
    let project_root = find_enclosing_package_root(&target_dir, &ws_root)
        .ok_or_else(|| "No package.json found in this folder or its parent directories".to_string())?;

    let raw = fs::read_to_string(project_root.join("package.json"))
        .map_err(|e| format!("failed to read package.json: {e}"))?;
    let pkg: Value = serde_json::from_str(&raw)
        .map_err(|e| format!("invalid package.json: {e}"))?;

    let (detected_pm, _, _) = detect_package_manager(&project_root, &pkg);
    let pm = if let Some(ref ov) = override_pm {
        let trimmed = ov.trim().to_ascii_lowercase();
        if !SUPPORTED_MANAGERS.contains(&trimmed.as_str()) {
            return Err(format!("Unsupported package manager: {trimmed}"));
        }
        trimmed
    } else {
        detected_pm
    };

    let (display_cmd, ps_cmd) = match action.trim() {
        "install" => {
            let cmd = format!("{pm} install");
            (cmd.clone(), cmd)
        }
        "run" => {
            let script_name = script
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .ok_or_else(|| "Missing script name".to_string())?;

            let exists = pkg
                .get("scripts")
                .and_then(Value::as_object)
                .map(|m| m.contains_key(script_name))
                .unwrap_or(false);
            if !exists {
                return Err(format!("Script '{script_name}' does not exist in package.json"));
            }

            let display = format!("{pm} run {script_name}");
            let safe_ps = format!("{pm} run {}", format_ps_arg(script_name));
            (display, safe_ps)
        }
        other => return Err(format!("Unsupported action: {other}")),
    };

    launch_terminal_command(&project_root, &ps_cmd)?;
    Ok(display_cmd)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn make_temp_dir(label: &str) -> PathBuf {
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("aterves_pkg_runner_{label}_{nonce}"));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn package_manager_field_takes_precedence_over_lockfile() {
        let dir = make_temp_dir("precedence");
        fs::write(dir.join("bun.lock"), "").unwrap();
        let pkg: Value = serde_json::json!({
            "name": "demo",
            "packageManager": "pnpm@9.12.0"
        });
        let (pm, source, lock) = detect_package_manager(&dir, &pkg);
        assert_eq!(pm, "pnpm");
        assert_eq!(source, "packageManager");
        assert_eq!(lock.as_deref(), Some("bun.lock"));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn lockfile_detection_covers_bun_pnpm_yarn_npm_and_default() {
        let pkg: Value = serde_json::json!({ "name": "demo" });

        for (file, expected_pm) in [
            ("bun.lock", "bun"),
            ("bun.lockb", "bun"),
            ("pnpm-lock.yaml", "pnpm"),
            ("yarn.lock", "yarn"),
            ("package-lock.json", "npm"),
        ] {
            let dir = make_temp_dir(expected_pm);
            fs::write(dir.join(file), "").unwrap();
            let (pm, source, lock) = detect_package_manager(&dir, &pkg);
            assert_eq!(pm, expected_pm);
            assert_eq!(source, "lockfile");
            assert_eq!(lock.as_deref(), Some(file));
            let _ = fs::remove_dir_all(&dir);
        }

        let dir = make_temp_dir("default");
        let (pm, source, lock) = detect_package_manager(&dir, &pkg);
        assert_eq!(pm, "npm");
        assert_eq!(source, "default");
        assert_eq!(lock, None);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn missing_node_modules_only_warns_when_deps_declared() {
        let dir_empty = make_temp_dir("empty_deps");
        fs::write(
            dir_empty.join("package.json"),
            r#"{"name":"meta","dependencies":{},"devDependencies":{}}"#,
        )
        .unwrap();
        let st_empty = inspect_project_dir(&dir_empty, &dir_empty, vec![]);
        assert!(!st_empty.has_dependencies);
        assert!(!st_empty.missing_node_modules);
        let _ = fs::remove_dir_all(&dir_empty);

        let dir_deps = make_temp_dir("with_deps");
        fs::write(
            dir_deps.join("package.json"),
            r#"{"name":"app","dependencies":{"react":"^19.0.0"}}"#,
        )
        .unwrap();
        let st_missing = inspect_project_dir(&dir_deps, &dir_deps, vec![]);
        assert!(st_missing.has_dependencies);
        assert!(st_missing.missing_node_modules);

        fs::create_dir_all(dir_deps.join("node_modules")).unwrap();
        let st_installed = inspect_project_dir(&dir_deps, &dir_deps, vec![]);
        assert!(!st_installed.missing_node_modules);
        let _ = fs::remove_dir_all(&dir_deps);
    }

    #[test]
    fn child_missing_deps_flags_only_direct_children_missing_modules() {
        let root = make_temp_dir("children");
        let a = root.join("app-missing");
        let b = root.join("app-ok");
        let c = root.join("empty-pkg");
        fs::create_dir_all(&a).unwrap();
        fs::create_dir_all(b.join("node_modules")).unwrap();
        fs::create_dir_all(&c).unwrap();
        fs::write(a.join("package.json"), r#"{"dependencies":{"zod":"^3"}}"#).unwrap();
        fs::write(b.join("package.json"), r#"{"dependencies":{"zod":"^3"}}"#).unwrap();
        fs::write(c.join("package.json"), r#"{"name":"meta"}"#).unwrap();

        let missing = scan_child_missing_deps(&root);
        assert_eq!(missing, vec!["app-missing".to_string()]);
        let _ = fs::remove_dir_all(&root);
    }
}
