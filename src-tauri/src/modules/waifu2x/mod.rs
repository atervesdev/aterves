use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::thread;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, State};

use crate::core::binaries::{resolve_binary, resolve_executable_dir, WAIFU2X_MODEL_DIRS};
use crate::core::db::{now_unix, AppState};
use crate::core::fs_ops::unique_path_in_dir;
use crate::modules::explorer::format_size;
use crate::modules::media::JobProgressEvent;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Waifu2xJobRequest {
    pub input_paths: Vec<String>,
    pub output_filename: Option<String>,
    pub scale: u8,
    pub noise: i8,
    pub model: String,
    pub tta: bool,
    pub tile_size: u32,
    pub gpu_id: Option<i32>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Waifu2xDoneEvent {
    pub job_id: String,
    pub input_path: String,
    pub output_path: String,
    pub scale: u8,
    pub model: String,
}

fn is_native_waifu2x_ext(ext: &str) -> bool {
    matches!(ext, "png" | "jpg" | "jpeg" | "webp")
}

fn resolve_output_path(
    input_path: &Path,
    custom_filename: Option<&str>,
    scale: u8,
) -> Result<PathBuf, String> {
    let parent = input_path
        .parent()
        .ok_or_else(|| "Cannot resolve parent folder".to_string())?;

    if let Some(raw_name) = custom_filename.map(str::trim).filter(|s| !s.is_empty()) {
        if raw_name.contains('/') || raw_name.contains('\\') {
            return Err("Output filename must not contain folder separators".into());
        }
        let normalized = if raw_name.to_lowercase().ends_with(".png") {
            raw_name.to_string()
        } else {
            format!("{raw_name}.png")
        };
        let out = parent.join(&normalized);
        if out == input_path {
            return Err("Output filename must differ from input file".into());
        }
        return Ok(out);
    }

    let stem = input_path
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "image".to_string());

    let default_name = if scale == 1 {
        format!("{stem}_denoise.png")
    } else {
        format!("{stem}_{scale}x.png")
    };
    let (_, unique) = unique_path_in_dir(parent, &default_name, "");
    Ok(unique)
}

fn decode_to_temp_png(ffmpeg_bin: &str, input_path: &Path, job_id: &str, idx: usize) -> Result<PathBuf, String> {
    let tmp_path = std::env::temp_dir().join(format!("aterves_w2x_{job_id}_{idx}.png"));
    let mut cmd = Command::new(ffmpeg_bin);
    cmd.args(["-y", "-hide_banner", "-loglevel", "error", "-i"])
        .arg(input_path)
        .args(["-frames:v", "1"])
        .arg(&tmp_path);

    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let out = cmd
        .output()
        .map_err(|e| format!("Failed to decode non-PNG image via ffmpeg ({ffmpeg_bin}): {e}"))?;
    if !out.status.success() || !tmp_path.is_file() {
        let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
        return Err(if err.is_empty() {
            "FFmpeg failed to prepare image for Waifu2x".into()
        } else {
            err
        });
    }
    Ok(tmp_path)
}

fn parse_percent_from_chunk(chunk: &str) -> Option<u8> {
    for token in chunk.split_whitespace() {
        if let Some(num_str) = token.strip_suffix('%') {
            if let Ok(pct) = num_str.parse::<f64>() {
                if pct.is_finite() {
                    return Some(pct.round().clamp(0.0, 100.0) as u8);
                }
            }
        }
    }
    None
}

