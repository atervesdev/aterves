use std::fs;
use std::path::{Path, PathBuf};
#[cfg(test)]
use std::sync::Mutex;
use std::sync::{OnceLock, RwLock};

use serde::{Deserialize, Serialize};

static ACTIVE_ROOT_DIR: OnceLock<RwLock<Option<PathBuf>>> = OnceLock::new();

fn active_root_lock() -> &'static RwLock<Option<PathBuf>> {
    ACTIVE_ROOT_DIR.get_or_init(|| RwLock::new(None))
}

pub fn set_active_root_dir(root: Option<PathBuf>) {
    if let Ok(mut guard) = active_root_lock().write() {
        *guard = root;
    }
}

pub fn get_active_root_dir() -> Option<PathBuf> {
    active_root_lock().read().ok().and_then(|g| g.clone())
}

#[cfg(test)]
pub(crate) fn lock_active_root_for_test() -> std::sync::MutexGuard<'static, ()> {
    static TEST_ROOT_MUTEX: OnceLock<Mutex<()>> = OnceLock::new();
    TEST_ROOT_MUTEX
        .get_or_init(|| Mutex::new(()))
        .lock()
        .unwrap_or_else(|e| e.into_inner())
}

pub fn require_active_root_dir() -> Result<PathBuf, String> {
    get_active_root_dir().ok_or_else(|| "Aterves root folder is not configured yet".to_string())
}

/// Resolves a path stored in SQLite (which may be root-relative like `Workspaces/foo` or `.aterves/...`,
/// or an absolute path) into a concrete filesystem path.
pub fn resolve_stored_path(stored: &str) -> PathBuf {
    let trimmed = stored.trim();
    if trimmed.is_empty() {
        return PathBuf::new();
    }
    let p = Path::new(trimmed);
    if p.is_absolute() {
        return p.to_path_buf();
    }
    if let Some(root) = get_active_root_dir() {
        let mut out = root;
        for part in trimmed.replace('\\', "/").split('/') {
            if !part.is_empty() && part != "." && part != ".." {
                out.push(part);
            }
        }
        return out;
    }
    p.to_path_buf()
}

/// Converts an absolute path inside the active Aterves root into a portable forward-slash relative path.
pub fn to_stored_relative_path(abs: &Path) -> String {
    if let Some(root) = get_active_root_dir() {
        if let Ok(rel) = abs.strip_prefix(&root) {
            return rel.to_string_lossy().replace('\\', "/");
        }
        // Fallback case-insensitive comparison on Windows
        let root_str = normalize_win_path(&root);
        let abs_str = normalize_win_path(abs);
        let root_lower = root_str.to_lowercase();
        let abs_lower = abs_str.to_lowercase();
        if abs_lower.starts_with(&root_lower) {
            let rest = &abs_str[root_str.len()..];
            let trimmed = rest.trim_start_matches(['\\', '/']);
            if !trimmed.is_empty() {
                return trimmed.replace('\\', "/");
            }
        }
    }
    normalize_win_path(abs)
}

pub fn normalize_win_path(p: &Path) -> String {
    let s = p.to_string_lossy().to_string();
    s.strip_prefix(r"\\?\").unwrap_or(&s).to_string()
}

pub fn canonicalize_dir(p: &Path) -> PathBuf {
    p.canonicalize()
        .ok()
        .map(|cp| PathBuf::from(normalize_win_path(&cp)))
        .unwrap_or_else(|| PathBuf::from(normalize_win_path(p)))
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BootstrapConfig {
    pub root_dir: String,
    #[serde(default)]
    pub roots: Vec<String>,
}

pub fn bootstrap_config_path(bootstrap_dir: &Path) -> PathBuf {
    bootstrap_dir.join("bootstrap.json")
}

pub fn read_bootstrap_config(bootstrap_dir: &Path) -> Option<BootstrapConfig> {
    let raw = fs::read_to_string(bootstrap_config_path(bootstrap_dir)).ok()?;
    let cfg: BootstrapConfig = serde_json::from_str(&raw).ok()?;
    if cfg.root_dir.trim().is_empty() {
        None
    } else {
        Some(cfg)
    }
}

pub fn write_bootstrap_roots(
    bootstrap_dir: &Path,
    active_root: &Path,
    roots: &[String],
) -> Result<(), String> {
    fs::create_dir_all(bootstrap_dir)
        .map_err(|e| format!("failed to create bootstrap dir: {e}"))?;
    let active = normalize_win_path(active_root);
    let mut unique = Vec::new();
    for root in roots.iter().map(|r| normalize_win_path(Path::new(r))) {
        if !unique
            .iter()
            .any(|existing: &String| existing.eq_ignore_ascii_case(&root))
        {
            unique.push(root);
        }
    }
    if !unique.iter().any(|r| r.eq_ignore_ascii_case(&active)) {
        unique.push(active.clone());
    }
    let cfg = BootstrapConfig {
        root_dir: active,
        roots: unique,
    };
    let json = serde_json::to_string_pretty(&cfg).map_err(|e| e.to_string())?;
    fs::write(bootstrap_config_path(bootstrap_dir), json)
        .map_err(|e| format!("failed to write bootstrap.json: {e}"))?;
    Ok(())
}

pub fn ensure_root_layout(root: &Path) -> Result<(), String> {
    let dirs = [
        root.to_path_buf(),
        root.join(".aterves"),
        root.join("Library").join("Documents"),
        root.join("Library").join("Pictures"),
        root.join("Library").join("Audio"),
        root.join("Library").join("Videos"),
        root.join("Workspaces"),
    ];
    for d in &dirs {
        fs::create_dir_all(d)
            .map_err(|e| format!("failed to create Aterves directory {}: {e}", d.display()))?;
    }
    Ok(())
}
