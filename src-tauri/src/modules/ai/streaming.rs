use std::collections::BTreeMap;
use std::sync::Arc;
use std::time::Instant;

use futures_util::StreamExt;
use serde::Serialize;
use serde_json::{json, Value};
use tauri::ipc::Channel;
use tauri::State;
use tokio::sync::Notify;

use crate::core::db::AppState;

use super::attachments::{
    build_ollama_messages, build_openai_messages, normalize_base_url, ollama_root_url,
};
use super::dto::{
    AiStreamChatRequest, AiStreamDonePayload, AiStreamEventPayload, AiToolCallDto, AiUsageInfo,
};
use super::provider_client::extract_error_msg;

#[tauri::command]
pub fn ai_cancel_stream(state: State<'_, AppState>, stream_id: String) -> Result<(), String> {
    let mut map = state.ai_cancellations.lock().map_err(|e| e.to_string())?;
    let cancelled = map
        .entry(stream_id)
        .or_insert_with(|| Arc::new(Notify::new()));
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
        Arc::clone(
            map.entry(request.stream_id.clone())
                .or_insert_with(|| Arc::new(Notify::new())),
        )
    };

    let result = if request.provider_mode == "ollama" {
        run_ollama_native_stream(&on_event, &request, &cancel_flag).await
    } else {
        run_openai_compat_stream(&on_event, &request, &cancel_flag).await
    };

    if let Ok(mut map) = state.ai_cancellations.lock() {
        map.remove(&request.stream_id);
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

fn insert_opt<T: Serialize>(
    map: &mut serde_json::Map<String, Value>,
    key: &str,
    val: Option<T>,
) {
    if let Some(v) = val {
        map.insert(key.into(), json!(v));
    }
}

fn push_delta(acc: &mut String, text: Option<&str>) -> Option<String> {
    let s = text.filter(|s| !s.is_empty())?;
    acc.push_str(s);
    Some(s.to_string())
}

fn aborted_done_payload(stream_id: &str) -> AiStreamDonePayload {
    AiStreamDonePayload {
        stream_id: stream_id.to_string(),
        content: String::new(),
        reasoning: String::new(),
        usage: AiUsageInfo::default(),
        aborted: true,
        tool_calls: Vec::new(),
    }
}

fn emit_delta(
    on_event: &Channel<AiStreamEventPayload>,
    stream_id: &str,
    content_delta: Option<String>,
    reasoning_delta: Option<String>,
) {
    if content_delta.is_some() || reasoning_delta.is_some() {
        let _ = on_event.send(AiStreamEventPayload {
            stream_id: stream_id.to_string(),
            kind: "delta".to_string(),
            content_delta,
            reasoning_delta,
            usage: None,
            error: None,
        });
    }
}

async fn send_cancellable_post(
    url: &str,
    api_key: &str,
    payload: Value,
    cancel_notify: &Notify,
    req_err_label: &str,
    http_err_prefix: &str,
) -> Result<Option<reqwest::Response>, String> {
    let client = reqwest::Client::new();
    let mut req_builder = client.post(url).json(&payload);
    if !api_key.trim().is_empty() {
        req_builder = req_builder.bearer_auth(api_key.trim());
    }

    let resp = tokio::select! {
        _ = cancel_notify.notified() => return Ok(None),
        r = req_builder.send() => r.map_err(|e| format!("{req_err_label}: {e}"))?,
    };

    if !resp.status().is_success() {
        let status = resp.status();
        let text = resp.text().await.unwrap_or_default();
        return Err(format!(
            "{http_err_prefix}{}: {}",
            status.as_u16(),
            extract_error_msg(&text)
        ));
    }

    Ok(Some(resp))
}

async fn drive_line_stream<F>(
    resp: reqwest::Response,
    cancel_notify: &Notify,
    mut on_line: F,
) -> Result<bool, String>
where
    F: FnMut(&str) -> Result<bool, String>,
{
    let mut stream = resp.bytes_stream();
    let mut buf: Vec<u8> = Vec::new();
    let mut aborted = false;

    'outer: loop {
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
            let line = String::from_utf8_lossy(&line_bytes);
            let trimmed = line.trim();
            if trimmed.is_empty() {
                continue;
            }
            if !on_line(trimmed)? {
                break 'outer;
            }
        }
    }

    Ok(aborted)
}

