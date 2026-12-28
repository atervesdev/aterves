import {
  Component,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ErrorInfo,
  type MutableRefObject,
  type ReactNode,
} from "react";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Sparkles,
  Wrench,
  X,
} from "lucide-react";
import type { Dictionary } from "../../../core/i18n";
import { deriveChatTitle } from "../api";
import { formatProviderLabel, STARTER_PROMPTS } from "../formatters";
import { MarkdownMessage } from "../MarkdownMessage";
import type { AiChatDto, AiMessageDto, AiSettingsConfig } from "../types";
import { AssistantMessageRow, UserMessageRow } from "./AiMessageRows";
import { ReasoningBlock, ToolResultRow } from "./AiTraceBlocks";

class ChatHistoryBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(
      "Failed to render saved AI chat history:",
      error,
      info.componentStack
    );
  }

  render() {
    if (this.state.failed) {
      return (
        <div
          className="px-4 py-3 rounded-lg border text-xs"
          style={{
            borderColor: "var(--chat-border)",
            color: "var(--chat-ink-muted)",
          }}
        >
          Some saved messages could not be displayed. The rest of Aterves is
          still available.
        </div>
      );
    }
    return this.props.children;
  }
}

export interface AiMessageListProps {
  t: Dictionary;
  aiSettings: AiSettingsConfig;
  activeChat: AiChatDto | null;
  chatModel: string;
  modelsOk: boolean | null;
  messages: AiMessageDto[];
  loadingMessages: boolean;
  lastAssistantMsgId: string | null;
  streaming: boolean;
  streamingContent: string;
  streamingReasoning: string;
  activeToolStatus: string | null;
  streamError: string | null;
  stickToBottomRef: MutableRefObject<boolean>;
  onDismissError: () => void;
  onRetryLast: () => void;
  onSendStarterPrompt: (prompt: string) => void;
  onOpenAiSettings: () => void;
  onSaveEditMessage: (
    msg: AiMessageDto,
    nextText: string,
    resend: boolean
  ) => Promise<boolean>;
  onRegenerate: (msg: AiMessageDto) => void;
  onDeleteMessage: (msg: AiMessageDto) => void;
  onSaveToNote: (title: string, content: string) => Promise<void>;
  onOpenWorkspaceFile?: (relPath: string) => void;
  onLocateWorkspaceFile?: (relPath: string) => void;
  onRevealWorkspaceFile?: (relPath: string) => void;
  onAttachWorkspaceFile: (relPath: string) => void;
}

