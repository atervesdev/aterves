use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::thread;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, State};

use crate::core::binaries::resolve_binary;
use crate::core::db::{now_unix, AppState};
use crate::modules::explorer::format_size;
use crate::core::media_core::JobProgressEvent;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExifTagDto {
    pub key: String,
    pub value: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageExifDto {
    pub width: u32,
    pub height: u32,
    pub codec: String,
    pub pix_fmt: String,
    pub color_space: String,
    pub file_size_label: String,
    pub tags: Vec<ExifTagDto>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CropRect {
    pub x: u32,
    pub y: u32,
    pub w: u32,
    pub h: u32,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageEditRequest {
    pub input_path: String,
    pub output_filename: String,
    pub format: String, // "webp" | "jpg" | "png" | "avif"
    pub quality: u8,
    pub lossless: bool,
    pub crop: Option<CropRect>,
    pub flip_h: bool,
    pub flip_v: bool,
    pub rotate_deg: u16, // 0 | 90 | 180 | 270
    pub resize_width: Option<u32>,
    pub resize_height: Option<u32>,
    pub keep_aspect: bool,
    pub strip_metadata: bool,
    pub grayscale: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SplitImageRequest {
    pub input_path: String,
    pub cols: u32,
    pub rows: u32,
    pub format: String, // "png" | "webp" | "jpg"
    pub quality: u8,
}

fn resolve_sibling_output(input_path: &str, output_filename: &str) -> Result<PathBuf, String> {
    let clean = output_filename.trim();
    if clean.is_empty() || clean.contains('/') || clean.contains('\\') {
        return Err("Invalid output filename".into());
    }
    let parent = Path::new(input_path)
        .parent()
        .ok_or_else(|| "Cannot resolve parent folder".to_string())?;
    let out = parent.join(clean);
    if out == Path::new(input_path) {
        return Err("Output filename must differ from input file".into());
    }
    Ok(out)
}

fn push_format_encoder_args(args: &mut Vec<String>, format: &str, quality: u8, lossless: bool) {
    let q = quality.clamp(1, 100);
    match format {
        "webp" => {
            args.extend(["-c:v".into(), "libwebp".into()]);
            if lossless {
                args.extend(["-lossless".into(), "1".into()]);
            } else {
                args.extend(["-quality".into(), q.to_string()]);
            }
        }
        "jpg" | "jpeg" => {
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
                "-crf".into(),
                crf.to_string(),
            ]);
        }
        _ => {
            let comp = if lossless { 100 } else { q };
            args.extend(["-compression_level".into(), comp.to_string()]);
        }
    }
}

#[tauri::command]
pub fn inspect_image_exif(
    state: State<'_, AppState>,
    path: String,
) -> Result<ImageExifDto, String> {
    let ffprobe_bin = {
        let conn = state.db.lock().map_err(|e| e.to_string())?;
        resolve_binary(&conn, "ffprobePath", "ffprobe")
    };

    let mut cmd = Command::new(&ffprobe_bin);
    cmd.args([
        "-v",
        "quiet",
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
        "-show_frames",
        "-read_intervals",
        "%+#1",
        &path,
    ]);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let out = cmd
        .output()
        .map_err(|e| format!("failed to run ffprobe: {e}"))?;
    if !out.status.success() {
        return Err("Could not inspect image metadata".into());
    }

    let json: serde_json::Value =
        serde_json::from_slice(&out.stdout).map_err(|e| format!("invalid ffprobe output: {e}"))?;

    let stream = json
        .get("streams")
        .and_then(|s| s.as_array())
        .and_then(|arr| arr.first());

    let width = stream
        .and_then(|s| s.get("width"))
        .and_then(|v| v.as_u64())
        .unwrap_or(0) as u32;
    let height = stream
        .and_then(|s| s.get("height"))
        .and_then(|v| v.as_u64())
        .unwrap_or(0) as u32;
    let codec = stream
        .and_then(|s| s.get("codec_name"))
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_uppercase();
    let pix_fmt = stream
        .and_then(|s| s.get("pix_fmt"))
        .and_then(|v| v.as_str())
        .unwrap_or("—")
        .to_string();
    let color_space = stream
        .and_then(|s| s.get("color_space").or_else(|| s.get("color_primaries")))
        .and_then(|v| v.as_str())
        .unwrap_or("sRGB / default")
        .to_string();

    let file_size_label = fs::metadata(&path)
        .ok()
        .map(|m| format_size(m.len(), false))
        .unwrap_or_else(|| "—".to_string());

    let mut tags: Vec<ExifTagDto> = Vec::new();
    let mut collect_tags = |obj: Option<&serde_json::Value>| {
        if let Some(map) = obj.and_then(|v| v.as_object()) {
            for (k, v) in map {
                let val_str = match v {
                    serde_json::Value::String(s) => s.clone(),
                    other => other.to_string(),
                };
                if !tags.iter().any(|t| t.key == *k) {
                    tags.push(ExifTagDto {
                        key: k.clone(),
                        value: val_str,
                    });
                }
            }
        }
    };

    collect_tags(json.get("format").and_then(|f| f.get("tags")));
    collect_tags(stream.and_then(|s| s.get("tags")));
    if let Some(frames) = json.get("frames").and_then(|f| f.as_array()) {
        if let Some(first_frame) = frames.first() {
            collect_tags(first_frame.get("tags"));
            if let Some(side_list) = first_frame.get("side_data_list").and_then(|s| s.as_array()) {
                for sd in side_list {
                    if let Some(sd_type) = sd.get("side_data_type").and_then(|v| v.as_str()) {
                        tags.push(ExifTagDto {
                            key: "side_data".into(),
                            value: sd_type.to_string(),
                        });
                    }
                }
            }
        }
    }

    tags.sort_by(|a, b| a.key.to_lowercase().cmp(&b.key.to_lowercase()));

    Ok(ImageExifDto {
        width,
        height,
        codec,
        pix_fmt,
        color_space,
        file_size_label,
        tags,
    })
}

#[tauri::command]
pub fn run_image_edit(
    app: AppHandle,
    state: State<'_, AppState>,
    request: ImageEditRequest,
) -> Result<String, String> {
    let ffmpeg_bin = {
        let conn = state.db.lock().map_err(|e| e.to_string())?;
        resolve_binary(&conn, "ffmpegPath", "ffmpeg")
    };

    let output_path = resolve_sibling_output(&request.input_path, &request.output_filename)?;
    let output_str = output_path.to_string_lossy().to_string();
    let job_id = format!("IMGEDIT-{}", now_unix());
    let target_file = request.output_filename.clone();

    let mut filters: Vec<String> = Vec::new();

    // 1. Crop / Trim
    if let Some(crop) = &request.crop {
        if crop.w > 0 && crop.h > 0 {
            filters.push(format!("crop={}:{}:{}:{}", crop.w, crop.h, crop.x, crop.y));
        }
    }

    // 2. Mirror & Rotate
    if request.flip_h {
        filters.push("hflip".into());
    }
    if request.flip_v {
        filters.push("vflip".into());
    }
    match request.rotate_deg % 360 {
        90 => filters.push("transpose=1".into()),
        180 => filters.push("transpose=1,transpose=1".into()),
        270 => filters.push("transpose=2".into()),
        _ => {}
    }

    // 3. Resize (Lanczos)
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

    let mut args: Vec<String> = vec![
        "-y".into(),
        "-hide_banner".into(),
        "-loglevel".into(),
        "error".into(),
        "-i".into(),
        request.input_path.clone(),
    ];

    if !filters.is_empty() {
        args.push("-vf".into());
        args.push(filters.join(","));
    }

    if request.strip_metadata {
        args.extend(["-map_metadata".into(), "-1".into()]);
    }

    push_format_encoder_args(&mut args, &request.format, request.quality, request.lossless);
    args.extend(["-frames:v".into(), "1".into(), output_str.clone()]);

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
                let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
                let _ = app.emit(
                    "aterves://job-progress",
                    JobProgressEvent {
                        id: job_id,
                        target_file,
                        output_path: output_str,
                        progress: 0,
                        status: "error".into(),
                        detail: Some(if err.is_empty() {
                            "Image export failed".into()
                        } else {
                            err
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
                        detail: Some(format!("failed to run ffmpeg: {e}")),
                    },
                );
            }
        }
    });

    Ok(job_id_ret)
}

