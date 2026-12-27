use std::fs;
use std::path::Path;

use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use serde_json::{json, Value};

use super::dto::AiChatInputMessage;

pub(super) fn normalize_base_url(raw: &str) -> String {
    let trimmed = raw.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        "http://localhost:11434/v1".to_string()
    } else {
        trimmed.to_string()
    }
}

pub(super) fn ollama_root_url(base_url: &str) -> String {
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
            let slice = if truncated {
                &bytes[..MAX_BYTES]
            } else {
                &bytes[..]
            };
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

pub(super) fn build_openai_messages(messages: &[AiChatInputMessage]) -> Result<Vec<Value>, String> {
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

pub(super) fn build_ollama_messages(messages: &[AiChatInputMessage]) -> Result<Vec<Value>, String> {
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