fn build_ollama_payload(request: &AiStreamChatRequest) -> Result<Value, String> {
    let messages = build_ollama_messages(&request.messages)?;
    let p = &request.params;
    let mut options = serde_json::Map::new();
    insert_opt(&mut options, "temperature", p.temperature);
    insert_opt(&mut options, "top_p", p.top_p);
    insert_opt(&mut options, "top_k", p.top_k.filter(|&v| v > 0));
    insert_opt(&mut options, "min_p", p.min_p.filter(|&v| v >= 0.0));
    insert_opt(&mut options, "num_ctx", p.num_ctx.filter(|&v| v > 0));
    insert_opt(&mut options, "num_predict", p.max_tokens.filter(|&v| v > 0));
    insert_opt(&mut options, "repeat_penalty", p.repeat_penalty.filter(|&v| v > 0.0));
    insert_opt(&mut options, "presence_penalty", p.presence_penalty);
    insert_opt(&mut options, "frequency_penalty", p.frequency_penalty);
    insert_opt(&mut options, "seed", p.seed);
    insert_opt(&mut options, "stop", p.stop.as_ref().filter(|s| !s.is_empty()));

    let mut payload = serde_json::Map::new();
    payload.insert("model".into(), json!(request.model));
    payload.insert("messages".into(), Value::Array(messages));
    payload.insert("stream".into(), json!(true));
    insert_opt(&mut payload, "think", p.think);
    insert_opt(
        &mut payload,
        "keep_alive",
        p.keep_alive.as_deref().map(str::trim).filter(|s| !s.is_empty()),
    );
    if !options.is_empty() {
        payload.insert("options".into(), Value::Object(options));
    }
    if !request.tools.is_empty() {
        payload.insert("tools".into(), Value::Array(request.tools.clone()));
    }
    Ok(Value::Object(payload))
}

fn build_openai_payload(request: &AiStreamChatRequest) -> Result<Value, String> {
    let messages = build_openai_messages(&request.messages)?;
    let p = &request.params;
    let extended = request.provider_mode == "openai-extended";

    let mut payload = serde_json::Map::new();
    payload.insert("model".into(), json!(request.model));
    payload.insert("messages".into(), Value::Array(messages));
    payload.insert("stream".into(), json!(true));
    payload.insert("stream_options".into(), json!({ "include_usage": true }));

    insert_opt(&mut payload, "temperature", p.temperature);
    insert_opt(&mut payload, "top_p", p.top_p);
    insert_opt(&mut payload, "max_tokens", p.max_tokens.filter(|&v| v > 0));
    insert_opt(&mut payload, "presence_penalty", p.presence_penalty.filter(|&v| v != 0.0));
    insert_opt(&mut payload, "frequency_penalty", p.frequency_penalty.filter(|&v| v != 0.0));
    insert_opt(&mut payload, "seed", p.seed);
    insert_opt(&mut payload, "stop", p.stop.as_ref().filter(|s| !s.is_empty()));

    if extended {
        insert_opt(&mut payload, "top_k", p.top_k.filter(|&v| v > 0));
        insert_opt(&mut payload, "min_p", p.min_p.filter(|&v| v > 0.0));
        insert_opt(&mut payload, "repeat_penalty", p.repeat_penalty.filter(|&v| v > 0.0));
        if p.think == Some(false) {
            payload.insert("reasoning_effort".into(), json!("none"));
        }
    }

    if !request.tools.is_empty() {
        payload.insert("tools".into(), Value::Array(request.tools.clone()));
        payload.insert("tool_choice".into(), json!("auto"));
    }
    Ok(Value::Object(payload))
}

