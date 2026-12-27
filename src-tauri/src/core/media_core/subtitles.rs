use std::process::Command;

use tauri::{AppHandle, Manager};

use crate::core::binaries::resolve_binary;
use crate::core::db::AppState;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
use super::CREATE_NO_WINDOW;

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
