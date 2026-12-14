import { Channel } from "@tauri-apps/api/core";
import { isTauriRuntime, tauriInvoke } from "../../core/ipc";
import type { WorkspaceItem } from "../../core/types";
import { readWorkspaceFilePreview } from "../explorer/api";
import { applyFileMetadataByPath, listWorkspaceTags } from "../metadata/api";
import type {
  AiAttachment,
  AiChatDto,
  AiGenParams,
  AiMessageDto,
  AiModelCapabilities,
  AiModelsResult,
  AiProviderMode,
  AiSettingsConfig,
  AiStreamDonePayload,
  AiStreamEventPayload,
  AiToolCall,
  AiToolDefinition,
} from "./types";

export async function listAiChats(workspaceId: string): Promise<AiChatDto[]> {
  if (!isTauriRuntime()) return [];
  return tauriInvoke<AiChatDto[]>("list_ai_chats", { workspaceId });
}

export async function createAiChat(
  workspaceId: string,
  title: string,
  model: string,
  systemPrompt: string,
  paramsJson: string
): Promise<AiChatDto> {
  return tauriInvoke<AiChatDto>("create_ai_chat", {
    workspaceId,
    title,
    model,
    systemPrompt,
    paramsJson,
  });
}

export async function updateAiChat(
  id: string,
  title: string,
  model: string,
  systemPrompt: string,
  paramsJson: string,
  pinned: boolean
): Promise<AiChatDto> {
  return tauriInvoke<AiChatDto>("update_ai_chat", {
    id,
    title,
    model,
    systemPrompt,
    paramsJson,
    pinned,
  });
}

export async function deleteAiChat(id: string): Promise<void> {
  return tauriInvoke<void>("delete_ai_chat", { id });
}

export async function listAiMessages(chatId: string): Promise<AiMessageDto[]> {
  if (!isTauriRuntime()) return [];
  return tauriInvoke<AiMessageDto[]>("list_ai_messages", { chatId });
}

export async function saveAiMessage(
  chatId: string,
  role: "user" | "assistant" | "system" | "tool",
  content: string,
  reasoning: string,
  attachmentsJson: string,
  model: string,
  usageJson: string,
  toolMeta?: {
    toolCallsJson?: string;
    toolCallId?: string;
    toolName?: string;
  }
): Promise<AiMessageDto> {
  return tauriInvoke<AiMessageDto>("save_ai_message", {
    chatId,
    role,
    content,
    reasoning,
    attachmentsJson,
    model,
    usageJson,
    toolCallsJson: toolMeta?.toolCallsJson,
    toolCallId: toolMeta?.toolCallId,
    toolName: toolMeta?.toolName,
  });
}

export async function updateAiMessage(
  id: string,
  content: string,
  reasoning: string
): Promise<AiMessageDto> {
  return tauriInvoke<AiMessageDto>("update_ai_message", {
    id,
    content,
    reasoning,
  });
}

export async function deleteAiMessage(id: string): Promise<void> {
  return tauriInvoke<void>("delete_ai_message", { id });
}

export async function truncateAiMessagesFrom(
  chatId: string,
  messageId: string,
  inclusive: boolean
): Promise<void> {
  return tauriInvoke<void>("truncate_ai_messages_from", {
    chatId,
    messageId,
    inclusive,
  });
}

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
        { id: "qwen3.5:9b", ownedBy: "ollama", parameterSize: "9.0B", quantization: "Q4_K_M" },
        { id: "qwen3.5:2b", ownedBy: "ollama", parameterSize: "1.9B", quantization: "Q8_0" },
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
    const fallback: AiModelCapabilities = {
      model,
      vision: /vl|vision|4o|gemini|claude-3|claude-4|qwen3\.5|llava|gemma3/i.test(model),
      tools: true,
      thinking: /qwen3|r1|o1|o3|o4/i.test(model),
      detected: false,
    };
    return fallback;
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
        stop: request.params.stop && request.params.stop.length > 0 ? request.params.stop : undefined,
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

export interface AutoTagResult {
  ok: boolean;
  skipped?: boolean;
  reason?: string;
  tags?: string[];
  note?: string;
  error?: string;
}

