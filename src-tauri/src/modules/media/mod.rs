use std::fs;
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::{Arc, OnceLock};
use std::thread;
use std::time::UNIX_EPOCH;

use base64::Engine;
use rusqlite::params;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State};
use tokio::sync::Semaphore;

use crate::core::binaries::{check_tools, resolve_binary, MediaToolsStatusDto};
use crate::core::db::{now_unix, AppState};
use crate::core::fs_ops::unique_path_in_dir;
use crate::modules::explorer::{
    classify_file, ensure_file_record, format_size, parse_lazy_file_id, MediaSpecsDto,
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

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JobProgressEvent {
    pub id: String,
    pub target_file: String,
    pub output_path: String,
    pub progress: u8,
    pub status: String, // "running" | "done" | "error"
    pub detail: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FfmpegJobRequest {
    pub input_path: String,
    pub output_filename: String,
    pub mode: String, // "ui" | "raw"
    // UI mode fields
    pub target_mb: Option<f64>,
    pub format: Option<String>, // "mp4_h264" | "mp4_h265" | "webm_vp9" | "mp3" | "wav" | "flac" | "opus" | "gif"
    pub crf: Option<u8>,
    pub audio_bitrate_kbps: Option<u32>,
    pub max_height: Option<u32>,
    pub fps: Option<u32>,
    pub mute_audio: Option<bool>,
    // Raw CLI mode fields
    pub raw_args: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageJobRequest {
    pub input_path: String,
    pub output_filename: String,
    pub format: String, // "webp" | "jpg" | "png" | "avif"
    pub quality: u8,    // 1..=100
    pub lossless: bool,
    pub resize_width: Option<u32>,
    pub resize_height: Option<u32>,
    pub keep_aspect: bool,
    pub strip_metadata: bool,
    pub grayscale: bool,
    pub raw_args: Option<String>,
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

fn probe_internal(ffprobe_bin: &str, path: &str) -> Result<ProbeResultDto, String> {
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
    let subtitle_tracks = streams.iter().filter(|s| s.get("codec_type").and_then(|v| v.as_str()) == Some("subtitle")).map(|s| {
        let lang = s.get("tags").and_then(|t| t.get("language")).and_then(|v| v.as_str()).unwrap_or("und");
        let codec = s.get("codec_name").and_then(|v| v.as_str()).unwrap_or("subtitle");
        format!("{} ({})", lang, codec)
    }).collect::<Vec<_>>();
    let subtitle_streams = streams.iter().filter(|s| s.get("codec_type").and_then(|v| v.as_str()) == Some("subtitle")).map(|s| SubtitleStreamDto {
        stream_index: s.get("index").and_then(|v| v.as_u64()).unwrap_or(0) as u32,
        codec: s.get("codec_name").and_then(|v| v.as_str()).unwrap_or("unknown").to_lowercase(),
        language: s.get("tags").and_then(|t| t.get("language")).and_then(|v| v.as_str()).unwrap_or("und").to_string(),
        title: s.get("tags").and_then(|t| t.get("title")).and_then(|v| v.as_str()).unwrap_or("").to_string(),
    }).collect::<Vec<_>>();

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
        let codec = stream.get("codec_name").and_then(|v| v.as_str()).unwrap_or("audio");
        let channels = stream.get("channels").and_then(|v| v.as_u64()).map(|n| format!(" · {n} ch")).unwrap_or_default();
        format!("{}{}", codec.to_uppercase(), channels)
    });
    let format = format_obj.and_then(|f| f.get("format_name")).and_then(|v| v.as_str()).map(str::to_string);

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

/// Minimal shell-style argument splitter supporting single & double quotes.
fn split_cli_args(raw: &str) -> Vec<String> {
    let mut args = Vec::new();
    let mut current = String::new();
    let mut quote: Option<char> = None;

    for ch in raw.chars() {
        match quote {
            Some(q) if ch == q => quote = None,
            Some(_) => current.push(ch),
            None if ch == '"' || ch == '\'' => quote = Some(ch),
            None if ch.is_whitespace() => {
                if !current.is_empty() {
                    args.push(std::mem::take(&mut current));
                }
            }
            None => current.push(ch),
        }
    }
    if !current.is_empty() {
        args.push(current);
    }
    args
}

fn build_output_path(input_path: &str, output_filename: &str) -> Result<PathBuf, String> {
    let clean_name = output_filename.trim();
    if clean_name.is_empty() || clean_name.contains('/') || clean_name.contains('\\') {
        return Err("Invalid output filename".into());
    }
    let parent = Path::new(input_path)
        .parent()
        .ok_or_else(|| "Cannot resolve parent directory".to_string())?;
    let candidate = parent.join(clean_name);
    if candidate == Path::new(input_path) {
        return Err("Output filename must be different from the input file".into());
    }
    Ok(candidate)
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
            other => return Err(format!("Embedded subtitle format '{other}' is not supported yet")),
        };
        let mut command = Command::new(&ffmpeg_bin);
        command.args(["-v", "error", "-i", &path, "-map", &format!("0:{stream_index}"), "-c:s", "copy", "-f", output_format, "pipe:1"]);
        #[cfg(target_os = "windows")]
        command.creation_flags(CREATE_NO_WINDOW);
        let output = command.output().map_err(|e| format!("failed to run ffmpeg ({ffmpeg_bin}): {e}"))?;
        if !output.status.success() {
            return Err(String::from_utf8_lossy(&output.stderr).trim().to_string());
        }
        String::from_utf8(output.stdout).map_err(|e| format!("subtitle output is not UTF-8: {e}"))
    }).await.map_err(|e| format!("subtitle extraction task failed: {e}"))?
}

