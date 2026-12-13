import { Channel } from "@tauri-apps/api/core";
import { isTauriRuntime, tauriInvoke } from "../../core/ipc";
import type {
  AiAttachment,
  AiChatDto,
  AiGenParams,
  AiMessageDto,
  AiModelsResult,
  AiProviderMode,
  AiStreamDonePayload,
  AiStreamEventPayload,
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
  role: "user" | "assistant" | "system",
  content: string,
  reasoning: string,
  attachmentsJson: string,
  model: string,
  usageJson: string
): Promise<AiMessageDto> {
  return tauriInvoke<AiMessageDto>("save_ai_message", {
    chatId,
    role,
    content,
    reasoning,
    attachmentsJson,
    model,
    usageJson,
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
  }[];
  params: Partial<AiGenParams>;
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
      messages: request.messages,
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
