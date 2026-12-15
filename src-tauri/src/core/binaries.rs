use std::path::{Path, PathBuf};
use std::process::Command;

use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

pub const WAIFU2X_MODEL_DIRS: &[&str] = &[
    "models-cunet",
    "models-upconv_7_anime_style_art_rgb",
    "models-upconv_7_photo",
];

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
    pub waifu2x_found: bool,
    pub waifu2x_path: String,
    pub waifu2x_models: Vec<String>,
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

fn can_launch_with_flag(bin: &str, flag: &str) -> bool {
    let mut cmd = Command::new(bin);
    cmd.arg(flag);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    // Some CLIs print help successfully but use a non-zero exit status for it.
    // A successful spawn is enough to establish that the executable is available.
    cmd.output().is_ok()
}

pub fn resolve_executable_dir(bin: &str) -> Option<PathBuf> {
    let direct = Path::new(bin);
    if direct.is_file() {
        return direct.parent().map(Path::to_path_buf);
    }

    #[cfg(target_os = "windows")]
    let mut cmd = {
        let mut c = Command::new("where.exe");
        c.arg(bin);
        c.creation_flags(CREATE_NO_WINDOW);
        c
    };
    #[cfg(not(target_os = "windows"))]
    let mut cmd = {
        let mut c = Command::new("which");
        c.arg(bin);
        c
    };

    if let Ok(out) = cmd.output() {
        if out.status.success() {
            let stdout = String::from_utf8_lossy(&out.stdout);
            for line in stdout.lines() {
                let p = Path::new(line.trim());
                if p.is_file() {
                    return p.parent().map(Path::to_path_buf);
                }
            }
        }
    }
    None
}

pub fn detect_waifu2x_models(bin: &str) -> Vec<String> {
    let Some(dir) = resolve_executable_dir(bin) else {
        return Vec::new();
    };
    WAIFU2X_MODEL_DIRS
        .iter()
        .filter(|name| dir.join(name).is_dir())
        .map(|name| (*name).to_string())
        .collect()
}

pub fn check_tools(conn: &Connection) -> MediaToolsStatusDto {
    let ffmpeg_bin = resolve_binary(conn, "ffmpegPath", "ffmpeg");
    let ffprobe_bin = resolve_binary(conn, "ffprobePath", "ffprobe");
    let yt_dlp_bin = resolve_binary(conn, "ytDlpPath", "yt-dlp");
    let waifu2x_bin = resolve_binary(conn, "waifu2xPath", "waifu2x-ncnn-vulkan");
    let (ffmpeg_found, ffmpeg_version) = probe_version_flag(&ffmpeg_bin, "-version");
    let (ffprobe_found, _) = probe_version_flag(&ffprobe_bin, "-version");
    let (yt_dlp_found, yt_dlp_version) = probe_version_flag(&yt_dlp_bin, "--version");
    let waifu2x_found = can_launch_with_flag(&waifu2x_bin, "-h");
    let waifu2x_models = if waifu2x_found {
        detect_waifu2x_models(&waifu2x_bin)
    } else {
        Vec::new()
    };

    MediaToolsStatusDto {
        ffmpeg_found,
        ffmpeg_path: ffmpeg_bin,
        ffmpeg_version,
        ffprobe_found,
        ffprobe_path: ffprobe_bin,
        yt_dlp_found,
        yt_dlp_path: yt_dlp_bin,
        yt_dlp_version,
        waifu2x_found,
        waifu2x_path: waifu2x_bin,
        waifu2x_models,
    }
}