#[tauri::command]
pub fn run_ffmpeg_job(
    app: AppHandle,
    state: State<'_, AppState>,
    request: FfmpegJobRequest,
) -> Result<String, String> {
    let (ffmpeg_bin, ffprobe_bin) = {
        let conn = state.db.lock().map_err(|e| e.to_string())?;
        (
            resolve_binary(&conn, "ffmpegPath", "ffmpeg"),
            resolve_binary(&conn, "ffprobePath", "ffprobe"),
        )
    };

    let output_path = build_output_path(&request.input_path, &request.output_filename)?;
    let output_str = output_path.to_string_lossy().to_string();
    let job_id = format!("JOB-{}", now_unix());
    let target_file = request.output_filename.clone();

    // Probe duration beforehand for target-size bitrate calculation & live progress %
    let duration_sec = probe_internal(&ffprobe_bin, &request.input_path)
        .ok()
        .and_then(|r| r.duration_sec);

    // Build FFmpeg argument list
    let mut args: Vec<String> = vec![
        "-y".into(),
        "-hide_banner".into(),
        "-loglevel".into(),
        "error".into(),
    ];

    if request.mode == "raw" {
        let raw = request.raw_args.unwrap_or_default();
        let tokens = split_cli_args(&raw);
        let has_input_placeholder = tokens.iter().any(|t| t == "{input}");
        let has_output_placeholder = tokens.iter().any(|t| t == "{output}");

        if has_input_placeholder || has_output_placeholder {
            for tok in tokens {
                if tok == "{input}" {
                    args.push(request.input_path.clone());
                } else if tok == "{output}" {
                    args.push(output_str.clone());
                } else {
                    args.push(tok);
                }
            }
            if !has_output_placeholder {
                args.push(output_str.clone());
            }
        } else {
            args.push("-i".into());
            args.push(request.input_path.clone());
            args.extend(tokens);
            args.push(output_str.clone());
        }
    } else {
        args.push("-i".into());
        args.push(request.input_path.clone());

        let fmt = request.format.as_deref().unwrap_or("mp4_h264");
        let audio_kbps = request.audio_bitrate_kbps.unwrap_or(128);
        let mute = request.mute_audio.unwrap_or(false);

        let is_audio_only = matches!(fmt, "mp3" | "wav" | "flac" | "opus");

        if is_audio_only {
            args.push("-vn".into());
            match fmt {
                "mp3" => {
                    args.extend([
                        "-c:a".into(),
                        "libmp3lame".into(),
                        "-b:a".into(),
                        format!("{audio_kbps}k"),
                    ]);
                }
                "opus" => {
                    args.extend([
                        "-c:a".into(),
                        "libopus".into(),
                        "-b:a".into(),
                        format!("{audio_kbps}k"),
                    ]);
                }
                "wav" => {
                    args.extend(["-c:a".into(), "pcm_s16le".into()]);
                }
                "flac" => {
                    args.extend(["-c:a".into(), "flac".into()]);
                }
                _ => {}
            }
        } else {
            // Video filters (scale + fps)
            let mut vfilters: Vec<String> = Vec::new();
            if let Some(h) = request.max_height {
                if h > 0 {
                    vfilters.push(format!("scale=-2:'min({h},ih)'"));
                }
            }
            if let Some(fps) = request.fps {
                if fps > 0 {
                    vfilters.push(format!("fps={fps}"));
                }
            }
            if !vfilters.is_empty() {
                args.push("-vf".into());
                args.push(vfilters.join(","));
            }

            if fmt == "gif" {
                args.extend(["-loop".into(), "0".into()]);
            } else {
                match fmt {
                    "mp4_h265" => {
                        args.extend(["-c:v".into(), "libx265".into(), "-pix_fmt".into(), "yuv420p".into()]);
                    }
                    "webm_vp9" => {
                        args.extend(["-c:v".into(), "libvpx-vp9".into()]);
                    }
                    _ => {
                        args.extend(["-c:v".into(), "libx264".into(), "-pix_fmt".into(), "yuv420p".into()]);
                    }
                }

                if let Some(target_mb) = request.target_mb {
                    if target_mb > 0.0 {
                        let dur = duration_sec.unwrap_or(30.0).max(1.0);
                        let usable_kbits = target_mb * 8192.0 * 0.94;
                        let audio_reserve = if mute { 0.0 } else { audio_kbps as f64 };
                        let v_kbps = ((usable_kbits / dur) - audio_reserve).max(200.0) as u64;
                        args.extend([
                            "-b:v".into(),
                            format!("{v_kbps}k"),
                            "-maxrate".into(),
                            format!("{}k", (v_kbps as f64 * 1.25) as u64),
                            "-bufsize".into(),
                            format!("{}k", v_kbps * 2),
                        ]);
                    }
                } else {
                    let crf = request.crf.unwrap_or(24);
                    args.extend(["-crf".into(), crf.to_string()]);
                    if fmt == "webm_vp9" {
                        args.extend(["-b:v".into(), "0".into()]);
                    }
                }

                if mute {
                    args.push("-an".into());
                } else if fmt == "webm_vp9" {
                    args.extend(["-c:a".into(), "libopus".into(), "-b:a".into(), format!("{audio_kbps}k")]);
                } else {
                    args.extend(["-c:a".into(), "aac".into(), "-b:a".into(), format!("{audio_kbps}k")]);
                }

                if fmt.starts_with("mp4") {
                    args.extend(["-movflags".into(), "+faststart".into()]);
                }
            }
        }

        // Insert progress reporting right before output path
        args.extend(["-progress".into(), "pipe:1".into(), "-nostats".into()]);
        args.push(output_str.clone());
    }

    // For raw mode also insert -progress pipe:1 right before final output arg if safe
    let job_id_ret = job_id.clone();

    thread::spawn(move || {
        let _ = app.emit(
            "aterves://job-progress",
            JobProgressEvent {
                id: job_id.clone(),
                target_file: target_file.clone(),
                output_path: output_str.clone(),
                progress: 5,
                status: "running".into(),
                detail: None,
            },
        );

        let mut cmd = Command::new(&ffmpeg_bin);
        cmd.args(&args)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        #[cfg(target_os = "windows")]
        cmd.creation_flags(CREATE_NO_WINDOW);

        let mut child = match cmd.spawn() {
            Ok(c) => c,
            Err(e) => {
                let _ = app.emit(
                    "aterves://job-progress",
                    JobProgressEvent {
                        id: job_id,
                        target_file,
                        output_path: output_str,
                        progress: 0,
                        status: "error".into(),
                        detail: Some(format!("failed to start ffmpeg: {e}")),
                    },
                );
                return;
            }
        };

        if let Some(stdout) = child.stdout.take() {
            let reader = BufReader::new(stdout);
            for line in reader.lines().map_while(Result::ok) {
                if let Some(us_str) = line.strip_prefix("out_time_us=") {
                    if let (Ok(us), Some(dur)) = (us_str.trim().parse::<f64>(), duration_sec) {
                        if dur > 0.0 {
                            let pct = ((us / 1_000_000.0) / dur * 100.0).clamp(5.0, 99.0) as u8;
                            let _ = app.emit(
                                "aterves://job-progress",
                                JobProgressEvent {
                                    id: job_id.clone(),
                                    target_file: target_file.clone(),
                                    output_path: output_str.clone(),
                                    progress: pct,
                                    status: "running".into(),
                                    detail: None,
                                },
                            );
                        }
                    }
                }
            }
        }

        let output = child.wait_with_output();
        match output {
            Ok(out) if out.status.success() => {
                let size_detail = fs::metadata(&output_str)
                    .ok()
                    .map(|m| format_size(m.len(), false));
                let _ = app.emit(
                    "aterves://job-progress",
                    JobProgressEvent {
                        id: job_id,
                        target_file,
                        output_path: output_str,
                        progress: 100,
                        status: "done".into(),
                        detail: size_detail,
                    },
                );
            }
            Ok(out) => {
                let err_msg = String::from_utf8_lossy(&out.stderr).trim().to_string();
                let _ = app.emit(
                    "aterves://job-progress",
                    JobProgressEvent {
                        id: job_id,
                        target_file,
                        output_path: output_str,
                        progress: 0,
                        status: "error".into(),
                        detail: Some(if err_msg.is_empty() {
                            "FFmpeg exited with an error".into()
                        } else {
                            err_msg
                        }),
                    },
                );
            }
            Err(e) => {
                let _ = app.emit(
                    "aterves://job-progress",
                    JobProgressEvent {
                        id: job_id,
                        target_file,
                        output_path: output_str,
                        progress: 0,
                        status: "error".into(),
                        detail: Some(format!("FFmpeg error: {e}")),
                    },
                );
            }
        }
    });

    Ok(job_id_ret)
}

