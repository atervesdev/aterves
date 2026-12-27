use std::fs::{self, File};
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::Command;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

use flate2::read::GzDecoder;
use tar::Archive as TarArchive;
use zip::ZipArchive;

use super::dto::{ArchiveEntryDto, ArchiveInspectResultDto};

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

pub(super) enum RarTool {
    SevenZip(PathBuf),
    UnRar(PathBuf),
    Tar(PathBuf),
}

pub(super) fn new_silent_command(bin: &Path) -> Command {
    let mut cmd = Command::new(bin);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd
}

pub(super) fn find_rar_tool() -> Option<RarTool> {
    let seven_zip_candidates = [
        PathBuf::from("7z"),
        PathBuf::from("7z.exe"),
        PathBuf::from(r"C:\Program Files\7-Zip\7z.exe"),
        PathBuf::from(r"C:\Program Files (x86)\7-Zip\7z.exe"),
    ];
    for cand in &seven_zip_candidates {
        if new_silent_command(cand).arg("--help").output().is_ok() {
            return Some(RarTool::SevenZip(cand.clone()));
        }
    }

    let unrar_candidates = [
        PathBuf::from("unrar"),
        PathBuf::from("UnRAR.exe"),
        PathBuf::from(r"C:\Program Files\WinRAR\UnRAR.exe"),
        PathBuf::from(r"C:\Program Files (x86)\WinRAR\UnRAR.exe"),
    ];
    for cand in &unrar_candidates {
        if new_silent_command(cand).arg("-?").output().is_ok() {
            return Some(RarTool::UnRar(cand.clone()));
        }
    }

    let tar_candidates = [
        PathBuf::from("tar"),
        PathBuf::from(r"C:\Windows\System32\tar.exe"),
    ];
    for cand in &tar_candidates {
        if new_silent_command(cand).arg("--version").output().is_ok() {
            return Some(RarTool::Tar(cand.clone()));
        }
    }

    None
}

pub(super) fn detect_format(path: &Path) -> Result<&'static str, String> {
    let lower = path.to_string_lossy().to_lowercase();
    if lower.ends_with(".zip") {
        Ok("zip")
    } else if lower.ends_with(".tar.gz") || lower.ends_with(".tgz") {
        Ok("tar.gz")
    } else if lower.ends_with(".tar") {
        Ok("tar")
    } else if lower.ends_with(".rar") {
        Ok("rar")
    } else {
        Err("unsupported archive format (supports .zip, .tar, .tar.gz, .tgz, .rar)".into())
    }
}

fn entry_basename(path: &str) -> String {
    let trimmed = path.trim_end_matches('/');
    trimmed.rsplit('/').next().unwrap_or(trimmed).to_string()
}

fn inspect_tar_entries<R: Read>(
    archive: &mut TarArchive<R>,
    label: &str,
    entries: &mut Vec<ArchiveEntryDto>,
    total_uncompressed_bytes: &mut u64,
) -> Result<(), String> {
    for item in archive
        .entries()
        .map_err(|e| format!("invalid {label} archive: {e}"))?
    {
        let entry = item.map_err(|e| format!("failed to read {label} entry: {e}"))?;
        let raw_path = entry
            .path()
            .map(|ep| ep.to_string_lossy().replace('\\', "/"))
            .unwrap_or_default();
        let is_dir = entry.header().entry_type().is_dir();
        let size_bytes = entry.size();
        if !is_dir {
            *total_uncompressed_bytes = total_uncompressed_bytes.saturating_add(size_bytes);
        }
        let modified = entry
            .header()
            .mtime()
            .ok()
            .and_then(|ts| chrono::DateTime::from_timestamp(ts as i64, 0))
            .map(|dt| dt.format("%Y-%m-%d %H:%M").to_string())
            .unwrap_or_default();
        entries.push(ArchiveEntryDto {
            name: entry_basename(&raw_path),
            path: raw_path,
            is_dir,
            size_bytes,
            compressed_bytes: size_bytes,
            modified,
        });
    }
    Ok(())
}

