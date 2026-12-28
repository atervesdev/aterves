import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { notifyError } from "../../../core/notifications";
import {
  cancelAiStream,
  inspectAiModel,
  listAiMessages,
  saveAiMessage,
  streamAiChat,
} from "../api";
import { normalizeAiMessages } from "../formatters";
import type {
  AiChatDto,
  AiGenParams,
  AiMessageDto,
  AiSettingsConfig,
  AiStreamEventPayload,
} from "../types";
import {
  buildWorkingMessages,
  notifyBackgroundReplyReady,
  resolveEnabledToolsList,
  runToolCallBatch,
  scheduleAutoTitleSummary,
} from "./streamExecution";
import { useAiMessageActions } from "./useAiMessageActions";
import { useAiModelState } from "./useAiModelState";

const MAX_TOOL_ROUNDS = 6;

export interface UseAiStreamSessionOptions {
  aiSettings: AiSettingsConfig;
  workspaceId: string;
  workspaceName: string;
  activeRelDir: string;
  activeChat: AiChatDto | null;
  isActive: boolean;
  onWorkspaceMutated: () => void;
  onStreamingChange?: (streaming: boolean) => void;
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
  onSaveDefaults: (patch: Partial<AiSettingsConfig>) => void;
  onOpenAiSettings: () => void;
  onFocusAiTab?: (chatId: string) => void;
}

