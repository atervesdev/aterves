use std::fs::{self, File};
use std::io;
use std::path::{Path, PathBuf};

use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipWriter};

use crate::core::fs_ops::unique_path_in_dir;

use super::dto::ArchiveCompressResultDto;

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
                let mut f =
                    File::open(&child).map_err(|e| format!("failed to read source file: {e}"))?;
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
        .unwrap_or_else(|| first.parent().unwrap_or_else(|| Path::new(".")).to_path_buf());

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
