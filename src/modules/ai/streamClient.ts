import { Channel } from "@tauri-apps/api/core";
import { isTauriRuntime, tauriInvoke } from "../../core/ipc";
import type {
  AiAttachment,
  AiGenParams,
  AiModelCapabilities,
  AiModelsResult,
  AiProviderMode,
  AiStreamDonePayload,
  AiStreamEventPayload,
  AiToolCall,
  AiToolDefinition,
} from "./types";

export async function fetchAiModels(
  baseUrl: string,
  apiKey: string,
  providerMode: AiProviderMode
): Promise<AiModelsResult> {
  if (!isTauriRuntime()) {
    return {
      ok: true,
      latencyMs: 12,
      models: [
        {
          id: "qwen3.5:9b",
          ownedBy: "ollama",
          parameterSize: "9.0B",
          quantization: "Q4_K_M",
        },
        {
          id: "qwen3.5:2b",
          ownedBy: "ollama",
          parameterSize: "1.9B",
          quantization: "Q8_0",
        },
      ],
      error: null,
    };
  }
  return tauriInvoke<AiModelsResult>("ai_list_models", {
    baseUrl,
    apiKey,
    providerMode,
  });
}

const modelCapabilitiesCache = new Map<string, AiModelCapabilities>();

export async function inspectAiModel(
  baseUrl: string,
  apiKey: string,
  providerMode: AiProviderMode,
  model: string
): Promise<AiModelCapabilities> {
  const key = `${providerMode}|${baseUrl.trim()}|${model.trim()}`;
  const cached = modelCapabilitiesCache.get(key);
  if (cached) return cached;

  if (!isTauriRuntime() || !model.trim()) {
    return {
      model,
      vision: /vl|vision|4o|gemini|claude-3|claude-4|qwen3\.5|llava|gemma3/i.test(
        model
      ),
      tools: true,
      thinking: /qwen3|r1|o1|o3|o4/i.test(model),
      detected: false,
    };
  }

  try {
    const res = await tauriInvoke<AiModelCapabilities>("ai_inspect_model", {
      baseUrl,
      apiKey,
      providerMode,
      model,
    });
    modelCapabilitiesCache.set(key, res);
    return res;
  } catch {
    return {
      model,
      vision: false,
      tools: true,
      thinking: false,
      detected: false,
    };
  }
}

export interface StreamChatInput {
  streamId: string;
  baseUrl: string;
  apiKey: string;
  providerMode: AiProviderMode;
  model: string;
  messages: {
    role: string;
    content: string;
    attachments: AiAttachment[];
    toolCalls?: AiToolCall[];
    toolCallId?: string;
    toolName?: string;
  }[];
  params: Partial<AiGenParams>;
  tools?: AiToolDefinition[];
}

export async function streamAiChat(
  request: StreamChatInput,
  onEvent?: (payload: AiStreamEventPayload) => void
): Promise<AiStreamDonePayload> {
  const onEventChannel = new Channel<AiStreamEventPayload>();
  if (onEvent) {
    onEventChannel.onmessage = onEvent;
  }

  return tauriInvoke<AiStreamDonePayload>("ai_stream_chat", {
    request: {
      streamId: request.streamId,
      baseUrl: request.baseUrl,
      apiKey: request.apiKey,
      providerMode: request.providerMode,
      model: request.model,
      messages: request.messages.map((m) => ({
        role: m.role,
        content: m.content,
        attachments: m.attachments,
        toolCalls: m.toolCalls ?? [],
        toolCallId: m.toolCallId,
        toolName: m.toolName,
      })),
      tools: request.tools ?? [],
      params: {
        temperature: request.params.temperature,
        topP: request.params.topP,
        topK: request.params.topK,
        minP: request.params.minP,
        maxTokens: request.params.maxTokens,
        numCtx: request.params.numCtx,
        repeatPenalty: request.params.repeatPenalty,
        presencePenalty: request.params.presencePenalty,
        frequencyPenalty: request.params.frequencyPenalty,
        seed: request.params.seed ?? undefined,
        think: request.params.think,
        keepAlive: request.params.keepAlive || undefined,
        stop:
          request.params.stop && request.params.stop.length > 0
            ? request.params.stop
            : undefined,
      },
    },
    onEvent: onEventChannel,
  });
}

export async function cancelAiStream(streamId: string): Promise<void> {
  if (!isTauriRuntime()) return;
  return tauriInvoke<void>("ai_cancel_stream", { streamId });
}

export function deriveChatTitle(text: string): string {
  const cleaned = text
    .replace(/```[\s\S]*?```/g, "")
    .split(/\r?\n/)
    .map((l) => l.trim().replace(/^#+\s*/, ""))
    .find(Boolean);
  if (!cleaned) return "New Chat";
  return cleaned.length > 52 ? `${cleaned.slice(0, 52)}…` : cleaned;
}

export function sanitizeGeneratedTitle(raw: string): string {
  const withoutThink = raw.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  const firstLine = withoutThink
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean);
  if (!firstLine) return "";

  const cleaned = firstLine
    .replace(/^(title|chat title|summary)\s*:\s*/i, "")
    .replace(/^[-*•#>\s]+/, "")
    .replace(/^["'`“”‘’]+|["'`“”‘’]+$/g, "")
    .replace(/[.!?。！？:：]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return "";
  return cleaned.length > 56 ? `${cleaned.slice(0, 56).trimEnd()}…` : cleaned;
}

export async function generateAiChatTitle(input: {
  baseUrl: string;
  apiKey: string;
  providerMode: AiProviderMode;
  model: string;
  userMessage: string;
  assistantMessage: string;
}): Promise<string | null> {
  if (!isTauriRuntime()) return null;

  const userSnippet = input.userMessage.trim().slice(0, 400);
  const assistantSnippet = input.assistantMessage.trim().slice(0, 400);
  if (!userSnippet && !assistantSnippet) return null;

  try {
    const done = await streamAiChat({
      streamId: `title-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      baseUrl: input.baseUrl,
      apiKey: input.apiKey,
      providerMode: input.providerMode,
      model: input.model,
      messages: [
        {
          role: "system",
          content:
            "Generate a concise 3 to 5 word title summarizing the conversation. Match the user's language. Reply with ONLY the title—no quotes, no markdown, no prefixes, no trailing punctuation.",
          attachments: [],
        },
        {
          role: "user",
          content: `User: ${userSnippet}\n\nAssistant: ${assistantSnippet}`,
          attachments: [],
        },
      ],
      params: {
        think: false,
        temperature: 0.3,
        topP: 0.9,
        topK: 20,
        minP: 0.0,
        maxTokens: 32,
        numCtx: 1024,
        repeatPenalty: 1.0,
        presencePenalty: 0.0,
        frequencyPenalty: 0.0,
      },
    });

    const title = sanitizeGeneratedTitle(done.content);
    return title || null;
  } catch {
    return null;
  }
}
