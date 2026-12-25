use std::io::{BufRead, BufReader};
use std::process::{Command, Stdio};
use std::thread;

use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use tauri::{AppHandle, Emitter, State};

use crate::core::binaries::resolve_binary;
use crate::core::db::{new_id, now_unix, AppState};
use crate::modules::explorer::{get_workspace_root, safe_join_rel};
use crate::modules::media::JobProgressEvent;

const YOUTUBE_MODULE_ID: &str = "youtube";

fn init_youtube_schema(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS embedded_youtube (
            id TEXT PRIMARY KEY,
            workspace_id TEXT NOT NULL DEFAULT '',
            video_id TEXT NOT NULL,
            url TEXT NOT NULL,
            title TEXT NOT NULL DEFAULT '',
            note TEXT NOT NULL DEFAULT '',
            created_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_youtube_workspace ON embedded_youtube(workspace_id);",
    )
    .map_err(|e| format!("failed to initialize youtube plugin.db schema: {e}"))
}

pub(crate) fn with_youtube_db<T>(
    state: &AppState,
    f: impl FnOnce(&Connection) -> Result<T, String>,
) -> Result<T, String> {
    state
        .module_dbs
        .with_db(state, YOUTUBE_MODULE_ID, init_youtube_schema, f)
}

pub(crate) fn with_youtube_db_if_exists<T>(
    state: &AppState,
    f: impl FnOnce(&Connection) -> Result<T, String>,
) -> Result<Option<T>, String> {
    state
        .module_dbs
        .with_db_if_exists(state, YOUTUBE_MODULE_ID, init_youtube_schema, f)
}

pub(crate) fn restore_youtube_from_ashtray(
    state: &AppState,
    id: &str,
    workspace_id: &str,
    video_id: &str,
    url: &str,
    title: &str,
    note: &str,
    created_at: i64,
) -> Result<(), String> {
    with_youtube_db(state, |conn| {
        conn.execute(
            "INSERT OR REPLACE INTO embedded_youtube(id,workspace_id,video_id,url,title,note,created_at)
             VALUES(?1,?2,?3,?4,?5,?6,?7)",
            params![id, workspace_id, video_id, url, title, note, created_at],
        )
        .map_err(|e| format!("failed to restore YouTube bookmark: {e}"))?;
        Ok(())
    })
}

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EmbeddedYoutubeDto {
    pub id: String,
    pub workspace_id: String,
    pub video_id: String,
    pub url: String,
    pub title: String,
    pub note: String,
    pub created_at: i64,
}

#[tauri::command]
pub fn list_embedded_youtube(
    state: State<'_, AppState>,
    _workspace_id: Option<String>,
) -> Result<Vec<EmbeddedYoutubeDto>, String> {
    Ok(with_youtube_db_if_exists(&state, |conn| {
        let mut stmt = conn
            .prepare(
                "SELECT id, workspace_id, video_id, url, title, note, created_at
                 FROM embedded_youtube
                 ORDER BY created_at DESC",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map([], |row| {
                Ok(EmbeddedYoutubeDto {
                    id: row.get(0)?,
                    workspace_id: row.get(1)?,
                    video_id: row.get(2)?,
                    url: row.get(3)?,
                    title: row.get(4)?,
                    note: row.get(5)?,
                    created_at: row.get(6)?,
                })
            })
            .map_err(|e| e.to_string())?;

        let mut out = Vec::new();
        for r in rows {
            out.push(r.map_err(|e| e.to_string())?);
        }
        Ok(out)
    })?
    .unwrap_or_default())
}

