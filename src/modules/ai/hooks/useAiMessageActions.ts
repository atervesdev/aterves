import { useCallback, useState, type MutableRefObject } from "react";
import {
  deleteAiMessage,
  deriveChatTitle,
  saveAiMessage,
  truncateAiMessagesFrom,
  updateAiMessage,
} from "../api";
import { buildChatExportMarkdown } from "../formatters";
import type {
  AiAttachment,
  AiChatDto,
  AiGenParams,
  AiMessageDto,
  AiSettingsConfig,
} from "../types";

export interface UseAiMessageActionsOptions {
  aiSettings: AiSettingsConfig;
  activeChat: AiChatDto | null;
  messages: AiMessageDto[];
  setMessages: React.Dispatch<React.SetStateAction<AiMessageDto[]>>;
  chatModel: string;
  streaming: boolean;
  activeChatIdRef: MutableRefObject<string | null>;
  setStreamError: (err: string | null) => void;
  handleStopStream: () => void;
  runGeneration: (
    chat: AiChatDto,
    historyMessages: AiMessageDto[],
    overrideModel?: string,
    overrideSystem?: string,
    overrideParams?: AiGenParams
  ) => Promise<void>;
  onSelectChat: (id: string | null) => void;
  onCreateChat: (
    title?: string,
    model?: string,
    systemPrompt?: string,
    params?: AiGenParams
  ) => Promise<AiChatDto | null>;
  onUpdateChat: (
    id: string,
    title: string,
    model: string,
    systemPrompt: string,
    params: AiGenParams,
    pinned: boolean
  ) => Promise<void>;
  onRefreshChats: () => Promise<void>;
  onExportChatToWorkspace: (title: string, markdown: string) => Promise<void>;
}