#[tauri::command]
pub fn run_image_job(
    app: AppHandle,
    state: State<'_, AppState>,
    request: ImageJobRequest,
) -> Result<String, String> {
    let ffmpeg_bin = {
        let conn = state.db.lock().map_err(|e| e.to_string())?;
        resolve_binary(&conn, "ffmpegPath", "ffmpeg")
    };
    let output_path = build_output_path(&request.input_path, &request.output_filename)?;
    let output_str = output_path.to_string_lossy().to_string();
    let job_id = format!("IMG-{}", now_unix());
    let target_file = request.output_filename.clone();

    let mut args: Vec<String> = vec![
        "-y".into(),
        "-hide_banner".into(),
        "-loglevel".into(),
        "error".into(),
        "-i".into(),
        request.input_path.clone(),
    ];

    if let Some(raw) = request.raw_args.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        args.extend(split_cli_args(raw));
    } else {
        // Sharp-style image filters: Lanczos resize + optional grayscale
        let mut filters: Vec<String> = Vec::new();
        match (request.resize_width, request.resize_height) {
            (Some(w), Some(h)) if w > 0 && h > 0 => {
                if request.keep_aspect {
                    filters.push(format!(
                        "scale='min({w},iw)':'min({h},ih)':force_original_aspect_ratio=decrease:flags=lanczos"
                    ));
                } else {
                    filters.push(format!("scale={w}:{h}:flags=lanczos"));
                }
            }
            (Some(w), _) if w > 0 => {
                filters.push(format!("scale={w}:-1:flags=lanczos"));
            }
            (_, Some(h)) if h > 0 => {
                filters.push(format!("scale=-1:{h}:flags=lanczos"));
            }
            _ => {}
        }

        if request.grayscale {
            filters.push("format=gray".into());
        }

        if request.format == "avif" {
            filters.push("scale=trunc(iw/2)*2:trunc(ih/2)*2".into());
        }

        if !filters.is_empty() {
            args.push("-vf".into());
            args.push(filters.join(","));
        }

        if request.strip_metadata {
            args.extend(["-map_metadata".into(), "-1".into()]);
        }

        let q = request.quality.clamp(1, 100);
        match request.format.as_str() {
            "webp" => {
                args.extend(["-c:v".into(), "libwebp".into()]);
                if request.lossless {
                    args.extend(["-lossless".into(), "1".into()]);
                } else {
                    args.extend(["-quality".into(), q.to_string()]);
                }
            }
            "jpg" | "jpeg" => {
                // Map 1..100 quality -> ffmpeg mjpeg qscale 31..2
                let qscale = (31.0 - ((q as f64 / 100.0) * 29.0)).round().clamp(2.0, 31.0) as u8;
                args.extend(["-q:v".into(), qscale.to_string()]);
            }
            "avif" => {
                let crf = (63.0 - ((q as f64 / 100.0) * 51.0)).round().clamp(0.0, 63.0) as u8;
                args.extend([
                    "-c:v".into(),
                    "libaom-av1".into(),
                    "-still-picture".into(),
                    "1".into(),
                    "-pix_fmt".into(),
                    "yuv420p".into(),
                    "-b:v".into(),
                    "0".into(),
                    "-crf".into(),
                    crf.to_string(),
                    "-cpu-used".into(),
                    "4".into(),
                ]);
            }
            _ => {
                // PNG (lossless compression_level 0..100)
                let comp = if request.lossless { 100 } else { q };
                args.extend(["-compression_level".into(), comp.to_string()]);
            }
        }
    }

    args.extend(["-frames:v".into(), "1".into()]);
    args.push(output_str.clone());

    let job_id_ret = job_id.clone();

    thread::spawn(move || {
        let _ = app.emit(
            "aterves://job-progress",
            JobProgressEvent {
                id: job_id.clone(),
                target_file: target_file.clone(),
                output_path: output_str.clone(),
                progress: 35,
                status: "running".into(),
                detail: None,
            },
        );

        let mut cmd = Command::new(&ffmpeg_bin);
        cmd.args(&args);
        #[cfg(target_os = "windows")]
        cmd.creation_flags(CREATE_NO_WINDOW);

        match cmd.output() {
            Ok(out) if out.status.success() => {
                let size_detail = fs::metadata(&output_str)
                    .ok()
                    .map(|m| format_size(m.len(), false));
                let _ = app.emit(
                    "aterves://job-progress",
                    JobProgressEvent {
                        id: job_id,
                        target_file,
                        output_path: output_str,
                        progress: 100,
                        status: "done".into(),
                        detail: size_detail,
                    },
                );
            }
            Ok(out) => {
                let err_msg = String::from_utf8_lossy(&out.stderr).trim().to_string();
                let _ = app.emit(
                    "aterves://job-progress",
                    JobProgressEvent {
                        id: job_id,
                        target_file,
                        output_path: output_str,
                        progress: 0,
                        status: "error".into(),
                        detail: Some(if err_msg.is_empty() {
                            "Image processing failed".into()
                        } else {
                            err_msg
                        }),
                    },
                );
            }
            Err(e) => {
                let _ = app.emit(
                    "aterves://job-progress",
                    JobProgressEvent {
                        id: job_id,
                        target_file,
                        output_path: output_str,
                        progress: 0,
                        status: "error".into(),
                        detail: Some(format!("failed to run image pipeline: {e}")),
                    },
                );
            }
        }
    });

    Ok(job_id_ret)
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

