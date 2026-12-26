use std::fs;
use std::path::Path;
use std::process::Command;
use std::sync::{Arc, OnceLock};
use std::time::UNIX_EPOCH;

use base64::Engine;
use rusqlite::params;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, State};
use tokio::sync::Semaphore;

use crate::core::binaries::{check_tools, resolve_binary, MediaToolsStatusDto};
use crate::core::db::{now_unix, AppState};
use crate::core::fs_ops::unique_path_in_dir;
use crate::modules::explorer::{
    classify_file, ensure_file_record, parse_lazy_file_id, MediaSpecsDto,
};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProbeResultDto {
    pub media: MediaSpecsDto,
    pub duration_sec: Option<f64>,
    pub subtitle_streams: Vec<SubtitleStreamDto>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SubtitleStreamDto {
    pub stream_index: u32,
    pub codec: String,
    pub language: String,
    pub title: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JobProgressEvent {
    pub id: String,
    pub target_file: String,
    pub output_path: String,
    pub progress: u8,
    pub status: String, // "running" | "done" | "error"
    pub detail: Option<String>,
}

fn format_duration(sec: f64) -> String {
    if !sec.is_finite() || sec <= 0.0 {
        return String::new();
    }
    let total = sec as u64;
    let hrs = total / 3600;
    let mins = (total % 3600) / 60;
    let rem = sec - (hrs * 3600 + mins * 60) as f64;
    if hrs > 0 {
        format!("{hrs:02}:{mins:02}:{rem:04.1}")
    } else {
        format!("{mins:02}:{rem:04.1}")
    }
}

fn parse_fps(raw: &str) -> Option<String> {
    let parts: Vec<&str> = raw.split('/').collect();
    if parts.len() == 2 {
        let num: f64 = parts[0].parse().ok()?;
        let den: f64 = parts[1].parse().ok()?;
        if den > 0.0 && num > 0.0 {
            let val = num / den;
            if (val - val.round()).abs() < 0.01 {
                return Some(format!("{:.0} FPS", val.round()));
            }
            return Some(format!("{val:.3} FPS"));
        }
    }
    None
}

pub(crate) fn probe_internal(ffprobe_bin: &str, path: &str) -> Result<ProbeResultDto, String> {
    let mut cmd = Command::new(ffprobe_bin);
    cmd.args([
        "-v",
        "quiet",
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
        path,
    ]);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let out = cmd
        .output()
        .map_err(|e| format!("failed to run ffprobe ({ffprobe_bin}): {e}"))?;
    if !out.status.success() {
        return Err("ffprobe could not inspect this file".into());
    }

    let json: serde_json::Value = serde_json::from_slice(&out.stdout)
        .map_err(|e| format!("invalid ffprobe JSON output: {e}"))?;

    let streams = json
        .get("streams")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    let format_obj = json.get("format");

    let video_stream = streams
        .iter()
        .find(|s| s.get("codec_type").and_then(|v| v.as_str()) == Some("video"));
    let audio_stream = streams
        .iter()
        .find(|s| s.get("codec_type").and_then(|v| v.as_str()) == Some("audio"));
    let subtitle_tracks = streams
        .iter()
        .filter(|s| s.get("codec_type").and_then(|v| v.as_str()) == Some("subtitle"))
        .map(|s| {
            let lang = s
                .get("tags")
                .and_then(|t| t.get("language"))
                .and_then(|v| v.as_str())
                .unwrap_or("und");
            let codec = s
                .get("codec_name")
                .and_then(|v| v.as_str())
                .unwrap_or("subtitle");
            format!("{lang} ({codec})")
        })
        .collect::<Vec<_>>();
    let subtitle_streams = streams
        .iter()
        .filter(|s| s.get("codec_type").and_then(|v| v.as_str()) == Some("subtitle"))
        .map(|s| SubtitleStreamDto {
            stream_index: s.get("index").and_then(|v| v.as_u64()).unwrap_or(0) as u32,
            codec: s
                .get("codec_name")
                .and_then(|v| v.as_str())
                .unwrap_or("unknown")
                .to_lowercase(),
            language: s
                .get("tags")
                .and_then(|t| t.get("language"))
                .and_then(|v| v.as_str())
                .unwrap_or("und")
                .to_string(),
            title: s
                .get("tags")
                .and_then(|t| t.get("title"))
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string(),
        })
        .collect::<Vec<_>>();

    let v_codec = video_stream
        .and_then(|s| s.get("codec_name"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_uppercase());
    let a_codec = audio_stream
        .and_then(|s| s.get("codec_name"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_uppercase());

    let codec = match (v_codec, a_codec) {
        (Some(v), Some(a)) => format!("{v} / {a}"),
        (Some(v), None) => v,
        (None, Some(a)) => a,
        (None, None) => String::new(),
    };

    let resolution = video_stream.and_then(|s| {
        let w = s.get("width")?.as_u64()?;
        let h = s.get("height")?.as_u64()?;
        if w > 0 && h > 0 {
            Some(format!("{w} × {h}"))
        } else {
            None
        }
    });

    let fps = video_stream
        .and_then(|s| s.get("avg_frame_rate").or_else(|| s.get("r_frame_rate")))
        .and_then(|v| v.as_str())
        .and_then(parse_fps);

    let sample_rate = audio_stream
        .and_then(|s| s.get("sample_rate"))
        .and_then(|v| v.as_str())
        .and_then(|s| s.parse::<f64>().ok())
        .map(|hz| format!("{:.1} kHz", hz / 1000.0));
    let audio = audio_stream.map(|stream| {
        let codec = stream
            .get("codec_name")
            .and_then(|v| v.as_str())
            .unwrap_or("audio");
        let channels = stream
            .get("channels")
            .and_then(|v| v.as_u64())
            .map(|n| format!(" · {n} ch"))
            .unwrap_or_default();
        format!("{}{}", codec.to_uppercase(), channels)
    });
    let format = format_obj
        .and_then(|f| f.get("format_name"))
        .and_then(|v| v.as_str())
        .map(str::to_string);

    let duration_sec = format_obj
        .and_then(|f| f.get("duration"))
        .and_then(|v| v.as_str())
        .and_then(|s| s.parse::<f64>().ok())
        .filter(|d| d.is_finite() && *d > 0.0);

    let duration = duration_sec.map(format_duration);

    let bitrate_bps = format_obj
        .and_then(|f| f.get("bit_rate"))
        .and_then(|v| v.as_str())
        .and_then(|s| s.parse::<f64>().ok())
        .or_else(|| {
            video_stream
                .or(audio_stream)
                .and_then(|s| s.get("bit_rate"))
                .and_then(|v| v.as_str())
                .and_then(|s| s.parse::<f64>().ok())
        });

    let bitrate = bitrate_bps
        .map(|bps| format!("{} kbps", (bps / 1000.0).round() as u64))
        .unwrap_or_else(|| "—".to_string());

    Ok(ProbeResultDto {
        media: MediaSpecsDto {
            format,
            audio,
            subtitle_tracks,
            resolution,
            codec,
            fps,
            duration,
            bitrate,
            sample_rate,
        },
        duration_sec,
        subtitle_streams,
    })
}

#[tauri::command]
pub async fn check_media_tools(app: AppHandle) -> Result<MediaToolsStatusDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let conn = state.db.lock().map_err(|e| e.to_string())?;
        Ok(check_tools(&conn))
    })
    .await
    .map_err(|e| format!("media tool check failed: {e}"))?
}

#[tauri::command]
pub async fn probe_media(
    app: AppHandle,
    file_id: String,
    path: String,
) -> Result<ProbeResultDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let ffprobe_bin = {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            resolve_binary(&conn, "ffprobePath", "ffprobe")
        };

        let result = probe_internal(&ffprobe_bin, &path)?;

        if let Ok(conn) = state.db.lock() {
            let resolved_id = if let Some((ws_id, rel_path)) = parse_lazy_file_id(&file_id) {
                let ext_lower = Path::new(rel_path)
                    .extension()
                    .map(|e| e.to_string_lossy().to_lowercase())
                    .unwrap_or_else(|| "file".to_string());
                let category = classify_file(&ext_lower, false);
                ensure_file_record(&conn, ws_id, rel_path, category)
                    .map(|r| r.0)
                    .unwrap_or_else(|_| file_id.clone())
            } else {
                file_id.clone()
            };
            if let Ok(media_json) = serde_json::to_string(&result.media) {
                let _ = conn.execute(
                    "UPDATE files SET media_json = ?1, updated_at = ?2 WHERE id = ?3",
                    params![media_json, now_unix(), resolved_id],
                );
            }
        }

        Ok(result)
    })
    .await
    .map_err(|e| format!("probe media task failed: {e}"))?
}