export function useAiMessageActions({
  aiSettings,
  activeChat,
  messages,
  setMessages,
  chatModel,
  streaming,
  activeChatIdRef,
  setStreamError,
  handleStopStream,
  runGeneration,
  onSelectChat,
  onCreateChat,
  onUpdateChat,
  onRefreshChats,
  onExportChatToWorkspace,
}: UseAiMessageActionsOptions) {
  const [exported, setExported] = useState(false);

  const systemPrompt = aiSettings.defaultSystemPrompt;
  const params = aiSettings.defaultParams;

  const handleNewChat = useCallback(
    async (onCreated?: () => void) => {
      if (streaming) handleStopStream();
      const created = await onCreateChat(
        "New Chat",
        chatModel || aiSettings.defaultModel,
        aiSettings.defaultSystemPrompt,
        aiSettings.defaultParams
      );
      if (created) {
        onSelectChat(created.id);
        setMessages([]);
        setStreamError(null);
        onCreated?.();
      }
    },
    [
      streaming,
      handleStopStream,
      onCreateChat,
      chatModel,
      aiSettings,
      onSelectChat,
      setMessages,
      setStreamError,
    ]
  );

  const handleSend = useCallback(
    async (
      rawText: string,
      attachments: AiAttachment[],
      onAccepted?: () => void
    ) => {
      if (streaming) return;
      const text = rawText.trim();
      if (!text && attachments.length === 0) return;

      let chat = activeChat;
      let currentMsgs = messages;

      if (!chat) {
        const title = deriveChatTitle(text || attachments[0]?.name || "New Chat");
        chat = await onCreateChat(
          title,
          chatModel || aiSettings.defaultModel,
          systemPrompt,
          params
        );
        if (!chat) return;
        onSelectChat(chat.id);
        activeChatIdRef.current = chat.id;
        currentMsgs = [];
      } else if (
        (chat.title === "New Chat" || chat.title.trim() === "") &&
        currentMsgs.length === 0
      ) {
        const nextTitle = deriveChatTitle(
          text || attachments[0]?.name || "New Chat"
        );
        await onUpdateChat(
          chat.id,
          nextTitle,
          chatModel || chat.model,
          systemPrompt,
          params,
          chat.pinned
        );
        chat = { ...chat, title: nextTitle };
      }

      const attJson = JSON.stringify(attachments);
      onAccepted?.();

      const savedUser = await saveAiMessage(
        chat.id,
        "user",
        text,
        "",
        attJson,
        "",
        "{}"
      );
      const nextHistory = [...currentMsgs, savedUser];
      setMessages(nextHistory);
      await onRefreshChats();
      await runGeneration(chat, nextHistory);
    },
    [
      streaming,
      activeChat,
      messages,
      onCreateChat,
      chatModel,
      aiSettings.defaultModel,
      systemPrompt,
      params,
      onSelectChat,
      activeChatIdRef,
      onUpdateChat,
      setMessages,
      onRefreshChats,
      runGeneration,
    ]
  );

  const handleRegenerate = useCallback(
    async (msg: AiMessageDto) => {
      if (streaming || !activeChat) return;
      const idx = messages.findIndex((m) => m.id === msg.id);
      if (idx < 0) return;

      if (msg.role === "assistant") {
        await truncateAiMessagesFrom(activeChat.id, msg.id, true);
        const kept = messages.slice(0, idx);
        setMessages(kept);
        await onRefreshChats();
        if (kept.length > 0) await runGeneration(activeChat, kept);
      } else if (msg.role === "user") {
        await truncateAiMessagesFrom(activeChat.id, msg.id, false);
        const kept = messages.slice(0, idx + 1);
        setMessages(kept);
        await onRefreshChats();
        await runGeneration(activeChat, kept);
      }
    },
    [streaming, activeChat, messages, setMessages, onRefreshChats, runGeneration]
  );

  const handleRetryLast = useCallback(async () => {
    if (streaming || !activeChat || messages.length === 0) return;
    const last = messages[messages.length - 1];
    if (last.role === "assistant") {
      await handleRegenerate(last);
    } else {
      await runGeneration(activeChat, messages);
    }
  }, [streaming, activeChat, messages, handleRegenerate, runGeneration]);

  const handleSaveEditMessage = useCallback(
    async (msg: AiMessageDto, nextTextRaw: string, resend: boolean) => {
      if (!activeChat) return false;
      const nextText = nextTextRaw.trim();
      if (!nextText) return false;

      const updated = await updateAiMessage(msg.id, nextText, msg.reasoning);
      if (resend && msg.role === "user") {
        await truncateAiMessagesFrom(activeChat.id, msg.id, false);
        const idx = messages.findIndex((m) => m.id === msg.id);
        const kept = [...messages.slice(0, idx), updated];
        setMessages(kept);
        await onRefreshChats();
        await runGeneration(activeChat, kept);
      } else {
        setMessages((prev) =>
          prev.map((m) => (m.id === msg.id ? updated : m))
        );
        await onRefreshChats();
      }
      return true;
    },
    [activeChat, messages, setMessages, onRefreshChats, runGeneration]
  );

  const handleDeleteMessage = useCallback(
    async (msg: AiMessageDto) => {
      await deleteAiMessage(msg.id);
      setMessages((prev) => prev.filter((m) => m.id !== msg.id));
      await onRefreshChats();
    },
    [setMessages, onRefreshChats]
  );

  const handleExportChat = useCallback(async () => {
    if (!activeChat || messages.length === 0) return;
    const markdown = buildChatExportMarkdown(
      activeChat.title,
      chatModel || activeChat.model,
      messages
    );
    await onExportChatToWorkspace(activeChat.title, markdown);
    setExported(true);
    window.setTimeout(() => setExported(false), 1600);
  }, [activeChat, messages, chatModel, onExportChatToWorkspace]);

  return {
    exported,
    handleNewChat,
    handleSend,
    handleRegenerate,
    handleRetryLast,
    handleSaveEditMessage,
    handleDeleteMessage,
    handleExportChat,
  };
}