#[tauri::command]
pub async fn inspect_archive(path: String) -> Result<ArchiveInspectResultDto, String> {
    tauri::async_runtime::spawn_blocking(move || inspect_archive_sync(path))
        .await
        .map_err(|e| format!("archive inspect task failed: {e}"))?
}

fn inspect_archive_sync(path: String) -> Result<ArchiveInspectResultDto, String> {
    let p = Path::new(&path);
    if !p.is_file() {
        return Err("archive file not found".into());
    }
    let format = detect_format(p)?;
    let archive_size_bytes = fs::metadata(p).map(|m| m.len()).unwrap_or(0);
    let mut entries = Vec::new();
    let mut total_uncompressed_bytes = 0u64;

    match format {
        "zip" => {
            let file = File::open(p).map_err(|e| format!("failed to open zip: {e}"))?;
            let mut archive =
                ZipArchive::new(file).map_err(|e| format!("invalid zip archive: {e}"))?;
            for i in 0..archive.len() {
                let entry = archive
                    .by_index(i)
                    .map_err(|e| format!("failed to read zip entry: {e}"))?;
                let raw_name = entry.name().replace('\\', "/");
                let is_dir = entry.is_dir() || raw_name.ends_with('/');
                let size_bytes = entry.size();
                let compressed_bytes = entry.compressed_size();
                if !is_dir {
                    total_uncompressed_bytes = total_uncompressed_bytes.saturating_add(size_bytes);
                }
                let modified = entry
                    .last_modified()
                    .map(|dt| {
                        format!(
                            "{:04}-{:02}-{:02} {:02}:{:02}",
                            dt.year(),
                            dt.month(),
                            dt.day(),
                            dt.hour(),
                            dt.minute()
                        )
                    })
                    .unwrap_or_default();
                entries.push(ArchiveEntryDto {
                    name: entry_basename(&raw_name),
                    path: raw_name,
                    is_dir,
                    size_bytes,
                    compressed_bytes,
                    modified,
                });
            }
        }
        "tar" => {
            let file = File::open(p).map_err(|e| format!("failed to open tar: {e}"))?;
            let mut archive = TarArchive::new(file);
            inspect_tar_entries(&mut archive, "tar", &mut entries, &mut total_uncompressed_bytes)?;
        }
        "tar.gz" => {
            let file = File::open(p).map_err(|e| format!("failed to open tar.gz: {e}"))?;
            let gz = GzDecoder::new(file);
            let mut archive = TarArchive::new(gz);
            inspect_tar_entries(
                &mut archive,
                "tar.gz",
                &mut entries,
                &mut total_uncompressed_bytes,
            )?;
        }
        "rar" => {
            inspect_rar_entries(p, &mut entries, &mut total_uncompressed_bytes)?;
        }
        _ => unreachable!(),
    }

    entries.sort_by(|a, b| a.path.to_lowercase().cmp(&b.path.to_lowercase()));
    let total_entries = entries.len();
    Ok(ArchiveInspectResultDto {
        format: format.to_string(),
        archive_path: path,
        archive_size_bytes,
        total_entries,
        total_uncompressed_bytes,
        entries,
    })
}