#[tauri::command]
pub async fn extract_video_subtitle(
    app: AppHandle,
    path: String,
    stream_index: u32,
    codec: String,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let ffmpeg_bin = {
            let conn = state.db.lock().map_err(|e| e.to_string())?;
            resolve_binary(&conn, "ffmpegPath", "ffmpeg")
        };
        let output_format = match codec.to_lowercase().as_str() {
            "ass" | "ssa" => "ass",
            "subrip" | "srt" => "srt",
            "webvtt" => "webvtt",
            other => {
                return Err(format!(
                    "Embedded subtitle format '{other}' is not supported yet"
                ))
            }
        };
        let mut command = Command::new(&ffmpeg_bin);
        command.args([
            "-v",
            "error",
            "-i",
            &path,
            "-map",
            &format!("0:{stream_index}"),
            "-c:s",
            "copy",
            "-f",
            output_format,
            "pipe:1",
        ]);
        #[cfg(target_os = "windows")]
        command.creation_flags(CREATE_NO_WINDOW);
        let output = command
            .output()
            .map_err(|e| format!("failed to run ffmpeg ({ffmpeg_bin}): {e}"))?;
        if !output.status.success() {
            return Err(String::from_utf8_lossy(&output.stderr).trim().to_string());
        }
        String::from_utf8(output.stdout).map_err(|e| format!("subtitle output is not UTF-8: {e}"))
    })
    .await
    .map_err(|e| format!("subtitle extraction task failed: {e}"))?
}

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