export function useAiStreamSession({
  aiSettings,
  workspaceId,
  workspaceName,
  activeRelDir,
  activeChat,
  isActive,
  onWorkspaceMutated,
  onStreamingChange,
  onSelectChat,
  onCreateChat,
  onUpdateChat,
  onRefreshChats,
  onExportChatToWorkspace,
  onSaveDefaults,
  onOpenAiSettings,
  onFocusAiTab,
}: UseAiStreamSessionOptions) {
  const isActiveRef = useRef(isActive);
  isActiveRef.current = isActive;
  const onFocusAiTabRef = useRef(onFocusAiTab);
  onFocusAiTabRef.current = onFocusAiTab;

  const [messages, setMessages] = useState<AiMessageDto[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);

  const modelState = useAiModelState({
    aiSettings,
    activeChat,
    onUpdateChat,
    onSaveDefaults,
  });
  const { chatModel, setChatModel, toolsEnabled } = modelState;

  // Live streaming state
  const [streaming, setStreaming] = useState(false);
  const [streamingContent, setStreamingContent] = useState("");
  const [streamingReasoning, setStreamingReasoning] = useState("");
  const [activeToolStatus, setActiveToolStatus] = useState<string | null>(null);
  const [streamError, setStreamError] = useState<string | null>(null);

  const activeStreamIdRef = useRef<string | null>(null);
  const cancelRequestedRef = useRef(false);
  const requestInFlightRef = useRef(false);
  const activeChatIdRef = useRef<string | null>(null);
  const manuallyRenamedChatIdsRef = useRef<Set<string>>(new Set());
  const pendingContentRef = useRef("");
  const pendingReasoningRef = useRef("");
  const flushRafRef = useRef<number | null>(null);

  const systemPrompt = aiSettings.defaultSystemPrompt;
  const params = aiSettings.defaultParams;
  activeChatIdRef.current = activeChat?.id ?? null;

  useEffect(() => {
    onStreamingChange?.(streaming);
    return () => {
      if (streaming) onStreamingChange?.(false);
    };
  }, [streaming, onStreamingChange]);

  const lastAssistantMsgId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "assistant") return messages[i].id;
    }
    return null;
  }, [messages]);

  // Load and normalize messages whenever activeChat changes
  useEffect(() => {
    setStreamError(null);
    if (!activeChat) {
      setMessages([]);
      setChatModel(aiSettings.defaultModel);
      setLoadingMessages(false);
      return;
    }

    setChatModel(activeChat.model || aiSettings.defaultModel);
    let cancelled = false;
    setMessages([]);
    setLoadingMessages(true);
    void listAiMessages(activeChat.id)
      .then((rows) => {
        if (!cancelled) {
          setMessages(normalizeAiMessages(rows, activeChat.id));
        }
      })
      .catch((err) => {
        console.error("Failed to load AI messages:", err);
        notifyError("Failed to load AI chat history", err, {
          category: "ai",
          source: "PLG.13 AI",
          workspaceId,
        });
      })
      .finally(() => {
        if (!cancelled) setLoadingMessages(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeChat?.id]);

  // Frame-batched streaming buffers
  const flushStreamBuffers = useCallback(() => {
    if (flushRafRef.current !== null) {
      window.cancelAnimationFrame(flushRafRef.current);
      flushRafRef.current = null;
    }
    const nextContent = pendingContentRef.current;
    const nextReasoning = pendingReasoningRef.current;
    if (nextContent) {
      pendingContentRef.current = "";
      setStreamingContent((prev) => prev + nextContent);
    }
    if (nextReasoning) {
      pendingReasoningRef.current = "";
      setStreamingReasoning((prev) => prev + nextReasoning);
    }
  }, []);

  const scheduleStreamFlush = useCallback(() => {
    if (flushRafRef.current !== null) return;
    flushRafRef.current = window.requestAnimationFrame(() => {
      flushRafRef.current = null;
      flushStreamBuffers();
    });
  }, [flushStreamBuffers]);

  useEffect(() => {
    return () => {
      if (flushRafRef.current !== null) {
        window.cancelAnimationFrame(flushRafRef.current);
        flushRafRef.current = null;
      }
    };
  }, []);

  const appendMessageIfActive = useCallback(
    (chatId: string, msg: AiMessageDto) => {
      if (activeChatIdRef.current === chatId) {
        setMessages((prev) => [...prev, msg]);
      }
    },
    []
  );

  // Core streaming + tool-call loop
  const runGeneration = useCallback(
    async (
      chat: AiChatDto,
      historyMessages: AiMessageDto[],
      overrideModel?: string,
      overrideSystem?: string,
      overrideParams?: AiGenParams
    ) => {
      const targetModel = (
        overrideModel ??
        chatModel ??
        aiSettings.defaultModel
      ).trim();
      if (!targetModel) {
        const msg =
          "No model selected. Pick a model or configure one in AI Settings.";
        setStreamError(msg);
        notifyError("AI model not configured", msg, {
          category: "ai",
          source: "PLG.13 AI",
          workspaceId,
          actions: [
            { label: "AI SETTINGS", accent: true, run: () => onOpenAiSettings() },
          ],
        });
        return;
      }

      const sysPrompt = overrideSystem ?? systemPrompt;
      const genParams = overrideParams ?? params;
      activeStreamIdRef.current = null;
      cancelRequestedRef.current = false;
      setStreaming(true);
      setStreamError(null);

      try {
        const caps = await inspectAiModel(
          aiSettings.baseUrl,
          aiSettings.apiKey,
          aiSettings.providerMode,
          targetModel
        );
        if (cancelRequestedRef.current) return;

        const supportsVision = caps.vision;
        const useTools = Boolean(
          toolsEnabled && workspaceId && aiSettings.enabledTools.length > 0
        );
        const workingMessages = buildWorkingMessages({
          sysPrompt,
          aiSettings,
          useTools,
          workspaceName,
          activeRelDir,
          supportsVision,
          historyMessages,
        });
        const activeTools = resolveEnabledToolsList(
          useTools,
          aiSettings.enabledTools
        );

        setActiveToolStatus(null);
        let finalAssistantText = "";
        let wasAborted = false;

        for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
          const streamId = `stream-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
          activeStreamIdRef.current = streamId;
          if (cancelRequestedRef.current) {
            wasAborted = true;
            break;
          }
          pendingContentRef.current = "";
          pendingReasoningRef.current = "";
          setStreamingContent("");
          setStreamingReasoning("");
          setActiveToolStatus(null);

          requestInFlightRef.current = true;
          const done = await streamAiChat(
            {
              streamId,
              baseUrl: aiSettings.baseUrl,
              apiKey: aiSettings.apiKey,
              providerMode: aiSettings.providerMode,
              model: targetModel,
              messages: workingMessages,
              params: genParams,
              tools: activeTools,
            },
            (payload: AiStreamEventPayload) => {
              if (!payload || payload.streamId !== activeStreamIdRef.current) {
                return;
              }
              if (payload.kind === "delta") {
                if (payload.contentDelta) {
                  pendingContentRef.current += payload.contentDelta;
                }
                if (payload.reasoningDelta) {
                  pendingReasoningRef.current += payload.reasoningDelta;
                }
                scheduleStreamFlush();
              }
            }
          );
          requestInFlightRef.current = false;
          activeStreamIdRef.current = null;
          flushStreamBuffers();
          wasAborted = done.aborted;

          const toolCalls = done.toolCalls ?? [];
          if (toolCalls.length > 0 && useTools && !done.aborted) {
            const savedToolCallMsg = await saveAiMessage(
              chat.id,
              "assistant",
              done.content,
              done.reasoning,
              "[]",
              targetModel,
              JSON.stringify(done.usage ?? {}),
              { toolCallsJson: JSON.stringify(toolCalls) }
            );
            appendMessageIfActive(chat.id, savedToolCallMsg);
            workingMessages.push({
              role: "assistant",
              content: done.content,
              attachments: [],
              toolCalls,
            });

            const batch = await runToolCallBatch({
              chatId: chat.id,
              targetModel,
              workspaceId,
              supportsVision,
              toolCalls,
              workingMessages,
              cancelRequestedRef,
              activeChatIdRef,
              setActiveToolStatus,
              appendMessageIfActive,
              onWorkspaceMutated,
            });
            await onRefreshChats();
            if (batch.aborted) {
              wasAborted = true;
              break;
            }
            continue;
          }

          if (done.content.trim() || done.reasoning.trim()) {
            finalAssistantText = done.content;
            const saved = await saveAiMessage(
              chat.id,
              "assistant",
              done.content,
              done.reasoning,
              "[]",
              targetModel,
              JSON.stringify(done.usage ?? {})
            );
            appendMessageIfActive(chat.id, saved);
            await onRefreshChats();

            if (!wasAborted) {
              notifyBackgroundReplyReady({
                chat,
                targetModel,
                workspaceId,
                finalContent: done.content,
                finalReasoning: done.reasoning,
                isActive: isActiveRef.current,
                activeChatId: activeChatIdRef.current,
                onFocusAiTab: onFocusAiTabRef.current,
              });
            }
          }
          break;
        }

        const isFirstExchange =
          !wasAborted &&
          finalAssistantText.trim().length > 0 &&
          historyMessages.length === 1 &&
          historyMessages[0].role === "user" &&
          !manuallyRenamedChatIdsRef.current.has(chat.id);

        if (isFirstExchange) {
          scheduleAutoTitleSummary({
            chat,
            aiSettings,
            targetModel,
            genParams,
            firstUserText: historyMessages[0].content,
            finalAssistantText,
            manuallyRenamedChatIdsRef,
            onUpdateChat,
          });
        }
      } catch (err) {
        const msg =
          typeof err === "string"
            ? err
            : err instanceof Error
              ? err.message
              : String(err);
        setStreamError(msg);
        notifyError("AI response failed", err, {
          category: "ai",
          source: `PLG.13 AI · ${targetModel}`,
          workspaceId,
          detail: `Model: ${targetModel}\nChat: ${chat.title || chat.id}\nError: ${msg}`,
          actions:
            !isActiveRef.current && onFocusAiTabRef.current
              ? [
                  {
                    label: "OPEN AI",
                    run: () => onFocusAiTabRef.current?.(chat.id),
                  },
                ]
              : undefined,
        });
      } finally {
        requestInFlightRef.current = false;
        cancelRequestedRef.current = false;
        flushStreamBuffers();
        pendingContentRef.current = "";
        pendingReasoningRef.current = "";
        activeStreamIdRef.current = null;
        setActiveToolStatus(null);
        setStreaming(false);
        setStreamingContent("");
        setStreamingReasoning("");
      }
    },
    [
      aiSettings,
      chatModel,
      systemPrompt,
      params,
      toolsEnabled,
      workspaceId,
      workspaceName,
      activeRelDir,
      onWorkspaceMutated,
      onRefreshChats,
      onUpdateChat,
      onOpenAiSettings,
      scheduleStreamFlush,
      flushStreamBuffers,
      appendMessageIfActive,
    ]
  );

  const handleStopStream = useCallback(() => {
    cancelRequestedRef.current = true;
    if (requestInFlightRef.current && activeStreamIdRef.current) {
      void cancelAiStream(activeStreamIdRef.current).catch((err) => {
        console.error("Failed to stop AI generation:", err);
      });
    }
  }, []);

  const messageActions = useAiMessageActions({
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
  });

  const markChatManuallyRenamed = useCallback((chatId: string) => {
    manuallyRenamedChatIdsRef.current.add(chatId);
  }, []);

  return {
    messages,
    loadingMessages,
    lastAssistantMsgId,
    models: modelState.models,
    modelsOk: modelState.modelsOk,
    loadingModels: modelState.loadingModels,
    modelChoices: modelState.modelChoices,
    chatModel: modelState.chatModel,
    modelCaps: modelState.modelCaps,
    streaming,
    streamingContent,
    streamingReasoning,
    activeToolStatus,
    streamError,
    setStreamError,
    toolsEnabled: modelState.toolsEnabled,
    exported: messageActions.exported,
    refreshModels: modelState.refreshModels,
    handleModelChange: modelState.handleModelChange,
    handleToggleTools: modelState.handleToggleTools,
    handleStopStream,
    handleNewChat: messageActions.handleNewChat,
    handleSend: messageActions.handleSend,
    handleRegenerate: messageActions.handleRegenerate,
    handleRetryLast: messageActions.handleRetryLast,
    handleSaveEditMessage: messageActions.handleSaveEditMessage,
    handleDeleteMessage: messageActions.handleDeleteMessage,
    handleExportChat: messageActions.handleExportChat,
    markChatManuallyRenamed,
  };
}
