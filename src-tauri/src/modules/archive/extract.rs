use std::collections::HashSet;
use std::fs::{self, File};
use std::io::{self, Read};
use std::path::{Component, Path, PathBuf};

use flate2::read::GzDecoder;
use tar::Archive as TarArchive;
use zip::ZipArchive;

use crate::core::fs_ops::unique_path_in_dir;

use super::dto::ArchiveExtractResultDto;
use super::inspect::{detect_format, find_rar_tool, new_silent_command, RarTool};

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

fn extract_tar_entries<R: Read>(
    archive: &mut TarArchive<R>,
    label: &str,
    target_dir: &Path,
    should_extract: &impl Fn(&str) -> bool,
    extracted_count: &mut usize,
) -> Result<(), String> {
    for item in archive
        .entries()
        .map_err(|e| format!("invalid {label} archive: {e}"))?
    {
        let mut entry = item.map_err(|e| format!("failed to read {label} entry: {e}"))?;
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
            fs::create_dir_all(&out_path).map_err(|e| format!("failed to create dir: {e}"))?;
        } else if entry.header().entry_type().is_file() {
            if let Some(parent) = out_path.parent() {
                fs::create_dir_all(parent)
                    .map_err(|e| format!("failed to create parent dir: {e}"))?;
            }
            let mut out_file =
                File::create(&out_path).map_err(|e| format!("failed to create file: {e}"))?;
            io::copy(&mut entry, &mut out_file)
                .map_err(|e| format!("failed to extract file: {e}"))?;
            *extracted_count += 1;
        }
    }
    Ok(())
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
        .unwrap_or_else(|| p.parent().unwrap_or_else(|| Path::new(".")).to_path_buf());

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
            extract_tar_entries(
                &mut archive,
                "tar",
                &target_dir,
                &should_extract,
                &mut extracted_count,
            )?;
        }
        "tar.gz" => {
            let file = File::open(p).map_err(|e| format!("failed to open tar.gz: {e}"))?;
            let gz = GzDecoder::new(file);
            let mut archive = TarArchive::new(gz);
            extract_tar_entries(
                &mut archive,
                "tar.gz",
                &target_dir,
                &should_extract,
                &mut extracted_count,
            )?;
        }
        "rar" => {
            let tool = find_rar_tool().ok_or_else(|| {
                "RAR extraction requires 7-Zip, WinRAR (UnRAR), or Windows tar.exe to be installed"
                    .to_string()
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
                    cmd.output()
                        .map_err(|e| format!("failed to run UnRAR: {e}"))?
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitize_archive_rel_blocks_zip_slip() {
        assert_eq!(
            sanitize_archive_rel("nested/file.txt"),
            Some(PathBuf::from("nested").join("file.txt"))
        );
        assert_eq!(
            sanitize_archive_rel(r"dir\sub\a.png"),
            Some(PathBuf::from("dir").join("sub").join("a.png"))
        );
        assert!(sanitize_archive_rel("../escape.txt").is_none());
        assert!(sanitize_archive_rel("a/../../escape.txt").is_none());
        assert!(sanitize_archive_rel("/etc/passwd").is_none());
        assert!(sanitize_archive_rel("").is_none());
    }
}
