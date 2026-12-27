use std::time::{Duration, Instant};

use serde_json::{json, Value};

use super::attachments::{normalize_base_url, ollama_root_url};
use super::dto::{AiModelCapabilities, AiModelInfo, AiModelsResult};

pub(super) fn extract_error_msg(raw: &str) -> String {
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
    if trimmed.chars().count() > 240 {
        let prefix: String = trimmed.chars().take(240).collect();
        format!("{prefix}…")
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
pub async fn ai_list_models(
    base_url: String,
    api_key: String,
    provider_mode: String,
) -> Result<AiModelsResult, String> {
    let started = Instant::now();
    let norm = normalize_base_url(&base_url);
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(12))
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
                    error: Some(format!(
                        "HTTP {}: {}",
                        status.as_u16(),
                        extract_error_msg(&text)
                    )),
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
        .timeout(Duration::from_secs(6))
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
