use serde::{Deserialize, Serialize};
use serde_json::Value;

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