async fn run_ollama_native_stream(
    on_event: &Channel<AiStreamEventPayload>,
    request: &AiStreamChatRequest,
    cancel_notify: &Notify,
) -> Result<AiStreamDonePayload, String> {
    let url = format!("{}/api/chat", ollama_root_url(&request.base_url));
    let payload = build_ollama_payload(request)?;
    let Some(resp) = send_cancellable_post(
        &url,
        &request.api_key,
        payload,
        cancel_notify,
        "Ollama request failed",
        "Ollama HTTP ",
    )
    .await?
    else {
        return Ok(aborted_done_payload(&request.stream_id));
    };

    let mut full_content = String::new();
    let mut full_reasoning = String::new();
    let mut usage = AiUsageInfo::default();
    let mut tool_calls: Vec<AiToolCallDto> = Vec::new();

    let aborted = drive_line_stream(resp, cancel_notify, |line| {
        let Ok(val) = serde_json::from_str::<Value>(line) else {
            return Ok(true);
        };
        if let Some(err) = val.get("error").and_then(Value::as_str) {
            return Err(err.to_string());
        }

        let mut content_delta = None;
        let mut reasoning_delta = None;

        if let Some(msg) = val.get("message") {
            content_delta = push_delta(&mut full_content, msg.get("content").and_then(Value::as_str));
            reasoning_delta = push_delta(
                &mut full_reasoning,
                msg.get("thinking")
                    .or_else(|| msg.get("reasoning"))
                    .and_then(Value::as_str),
            );
            if let Some(tcs) = msg.get("tool_calls").and_then(Value::as_array) {
                for tc in tcs {
                    if let Some(func) = tc.get("function") {
                        let name = func.get("name").and_then(Value::as_str).unwrap_or("").to_string();
                        if name.is_empty() {
                            continue;
                        }
                        let args_str = match func.get("arguments") {
                            Some(Value::String(s)) => s.clone(),
                            Some(other) => {
                                serde_json::to_string(other).unwrap_or_else(|_| "{}".to_string())
                            }
                            None => "{}".to_string(),
                        };
                        let id = tc
                            .get("id")
                            .and_then(Value::as_str)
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

        emit_delta(on_event, &request.stream_id, content_delta, reasoning_delta);

        if val.get("done").and_then(Value::as_bool) == Some(true) {
            let prompt_t = val.get("prompt_eval_count").and_then(Value::as_u64);
            let eval_t = val.get("eval_count").and_then(Value::as_u64);
            let eval_ns = val.get("eval_duration").and_then(Value::as_u64);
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
        Ok(true)
    })
    .await?;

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
    cancel_notify: &Notify,
) -> Result<AiStreamDonePayload, String> {
    let url = format!("{}/chat/completions", normalize_base_url(&request.base_url));
    let payload = build_openai_payload(request)?;
    let Some(resp) = send_cancellable_post(
        &url,
        &request.api_key,
        payload,
        cancel_notify,
        "API request failed",
        "HTTP ",
    )
    .await?
    else {
        return Ok(aborted_done_payload(&request.stream_id));
    };

    let started = Instant::now();
    let mut full_content = String::new();
    let mut full_reasoning = String::new();
    let mut usage = AiUsageInfo::default();
    let mut tc_acc: BTreeMap<usize, (String, String, String)> = BTreeMap::new();

    let aborted = drive_line_stream(resp, cancel_notify, |line| {
        if line.starts_with(':') {
            return Ok(true);
        }
        let Some(data) = line.strip_prefix("data:").map(str::trim) else {
            return Ok(true);
        };
        if data == "[DONE]" {
            return Ok(false);
        }

        let Ok(val) = serde_json::from_str::<Value>(data) else {
            return Ok(true);
        };
        if let Some(err_msg) = val
            .get("error")
            .and_then(|e| e.get("message").or(Some(e)))
            .and_then(Value::as_str)
        {
            return Err(err_msg.to_string());
        }

        let mut content_delta = None;
        let mut reasoning_delta = None;

        if let Some(delta) = val
            .get("choices")
            .and_then(|c| c.get(0))
            .and_then(|c| c.get("delta"))
        {
            content_delta = push_delta(&mut full_content, delta.get("content").and_then(Value::as_str));
            reasoning_delta = push_delta(
                &mut full_reasoning,
                delta
                    .get("reasoning")
                    .or_else(|| delta.get("reasoning_content"))
                    .and_then(Value::as_str),
            );
            if let Some(tcs) = delta.get("tool_calls").and_then(Value::as_array) {
                for tc in tcs {
                    let idx = tc.get("index").and_then(Value::as_u64).unwrap_or(0) as usize;
                    let entry = tc_acc
                        .entry(idx)
                        .or_insert_with(|| (String::new(), String::new(), String::new()));
                    if let Some(id) = tc.get("id").and_then(Value::as_str).filter(|s| !s.is_empty()) {
                        entry.0 = id.to_string();
                    }
                    if let Some(func) = tc.get("function") {
                        if let Some(name) = func.get("name").and_then(Value::as_str) {
                            entry.1.push_str(name);
                        }
                        if let Some(args) = func.get("arguments").and_then(Value::as_str) {
                            entry.2.push_str(args);
                        }
                    }
                }
            }
        }

        emit_delta(on_event, &request.stream_id, content_delta, reasoning_delta);

        if let Some(u) = val.get("usage").and_then(Value::as_object) {
            usage.prompt_tokens = u.get("prompt_tokens").and_then(Value::as_u64);
            usage.completion_tokens = u.get("completion_tokens").and_then(Value::as_u64);
            usage.total_tokens = u.get("total_tokens").and_then(Value::as_u64);
        }
        if let Some(tps) = val
            .get("timings")
            .and_then(|t| t.get("predicted_per_second"))
            .and_then(Value::as_f64)
        {
            usage.tokens_per_sec = Some(tps);
        }
        Ok(true)
    })
    .await?;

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