fn fetch_youtube_oembed_title(video_id: &str) -> Option<String> {
    let oembed_url = format!(
        "https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v={video_id}&format=json"
    );
    let mut cmd = Command::new("curl");
    cmd.args(["-fsSL", "--max-time", "6", &oembed_url]);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let out = cmd.output().ok()?;
    if !out.status.success() {
        return None;
    }
    let val: serde_json::Value = serde_json::from_slice(&out.stdout).ok()?;
    val.get("title")
        .and_then(|t| t.as_str())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

#[tauri::command]
pub fn add_embedded_youtube(
    state: State<'_, AppState>,
    workspace_id: String,
    video_id: String,
    url: String,
    title: String,
    note: String,
) -> Result<EmbeddedYoutubeDto, String> {
    let clean_vid = video_id.trim();
    if clean_vid.is_empty() {
        return Err("Invalid YouTube video ID".into());
    }
    let clean_url = url.trim();
    if !clean_url.starts_with("http://") && !clean_url.starts_with("https://") {
        return Err("Invalid URL".into());
    }

    let final_title = if title.trim().is_empty() {
        fetch_youtube_oembed_title(clean_vid)
            .unwrap_or_else(|| format!("YouTube ({clean_vid})"))
    } else {
        title.trim().to_string()
    };

    with_youtube_db(&state, |conn| {
        let id = new_id();
        let created_at = now_unix();

        conn.execute(
            "INSERT INTO embedded_youtube (id, workspace_id, video_id, url, title, note, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                id,
                workspace_id,
                clean_vid,
                clean_url,
                final_title,
                note,
                created_at
            ],
        )
        .map_err(|e| format!("failed to save embedded youtube: {e}"))?;

        Ok(EmbeddedYoutubeDto {
            id,
            workspace_id,
            video_id: clean_vid.to_string(),
            url: clean_url.to_string(),
            title: final_title,
            note,
            created_at,
        })
    })
}

#[tauri::command]
pub fn update_embedded_youtube(
    state: State<'_, AppState>,
    id: String,
    title: String,
    note: String,
) -> Result<(), String> {
    with_youtube_db(&state, |conn| {
        conn.execute(
            "UPDATE embedded_youtube SET title = ?1, note = ?2 WHERE id = ?3",
            params![title.trim(), note, id],
        )
        .map_err(|e| format!("failed to update embedded youtube: {e}"))?;
        Ok(())
    })
}

#[tauri::command]
pub fn remove_embedded_youtube(
    state: State<'_, AppState>,
    id: String,
) -> Result<(), String> {
    let item: Option<(String, String, String, String, String, i64)> =
        with_youtube_db_if_exists(&state, |conn| {
            conn.query_row(
                "SELECT workspace_id,video_id,url,title,note,created_at FROM embedded_youtube WHERE id=?1",
                params![id],
                |r| {
                    Ok((
                        r.get(0)?,
                        r.get(1)?,
                        r.get(2)?,
                        r.get(3)?,
                        r.get(4)?,
                        r.get(5)?,
                    ))
                },
            )
            .optional()
            .map_err(|e| e.to_string())
        })?
        .flatten();
    let Some((workspace_id, video_id, url, title, note, created_at)) = item else {
        return Ok(());
    };
    let payload = serde_json::json!({"id":id,"workspaceId":workspace_id,"videoId":video_id,"url":url,"title":title,"note":note,"createdAt":created_at});
    let ash_id = new_id();
    {
        let main_conn = state.db.lock().map_err(|e| e.to_string())?;
        main_conn
            .execute(
                "INSERT INTO ashtray (id,file_id,workspace_id,original_rel_path,name,ext,category,size_bytes,size_label,trash_path,tags_json,note,media_json,deleted_at,source_kind,moodboard_id,moodboard_name,moodboard_item_json,library_bucket) VALUES (?1,?2,?3,'',?4,'url','text',0,'—','','[]','',NULL,?5,'youtube','','',?6,'')",
                params![ash_id, id, workspace_id, title, now_unix(), payload.to_string()],
            )
            .map_err(|e| format!("failed to move YouTube bookmark to Ashtray: {e}"))?;
    }
    with_youtube_db(&state, |conn| {
        conn.execute("DELETE FROM embedded_youtube WHERE id = ?1", params![id])
            .map_err(|e| format!("failed to delete embedded youtube: {e}"))?;
        Ok(())
    })
}

fn parse_ytdlp_percent(line: &str) -> Option<u8> {
    // Matches lines like "[download]  42.3% of 15.20MiB at ..."
    let idx = line.find('%')?;
    let before = &line[..idx];
    let num_str = before
        .split_whitespace()
        .last()?
        .trim();
    let val: f32 = num_str.parse().ok()?;
    Some(val.clamp(0.0, 99.0) as u8)
}

