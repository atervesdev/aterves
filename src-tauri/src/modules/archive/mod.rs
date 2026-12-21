use std::collections::HashSet;
use std::fs::{self, File};
use std::io;
use std::path::{Component, Path, PathBuf};
use std::process::Command;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

enum RarTool {
    SevenZip(PathBuf),
    UnRar(PathBuf),
    Tar(PathBuf),
}

fn new_silent_command(bin: &Path) -> Command {
    let mut cmd = Command::new(bin);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd
}

fn find_rar_tool() -> Option<RarTool> {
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

fn count_files_recursive(dir: &Path) -> usize {
    let mut count = 0usize;
    if let Ok(read) = fs::read_dir(dir) {
        for entry in read.flatten() {
            let path = entry.path();
            if path.is_dir() {
                count += count_files_recursive(&path);
            } else {
                count += 1;
            }
        }
    }
    count
}

use flate2::read::GzDecoder;
use serde::Serialize;
use tar::Archive as TarArchive;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

use crate::core::fs_ops::unique_path_in_dir;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ArchiveEntryDto {
    pub path: String,
    pub name: String,
    pub is_dir: bool,
    pub size_bytes: u64,
    pub compressed_bytes: u64,
    pub modified: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ArchiveInspectResultDto {
    pub format: String,
    pub archive_path: String,
    pub archive_size_bytes: u64,
    pub total_entries: usize,
    pub total_uncompressed_bytes: u64,
    pub entries: Vec<ArchiveEntryDto>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ArchiveExtractResultDto {
    pub dest_dir: String,
    pub extracted_count: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ArchiveCompressResultDto {
    pub zip_path: String,
    pub file_count: usize,
    pub size_bytes: u64,
}

fn detect_format(path: &Path) -> Result<&'static str, String> {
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

fn sanitize_archive_rel(raw: &str) -> Option<PathBuf> {
    let normalized = raw.replace('\\', "/");
    let mut out = PathBuf::new();
    for comp in Path::new(&normalized).components() {
        match comp {
            Component::Normal(c) => out.push(c),
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => return None,
        }
    }
    if out.as_os_str().is_empty() {
        None
    } else {
        Some(out)
    }
}

fn entry_basename(path: &str) -> String {
    let trimmed = path.trim_end_matches('/');
    trimmed
        .rsplit('/')
        .next()
        .unwrap_or(trimmed)
        .to_string()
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
            for item in archive
                .entries()
                .map_err(|e| format!("invalid tar archive: {e}"))?
            {
                let entry = item.map_err(|e| format!("failed to read tar entry: {e}"))?;
                let raw_path = entry
                    .path()
                    .map(|ep| ep.to_string_lossy().replace('\\', "/"))
                    .unwrap_or_default();
                let is_dir = entry.header().entry_type().is_dir();
                let size_bytes = entry.size();
                if !is_dir {
                    total_uncompressed_bytes = total_uncompressed_bytes.saturating_add(size_bytes);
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
        }
        "tar.gz" => {
            let file = File::open(p).map_err(|e| format!("failed to open tar.gz: {e}"))?;
            let gz = GzDecoder::new(file);
            let mut archive = TarArchive::new(gz);
            for item in archive
                .entries()
                .map_err(|e| format!("invalid tar.gz archive: {e}"))?
            {
                let entry = item.map_err(|e| format!("failed to read tar.gz entry: {e}"))?;
                let raw_path = entry
                    .path()
                    .map(|ep| ep.to_string_lossy().replace('\\', "/"))
                    .unwrap_or_default();
                let is_dir = entry.header().entry_type().is_dir();
                let size_bytes = entry.size();
                if !is_dir {
                    total_uncompressed_bytes = total_uncompressed_bytes.saturating_add(size_bytes);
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
        }
        "rar" => {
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
                            flush_entry(&mut entries, &mut total_uncompressed_bytes, &cur_path, cur_size, cur_packed, cur_dir, &cur_mod);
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
                    flush_entry(&mut entries, &mut total_uncompressed_bytes, &cur_path, cur_size, cur_packed, cur_dir, &cur_mod);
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

#[tauri::command]
pub async fn extract_archive(
    path: String,
    dest_dir: Option<String>,
    selected_entries: Option<Vec<String>>,
    create_subfolder: Option<bool>,
) -> Result<ArchiveExtractResultDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        extract_archive_sync(path, dest_dir, selected_entries, create_subfolder)
    })
    .await
    .map_err(|e| format!("archive extract task failed: {e}"))?
}

fn extract_archive_sync(
    path: String,
    dest_dir: Option<String>,
    selected_entries: Option<Vec<String>>,
    create_subfolder: Option<bool>,
) -> Result<ArchiveExtractResultDto, String> {
    let p = Path::new(&path);
    if !p.is_file() {
        return Err("archive file not found".into());
    }
    let format = detect_format(p)?;

    let base_dir = dest_dir
        .map(PathBuf::from)
        .filter(|d| !d.as_os_str().is_empty())
        .unwrap_or_else(|| {
            p.parent()
                .unwrap_or_else(|| Path::new("."))
                .to_path_buf()
        });

    let target_dir = if create_subfolder.unwrap_or(true) {
        let raw_name = p
            .file_name()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_else(|| "extracted".into());
        let lower_name = raw_name.to_lowercase();
        let stem = if lower_name.ends_with(".tar.gz") {
            &raw_name[..raw_name.len() - 7]
        } else if lower_name.ends_with(".tgz")
            || lower_name.ends_with(".zip")
            || lower_name.ends_with(".tar")
            || lower_name.ends_with(".rar")
        {
            &raw_name[..raw_name.len() - 4]
        } else {
            &raw_name
        };
        let (_, unique_dir) = unique_path_in_dir(&base_dir, stem, "extracted");
        unique_dir
    } else {
        base_dir
    };

    fs::create_dir_all(&target_dir)
        .map_err(|e| format!("failed to create extraction dir: {e}"))?;

    let filter: Option<HashSet<String>> = selected_entries.and_then(|list| {
        if list.is_empty() {
            None
        } else {
            Some(list.into_iter().map(|s| s.replace('\\', "/")).collect())
        }
    });

    let should_extract = |entry_path: &str| -> bool {
        match &filter {
            None => true,
            Some(set) => set.contains(entry_path),
        }
    };

    let mut extracted_count = 0usize;

    match format {
        "zip" => {
            let file = File::open(p).map_err(|e| format!("failed to open zip: {e}"))?;
            let mut archive =
                ZipArchive::new(file).map_err(|e| format!("invalid zip archive: {e}"))?;
            for i in 0..archive.len() {
                let mut entry = archive
                    .by_index(i)
                    .map_err(|e| format!("failed to read zip entry: {e}"))?;
                let raw_name = entry.name().replace('\\', "/");
                if !should_extract(&raw_name) {
                    continue;
                }
                let Some(rel) = sanitize_archive_rel(&raw_name) else {
                    continue;
                };
                let out_path = target_dir.join(&rel);
                if entry.is_dir() || raw_name.ends_with('/') {
                    fs::create_dir_all(&out_path)
                        .map_err(|e| format!("failed to create dir: {e}"))?;
                } else {
                    if let Some(parent) = out_path.parent() {
                        fs::create_dir_all(parent)
                            .map_err(|e| format!("failed to create parent dir: {e}"))?;
                    }
                    let mut out_file = File::create(&out_path)
                        .map_err(|e| format!("failed to create file: {e}"))?;
                    io::copy(&mut entry, &mut out_file)
                        .map_err(|e| format!("failed to extract file: {e}"))?;
                    extracted_count += 1;
                }
            }
        }
        "tar" => {
            let file = File::open(p).map_err(|e| format!("failed to open tar: {e}"))?;
            let mut archive = TarArchive::new(file);
            for item in archive
                .entries()
                .map_err(|e| format!("invalid tar archive: {e}"))?
            {
                let mut entry = item.map_err(|e| format!("failed to read tar entry: {e}"))?;
                let raw_name = entry
                    .path()
                    .map(|ep| ep.to_string_lossy().replace('\\', "/"))
                    .unwrap_or_default();
                if !should_extract(&raw_name) {
                    continue;
                }
                let Some(rel) = sanitize_archive_rel(&raw_name) else {
                    continue;
                };
                let out_path = target_dir.join(&rel);
                if entry.header().entry_type().is_dir() {
                    fs::create_dir_all(&out_path)
                        .map_err(|e| format!("failed to create dir: {e}"))?;
                } else if entry.header().entry_type().is_file() {
                    if let Some(parent) = out_path.parent() {
                        fs::create_dir_all(parent)
                            .map_err(|e| format!("failed to create parent dir: {e}"))?;
                    }
                    let mut out_file = File::create(&out_path)
                        .map_err(|e| format!("failed to create file: {e}"))?;
                    io::copy(&mut entry, &mut out_file)
                        .map_err(|e| format!("failed to extract file: {e}"))?;
                    extracted_count += 1;
                }
            }
        }
        "tar.gz" => {
            let file = File::open(p).map_err(|e| format!("failed to open tar.gz: {e}"))?;
            let gz = GzDecoder::new(file);
            let mut archive = TarArchive::new(gz);
            for item in archive
                .entries()
                .map_err(|e| format!("invalid tar.gz archive: {e}"))?
            {
                let mut entry = item.map_err(|e| format!("failed to read tar.gz entry: {e}"))?;
                let raw_name = entry
                    .path()
                    .map(|ep| ep.to_string_lossy().replace('\\', "/"))
                    .unwrap_or_default();
                if !should_extract(&raw_name) {
                    continue;
                }
                let Some(rel) = sanitize_archive_rel(&raw_name) else {
                    continue;
                };
                let out_path = target_dir.join(&rel);
                if entry.header().entry_type().is_dir() {
                    fs::create_dir_all(&out_path)
                        .map_err(|e| format!("failed to create dir: {e}"))?;
                } else if entry.header().entry_type().is_file() {
                    if let Some(parent) = out_path.parent() {
                        fs::create_dir_all(parent)
                            .map_err(|e| format!("failed to create parent dir: {e}"))?;
                    }
                    let mut out_file = File::create(&out_path)
                        .map_err(|e| format!("failed to create file: {e}"))?;
                    io::copy(&mut entry, &mut out_file)
                        .map_err(|e| format!("failed to extract file: {e}"))?;
                    extracted_count += 1;
                }
            }
        }
        "rar" => {
            let tool = find_rar_tool().ok_or_else(|| {
                "RAR extraction requires 7-Zip, WinRAR (UnRAR), or Windows tar.exe to be installed".to_string()
            })?;
            let before_count = count_files_recursive(&target_dir);
            let selected_list: Vec<String> = filter
                .as_ref()
                .map(|set| set.iter().cloned().collect())
                .unwrap_or_default();
            let out = match tool {
                RarTool::SevenZip(bin) => {
                    let mut cmd = new_silent_command(&bin);
                    cmd.arg("x")
                        .arg("-y")
                        .arg(format!("-o{}", target_dir.to_string_lossy()))
                        .arg(p);
                    for entry in &selected_list {
                        cmd.arg(entry);
                    }
                    cmd.output().map_err(|e| format!("failed to run 7z: {e}"))?
                }
                RarTool::UnRar(bin) => {
                    let mut cmd = new_silent_command(&bin);
                    cmd.args(["x", "-o+", "-y"]).arg(p);
                    for entry in &selected_list {
                        cmd.arg(entry);
                    }
                    cmd.arg(format!("{}\\", target_dir.to_string_lossy()));
                    cmd.output().map_err(|e| format!("failed to run UnRAR: {e}"))?
                }
                RarTool::Tar(bin) => {
                    let mut cmd = new_silent_command(&bin);
                    cmd.arg("-xf").arg(p).arg("-C").arg(&target_dir);
                    for entry in &selected_list {
                        cmd.arg(entry);
                    }
                    cmd.output().map_err(|e| format!("failed to run tar: {e}"))?
                }
            };
            if !out.status.success() {
                let stderr = String::from_utf8_lossy(&out.stderr);
                return Err(format!("failed to extract rar archive: {}", stderr.trim()));
            }
            let after_count = count_files_recursive(&target_dir);
            extracted_count = after_count.saturating_sub(before_count).max(1);
        }
        _ => unreachable!(),
    }

    Ok(ArchiveExtractResultDto {
        dest_dir: target_dir.to_string_lossy().to_string(),
        extracted_count,
    })
}

fn write_path_to_zip(
    zip: &mut ZipWriter<File>,
    src: &Path,
    archive_prefix: &str,
    options: SimpleFileOptions,
    count: &mut usize,
) -> Result<(), String> {
    let root_meta =
        fs::symlink_metadata(src).map_err(|e| format!("failed to inspect source: {e}"))?;
    if root_meta.file_type().is_symlink() {
        return Ok(());
    }

    if root_meta.is_file() {
        zip.start_file(archive_prefix, options)
            .map_err(|e| format!("failed to start zip entry: {e}"))?;
        let mut f = File::open(src).map_err(|e| format!("failed to read source file: {e}"))?;
        io::copy(&mut f, zip).map_err(|e| format!("failed to write zip entry: {e}"))?;
        *count += 1;
        return Ok(());
    }

    if !root_meta.is_dir() {
        return Ok(());
    }

    let mut stack: Vec<(PathBuf, String)> = vec![(src.to_path_buf(), archive_prefix.to_string())];
    while let Some((cur_dir, prefix)) = stack.pop() {
        let dir_entry = if prefix.ends_with('/') {
            prefix
        } else {
            format!("{prefix}/")
        };
        zip.add_directory(&dir_entry, options)
            .map_err(|e| format!("failed to add dir to zip: {e}"))?;

        for entry in fs::read_dir(&cur_dir).map_err(|e| format!("failed to read dir: {e}"))? {
            let entry = entry.map_err(|e| e.to_string())?;
            let Ok(ft) = entry.file_type() else {
                continue;
            };
            if ft.is_symlink() {
                continue;
            }
            let child = entry.path();
            let name = entry.file_name().to_string_lossy().to_string();
            let child_prefix = format!("{dir_entry}{name}");
            if ft.is_dir() {
                stack.push((child, child_prefix));
            } else if ft.is_file() {
                zip.start_file(&child_prefix, options)
                    .map_err(|e| format!("failed to start zip entry: {e}"))?;
                let mut f = File::open(&child)
                    .map_err(|e| format!("failed to read source file: {e}"))?;
                io::copy(&mut f, zip).map_err(|e| format!("failed to write zip entry: {e}"))?;
                *count += 1;
            }
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn compress_to_zip(
    source_paths: Vec<String>,
    dest_dir: Option<String>,
    archive_name: Option<String>,
) -> Result<ArchiveCompressResultDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        compress_to_zip_sync(source_paths, dest_dir, archive_name)
    })
    .await
    .map_err(|e| format!("archive compress task failed: {e}"))?
}

fn compress_to_zip_sync(
    source_paths: Vec<String>,
    dest_dir: Option<String>,
    archive_name: Option<String>,
) -> Result<ArchiveCompressResultDto, String> {
    if source_paths.is_empty() {
        return Err("select at least one file or folder to compress".into());
    }
    let first = Path::new(&source_paths[0]);
    if !first.exists() {
        return Err("source path does not exist".into());
    }

    let target_dir = dest_dir
        .map(PathBuf::from)
        .filter(|d| d.is_dir())
        .unwrap_or_else(|| {
            first
                .parent()
                .unwrap_or_else(|| Path::new("."))
                .to_path_buf()
        });

    let default_name = if source_paths.len() == 1 {
        let stem = first
            .file_stem()
            .or_else(|| first.file_name())
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_else(|| "archive".into());
        format!("{stem}.zip")
    } else {
        "archive.zip".into()
    };

    let desired = archive_name
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .map(|s| {
            if s.to_lowercase().ends_with(".zip") {
                s
            } else {
                format!("{s}.zip")
            }
        })
        .unwrap_or(default_name);

    let (_, zip_path) = unique_path_in_dir(&target_dir, &desired, "archive");
    let file = File::create(&zip_path).map_err(|e| format!("failed to create zip: {e}"))?;
    let mut zip = ZipWriter::new(file);
    let options = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);

    let mut file_count = 0usize;
    for raw in &source_paths {
        let src = Path::new(raw);
        if !src.exists() {
            continue;
        }
        let name = src
            .file_name()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_else(|| "item".into());
        write_path_to_zip(&mut zip, src, &name, options, &mut file_count)?;
    }

    zip.finish()
        .map_err(|e| format!("failed to finalize zip archive: {e}"))?;

    let size_bytes = fs::metadata(&zip_path).map(|m| m.len()).unwrap_or(0);
    Ok(ArchiveCompressResultDto {
        zip_path: zip_path.to_string_lossy().to_string(),
        file_count,
        size_bytes,
    })
}
