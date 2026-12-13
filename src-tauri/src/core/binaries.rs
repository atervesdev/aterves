use std::path::Path;
use std::process::Command;

use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaToolsStatusDto {
    pub ffmpeg_found: bool,
    pub ffmpeg_path: String,
    pub ffmpeg_version: String,
    pub ffprobe_found: bool,
    pub ffprobe_path: String,
    pub yt_dlp_found: bool,
    pub yt_dlp_path: String,
    pub yt_dlp_version: String,
}

fn get_pref(conn: &Connection, key: &str) -> Option<String> {
    conn.query_row(
        "SELECT value FROM preferences WHERE key = ?1",
        params![key],
        |r| r.get::<_, String>(0),
    )
    .optional()
    .ok()
    .flatten()
    .map(|s| s.trim().to_string())
    .filter(|s| !s.is_empty())
}

pub fn resolve_binary(conn: &Connection, pref_key: &str, default_bin: &str) -> String {
    if let Some(custom) = get_pref(conn, pref_key) {
        if Path::new(&custom).is_file() {
            return custom;
        }
    }
    default_bin.to_string()
}

fn probe_version_flag(bin: &str, flag: &str) -> (bool, String) {
    let mut cmd = Command::new(bin);
    cmd.arg(flag);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    match cmd.output() {
        Ok(out) if out.status.success() => {
            let stdout = String::from_utf8_lossy(&out.stdout);
            let first = stdout.lines().next().unwrap_or("").trim().to_string();
            (true, first)
        }
        _ => (false, String::new()),
    }
}

pub fn check_tools(conn: &Connection) -> MediaToolsStatusDto {
    let ffmpeg_bin = resolve_binary(conn, "ffmpegPath", "ffmpeg");
    let ffprobe_bin = resolve_binary(conn, "ffprobePath", "ffprobe");
    let yt_dlp_bin = resolve_binary(conn, "ytDlpPath", "yt-dlp");
    let (ffmpeg_found, ffmpeg_version) = probe_version_flag(&ffmpeg_bin, "-version");
    let (ffprobe_found, _) = probe_version_flag(&ffprobe_bin, "-version");
    let (yt_dlp_found, yt_dlp_version) = probe_version_flag(&yt_dlp_bin, "--version");

    MediaToolsStatusDto {
        ffmpeg_found,
        ffmpeg_path: ffmpeg_bin,
        ffmpeg_version,
        ffprobe_found,
        ffprobe_path: ffprobe_bin,
        yt_dlp_found,
        yt_dlp_path: yt_dlp_bin,
        yt_dlp_version,
    }
}