function parseAutoTagJson(raw: string): { tags: string[]; note: string } | null {
  const cleaned = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const tryParse = (s: string): { tags: string[]; note: string } | null => {
    try {
      const obj = JSON.parse(s) as { tags?: unknown; note?: unknown };
      if (!obj || typeof obj !== "object") return null;
      const tags = Array.isArray(obj.tags)
        ? obj.tags
            .filter((t): t is string => typeof t === "string")
            .map((t) => t.trim().replace(/^#+/, "").replace(/\s+/g, "-").toUpperCase())
            .filter((t) => t.length > 0 && t.length <= 32)
            .slice(0, 6)
        : [];
      const note = typeof obj.note === "string" ? obj.note.trim() : "";
      if (tags.length === 0 && !note) return null;
      return { tags, note };
    } catch {
      return null;
    }
  };

  const direct = tryParse(cleaned);
  if (direct) return direct;

  const firstBrace = cleaned.indexOf("{");
  const lastBrace = cleaned.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return tryParse(cleaned.slice(firstBrace, lastBrace + 1));
  }
  return null;
}

export async function autoTagWorkspaceItem(input: {
  workspaceId: string;
  item: WorkspaceItem;
  aiSettings: AiSettingsConfig;
  model?: string;
}): Promise<AutoTagResult> {
  if (!isTauriRuntime()) {
    return { ok: false, error: "Desktop runtime required" };
  }

  const targetModel = (input.model || input.aiSettings.defaultModel).trim();
  if (!targetModel) {
    return { ok: false, error: "No AI model configured" };
  }

  const { item, workspaceId, aiSettings } = input;
  if (item.category === "folder") {
    return { ok: true, skipped: true, reason: "Folders are skipped" };
  }

  const caps = await inspectAiModel(
    aiSettings.baseUrl,
    aiSettings.apiKey,
    aiSettings.providerMode,
    targetModel
  );

  // If model is not multimodal, do not send images and skip image/video cleanly
  if (item.category === "video") {
    return {
      ok: true,
      skipped: true,
      reason: "Video files are skipped for auto-tagging",
    };
  }
  if (item.category === "image" && !caps.vision) {
    return {
      ok: true,
      skipped: true,
      reason: `Model "${targetModel}" does not support vision/multimodal`,
    };
  }

  try {
    const [existingTags, preview] = await Promise.all([
      listWorkspaceTags(workspaceId).catch(() => []),
      readWorkspaceFilePreview(workspaceId, item.relPath, 10_000).catch(() => null),
    ]);

    const vocabList = existingTags
      .slice(0, 30)
      .map((t) => t.tag)
      .join(", ");

    const metaLines = [
      `Filename: ${item.name}`,
      `Relative path: ${item.relPath}`,
      `Category: ${item.category} (${item.ext})`,
      `Size: ${item.sizeLabel} · Modified: ${item.modified}`,
    ];
    if (item.media) {
      const mParts = [
        item.media.resolution,
        item.media.codec,
        item.media.duration,
        item.media.bitrate,
      ].filter(Boolean);
      if (mParts.length > 0) metaLines.push(`Media specs: ${mParts.join(" · ")}`);
    }
    if (item.tags.length > 0) {
      metaLines.push(`Current tags: ${item.tags.join(", ")}`);
    }
    if (item.note.trim()) {
      metaLines.push(`Current note: ${item.note.trim()}`);
    }
    if (vocabList) {
      metaLines.push(`Existing workspace tags (prefer reusing when relevant): ${vocabList}`);
    }
    if (preview?.content) {
      metaLines.push(`\nFile content preview:\n${preview.content.slice(0, 6000)}`);
    }

    const attachments: AiAttachment[] = [];
    if (item.category === "image" && caps.vision) {
      attachments.push({ kind: "image", name: item.name, path: item.path });
    }

    const done = await streamAiChat({
      streamId: `autotag-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      baseUrl: aiSettings.baseUrl,
      apiKey: aiSettings.apiKey,
      providerMode: aiSettings.providerMode,
      model: targetModel,
      messages: [
        {
          role: "system",
          content:
            'You are a file-cataloging assistant. Given a file and its metadata (and image or text preview when provided), output ONLY a strict JSON object with two keys: "tags" (array of 2 to 5 concise uppercase kebab-case tags, e.g. ["INVOICE", "CLOUDFLARE", "FINANCE"]) and "note" (a concise 1 to 2 sentence descriptive summary of what this file is, including key entities/dates if visible). No markdown, no extra text.',
          attachments: [],
        },
        {
          role: "user",
          content: metaLines.join("\n"),
          attachments,
        },
      ],
      params: {
        think: false,
        temperature: 0.2,
        topP: 0.9,
        topK: 20,
        minP: 0.0,
        maxTokens: 256,
        numCtx: Math.max(4096, aiSettings.defaultParams.numCtx || 4096),
        repeatPenalty: 1.0,
        presencePenalty: 0.0,
        frequencyPenalty: 0.0,
      },
    });

    const parsed = parseAutoTagJson(done.content);
    if (!parsed) {
      return { ok: false, error: "AI did not return valid tag/note JSON" };
    }

    const applied = await applyFileMetadataByPath(
      workspaceId,
      item.relPath,
      parsed.tags,
      parsed.note || item.note,
      true
    );

    return {
      ok: true,
      tags: applied.tags,
      note: applied.note,
    };
  } catch (err) {
    return {
      ok: false,
      error: typeof err === "string" ? err : err instanceof Error ? err.message : String(err),
    };
  }
}