#[tauri::command]
pub fn split_image(
    app: AppHandle,
    state: State<'_, AppState>,
    request: SplitImageRequest,
) -> Result<String, String> {
    let cols = request.cols.clamp(1, 10);
    let rows = request.rows.clamp(1, 10);
    if cols == 1 && rows == 1 {
        return Err("Split requires at least 2 tiles".into());
    }

    let ffmpeg_bin = {
        let conn = state.db.lock().map_err(|e| e.to_string())?;
        resolve_binary(&conn, "ffmpegPath", "ffmpeg")
    };

    let input = Path::new(&request.input_path);
    let parent = input
        .parent()
        .ok_or_else(|| "Cannot resolve parent directory".to_string())?
        .to_path_buf();
    let stem = input
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "image".to_string());

    let job_id = format!("SPLIT-{}", now_unix());
    let total = cols * rows;
    let target_label = format!("{stem} ({cols}×{rows})");
    let input_path = request.input_path.clone();
    let format = request.format.clone();
    let quality = request.quality;
    let job_id_ret = job_id.clone();

    thread::spawn(move || {
        let mut done_count = 0u32;

        for r in 0..rows {
            for c in 0..cols {
                let tile_name = format!("{stem}_r{}_c{}.{}", r + 1, c + 1, format);
                let out_path = parent.join(&tile_name);
                let out_str = out_path.to_string_lossy().to_string();

                let crop_expr = format!(
                    "crop=floor(iw/{cols}):floor(ih/{rows}):{c}*floor(iw/{cols}):{r}*floor(ih/{rows})"
                );

                let mut args: Vec<String> = vec![
                    "-y".into(),
                    "-hide_banner".into(),
                    "-loglevel".into(),
                    "error".into(),
                    "-i".into(),
                    input_path.clone(),
                    "-vf".into(),
                    crop_expr,
                ];
                push_format_encoder_args(&mut args, &format, quality, format == "png");
                args.extend(["-frames:v".into(), "1".into(), out_str.clone()]);

                let mut cmd = Command::new(&ffmpeg_bin);
                cmd.args(&args);
                #[cfg(target_os = "windows")]
                cmd.creation_flags(CREATE_NO_WINDOW);

                match cmd.output() {
                    Ok(out) if out.status.success() => {
                        done_count += 1;
                        let pct = ((done_count as f64 / total as f64) * 100.0) as u8;
                        let _ = app.emit(
                            "aterves://job-progress",
                            JobProgressEvent {
                                id: job_id.clone(),
                                target_file: target_label.clone(),
                                output_path: out_str,
                                progress: pct.min(99),
                                status: "running".into(),
                                detail: None,
                            },
                        );
                    }
                    Ok(out) => {
                        let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
                        let _ = app.emit(
                            "aterves://job-progress",
                            JobProgressEvent {
                                id: job_id,
                                target_file: target_label,
                                output_path: out_str,
                                progress: 0,
                                status: "error".into(),
                                detail: Some(if err.is_empty() {
                                    "Split tile failed".into()
                                } else {
                                    err
                                }),
                            },
                        );
                        return;
                    }
                    Err(e) => {
                        let _ = app.emit(
                            "aterves://job-progress",
                            JobProgressEvent {
                                id: job_id,
                                target_file: target_label,
                                output_path: out_str,
                                progress: 0,
                                status: "error".into(),
                                detail: Some(format!("Split error: {e}")),
                            },
                        );
                        return;
                    }
                }
            }
        }

        let _ = app.emit(
            "aterves://job-progress",
            JobProgressEvent {
                id: job_id,
                target_file: target_label,
                output_path: parent.to_string_lossy().to_string(),
                progress: 100,
                status: "done".into(),
                detail: Some(format!("{total} tiles")),
            },
        );
    });

    Ok(job_id_ret)
}
