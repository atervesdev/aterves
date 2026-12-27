use std::fs;
use std::path::Path;
use std::process::Command;
use std::sync::{Arc, OnceLock};
use std::time::UNIX_EPOCH;

use base64::Engine;
use tauri::{AppHandle, Manager, State};
use tokio::sync::Semaphore;

use crate::core::binaries::resolve_binary;
use crate::core::db::{now_unix, AppState};
use crate::core::fs_ops::unique_path_in_dir;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
use super::CREATE_NO_WINDOW;

fn thumb_semaphore() -> &'static Arc<Semaphore> {
    static SEM: OnceLock<Arc<Semaphore>> = OnceLock::new();
    SEM.get_or_init(|| Arc::new(Semaphore::new(3)))
}

fn fnv1a_64_hex(input: &str) -> String {
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for b in input.as_bytes() {
        hash ^= *b as u64;
        hash = hash.wrapping_mul(0x0000_0100_0000_01b3);
    }
    format!("{hash:016x}")
}

fn run_ffmpeg_thumb(
    ffmpeg_bin: &str,
    input: &str,
    seek: &str,
    out_path: &Path,
) -> Result<bool, String> {
    let mut cmd = Command::new(ffmpeg_bin);
    cmd.args([
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-ss",
        seek,
        "-i",
        input,
        "-frames:v",
        "1",
        "-vf",
        "scale=480:-2",
        "-q:v",
        "4",
        "-f",
        "image2",
    ])
    .arg(out_path);

    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    match cmd.output() {
        Ok(out) => {
            let valid = out.status.success()
                && fs::metadata(out_path).map(|m| m.len() > 0).unwrap_or(false);
            Ok(valid)
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Err("ffmpeg_not_found".into()),
        Err(e) => Err(format!("failed to run ffmpeg: {e}")),
    }
}

#[tauri::command]
pub async fn get_video_thumbnail(
    state: State<'_, AppState>,
    path: String,
) -> Result<String, String> {
    let src_path = Path::new(&path);
    let meta = fs::metadata(src_path).map_err(|e| format!("file not found: {e}"))?;
    if !meta.is_file() {
        return Err("target is not a file".into());
    }

    let size = meta.len();
    let mtime = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs())
        .unwrap_or(0);

    let key = fnv1a_64_hex(&format!("v2|{path}|{size}|{mtime}"));
    let thumbs_dir = state.current_app_data_dir().join("thumbs");
    let cache_path = thumbs_dir.join(format!("{key}.jpg"));

    if fs::metadata(&cache_path)
        .map(|m| m.len() > 0)
        .unwrap_or(false)
    {
        return Ok(cache_path.to_string_lossy().to_string());
    }

    let _permit = thumb_semaphore()
        .acquire()
        .await
        .map_err(|e| format!("thumbnail queue error: {e}"))?;

    if fs::metadata(&cache_path)
        .map(|m| m.len() > 0)
        .unwrap_or(false)
    {
        return Ok(cache_path.to_string_lossy().to_string());
    }

    let (ffmpeg_bin, ffprobe_bin) = {
        let conn = state.db.lock().map_err(|e| e.to_string())?;
        (
            resolve_binary(&conn, "ffmpegPath", "ffmpeg"),
            resolve_binary(&conn, "ffprobePath", "ffprobe"),
        )
    };

    let tmp_path = thumbs_dir.join(format!("{key}.{}.tmp.jpg", now_unix()));
    let cache_path_clone = cache_path.clone();

    tokio::task::spawn_blocking(move || -> Result<String, String> {
        fs::create_dir_all(&thumbs_dir)
            .map_err(|e| format!("failed to create thumbs cache dir: {e}"))?;

        let mut probe_cmd = Command::new(&ffprobe_bin);
        probe_cmd.args([
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            &path,
        ]);
        #[cfg(target_os = "windows")]
        probe_cmd.creation_flags(CREATE_NO_WINDOW);

        let duration = probe_cmd
            .output()
            .ok()
            .filter(|out| out.status.success())
            .and_then(|out| String::from_utf8(out.stdout).ok())
            .and_then(|out| out.trim().parse::<f64>().ok())
            .filter(|duration| duration.is_finite() && *duration > 0.0);
        let seek = duration.map(|duration| format!("{:.3}", duration * 0.25));
        let ok = if let Some(seek) = seek.as_deref() {
            run_ffmpeg_thumb(&ffmpeg_bin, &path, seek, &tmp_path)?
        } else {
            run_ffmpeg_thumb(&ffmpeg_bin, &path, "00:00:01", &tmp_path)?
        };

        if !ok {
            let _ = fs::remove_file(&tmp_path);
            return Err("ffmpeg could not extract video frame".into());
        }

        if fs::rename(&tmp_path, &cache_path_clone).is_err() {
            let _ = fs::copy(&tmp_path, &cache_path_clone);
            let _ = fs::remove_file(&tmp_path);
        }

        Ok(cache_path_clone.to_string_lossy().to_string())
    })
    .await
    .map_err(|e| format!("thumbnail task failed: {e}"))?
}