#[tauri::command]
pub fn run_waifu2x_job(
    app: AppHandle,
    state: State<'_, AppState>,
    request: Waifu2xJobRequest,
) -> Result<String, String> {
    if request.input_paths.is_empty() {
        return Err("No input images provided".into());
    }
    if !matches!(request.scale, 1 | 2 | 4 | 8 | 16 | 32) {
        return Err("Scale must be one of 1, 2, 4, 8, 16, or 32".into());
    }
    if !matches!(request.noise, -1 | 0 | 1 | 2 | 3) {
        return Err("Denoise level must be between -1 and 3".into());
    }
    if !WAIFU2X_MODEL_DIRS.contains(&request.model.as_str()) {
        return Err(format!("Unsupported Waifu2x model: {}", request.model));
    }
    if request.scale == 1 && request.model != "models-cunet" {
        return Err("1x denoise-only mode is only supported by models-cunet".into());
    }

    let (waifu2x_bin, ffmpeg_bin) = {
        let conn = state.db.lock().map_err(|e| e.to_string())?;
        (
            resolve_binary(&conn, "waifu2xPath", "waifu2x-ncnn-vulkan"),
            resolve_binary(&conn, "ffmpegPath", "ffmpeg"),
        )
    };

    let waifu2x_dir = resolve_executable_dir(&waifu2x_bin).ok_or_else(|| {
        "waifu2x-ncnn-vulkan not found. Configure its path in Settings → Tools & Binaries.".to_string()
    })?;
    let model_dir = waifu2x_dir.join(&request.model);
    if !model_dir.is_dir() {
        return Err(format!(
            "Model directory '{}' was not found beside {}",
            request.model, waifu2x_bin
        ));
    }

    let custom_name = if request.input_paths.len() == 1 {
        request.output_filename.clone()
    } else {
        None
    };

    let mut targets: Vec<(PathBuf, PathBuf)> = Vec::with_capacity(request.input_paths.len());
    for raw_in in &request.input_paths {
        let in_path = PathBuf::from(raw_in);
        if !in_path.is_file() {
            return Err(format!("Input file not found: {raw_in}"));
        }
        let out_path = resolve_output_path(&in_path, custom_name.as_deref(), request.scale)?;
        targets.push((in_path, out_path));
    }

    let job_id = format!("W2X-{}", now_unix());
    let job_id_ret = job_id.clone();
    let total = targets.len();
    let label_target = if total == 1 {
        targets[0]
            .1
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_else(|| "image.png".into())
    } else {
        format!("{total} images ({}x)", request.scale)
    };

    thread::spawn(move || {
        let _ = app.emit(
            "aterves://job-progress",
            JobProgressEvent {
                id: job_id.clone(),
                target_file: label_target.clone(),
                output_path: targets
                    .last()
                    .map(|(_, o)| o.to_string_lossy().to_string())
                    .unwrap_or_default(),
                progress: 2,
                status: "running".into(),
                detail: Some(format!("{} · {}x", request.model, request.scale)),
            },
        );

        let mut last_output_str = String::new();
        let mut total_output_bytes: u64 = 0;

        for (idx, (in_path, out_path)) in targets.iter().enumerate() {
            let ext = in_path
                .extension()
                .map(|e| e.to_string_lossy().to_lowercase())
                .unwrap_or_default();

            let mut temp_input: Option<PathBuf> = None;
            let effective_input = if is_native_waifu2x_ext(&ext) {
                in_path.clone()
            } else {
                match decode_to_temp_png(&ffmpeg_bin, in_path, &job_id, idx) {
                    Ok(tmp) => {
                        temp_input = Some(tmp.clone());
                        tmp
                    }
                    Err(err) => {
                        let _ = app.emit(
                            "aterves://job-progress",
                            JobProgressEvent {
                                id: job_id.clone(),
                                target_file: label_target.clone(),
                                output_path: out_path.to_string_lossy().to_string(),
                                progress: 0,
                                status: "error".into(),
                                detail: Some(err),
                            },
                        );
                        return;
                    }
                }
            };

            let mut cmd = Command::new(&waifu2x_bin);
            cmd.current_dir(&waifu2x_dir)
                .arg("-v")
                .arg("-i")
                .arg(&effective_input)
                .arg("-o")
                .arg(out_path)
                .args(["-n", &request.noise.to_string()])
                .args(["-s", &request.scale.to_string()])
                .arg("-m")
                .arg(&model_dir)
                .args(["-f", "png"]);

            if request.tile_size >= 32 {
                cmd.args(["-t", &request.tile_size.to_string()]);
            }
            if let Some(gpu_id) = request.gpu_id {
                cmd.args(["-g", &gpu_id.to_string()]);
            }
            if request.tta {
                cmd.arg("-x");
            }

            cmd.stdout(Stdio::null()).stderr(Stdio::piped());
            #[cfg(target_os = "windows")]
            cmd.creation_flags(CREATE_NO_WINDOW);

            let spawn_res = cmd.spawn();
            let mut child = match spawn_res {
                Ok(c) => c,
                Err(e) => {
                    if let Some(tmp) = temp_input {
                        let _ = fs::remove_file(tmp);
                    }
                    let _ = app.emit(
                        "aterves://job-progress",
                        JobProgressEvent {
                            id: job_id.clone(),
                            target_file: label_target.clone(),
                            output_path: out_path.to_string_lossy().to_string(),
                            progress: 0,
                            status: "error".into(),
                            detail: Some(format!("Failed to launch waifu2x: {e}")),
                        },
                    );
                    return;
                }
            };

            let mut err_lines: Vec<String> = Vec::new();
            if let Some(mut stderr) = child.stderr.take() {
                let mut buf = [0u8; 512];
                let mut carry = String::new();
                while let Ok(n) = stderr.read(&mut buf) {
                    if n == 0 {
                        break;
                    }
                    carry.push_str(&String::from_utf8_lossy(&buf[..n]));
                    while let Some(pos) = carry.find(['\r', '\n']) {
                        let line = carry[..pos].trim().to_string();
                        carry = carry[pos + 1..].to_string();
                        if line.is_empty() {
                            continue;
                        }
                        if let Some(file_pct) = parse_percent_from_chunk(&line) {
                            let overall = (((idx as f64) + (file_pct as f64 / 100.0))
                                / (total as f64)
                                * 98.0)
                                .round()
                                .clamp(2.0, 99.0) as u8;
                            let _ = app.emit(
                                "aterves://job-progress",
                                JobProgressEvent {
                                    id: job_id.clone(),
                                    target_file: label_target.clone(),
                                    output_path: out_path.to_string_lossy().to_string(),
                                    progress: overall,
                                    status: "running".into(),
                                    detail: Some(if total > 1 {
                                        format!("{}/{total} · {file_pct}%", idx + 1)
                                    } else {
                                        format!("{file_pct}%")
                                    }),
                                },
                            );
                        } else {
                            err_lines.push(line);
                            if err_lines.len() > 8 {
                                err_lines.remove(0);
                            }
                        }
                    }
                }
                let rem = carry.trim();
                if !rem.is_empty() && parse_percent_from_chunk(rem).is_none() {
                    err_lines.push(rem.to_string());
                }
            }

            let status = child.wait();
            if let Some(tmp) = temp_input {
                let _ = fs::remove_file(tmp);
            }

            match status {
                Ok(s) if s.success() && out_path.is_file() => {
                    let out_str = out_path.to_string_lossy().to_string();
                    last_output_str = out_str.clone();
                    if let Ok(meta) = fs::metadata(out_path) {
                        total_output_bytes = total_output_bytes.saturating_add(meta.len());
                    }
                    let _ = app.emit(
                        "aterves://waifu2x-done",
                        Waifu2xDoneEvent {
                            job_id: job_id.clone(),
                            input_path: in_path.to_string_lossy().to_string(),
                            output_path: out_str,
                            scale: request.scale,
                            model: request.model.clone(),
                        },
                    );
                }
                Ok(_) => {
                    let detail = err_lines
                        .into_iter()
                        .rfind(|l| {
                            let low = l.to_lowercase();
                            low.contains("error")
                                || low.contains("failed")
                                || low.contains("invalid")
                                || low.contains("vk")
                        })
                        .unwrap_or_else(|| "Waifu2x enlargement failed".into());
                    let _ = app.emit(
                        "aterves://job-progress",
                        JobProgressEvent {
                            id: job_id.clone(),
                            target_file: label_target.clone(),
                            output_path: out_path.to_string_lossy().to_string(),
                            progress: 0,
                            status: "error".into(),
                            detail: Some(detail),
                        },
                    );
                    return;
                }
                Err(e) => {
                    let _ = app.emit(
                        "aterves://job-progress",
                        JobProgressEvent {
                            id: job_id.clone(),
                            target_file: label_target.clone(),
                            output_path: out_path.to_string_lossy().to_string(),
                            progress: 0,
                            status: "error".into(),
                            detail: Some(format!("Waifu2x process failed: {e}")),
                        },
                    );
                    return;
                }
            }
        }

        let _ = app.emit(
            "aterves://job-progress",
            JobProgressEvent {
                id: job_id,
                target_file: label_target,
                output_path: last_output_str,
                progress: 100,
                status: "done".into(),
                detail: Some(format_size(total_output_bytes, false)),
            },
        );
    });

    Ok(job_id_ret)
}