fn run_ffmpeg_thumb(ffmpeg_bin: &str, input: &str, seek: &str, out_path: &Path) -> Result<bool, String> {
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

    // Version the cache key so older first-second thumbnails are regenerated.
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

    // Re-check after acquiring permit in case another request just finished it
    if fs::metadata(&cache_path)
        .map(|m| m.len() > 0)
        .unwrap_or(false)
    {
        return Ok(cache_path.to_string_lossy().to_string());
    }

    let ffmpeg_bin = {
        let conn = state.db.lock().map_err(|e| e.to_string())?;
        resolve_binary(&conn, "ffmpegPath", "ffmpeg")
    };
    let ffprobe_bin = {
        let conn = state.db.lock().map_err(|e| e.to_string())?;
        resolve_binary(&conn, "ffprobePath", "ffprobe")
    };

    let tmp_path = thumbs_dir.join(format!("{key}.{}.tmp.jpg", now_unix()));
    let cache_path_clone = cache_path.clone();

    tokio::task::spawn_blocking(move || -> Result<String, String> {
        fs::create_dir_all(&thumbs_dir)
            .map_err(|e| format!("failed to create thumbs cache dir: {e}"))?;

        let duration = Command::new(&ffprobe_bin)
            .args(["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", &path])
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

        if let Err(_) = fs::rename(&tmp_path, &cache_path_clone) {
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
    // 1. Try ImageMagick (`magick`) first for proper EXIF auto-orient + fast thumbnailing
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

    // 2. Fallback to FFmpeg scale filter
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
pub async fn get_image_thumbnail(
    app: AppHandle,
    path: String,
) -> Result<String, String> {
    let path_for_meta = path.clone();
    let (size, mtime, ext_lower) = tokio::task::spawn_blocking(move || -> Result<(u64, u64, String), String> {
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
    })
    .await
    .map_err(|e| format!("image metadata task failed: {e}"))??;

    // Small images, SVGs, and animated GIFs are already cheap to display directly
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