fn run_image_thumb_tool(
    magick_bin: &str,
    ffmpeg_bin: &str,
    input: &str,
    out_path: &Path,
) -> Result<bool, String> {
    let mut magick = Command::new(magick_bin);
    magick
        .args([
            &format!("{input}[0]"),
            "-auto-orient",
            "-thumbnail",
            "360x360>",
            "-strip",
            "-quality",
            "80",
        ])
        .arg(out_path);
    #[cfg(target_os = "windows")]
    magick.creation_flags(CREATE_NO_WINDOW);

    if let Ok(out) = magick.output() {
        if out.status.success() && fs::metadata(out_path).map(|m| m.len() > 0).unwrap_or(false) {
            return Ok(true);
        }
    }

    let mut ff = Command::new(ffmpeg_bin);
    ff.args([
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-i",
        input,
        "-frames:v",
        "1",
        "-vf",
        "scale=360:360:force_original_aspect_ratio=decrease",
        "-q:v",
        "5",
        "-f",
        "image2",
    ])
    .arg(out_path);
    #[cfg(target_os = "windows")]
    ff.creation_flags(CREATE_NO_WINDOW);

    if let Ok(out) = ff.output() {
        if out.status.success() && fs::metadata(out_path).map(|m| m.len() > 0).unwrap_or(false) {
            return Ok(true);
        }
    }

    Ok(false)
}

#[tauri::command]
pub async fn get_image_thumbnail(app: AppHandle, path: String) -> Result<String, String> {
    let path_for_meta = path.clone();
    let (size, mtime, ext_lower) = tokio::task::spawn_blocking(
        move || -> Result<(u64, u64, String), String> {
            let src_path = Path::new(&path_for_meta);
            let meta = fs::metadata(src_path).map_err(|e| format!("file not found: {e}"))?;
            if !meta.is_file() {
                return Err("target is not a file".into());
            }
            let size = meta.len();
            let mtime = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_secs())
                .unwrap_or(0);
            let ext_lower = src_path
                .extension()
                .map(|e| e.to_string_lossy().to_lowercase())
                .unwrap_or_default();
            Ok((size, mtime, ext_lower))
        },
    )
    .await
    .map_err(|e| format!("image metadata task failed: {e}"))??;

    if ext_lower == "svg" || ext_lower == "gif" || size <= 250 * 1024 {
        return Ok(path);
    }

    let state = app.state::<AppState>();
    let key = fnv1a_64_hex(&format!("img|{path}|{size}|{mtime}"));
    let thumbs_dir = state.current_app_data_dir().join("thumbs");
    let cache_path = thumbs_dir.join(format!("img_{key}.jpg"));

    if fs::metadata(&cache_path)
        .map(|m| m.len() > 0)
        .unwrap_or(false)
    {
        return Ok(cache_path.to_string_lossy().to_string());
    }

    let _permit = thumb_semaphore()
        .acquire()
        .await
        .map_err(|e| format!("thumbnail queue error: {e}"))?;

    if fs::metadata(&cache_path)
        .map(|m| m.len() > 0)
        .unwrap_or(false)
    {
        return Ok(cache_path.to_string_lossy().to_string());
    }

    let (magick_bin, ffmpeg_bin) = {
        let conn = state.db.lock().map_err(|e| e.to_string())?;
        (
            resolve_binary(&conn, "magickPath", "magick"),
            resolve_binary(&conn, "ffmpegPath", "ffmpeg"),
        )
    };

    let tmp_path = thumbs_dir.join(format!("img_{key}.{}.tmp.jpg", now_unix()));
    let cache_path_clone = cache_path.clone();

    tokio::task::spawn_blocking(move || -> Result<String, String> {
        fs::create_dir_all(&thumbs_dir)
            .map_err(|e| format!("failed to create thumbs cache dir: {e}"))?;

        let ok = run_image_thumb_tool(&magick_bin, &ffmpeg_bin, &path, &tmp_path)?;
        if !ok {
            let _ = fs::remove_file(&tmp_path);
            return Err("thumb_unavailable".into());
        }

        if fs::rename(&tmp_path, &cache_path_clone).is_err() {
            let _ = fs::copy(&tmp_path, &cache_path_clone);
            let _ = fs::remove_file(&tmp_path);
        }

        Ok(cache_path_clone.to_string_lossy().to_string())
    })
    .await
    .map_err(|e| format!("image thumbnail task failed: {e}"))?
}

#[tauri::command]
pub fn save_video_frame(
    source_path: String,
    timecode_label: String,
    data_base64: String,
) -> Result<String, String> {
    let src = Path::new(&source_path);
    let parent = src
        .parent()
        .ok_or_else(|| "cannot resolve parent directory".to_string())?;
    let stem = src
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "video".into());

    let clean_tc: String = timecode_label
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect();
    let filename = if clean_tc.is_empty() {
        format!("{stem}_frame.png")
    } else {
        format!("{stem}_frame_{clean_tc}.png")
    };

    let raw_b64 = data_base64
        .split_once(',')
        .map(|(_, rhs)| rhs)
        .unwrap_or(&data_base64);

    let bytes = base64::engine::general_purpose::STANDARD
        .decode(raw_b64.trim())
        .map_err(|e| format!("invalid base64 frame data: {e}"))?;

    let (_name, target_path) = unique_path_in_dir(parent, &filename, "copy");
    fs::write(&target_path, bytes).map_err(|e| format!("failed to write frame png: {e}"))?;

    Ok(target_path.to_string_lossy().to_string())
}