export function AiMessageList({
  t,
  aiSettings,
  activeChat,
  chatModel,
  modelsOk,
  messages,
  loadingMessages,
  lastAssistantMsgId,
  streaming,
  streamingContent,
  streamingReasoning,
  activeToolStatus,
  streamError,
  stickToBottomRef,
  onDismissError,
  onRetryLast,
  onSendStarterPrompt,
  onOpenAiSettings,
  onSaveEditMessage,
  onRegenerate,
  onDeleteMessage,
  onSaveToNote,
  onOpenWorkspaceFile,
  onLocateWorkspaceFile,
  onRevealWorkspaceFile,
  onAttachWorkspaceFile,
}: AiMessageListProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [showScrollToBottom, setShowScrollToBottom] = useState(false);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editMsgDraft, setEditMsgDraft] = useState("");
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [savedNoteMsgId, setSavedNoteMsgId] = useState<string | null>(null);

  useEffect(() => {
    setEditingMsgId(null);
    stickToBottomRef.current = true;
    setShowScrollToBottom(false);
  }, [activeChat?.id, stickToBottomRef]);

  const handleMessagesScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    stickToBottomRef.current = distanceFromBottom < 120;
    setShowScrollToBottom(distanceFromBottom > 180);
  }, [stickToBottomRef]);

  const scrollToBottom = useCallback(
    (smooth = true) => {
      const el = scrollRef.current;
      if (!el) return;
      stickToBottomRef.current = true;
      setShowScrollToBottom(false);
      el.scrollTo({
        top: el.scrollHeight,
        behavior: smooth ? "smooth" : "auto",
      });
    },
    [stickToBottomRef]
  );

  // Auto-scroll smoothly when near bottom
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (stickToBottomRef.current || distanceFromBottom < 140) {
      el.scrollTop = el.scrollHeight;
      setShowScrollToBottom(false);
    }
  }, [
    messages.length,
    streamingContent,
    streamingReasoning,
    streaming,
    stickToBottomRef,
  ]);

  const handleStartEditMessage = (msg: AiMessageDto) => {
    setEditingMsgId(msg.id);
    setEditMsgDraft(msg.content);
  };

  const handleCommitEdit = (msg: AiMessageDto, resend: boolean) => {
    void onSaveEditMessage(msg, editMsgDraft, resend).then((saved) => {
      if (saved) setEditingMsgId(null);
    });
  };

  const handleCopyMessage = (msg: AiMessageDto) => {
    void navigator.clipboard?.writeText(msg.content);
    setCopiedMsgId(msg.id);
    window.setTimeout(() => {
      setCopiedMsgId((prev) => (prev === msg.id ? null : prev));
    }, 1400);
  };

  const handleSaveMessageToNote = (msg: AiMessageDto) => {
    const title = activeChat
      ? `${activeChat.title} — AI`
      : deriveChatTitle(msg.content);
    void onSaveToNote(title, msg.content).then(() => {
      setSavedNoteMsgId(msg.id);
      window.setTimeout(() => {
        setSavedNoteMsgId((prev) => (prev === msg.id ? null : prev));
      }, 1500);
    });
  };

  return (
    <>
      <div
        ref={scrollRef}
        onScroll={handleMessagesScroll}
        className="flex-1 overflow-y-auto"
      >
        <div className="max-w-[760px] mx-auto px-6 sm:px-8 py-8">
          {loadingMessages && !streaming ? (
            <div
              className="py-20 text-center text-[13px]"
              style={{ color: "var(--chat-ink-muted)" }}
            >
              Loading conversation…
            </div>
          ) : messages.length === 0 && !streaming ? (
            <div className="py-12 sm:py-16 flex flex-col items-center text-center">
              <div
                className="inline-flex items-center gap-2 px-3 py-1 rounded-full border text-[11.5px] font-medium mb-4"
                style={{
                  borderColor: "var(--chat-border)",
                  backgroundColor: "var(--chat-card-bg)",
                  color: "var(--chat-ink-secondary)",
                }}
              >
                <Sparkles
                  className="w-3.5 h-3.5 stroke-[1.8]"
                  style={{ color: "var(--accent)" }}
                />
                <span>{formatProviderLabel(aiSettings.providerMode)}</span>
                <span style={{ color: "var(--chat-ink-muted)" }}>·</span>
                <span style={{ color: "var(--chat-ink)" }}>
                  {chatModel || "No model selected"}
                </span>
              </div>

              <h2
                className="font-semibold tracking-[-0.02em] mb-2.5"
                style={{
                  color: "var(--chat-ink)",
                  fontSize: "calc(21px * var(--font-scale))",
                  lineHeight: 1.3,
                }}
              >
                {activeChat ? activeChat.title : t.aiWelcomeTitle}
              </h2>
              <p
                className="text-[13.5px] leading-[1.65] max-w-[490px] mb-7"
                style={{ color: "var(--chat-ink-secondary)" }}
              >
                {modelsOk === false
                  ? `Cannot reach ${aiSettings.baseUrl}. Start Ollama or check your API endpoint in AI Settings.`
                  : t.aiWelcomeHint}
              </p>

              {modelsOk === false ? (
                <button
                  type="button"
                  onClick={onOpenAiSettings}
                  className="h-9 px-4 rounded-lg text-[13px] font-medium hover:opacity-90 cursor-pointer transition-opacity"
                  style={{
                    backgroundColor: "var(--accent)",
                    color: "var(--accent-ink)",
                  }}
                >
                  Open AI Settings
                </button>
              ) : (
                <div className="w-full max-w-[560px] space-y-2.5 text-left">
                  {STARTER_PROMPTS.map((prompt, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => onSendStarterPrompt(prompt)}
                      className="w-full px-4 py-3 rounded-xl border flex items-center justify-between gap-3 hover:bg-[var(--bg-hover)] cursor-pointer text-left transition-colors"
                      style={{
                        borderColor: "var(--chat-border)",
                        backgroundColor: "var(--chat-card-bg)",
                      }}
                    >
                      <span
                        className="text-[13px] leading-[1.5]"
                        style={{ color: "var(--chat-ink)" }}
                      >
                        {prompt}
                      </span>
                      <ArrowUp
                        className="w-3.5 h-3.5 stroke-[1.8] rotate-45 shrink-0"
                        style={{ color: "var(--chat-ink-muted)" }}
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <ChatHistoryBoundary key={activeChat?.id ?? "no-chat"}>
              <div className="space-y-7">
                {messages.map((msg) => {
                  if (msg.role === "tool") {
                    return (
                      <ToolResultRow
                        key={msg.id}
                        msg={msg}
                        onOpenFile={onOpenWorkspaceFile}
                        onLocateFile={onLocateWorkspaceFile}
                        onRevealFile={onRevealWorkspaceFile}
                        onAttachFile={onAttachWorkspaceFile}
                      />
                    );
                  }

                  if (msg.role === "user") {
                    return (
                      <UserMessageRow
                        key={msg.id}
                        msg={msg}
                        isEditing={editingMsgId === msg.id}
                        editMsgDraft={editMsgDraft}
                        streaming={streaming}
                        copied={copiedMsgId === msg.id}
                        onChangeEditDraft={setEditMsgDraft}
                        onCancelEdit={() => setEditingMsgId(null)}
                        onSaveEdit={handleCommitEdit}
                        onCopy={handleCopyMessage}
                        onStartEdit={handleStartEditMessage}
                        onRegenerate={onRegenerate}
                        onDelete={onDeleteMessage}
                      />
                    );
                  }

                  return (
                    <AssistantMessageRow
                      key={msg.id}
                      msg={msg}
                      isLatestAssistant={msg.id === lastAssistantMsgId}
                      isEditing={editingMsgId === msg.id}
                      editMsgDraft={editMsgDraft}
                      streaming={streaming}
                      copied={copiedMsgId === msg.id}
                      savedNote={savedNoteMsgId === msg.id}
                      onChangeEditDraft={setEditMsgDraft}
                      onCancelEdit={() => setEditingMsgId(null)}
                      onSaveEdit={handleCommitEdit}
                      onCopy={handleCopyMessage}
                      onStartEdit={handleStartEditMessage}
                      onRegenerate={onRegenerate}
                      onSaveToNote={handleSaveMessageToNote}
                      onDelete={onDeleteMessage}
                    />
                  );
                })}

                {/* Active Streaming Assistant Message */}
                {streaming && (
                  <article>
                    <div className="flex items-center gap-2 mb-2.5 select-none">
                      <span
                        className="w-6 h-6 rounded-full flex items-center justify-center shrink-0 animate-pulse"
                        style={{
                          backgroundColor: "var(--accent-soft)",
                          color: "var(--accent)",
                        }}
                      >
                        <Sparkles className="w-3.5 h-3.5 stroke-[1.8]" />
                      </span>
                      <span
                        className="text-[13px] font-semibold"
                        style={{ color: "var(--chat-ink)" }}
                      >
                        Assistant
                      </span>
                      {chatModel && (
                        <span
                          className="text-[11.5px] truncate"
                          style={{ color: "var(--chat-ink-muted)" }}
                        >
                          · {chatModel}
                        </span>
                      )}
                      <span
                        className="text-[11px] font-medium px-2 py-0.5 rounded-full animate-pulse"
                        style={{
                          backgroundColor: "var(--accent-soft)",
                          color: "var(--accent)",
                        }}
                      >
                        {activeToolStatus
                          ? "Running tool…"
                          : streamingReasoning && !streamingContent
                            ? "Thinking…"
                            : "Responding…"}
                      </span>
                    </div>

                    <ReasoningBlock reasoning={streamingReasoning} streaming />

                    {activeToolStatus && (
                      <div
                        className="mb-3 px-3.5 py-2 border rounded-xl flex items-center gap-2 text-[12.5px] font-medium"
                        style={{
                          borderColor: "var(--accent)",
                          backgroundColor: "var(--accent-soft)",
                          color: "var(--accent)",
                        }}
                      >
                        <Wrench className="w-3.5 h-3.5 stroke-[1.8] animate-spin shrink-0" />
                        <span>{activeToolStatus}</span>
                      </div>
                    )}

                    {streamingContent ? (
                      <MarkdownMessage content={streamingContent} streaming />
                    ) : !streamingReasoning && !activeToolStatus ? (
                      <div
                        className="text-[13px] animate-pulse py-1"
                        style={{ color: "var(--chat-ink-muted)" }}
                      >
                        Generating response…
                      </div>
                    ) : null}
                  </article>
                )}

                {/* Stream Error Banner */}
                {streamError && (
                  <div
                    className="p-4 border rounded-xl flex items-start justify-between gap-3"
                    style={{
                      borderColor: "var(--accent)",
                      backgroundColor: "var(--accent-soft)",
                    }}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <AlertCircle
                        className="w-4 h-4 stroke-[1.8] shrink-0 mt-0.5"
                        style={{ color: "var(--accent)" }}
                      />
                      <div className="min-w-0">
                        <div
                          className="text-[12.5px] font-semibold mb-0.5"
                          style={{ color: "var(--accent)" }}
                        >
                          Request failed
                        </div>
                        <div
                          className="text-[12.5px] leading-relaxed break-words select-text"
                          style={{ color: "var(--chat-ink)" }}
                        >
                          {streamError}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={onRetryLast}
                        className="h-8 px-3 rounded-lg border text-[12px] font-medium hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                        style={{
                          borderColor: "var(--accent)",
                          color: "var(--accent)",
                        }}
                      >
                        Retry
                      </button>
                      <button
                        type="button"
                        onClick={onDismissError}
                        className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                        style={{ color: "var(--chat-ink-secondary)" }}
                        title="Dismiss error"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </ChatHistoryBoundary>
          )}
        </div>
      </div>

      {/* Scroll-to-bottom floating button */}
      {showScrollToBottom && (
        <div className="pointer-events-none absolute left-0 right-0 bottom-[132px] flex justify-center z-20">
          <button
            type="button"
            onClick={() => scrollToBottom(true)}
            className="pointer-events-auto h-8 px-3 rounded-full border flex items-center gap-1.5 text-[12px] font-medium cursor-pointer transition-opacity hover:opacity-95"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--chat-border-strong)",
              color: "var(--chat-ink)",
              boxShadow: "var(--chat-shadow)",
            }}
          >
            <ArrowDown className="w-3.5 h-3.5 stroke-[2]" />
            <span>Latest</span>
          </button>
        </div>
      )}
    </>
  );
}