fn inspect_rar_entries(
    p: &Path,
    entries: &mut Vec<ArchiveEntryDto>,
    total_uncompressed_bytes: &mut u64,
) -> Result<(), String> {
    let tool = find_rar_tool().ok_or_else(|| {
        "RAR support requires 7-Zip, WinRAR (UnRAR), or Windows tar.exe to be installed".to_string()
    })?;
    match tool {
        RarTool::SevenZip(bin) => {
            let out = new_silent_command(&bin)
                .args(["l", "-slt"])
                .arg(p)
                .output()
                .map_err(|e| format!("failed to run 7z: {e}"))?;
            if !out.status.success() {
                let stderr = String::from_utf8_lossy(&out.stderr);
                return Err(format!("7z failed to inspect rar: {}", stderr.trim()));
            }
            let text = String::from_utf8_lossy(&out.stdout);
            let mut in_entries = false;
            let mut cur_path = String::new();
            let mut cur_size = 0u64;
            let mut cur_packed = 0u64;
            let mut cur_dir = false;
            let mut cur_mod = String::new();
            let flush_entry = |entries: &mut Vec<ArchiveEntryDto>,
                               total: &mut u64,
                               path_str: &str,
                               size: u64,
                               packed: u64,
                               is_dir: bool,
                               modified: &str| {
                let normalized = path_str.replace('\\', "/").trim_matches('/').to_string();
                if normalized.is_empty() {
                    return;
                }
                if !is_dir {
                    *total += size;
                }
                entries.push(ArchiveEntryDto {
                    name: entry_basename(&normalized),
                    path: normalized,
                    is_dir,
                    size_bytes: size,
                    compressed_bytes: packed,
                    modified: modified.to_string(),
                });
            };
            for raw_line in text.lines() {
                let line = raw_line.trim();
                if line == "----------" {
                    in_entries = true;
                    continue;
                }
                if !in_entries {
                    continue;
                }
                if line.is_empty() {
                    flush_entry(
                        entries,
                        total_uncompressed_bytes,
                        &cur_path,
                        cur_size,
                        cur_packed,
                        cur_dir,
                        &cur_mod,
                    );
                    cur_path.clear();
                    cur_size = 0;
                    cur_packed = 0;
                    cur_dir = false;
                    cur_mod.clear();
                    continue;
                }
                if let Some(v) = line.strip_prefix("Path = ") {
                    cur_path = v.to_string();
                } else if let Some(v) = line.strip_prefix("Size = ") {
                    cur_size = v.parse().unwrap_or(0);
                } else if let Some(v) = line.strip_prefix("Packed Size = ") {
                    cur_packed = v.parse().unwrap_or(0);
                } else if let Some(v) = line.strip_prefix("Folder = ") {
                    cur_dir = v == "+";
                } else if let Some(v) = line.strip_prefix("Modified = ") {
                    cur_mod = v.chars().take(16).collect();
                }
            }
            flush_entry(
                entries,
                total_uncompressed_bytes,
                &cur_path,
                cur_size,
                cur_packed,
                cur_dir,
                &cur_mod,
            );
        }
        RarTool::UnRar(bin) => {
            let out = new_silent_command(&bin)
                .arg("vb")
                .arg(p)
                .output()
                .map_err(|e| format!("failed to run UnRAR: {e}"))?;
            if !out.status.success() {
                let stderr = String::from_utf8_lossy(&out.stderr);
                return Err(format!("UnRAR failed to inspect rar: {}", stderr.trim()));
            }
            for line in String::from_utf8_lossy(&out.stdout).lines() {
                let raw = line.trim().replace('\\', "/");
                if raw.is_empty() {
                    continue;
                }
                let is_dir = raw.ends_with('/');
                let clean = raw.trim_end_matches('/').to_string();
                entries.push(ArchiveEntryDto {
                    name: entry_basename(&clean),
                    path: clean,
                    is_dir,
                    size_bytes: 0,
                    compressed_bytes: 0,
                    modified: String::new(),
                });
            }
        }
        RarTool::Tar(bin) => {
            let out = new_silent_command(&bin)
                .arg("-tf")
                .arg(p)
                .output()
                .map_err(|e| format!("failed to run tar: {e}"))?;
            if !out.status.success() {
                let stderr = String::from_utf8_lossy(&out.stderr);
                return Err(format!("tar failed to inspect rar: {}", stderr.trim()));
            }
            for line in String::from_utf8_lossy(&out.stdout).lines() {
                let raw = line.trim().replace('\\', "/");
                if raw.is_empty() {
                    continue;
                }
                let is_dir = raw.ends_with('/');
                let clean = raw.trim_end_matches('/').to_string();
                entries.push(ArchiveEntryDto {
                    name: entry_basename(&clean),
                    path: clean,
                    is_dir,
                    size_bytes: 0,
                    compressed_bytes: 0,
                    modified: String::new(),
                });
            }
        }
    }
    Ok(())
}