#[tauri::command]
pub fn download_youtube_video(
    app: AppHandle,
    state: State<'_, AppState>,
    workspace_id: String,
    rel_dir: String,
    url: String,
    format: String, // "mp4" | "mp3"
) -> Result<String, String> {
    let clean_url = url.trim().to_string();
    if !clean_url.starts_with("http://") && !clean_url.starts_with("https://") {
        return Err("Invalid YouTube URL".into());
    }

    let (ytdlp_bin, output_dir) = {
        let conn = state.db.lock().map_err(|e| e.to_string())?;
        let bin = resolve_binary(&conn, "ytDlpPath", "yt-dlp");
        let root = get_workspace_root(&conn, &workspace_id)?;
        let dir = safe_join_rel(&root, &rel_dir)?;
        (bin, dir)
    };

    let job_id = format!("ytdlp-{}", now_unix());
    let target_label = if format == "mp3" {
        "yt-dlp (mp3)".to_string()
    } else {
        "yt-dlp (mp4)".to_string()
    };
    let out_dir_str = output_dir.to_string_lossy().to_string();
    let job_id_ret = job_id.clone();

    thread::spawn(move || {
        let _ = app.emit(
            "aterves://job-progress",
            JobProgressEvent {
                id: job_id.clone(),
                target_file: target_label.clone(),
                output_path: out_dir_str.clone(),
                progress: 2,
                status: "running".into(),
                detail: Some("starting yt-dlp...".into()),
            },
        );

        let output_template = output_dir
            .join("%(title).120B.%(ext)s")
            .to_string_lossy()
            .to_string();

        let mut cmd = Command::new(&ytdlp_bin);
        cmd.arg("--newline");
        cmd.args(["-o", &output_template]);

        if format == "mp3" {
            cmd.args(["-x", "--audio-format", "mp3", "--audio-quality", "0"]);
        } else {
            cmd.args([
                "-f",
                "bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/bv*+ba/b",
                "--merge-output-format",
                "mp4",
            ]);
        }

        cmd.arg(&clean_url);
        cmd.stdout(Stdio::piped()).stderr(Stdio::piped());
        #[cfg(target_os = "windows")]
        cmd.creation_flags(CREATE_NO_WINDOW);

        let mut child = match cmd.spawn() {
            Ok(c) => c,
            Err(e) => {
                let _ = app.emit(
                    "aterves://job-progress",
                    JobProgressEvent {
                        id: job_id,
                        target_file: target_label,
                        output_path: out_dir_str,
                        progress: 0,
                        status: "error".into(),
                        detail: Some(format!(
                            "yt-dlp not found ({ytdlp_bin}): {e}. Install yt-dlp and add it to PATH."
                        )),
                    },
                );
                return;
            }
        };

        if let Some(stdout) = child.stdout.take() {
            let reader = BufReader::new(stdout);
            for line in reader.lines().map_while(Result::ok) {
                if let Some(pct) = parse_ytdlp_percent(&line) {
                    let _ = app.emit(
                        "aterves://job-progress",
                        JobProgressEvent {
                            id: job_id.clone(),
                            target_file: target_label.clone(),
                            output_path: out_dir_str.clone(),
                            progress: pct,
                            status: "running".into(),
                            detail: Some(format!("{pct}%")),
                        },
                    );
                }
            }
        }

        let status = child.wait_with_output();
        match status {
            Ok(out) if out.status.success() => {
                let _ = app.emit(
                    "aterves://job-progress",
                    JobProgressEvent {
                        id: job_id,
                        target_file: target_label,
                        output_path: out_dir_str,
                        progress: 100,
                        status: "done".into(),
                        detail: Some("downloaded".into()),
                    },
                );
            }
            Ok(out) => {
                let stderr = String::from_utf8_lossy(&out.stderr);
                let last_err = stderr
                    .lines()
                    .rev()
                    .find(|l| !l.trim().is_empty())
                    .unwrap_or("yt-dlp failed")
                    .to_string();
                let _ = app.emit(
                    "aterves://job-progress",
                    JobProgressEvent {
                        id: job_id,
                        target_file: target_label,
                        output_path: out_dir_str,
                        progress: 0,
                        status: "error".into(),
                        detail: Some(last_err),
                    },
                );
            }
            Err(e) => {
                let _ = app.emit(
                    "aterves://job-progress",
                    JobProgressEvent {
                        id: job_id,
                        target_file: target_label,
                        output_path: out_dir_str,
                        progress: 0,
                        status: "error".into(),
                        detail: Some(format!("yt-dlp error: {e}")),
                    },
                );
            }
        }
    });

    Ok(job_id_ret)
}
