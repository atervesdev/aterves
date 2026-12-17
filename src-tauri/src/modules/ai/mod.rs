use std::collections::BTreeMap;
use std::fs;
use std::path::Path;
use std::sync::Arc;
use std::time::Instant;

use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use futures_util::StreamExt;
use rusqlite::params;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::ipc::Channel;
use tauri::State;
use tokio::sync::Notify;

use crate::core::db::{new_id, now_unix, AppState};

// ============================================================================
// DTOs
// ============================================================================

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiChatDto {
    pub id: String,
    pub workspace_id: String,
    pub title: String,
    pub model: String,
    pub system_prompt: String,
    pub params_json: String,
    pub pinned: bool,
    pub message_count: i64,
    pub last_preview: String,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiToolCallDto {
    pub id: String,
    pub name: String,
    pub arguments: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiModelCapabilities {
    pub model: String,
    pub vision: bool,
    pub tools: bool,
    pub thinking: bool,
    pub detected: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiMessageDto {
    pub id: String,
    pub chat_id: String,
    pub role: String,
    pub content: String,
    pub reasoning: String,
    pub attachments_json: String,
    pub model: String,
    pub usage_json: String,
    pub tool_calls_json: String,
    pub tool_call_id: String,
    pub tool_name: String,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiModelInfo {
    pub id: String,
    pub owned_by: String,
    pub size_bytes: Option<u64>,
    pub parameter_size: Option<String>,
    pub quantization: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiModelsResult {
    pub ok: bool,
    pub latency_ms: u64,
    pub models: Vec<AiModelInfo>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiAttachmentInput {
    pub kind: String, // "file" | "image"
    pub name: String,
    pub path: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiChatInputMessage {
    pub role: String,
    pub content: String,
    #[serde(default)]
    pub attachments: Vec<AiAttachmentInput>,
    #[serde(default)]
    pub tool_calls: Vec<AiToolCallDto>,
    #[serde(default)]
    pub tool_call_id: Option<String>,
    #[serde(default)]
    pub tool_name: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct AiGenParams {
    pub temperature: Option<f64>,
    pub top_p: Option<f64>,
    pub top_k: Option<i64>,
    pub min_p: Option<f64>,
    pub max_tokens: Option<i64>,
    pub num_ctx: Option<i64>,
    pub repeat_penalty: Option<f64>,
    pub presence_penalty: Option<f64>,
    pub frequency_penalty: Option<f64>,
    pub seed: Option<i64>,
    pub think: Option<bool>,
    pub keep_alive: Option<String>,
    pub stop: Option<Vec<String>>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiStreamChatRequest {
    pub stream_id: String,
    pub base_url: String,
    pub api_key: String,
    pub provider_mode: String, // "ollama" | "openai" | "openai-extended"
    pub model: String,
    pub messages: Vec<AiChatInputMessage>,
    #[serde(default)]
    pub params: AiGenParams,
    #[serde(default)]
    pub tools: Vec<Value>,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct AiUsageInfo {
    pub prompt_tokens: Option<u64>,
    pub completion_tokens: Option<u64>,
    pub total_tokens: Option<u64>,
    pub tokens_per_sec: Option<f64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiStreamEventPayload {
    pub stream_id: String,
    pub kind: String, // "delta" | "done" | "error"
    pub content_delta: Option<String>,
    pub reasoning_delta: Option<String>,
    pub usage: Option<AiUsageInfo>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiStreamDonePayload {
    pub stream_id: String,
    pub content: String,
    pub reasoning: String,
    pub usage: AiUsageInfo,
    pub aborted: bool,
    pub tool_calls: Vec<AiToolCallDto>,
}

// ============================================================================
// URL & Attachment Helpers
// ============================================================================

fn normalize_base_url(raw: &str) -> String {
    let trimmed = raw.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        "http://localhost:11434/v1".to_string()
    } else {
        trimmed.to_string()
    }
}

fn ollama_root_url(base_url: &str) -> String {
    let norm = normalize_base_url(base_url);
    if let Some(stripped) = norm.strip_suffix("/v1") {
        stripped.trim_end_matches('/').to_string()
    } else if let Some(stripped) = norm.strip_suffix("/api") {
        stripped.trim_end_matches('/').to_string()
    } else {
        norm
    }
}

fn infer_image_mime(path: &Path) -> &'static str {
    match path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .as_deref()
    {
        Some("png") => "image/png",
        Some("jpg") | Some("jpeg") => "image/jpeg",
        Some("webp") => "image/webp",
        Some("gif") => "image/gif",
        Some("bmp") => "image/bmp",
        _ => "image/png",
    }
}

fn read_text_attachment(path: &str, name: &str) -> String {
    const MAX_BYTES: usize = 120_000;
    match fs::read(path) {
        Ok(bytes) => {
            let truncated = bytes.len() > MAX_BYTES;
            let slice = if truncated { &bytes[..MAX_BYTES] } else { &bytes[..] };
            let text = String::from_utf8_lossy(slice);
            if truncated {
                format!(
                    "<attached_file name=\"{name}\" truncated=\"true\">\n{text}\n...[truncated at 120KB]\n</attached_file>"
                )
            } else {
                format!("<attached_file name=\"{name}\">\n{text}\n</attached_file>")
            }
        }
        Err(e) => format!("<attached_file name=\"{name}\" error=\"{e}\" />"),
    }
}

fn read_image_base64(path: &str) -> Result<(String, &'static str), String> {
    let p = Path::new(path);
    let bytes = fs::read(p).map_err(|e| format!("failed to read image {path}: {e}"))?;
    let mime = infer_image_mime(p);
    Ok((BASE64.encode(bytes), mime))
}

fn build_openai_messages(messages: &[AiChatInputMessage]) -> Result<Vec<Value>, String> {
    let mut out = Vec::with_capacity(messages.len());
    for msg in messages {
        if msg.role == "tool" {
            let mut obj = serde_json::Map::new();
            obj.insert("role".into(), json!("tool"));
            obj.insert(
                "tool_call_id".into(),
                json!(msg.tool_call_id.clone().unwrap_or_default()),
            );
            if let Some(ref name) = msg.tool_name {
                if !name.is_empty() {
                    obj.insert("name".into(), json!(name));
                }
            }
            obj.insert("content".into(), json!(msg.content));
            out.push(Value::Object(obj));
            continue;
        }

        if msg.role == "assistant" && !msg.tool_calls.is_empty() {
            let tc_arr: Vec<Value> = msg
                .tool_calls
                .iter()
                .map(|tc| {
                    json!({
                        "id": tc.id,
                        "type": "function",
                        "function": {
                            "name": tc.name,
                            "arguments": tc.arguments,
                        }
                    })
                })
                .collect();
            let content_val = if msg.content.is_empty() {
                Value::Null
            } else {
                json!(msg.content)
            };
            out.push(json!({
                "role": "assistant",
                "content": content_val,
                "tool_calls": tc_arr,
            }));
            continue;
        }

        if msg.attachments.is_empty() {
            out.push(json!({
                "role": msg.role,
                "content": msg.content,
            }));
            continue;
        }

        let mut text_parts = Vec::new();
        let mut image_urls = Vec::new();

        for att in &msg.attachments {
            if att.kind == "image" {
                if let Ok((b64, mime)) = read_image_base64(&att.path) {
                    image_urls.push(format!("data:{mime};base64,{b64}"));
                }
            } else {
                text_parts.push(read_text_attachment(&att.path, &att.name));
            }
        }

        if !msg.content.trim().is_empty() {
            text_parts.push(msg.content.clone());
        }
        let combined_text = text_parts.join("\n\n");

        if image_urls.is_empty() {
            out.push(json!({
                "role": msg.role,
                "content": combined_text,
            }));
        } else {
            let mut content_arr = Vec::new();
            content_arr.push(json!({
                "type": "text",
                "text": combined_text,
            }));
            for url in image_urls {
                content_arr.push(json!({
                    "type": "image_url",
                    "image_url": { "url": url }
                }));
            }
            out.push(json!({
                "role": msg.role,
                "content": content_arr,
            }));
        }
    }
    Ok(out)
}

fn build_ollama_messages(messages: &[AiChatInputMessage]) -> Result<Vec<Value>, String> {
    let mut out = Vec::with_capacity(messages.len());
    for msg in messages {
        if msg.role == "tool" {
            let mut obj = serde_json::Map::new();
            obj.insert("role".into(), json!("tool"));
            if let Some(ref name) = msg.tool_name {
                if !name.is_empty() {
                    obj.insert("tool_name".into(), json!(name));
                }
            }
            obj.insert("content".into(), json!(msg.content));
            out.push(Value::Object(obj));
            continue;
        }

        if msg.role == "assistant" && !msg.tool_calls.is_empty() {
            let tc_arr: Vec<Value> = msg
                .tool_calls
                .iter()
                .map(|tc| {
                    let args_val = serde_json::from_str::<Value>(&tc.arguments)
                        .unwrap_or_else(|_| json!({}));
                    json!({
                        "function": {
                            "name": tc.name,
                            "arguments": args_val,
                        }
                    })
                })
                .collect();
            out.push(json!({
                "role": "assistant",
                "content": msg.content,
                "tool_calls": tc_arr,
            }));
            continue;
        }

        let mut text_parts = Vec::new();
        let mut images = Vec::new();

        for att in &msg.attachments {
            if att.kind == "image" {
                if let Ok((b64, _)) = read_image_base64(&att.path) {
                    images.push(b64);
                }
            } else {
                text_parts.push(read_text_attachment(&att.path, &att.name));
            }
        }

        if !msg.content.trim().is_empty() {
            text_parts.push(msg.content.clone());
        }
        let combined_text = text_parts.join("\n\n");

        if images.is_empty() {
            out.push(json!({
                "role": msg.role,
                "content": combined_text,
            }));
        } else {
            out.push(json!({
                "role": msg.role,
                "content": combined_text,
                "images": images,
            }));
        }
    }
    Ok(out)
}

// ============================================================================
// SQLite Chat & Message CRUD Commands
// ============================================================================

fn map_chat_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<AiChatDto> {
    let pinned_int: i64 = row.get(6)?;
    Ok(AiChatDto {
        id: row.get(0)?,
        workspace_id: row.get(1)?,
        title: row.get(2)?,
        model: row.get(3)?,
        system_prompt: row.get(4)?,
        params_json: row.get(5)?,
        pinned: pinned_int != 0,
        message_count: row.get(7)?,
        last_preview: row.get(8)?,
        created_at: row.get(9)?,
        updated_at: row.get(10)?,
    })
}

fn fetch_chat_by_id(conn: &rusqlite::Connection, id: &str) -> Result<AiChatDto, String> {
    conn.query_row(
        "SELECT
            c.id,
            c.workspace_id,
            c.title,
            c.model,
            c.system_prompt,
            c.params_json,
            c.pinned,
            (SELECT COUNT(*) FROM ai_messages m WHERE m.chat_id = c.id) AS message_count,
            COALESCE(
                (SELECT m.content FROM ai_messages m WHERE m.chat_id = c.id ORDER BY m.rowid DESC LIMIT 1),
                ''
            ) AS last_preview,
            c.created_at,
            c.updated_at
         FROM ai_chats c
         WHERE c.id = ?1",
        params![id],
        map_chat_row,
    )
    .map_err(|e| format!("failed to load AI chat: {e}"))
}

#[tauri::command]
pub fn list_ai_chats(
    state: State<'_, AppState>,
    workspace_id: String,
) -> Result<Vec<AiChatDto>, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare(
            "SELECT
                c.id,
                c.workspace_id,
                c.title,
                c.model,
                c.system_prompt,
                c.params_json,
                c.pinned,
                (SELECT COUNT(*) FROM ai_messages m WHERE m.chat_id = c.id) AS message_count,
                COALESCE(
                    (SELECT m.content FROM ai_messages m WHERE m.chat_id = c.id ORDER BY m.rowid DESC LIMIT 1),
                    ''
                ) AS last_preview,
                c.created_at,
                c.updated_at
             FROM ai_chats c
             WHERE c.workspace_id = ?1
             ORDER BY c.pinned DESC, c.updated_at DESC",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map(params![workspace_id], map_chat_row)
        .map_err(|e| e.to_string())?;

    let mut out = Vec::new();
    for r in rows {
        out.push(r.map_err(|e| e.to_string())?);
    }
    Ok(out)
}

#[tauri::command]
pub fn create_ai_chat(
    state: State<'_, AppState>,
    workspace_id: String,
    title: String,
    model: String,
    system_prompt: String,
    params_json: String,
) -> Result<AiChatDto, String> {
    let final_title = if title.trim().is_empty() {
        "New Chat".to_string()
    } else {
        title.trim().to_string()
    };
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let id = new_id();
    let now = now_unix();

    conn.execute(
        "INSERT INTO ai_chats (id, workspace_id, title, model, system_prompt, params_json, pinned, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, 0, ?7, ?8)",
        params![id, workspace_id, final_title, model, system_prompt, params_json, now, now],
    )
    .map_err(|e| format!("failed to create AI chat: {e}"))?;

    fetch_chat_by_id(&conn, &id)
}

#[tauri::command]
pub fn update_ai_chat(
    state: State<'_, AppState>,
    id: String,
    title: String,
    model: String,
    system_prompt: String,
    params_json: String,
    pinned: bool,
) -> Result<AiChatDto, String> {
    let final_title = if title.trim().is_empty() {
        "New Chat".to_string()
    } else {
        title.trim().to_string()
    };
    let now = now_unix();
    let pinned_int: i64 = if pinned { 1 } else { 0 };

    let conn = state.db.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "UPDATE ai_chats
         SET title = ?1, model = ?2, system_prompt = ?3, params_json = ?4, pinned = ?5, updated_at = ?6
         WHERE id = ?7",
        params![final_title, model, system_prompt, params_json, pinned_int, now, id],
    )
    .map_err(|e| format!("failed to update AI chat: {e}"))?;

    fetch_chat_by_id(&conn, &id)
}

#[tauri::command]
pub fn delete_ai_chat(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM ai_chats WHERE id = ?1", params![id])
        .map_err(|e| format!("failed to delete AI chat: {e}"))?;
    Ok(())
}

#[tauri::command]
pub fn list_ai_messages(
    state: State<'_, AppState>,
    chat_id: String,
) -> Result<Vec<AiMessageDto>, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare(
            "SELECT id, chat_id, role, content, reasoning, attachments_json, model, usage_json, tool_calls_json, tool_call_id, tool_name, created_at
             FROM ai_messages
             WHERE chat_id = ?1
             ORDER BY rowid ASC",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map(params![chat_id], |row| {
            Ok(AiMessageDto {
                id: row.get(0)?,
                chat_id: row.get(1)?,
                role: row.get(2)?,
                content: row.get(3)?,
                reasoning: row.get(4)?,
                attachments_json: row.get(5)?,
                model: row.get(6)?,
                usage_json: row.get(7)?,
                tool_calls_json: row.get(8)?,
                tool_call_id: row.get(9)?,
                tool_name: row.get(10)?,
                created_at: row.get(11)?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut out = Vec::new();
    for r in rows {
        out.push(r.map_err(|e| e.to_string())?);
    }
    Ok(out)
}

#[tauri::command]
pub fn save_ai_message(
    state: State<'_, AppState>,
    chat_id: String,
    role: String,
    content: String,
    reasoning: String,
    attachments_json: String,
    model: String,
    usage_json: String,
    tool_calls_json: Option<String>,
    tool_call_id: Option<String>,
    tool_name: Option<String>,
) -> Result<AiMessageDto, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let id = new_id();
    let now = now_unix();
    let tc_json = tool_calls_json.unwrap_or_else(|| "[]".to_string());
    let tc_id = tool_call_id.unwrap_or_default();
    let t_name = tool_name.unwrap_or_default();

    conn.execute(
        "INSERT INTO ai_messages (id, chat_id, role, content, reasoning, attachments_json, model, usage_json, tool_calls_json, tool_call_id, tool_name, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
        params![id, chat_id, role, content, reasoning, attachments_json, model, usage_json, tc_json, tc_id, t_name, now],
    )
    .map_err(|e| format!("failed to save AI message: {e}"))?;

    let _ = conn.execute(
        "UPDATE ai_chats SET updated_at = ?1 WHERE id = ?2",
        params![now, chat_id],
    );

    Ok(AiMessageDto {
        id,
        chat_id,
        role,
        content,
        reasoning,
        attachments_json,
        model,
        usage_json,
        tool_calls_json: tc_json,
        tool_call_id: tc_id,
        tool_name: t_name,
        created_at: now,
    })
}

#[tauri::command]
pub fn update_ai_message(
    state: State<'_, AppState>,
    id: String,
    content: String,
    reasoning: String,
) -> Result<AiMessageDto, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "UPDATE ai_messages SET content = ?1, reasoning = ?2 WHERE id = ?3",
        params![content, reasoning, id],
    )
    .map_err(|e| format!("failed to update AI message: {e}"))?;

    let msg = conn
        .query_row(
            "SELECT id, chat_id, role, content, reasoning, attachments_json, model, usage_json, tool_calls_json, tool_call_id, tool_name, created_at
             FROM ai_messages WHERE id = ?1",
            params![id],
            |row| {
                Ok(AiMessageDto {
                    id: row.get(0)?,
                    chat_id: row.get(1)?,
                    role: row.get(2)?,
                    content: row.get(3)?,
                    reasoning: row.get(4)?,
                    attachments_json: row.get(5)?,
                    model: row.get(6)?,
                    usage_json: row.get(7)?,
                    tool_calls_json: row.get(8)?,
                    tool_call_id: row.get(9)?,
                    tool_name: row.get(10)?,
                    created_at: row.get(11)?,
                })
            },
        )
        .map_err(|e| format!("failed to load updated AI message: {e}"))?;

    let now = now_unix();
    let _ = conn.execute(
        "UPDATE ai_chats SET updated_at = ?1 WHERE id = ?2",
        params![now, msg.chat_id],
    );

    Ok(msg)
}

#[tauri::command]
pub fn delete_ai_message(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM ai_messages WHERE id = ?1", params![id])
        .map_err(|e| format!("failed to delete AI message: {e}"))?;
    Ok(())
}

#[tauri::command]
pub fn truncate_ai_messages_from(
    state: State<'_, AppState>,
    chat_id: String,
    message_id: String,
    inclusive: bool,
) -> Result<(), String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    let target_rowid: i64 = conn
        .query_row(
            "SELECT rowid FROM ai_messages WHERE id = ?1 AND chat_id = ?2",
            params![message_id, chat_id],
            |row| row.get(0),
        )
        .map_err(|e| format!("message not found for truncation: {e}"))?;

    let sql = if inclusive {
        "DELETE FROM ai_messages WHERE chat_id = ?1 AND rowid >= ?2"
    } else {
        "DELETE FROM ai_messages WHERE chat_id = ?1 AND rowid > ?2"
    };
    conn.execute(sql, params![chat_id, target_rowid])
        .map_err(|e| format!("failed to truncate messages: {e}"))?;

    let now = now_unix();
    let _ = conn.execute(
        "UPDATE ai_chats SET updated_at = ?1 WHERE id = ?2",
        params![now, chat_id],
    );
    Ok(())
}

// ============================================================================
// OpenAI-Compatible & Ollama Provider HTTP Client
// ============================================================================

#[tauri::command]
pub async fn ai_list_models(
    base_url: String,
    api_key: String,
    provider_mode: String,
) -> Result<AiModelsResult, String> {
    let started = Instant::now();
    let norm = normalize_base_url(&base_url);
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(12))
        .build()
        .map_err(|e| format!("failed to build HTTP client: {e}"))?;

    // If provider_mode is ollama, try /api/tags first for rich model metadata,
    // and fall back to OpenAI-standard /v1/models.
    if provider_mode == "ollama" {
        let tags_url = format!("{}/api/tags", ollama_root_url(&norm));
        if let Ok(resp) = client.get(&tags_url).send().await {
            if resp.status().is_success() {
                if let Ok(val) = resp.json::<Value>().await {
                    if let Some(arr) = val.get("models").and_then(|v| v.as_array()) {
                        let mut models = Vec::new();
                        for m in arr {
                            let id = m
                                .get("name")
                                .or_else(|| m.get("model"))
                                .and_then(|v| v.as_str())
                                .unwrap_or("")
                                .to_string();
                            if id.is_empty() {
                                continue;
                            }
                            let size_bytes = m.get("size").and_then(|v| v.as_u64());
                            let details = m.get("details");
                            let parameter_size = details
                                .and_then(|d| d.get("parameter_size"))
                                .and_then(|v| v.as_str())
                                .map(|s| s.to_string());
                            let quantization = details
                                .and_then(|d| d.get("quantization_level"))
                                .and_then(|v| v.as_str())
                                .map(|s| s.to_string());
                            models.push(AiModelInfo {
                                id,
                                owned_by: "ollama".to_string(),
                                size_bytes,
                                parameter_size,
                                quantization,
                            });
                        }
                        return Ok(AiModelsResult {
                            ok: true,
                            latency_ms: started.elapsed().as_millis() as u64,
                            models,
                            error: None,
                        });
                    }
                }
            }
        }
    }

    // Standard OpenAI GET {base_url}/models
    let models_url = format!("{norm}/models");
    let mut req = client.get(&models_url);
    if !api_key.trim().is_empty() {
        req = req.bearer_auth(api_key.trim());
    }

    match req.send().await {
        Ok(resp) => {
            let status = resp.status();
            let text = resp.text().await.unwrap_or_default();
            if !status.is_success() {
                return Ok(AiModelsResult {
                    ok: false,
                    latency_ms: started.elapsed().as_millis() as u64,
                    models: Vec::new(),
                    error: Some(format!("HTTP {}: {}", status.as_u16(), extract_error_msg(&text))),
                });
            }

            let val: Value = match serde_json::from_str(&text) {
                Ok(v) => v,
                Err(e) => {
                    return Ok(AiModelsResult {
                        ok: false,
                        latency_ms: started.elapsed().as_millis() as u64,
                        models: Vec::new(),
                        error: Some(format!("Invalid JSON response: {e}")),
                    });
                }
            };

            let mut models = Vec::new();
            if let Some(arr) = val.get("data").and_then(|v| v.as_array()) {
                for m in arr {
                    if let Some(id) = m.get("id").and_then(|v| v.as_str()) {
                        let owned_by = m
                            .get("owned_by")
                            .and_then(|v| v.as_str())
                            .unwrap_or("openai")
                            .to_string();
                        models.push(AiModelInfo {
                            id: id.to_string(),
                            owned_by,
                            size_bytes: None,
                            parameter_size: None,
                            quantization: None,
                        });
                    }
                }
            }
            models.sort_by(|a, b| a.id.cmp(&b.id));

            Ok(AiModelsResult {
                ok: true,
                latency_ms: started.elapsed().as_millis() as u64,
                models,
                error: None,
            })
        }
        Err(e) => Ok(AiModelsResult {
            ok: false,
            latency_ms: started.elapsed().as_millis() as u64,
            models: Vec::new(),
            error: Some(format!("Connection failed: {e}")),
        }),
    }
}

fn extract_error_msg(raw: &str) -> String {
    if let Ok(val) = serde_json::from_str::<Value>(raw) {
        if let Some(msg) = val
            .get("error")
            .and_then(|e| e.get("message").or(Some(e)))
            .and_then(|m| m.as_str())
        {
            return msg.to_string();
        }
    }
    let trimmed = raw.trim();
    if trimmed.len() > 240 {
        format!("{}…", &trimmed[..240])
    } else if trimmed.is_empty() {
        "Empty error response".to_string()
    } else {
        trimmed.to_string()
    }
}

fn heuristic_model_capabilities(model: &str) -> AiModelCapabilities {
    let m = model.to_lowercase();
    let vision = [
        "gpt-4o",
        "gpt-4.1",
        "gpt-4-vision",
        "gpt-5",
        "o1",
        "o3",
        "o4",
        "claude-3",
        "claude-4",
        "gemini",
        "qwen2.5-vl",
        "qwen2-vl",
        "qwen3.5",
        "qwen3-vl",
        "llava",
        "pixtral",
        "vision",
        "-vl",
        "_vl",
        "gemma3",
        "gemma-3",
        "minicpm-v",
        "internvl",
        "molmo",
        "bakllava",
        "moondream",
        "llama3.2-vision",
        "llama-3.2-vision",
    ]
    .iter()
    .any(|kw| m.contains(kw));

    let thinking = ["qwen3", "deepseek-r1", "o1", "o3", "o4", "thinking", "reason"]
        .iter()
        .any(|kw| m.contains(kw));

    AiModelCapabilities {
        model: model.to_string(),
        vision,
        tools: true,
        thinking,
        detected: false,
    }
}

#[tauri::command]
pub async fn ai_inspect_model(
    base_url: String,
    api_key: String,
    provider_mode: String,
    model: String,
) -> Result<AiModelCapabilities, String> {
    let fallback = heuristic_model_capabilities(&model);
    if provider_mode != "ollama" || model.trim().is_empty() {
        return Ok(fallback);
    }

    let norm = normalize_base_url(&base_url);
    let show_url = format!("{}/api/show", ollama_root_url(&norm));
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(6))
        .build()
        .map_err(|e| format!("failed to build HTTP client: {e}"))?;

    let mut req = client.post(&show_url).json(&json!({ "name": model.trim() }));
    if !api_key.trim().is_empty() {
        req = req.bearer_auth(api_key.trim());
    }

    let Ok(resp) = req.send().await else {
        return Ok(fallback);
    };
    if !resp.status().is_success() {
        return Ok(fallback);
    }
    let Ok(val) = resp.json::<Value>().await else {
        return Ok(fallback);
    };

    if let Some(caps) = val.get("capabilities").and_then(|v| v.as_array()) {
        let cap_strs: Vec<String> = caps
            .iter()
            .filter_map(|v| v.as_str().map(|s| s.to_lowercase()))
            .collect();
        return Ok(AiModelCapabilities {
            model,
            vision: cap_strs.iter().any(|c| c == "vision"),
            tools: cap_strs.iter().any(|c| c == "tools"),
            thinking: cap_strs.iter().any(|c| c == "thinking"),
            detected: true,
        });
    }

    // Fallback for older Ollama versions without `capabilities` array
    let has_vision_key = val
        .get("model_info")
        .and_then(|v| v.as_object())
        .map(|map| {
            map.keys()
                .any(|k| k.contains("vision") || k.contains("projector") || k.contains("clip"))
        })
        .unwrap_or(false);

    Ok(AiModelCapabilities {
        model,
        vision: has_vision_key || fallback.vision,
        tools: fallback.tools,
        thinking: fallback.thinking,
        detected: has_vision_key,
    })
}

#[tauri::command]
pub fn ai_cancel_stream(state: State<'_, AppState>, stream_id: String) -> Result<(), String> {
    let mut map = state.ai_cancellations.lock().map_err(|e| e.to_string())?;
    let cancelled = map.entry(stream_id).or_insert_with(|| Arc::new(Notify::new()));
    // `notify_one` retains one permit when the stream has not started waiting yet.
    cancelled.notify_one();
    Ok(())
}

#[tauri::command]
pub async fn ai_stream_chat(
    state: State<'_, AppState>,
    request: AiStreamChatRequest,
    on_event: Channel<AiStreamEventPayload>,
) -> Result<AiStreamDonePayload, String> {
    let cancel_flag = {
        let mut map = state.ai_cancellations.lock().map_err(|e| e.to_string())?;
        Arc::clone(map.entry(request.stream_id.clone()).or_insert_with(|| Arc::new(Notify::new())))
    };

    let result = if request.provider_mode == "ollama" {
        run_ollama_native_stream(&on_event, &request, Arc::clone(&cancel_flag)).await
    } else {
        run_openai_compat_stream(&on_event, &request, Arc::clone(&cancel_flag)).await
    };

    {
        if let Ok(mut map) = state.ai_cancellations.lock() {
            map.remove(&request.stream_id);
        }
    }

    match result {
        Ok(done) => {
            let _ = on_event.send(AiStreamEventPayload {
                stream_id: done.stream_id.clone(),
                kind: "done".to_string(),
                content_delta: None,
                reasoning_delta: None,
                usage: Some(done.usage.clone()),
                error: None,
            });
            Ok(done)
        }
        Err(err) => {
            let _ = on_event.send(AiStreamEventPayload {
                stream_id: request.stream_id.clone(),
                kind: "error".to_string(),
                content_delta: None,
                reasoning_delta: None,
                usage: None,
                error: Some(err.clone()),
            });
            Err(err)
        }
    }
}

async fn run_ollama_native_stream(
    on_event: &Channel<AiStreamEventPayload>,
    request: &AiStreamChatRequest,
    cancel_notify: Arc<Notify>,
) -> Result<AiStreamDonePayload, String> {
    let url = format!("{}/api/chat", ollama_root_url(&request.base_url));
    let messages = build_ollama_messages(&request.messages)?;

    let mut options = serde_json::Map::new();
    if let Some(v) = request.params.temperature {
        options.insert("temperature".into(), json!(v));
    }
    if let Some(v) = request.params.top_p {
        options.insert("top_p".into(), json!(v));
    }
    if let Some(v) = request.params.top_k {
        if v > 0 {
            options.insert("top_k".into(), json!(v));
        }
    }
    if let Some(v) = request.params.min_p {
        if v >= 0.0 {
            options.insert("min_p".into(), json!(v));
        }
    }
    if let Some(v) = request.params.num_ctx {
        if v > 0 {
            options.insert("num_ctx".into(), json!(v));
        }
    }
    if let Some(v) = request.params.max_tokens {
        if v > 0 {
            options.insert("num_predict".into(), json!(v));
        }
    }
    if let Some(v) = request.params.repeat_penalty {
        if v > 0.0 {
            options.insert("repeat_penalty".into(), json!(v));
        }
    }
    if let Some(v) = request.params.presence_penalty {
        options.insert("presence_penalty".into(), json!(v));
    }
    if let Some(v) = request.params.frequency_penalty {
        options.insert("frequency_penalty".into(), json!(v));
    }
    if let Some(v) = request.params.seed {
        options.insert("seed".into(), json!(v));
    }
    if let Some(ref stops) = request.params.stop {
        if !stops.is_empty() {
            options.insert("stop".into(), json!(stops));
        }
    }

    let mut payload = serde_json::Map::new();
    payload.insert("model".into(), json!(request.model));
    payload.insert("messages".into(), Value::Array(messages));
    payload.insert("stream".into(), json!(true));
    if let Some(think) = request.params.think {
        payload.insert("think".into(), json!(think));
    }
    if let Some(ref ka) = request.params.keep_alive {
        if !ka.trim().is_empty() {
            payload.insert("keep_alive".into(), json!(ka.trim()));
        }
    }
    if !options.is_empty() {
        payload.insert("options".into(), Value::Object(options));
    }
    if !request.tools.is_empty() {
        payload.insert("tools".into(), Value::Array(request.tools.clone()));
    }

    let client = reqwest::Client::new();
    let mut req_builder = client.post(&url).json(&Value::Object(payload));
    if !request.api_key.trim().is_empty() {
        req_builder = req_builder.bearer_auth(request.api_key.trim());
    }

    let resp = tokio::select! {
        _ = cancel_notify.notified() => {
            return Ok(AiStreamDonePayload {
                stream_id: request.stream_id.clone(),
                content: String::new(),
                reasoning: String::new(),
                usage: AiUsageInfo::default(),
                aborted: true,
                tool_calls: Vec::new(),
            });
        }
        r = req_builder.send() => r.map_err(|e| format!("Ollama request failed: {e}"))?,
    };

    if !resp.status().is_success() {
        let status = resp.status();
        let text = resp.text().await.unwrap_or_default();
        return Err(format!(
            "Ollama HTTP {}: {}",
            status.as_u16(),
            extract_error_msg(&text)
        ));
    }

    let mut stream = resp.bytes_stream();
    let mut buf: Vec<u8> = Vec::new();
    let mut full_content = String::new();
    let mut full_reasoning = String::new();
    let mut usage = AiUsageInfo::default();
    let mut aborted = false;
    let mut tool_calls: Vec<AiToolCallDto> = Vec::new();

    loop {
        let next_chunk = tokio::select! {
            _ = cancel_notify.notified() => {
                aborted = true;
                break;
            }
            c = stream.next() => c,
        };

        let Some(chunk_res) = next_chunk else {
            break;
        };
        let chunk = chunk_res.map_err(|e| format!("Stream read error: {e}"))?;
        buf.extend_from_slice(&chunk);

        while let Some(pos) = buf.iter().position(|&b| b == b'\n') {
            let line_bytes: Vec<u8> = buf.drain(..=pos).collect();
            let line = String::from_utf8_lossy(&line_bytes).trim().to_string();
            if line.is_empty() {
                continue;
            }
            let Ok(val) = serde_json::from_str::<Value>(&line) else {
                continue;
            };
            if let Some(err) = val.get("error").and_then(|v| v.as_str()) {
                return Err(err.to_string());
            }

            let mut content_delta: Option<String> = None;
            let mut reasoning_delta: Option<String> = None;

            if let Some(msg) = val.get("message") {
                if let Some(c) = msg.get("content").and_then(|v| v.as_str()) {
                    if !c.is_empty() {
                        full_content.push_str(c);
                        content_delta = Some(c.to_string());
                    }
                }
                if let Some(r) = msg
                    .get("thinking")
                    .or_else(|| msg.get("reasoning"))
                    .and_then(|v| v.as_str())
                {
                    if !r.is_empty() {
                        full_reasoning.push_str(r);
                        reasoning_delta = Some(r.to_string());
                    }
                }
                if let Some(tcs) = msg.get("tool_calls").and_then(|v| v.as_array()) {
                    for tc in tcs {
                        if let Some(func) = tc.get("function") {
                            let name = func
                                .get("name")
                                .and_then(|v| v.as_str())
                                .unwrap_or("")
                                .to_string();
                            if name.is_empty() {
                                continue;
                            }
                            let args_str = match func.get("arguments") {
                                Some(Value::String(s)) => s.clone(),
                                Some(other) => serde_json::to_string(other).unwrap_or_else(|_| "{}".to_string()),
                                None => "{}".to_string(),
                            };
                            let id = tc
                                .get("id")
                                .and_then(|v| v.as_str())
                                .map(|s| s.to_string())
                                .unwrap_or_else(|| format!("call_ollama_{}", tool_calls.len() + 1));
                            tool_calls.push(AiToolCallDto {
                                id,
                                name,
                                arguments: args_str,
                            });
                        }
                    }
                }
            }

            if content_delta.is_some() || reasoning_delta.is_some() {
                let _ = on_event.send(AiStreamEventPayload {
                    stream_id: request.stream_id.clone(),
                    kind: "delta".to_string(),
                    content_delta,
                    reasoning_delta,
                    usage: None,
                    error: None,
                });
            }

            if val.get("done").and_then(|v| v.as_bool()) == Some(true) {
                let prompt_t = val.get("prompt_eval_count").and_then(|v| v.as_u64());
                let eval_t = val.get("eval_count").and_then(|v| v.as_u64());
                let eval_ns = val.get("eval_duration").and_then(|v| v.as_u64());
                usage.prompt_tokens = prompt_t;
                usage.completion_tokens = eval_t;
                usage.total_tokens = match (prompt_t, eval_t) {
                    (Some(p), Some(c)) => Some(p + c),
                    _ => None,
                };
                if let (Some(c), Some(ns)) = (eval_t, eval_ns) {
                    if ns > 0 {
                        usage.tokens_per_sec = Some((c as f64) / (ns as f64 / 1_000_000_000.0));
                    }
                }
            }
        }
    }

    Ok(AiStreamDonePayload {
        stream_id: request.stream_id.clone(),
        content: full_content,
        reasoning: full_reasoning,
        usage,
        aborted,
        tool_calls,
    })
}

async fn run_openai_compat_stream(
    on_event: &Channel<AiStreamEventPayload>,
    request: &AiStreamChatRequest,
    cancel_notify: Arc<Notify>,
) -> Result<AiStreamDonePayload, String> {
    let norm = normalize_base_url(&request.base_url);
    let url = format!("{norm}/chat/completions");
    let messages = build_openai_messages(&request.messages)?;
    let extended = request.provider_mode == "openai-extended";

    let mut payload = serde_json::Map::new();
    payload.insert("model".into(), json!(request.model));
    payload.insert("messages".into(), Value::Array(messages));
    payload.insert("stream".into(), json!(true));
    payload.insert("stream_options".into(), json!({ "include_usage": true }));

    if let Some(v) = request.params.temperature {
        payload.insert("temperature".into(), json!(v));
    }
    if let Some(v) = request.params.top_p {
        payload.insert("top_p".into(), json!(v));
    }
    if let Some(v) = request.params.max_tokens {
        if v > 0 {
            payload.insert("max_tokens".into(), json!(v));
        }
    }
    if let Some(v) = request.params.presence_penalty {
        if v != 0.0 {
            payload.insert("presence_penalty".into(), json!(v));
        }
    }
    if let Some(v) = request.params.frequency_penalty {
        if v != 0.0 {
            payload.insert("frequency_penalty".into(), json!(v));
        }
    }
    if let Some(v) = request.params.seed {
        payload.insert("seed".into(), json!(v));
    }
    if let Some(ref stops) = request.params.stop {
        if !stops.is_empty() {
            payload.insert("stop".into(), json!(stops));
        }
    }

    if extended {
        if let Some(v) = request.params.top_k {
            if v > 0 {
                payload.insert("top_k".into(), json!(v));
            }
        }
        if let Some(v) = request.params.min_p {
            if v > 0.0 {
                payload.insert("min_p".into(), json!(v));
            }
        }
        if let Some(v) = request.params.repeat_penalty {
            if v > 0.0 {
                payload.insert("repeat_penalty".into(), json!(v));
            }
        }
        if let Some(false) = request.params.think {
            payload.insert("reasoning_effort".into(), json!("none"));
        }
    }

    if !request.tools.is_empty() {
        payload.insert("tools".into(), Value::Array(request.tools.clone()));
        payload.insert("tool_choice".into(), json!("auto"));
    }

    let client = reqwest::Client::new();
    let mut req_builder = client.post(&url).json(&Value::Object(payload));
    if !request.api_key.trim().is_empty() {
        req_builder = req_builder.bearer_auth(request.api_key.trim());
    }

    let resp = tokio::select! {
        _ = cancel_notify.notified() => {
            return Ok(AiStreamDonePayload {
                stream_id: request.stream_id.clone(),
                content: String::new(),
                reasoning: String::new(),
                usage: AiUsageInfo::default(),
                aborted: true,
                tool_calls: Vec::new(),
            });
        }
        r = req_builder.send() => r.map_err(|e| format!("API request failed: {e}"))?,
    };

    if !resp.status().is_success() {
        let status = resp.status();
        let text = resp.text().await.unwrap_or_default();
        return Err(format!(
            "HTTP {}: {}",
            status.as_u16(),
            extract_error_msg(&text)
        ));
    }

    let started = Instant::now();
    let mut stream = resp.bytes_stream();
    let mut buf: Vec<u8> = Vec::new();
    let mut full_content = String::new();
    let mut full_reasoning = String::new();
    let mut usage = AiUsageInfo::default();
    let mut aborted = false;
    let mut tc_acc: BTreeMap<usize, (String, String, String)> = BTreeMap::new();

    loop {
        let next_chunk = tokio::select! {
            _ = cancel_notify.notified() => {
                aborted = true;
                break;
            }
            c = stream.next() => c,
        };

        let Some(chunk_res) = next_chunk else {
            break;
        };
        let chunk = chunk_res.map_err(|e| format!("Stream read error: {e}"))?;
        buf.extend_from_slice(&chunk);

        while let Some(pos) = buf.iter().position(|&b| b == b'\n') {
            let line_bytes: Vec<u8> = buf.drain(..=pos).collect();
            let line = String::from_utf8_lossy(&line_bytes).trim().to_string();
            if line.is_empty() || line.starts_with(':') {
                continue;
            }
            let Some(data) = line.strip_prefix("data:").map(|s| s.trim()) else {
                continue;
            };
            if data == "[DONE]" {
                break;
            }

            let Ok(val) = serde_json::from_str::<Value>(data) else {
                continue;
            };
            if let Some(err_msg) = val
                .get("error")
                .and_then(|e| e.get("message").or(Some(e)))
                .and_then(|m| m.as_str())
            {
                return Err(err_msg.to_string());
            }

            let mut content_delta: Option<String> = None;
            let mut reasoning_delta: Option<String> = None;

            if let Some(delta) = val
                .get("choices")
                .and_then(|c| c.get(0))
                .and_then(|c| c.get("delta"))
            {
                if let Some(c) = delta.get("content").and_then(|v| v.as_str()) {
                    if !c.is_empty() {
                        full_content.push_str(c);
                        content_delta = Some(c.to_string());
                    }
                }
                if let Some(r) = delta
                    .get("reasoning")
                    .or_else(|| delta.get("reasoning_content"))
                    .and_then(|v| v.as_str())
                {
                    if !r.is_empty() {
                        full_reasoning.push_str(r);
                        reasoning_delta = Some(r.to_string());
                    }
                }
                if let Some(tcs) = delta.get("tool_calls").and_then(|v| v.as_array()) {
                    for tc in tcs {
                        let idx = tc.get("index").and_then(|v| v.as_u64()).unwrap_or(0) as usize;
                        let entry = tc_acc
                            .entry(idx)
                            .or_insert_with(|| (String::new(), String::new(), String::new()));
                        if let Some(id) = tc.get("id").and_then(|v| v.as_str()) {
                            if !id.is_empty() {
                                entry.0 = id.to_string();
                            }
                        }
                        if let Some(func) = tc.get("function") {
                            if let Some(name) = func.get("name").and_then(|v| v.as_str()) {
                                entry.1.push_str(name);
                            }
                            if let Some(args) = func.get("arguments").and_then(|v| v.as_str()) {
                                entry.2.push_str(args);
                            }
                        }
                    }
                }
            }

            if content_delta.is_some() || reasoning_delta.is_some() {
                let _ = on_event.send(AiStreamEventPayload {
                    stream_id: request.stream_id.clone(),
                    kind: "delta".to_string(),
                    content_delta,
                    reasoning_delta,
                    usage: None,
                    error: None,
                });
            }

            if let Some(u) = val.get("usage").and_then(|v| v.as_object()) {
                usage.prompt_tokens = u.get("prompt_tokens").and_then(|v| v.as_u64());
                usage.completion_tokens = u.get("completion_tokens").and_then(|v| v.as_u64());
                usage.total_tokens = u.get("total_tokens").and_then(|v| v.as_u64());
            }

            if let Some(tps) = val
                .get("timings")
                .and_then(|t| t.get("predicted_per_second"))
                .and_then(|v| v.as_f64())
            {
                usage.tokens_per_sec = Some(tps);
            }
        }
    }

    if usage.tokens_per_sec.is_none() {
        if let Some(ct) = usage.completion_tokens {
            let secs = started.elapsed().as_secs_f64();
            if secs > 0.05 && ct > 0 {
                usage.tokens_per_sec = Some(ct as f64 / secs);
            }
        }
    }

    let tool_calls: Vec<AiToolCallDto> = tc_acc
        .into_iter()
        .filter(|(_, (_, name, _))| !name.is_empty())
        .map(|(idx, (id, name, arguments))| AiToolCallDto {
            id: if id.is_empty() {
                format!("call_oai_{}", idx + 1)
            } else {
                id
            },
            name,
            arguments: if arguments.trim().is_empty() {
                "{}".to_string()
            } else {
                arguments
            },
        })
        .collect();

    Ok(AiStreamDonePayload {
        stream_id: request.stream_id.clone(),
        content: full_content,
        reasoning: full_reasoning,
        usage,
        aborted,
        tool_calls,
    })
}
