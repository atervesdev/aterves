use std::path::Path;
use std::process::Command;

use rusqlite::params;
use serde::Serialize;
use tauri::{AppHandle, Manager};

use crate::core::binaries::{check_tools, resolve_binary, MediaToolsStatusDto};
use crate::core::db::{now_unix, AppState};
use crate::modules::explorer::{
    classify_file, ensure_file_record, parse_lazy_file_id, MediaSpecsDto,
};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
use super::CREATE_NO_WINDOW;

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
