import { isTauriRuntime, tauriInvoke } from "../../core/ipc";
import type { AiChatDto, AiMessageDto } from "./types";

export {
  cancelAiStream,
  deriveChatTitle,
  fetchAiModels,
  generateAiChatTitle,
  inspectAiModel,
  sanitizeGeneratedTitle,
  streamAiChat,
  type StreamChatInput,
} from "./streamClient";

export { autoTagWorkspaceItem, type AutoTagResult } from "./autoTag";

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
