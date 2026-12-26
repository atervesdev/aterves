import { Component, useCallback, useEffect, useMemo, useRef, useState, type ErrorInfo, type ReactNode } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { open as openFileDialog } from "@tauri-apps/plugin-dialog";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Brain,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  FolderSearch,
  Image as ImageIcon,
  MessageSquarePlus,
  PanelLeft,
  Paperclip,
  Pencil,
  Pin,
  RefreshCw,
  RotateCw,
  Search,
  Settings2,
  Sparkles,
  Square,
  StickyNote,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import type { Dictionary, Locale } from "../../core/i18n";
import { isTauriRuntime } from "../../core/ipc";
import type { WorkspaceItem } from "../../core/types";
import { Dropdown } from "../../core/ui";
import {
  notifyError,
  notifySuccess,
  notifyWarning,
} from "../../core/notifications";
import { readWorkspaceFilePreview } from "../explorer/api";
import {
  cancelAiStream,
  deriveChatTitle,
  deleteAiMessage,
  fetchAiModels,
  generateAiChatTitle,
  inspectAiModel,
  listAiMessages,
  saveAiMessage,
  streamAiChat,
  truncateAiMessagesFrom,
  updateAiMessage,
} from "./api";
import { MarkdownMessage } from "./MarkdownMessage";
import {
  ATERVES_AI_TOOLS,
  buildAiToolsSystemAddendum,
  executeAiToolCall,
  getEffectiveAiTools,
} from "./tools";
import {
  composeEffectiveSystemPrompt,
  parseAiAttachments,
  parseAiParams,
  parseAiToolCalls,
  parseAiUsage,
  type AiAttachment,
  type AiChatDto,
  type AiGenParams,
  type AiMessageDto,
  type AiModelCapabilities,
  type AiModelInfo,
  type AiSettingsConfig,
  type AiStreamEventPayload,
  type AiToolCall,
} from "./types";

interface AiChatPaneProps {
  t: Dictionary;
  locale: Locale;
  bilingual: boolean;
  aiSettings: AiSettingsConfig;
  workspaceId: string;
  workspaceName: string;
  activeRelDir: string;
  chats: AiChatDto[];
  activeChatId: string | null;
  workspaceItems: WorkspaceItem[];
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
  onDeleteChat: (id: string) => Promise<void>;
  onRefreshChats: () => Promise<void>;
  onSaveToNote: (title: string, content: string) => Promise<void>;
  onExportChatToWorkspace: (title: string, markdown: string) => Promise<void>;
  onSaveDefaults: (patch: Partial<AiSettingsConfig>) => void;
  onOpenAiSettings: () => void;
  onOpenWorkspaceFile?: (relPath: string) => void;
  onLocateWorkspaceFile?: (relPath: string) => void;
  onRevealWorkspaceFile?: (relPath: string) => void;
  isActive?: boolean;
  onFocusAiTab?: (chatId: string) => void;
}

class ChatHistoryBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Failed to render saved AI chat history:", error, info.componentStack);
  }

  render() {
    if (this.state.failed) {
      return <div className="px-4 py-3 rounded-lg border text-xs" style={{ borderColor: "var(--chat-border)", color: "var(--chat-ink-muted)" }}>Some saved messages could not be displayed. The rest of Aterves is still available.</div>;
    }
    return this.props.children;
  }
}

const IMAGE_EXTS = new Set(["png", "jpg", "jpeg", "webp", "gif", "bmp"]);
const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function formatTime(unixSec: number): string {
  if (!unixSec) return "";
  const d = new Date(unixSec * 1000);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const pad = (n: number) => String(n).padStart(2, "0");
  if (sameDay) return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return `${SHORT_MONTHS[d.getMonth()]} ${d.getDate()}`;
}

function formatToolLabel(name?: string): string {
  if (!name) return "Tool";
  const map: Record<string, string> = {
    search_files: "Search files",
    read_file: "Read file",
    tag_file: "Tag file",
    list_tags: "List tags",
  };
  if (map[name]) return map[name];
  return name.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatProviderLabel(mode: string): string {
  if (mode === "ollama") return "Ollama";
  if (mode === "openai") return "OpenAI";
  if (mode === "openai-extended") return "OpenAI Compatible";
  return mode;
}

function formatCtxShort(n: number): string {
  return n >= 1024 ? `${Math.round(n / 1024)}K` : String(n);
}

function formatWordCount(text: string): string {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  if (words <= 1) return `${text.trim().length} chars`;
  return `${words} words`;
}

function ReasoningBlock({
  reasoning,
  streaming,
}: {
  reasoning: string;
  streaming?: boolean;
}) {
  const [open, setOpen] = useState(Boolean(streaming));
  const bodyRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (streaming) setOpen(true);
  }, [streaming]);

  useEffect(() => {
    if (streaming && open && bodyRef.current) {
      bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
    }
  }, [reasoning, streaming, open]);

  if (!reasoning.trim()) return null;

  return (
    <div
      className="mb-3.5 border rounded-xl overflow-hidden"
      style={{
        borderColor: "var(--chat-border)",
        backgroundColor: "var(--chat-card-bg)",
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full h-9 px-3.5 flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] cursor-pointer select-none transition-colors"
      >
        <span className="flex items-center gap-2 min-w-0">
          {open ? (
            <ChevronDown className="w-3.5 h-3.5 stroke-[1.8] shrink-0" style={{ color: "var(--chat-ink-muted)" }} />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 stroke-[1.8] shrink-0" style={{ color: "var(--chat-ink-muted)" }} />
          )}
          <Brain
            className={`w-3.5 h-3.5 stroke-[1.7] shrink-0 ${streaming ? "animate-pulse" : ""}`}
            style={{ color: "var(--accent)" }}
          />
          <span
            className="text-[12px] font-medium"
            style={{ color: "var(--chat-ink-secondary)" }}
          >
            {streaming ? "Thinking…" : "Thought process"}
          </span>
        </span>
        <span
          className="text-[11px] shrink-0"
          style={{ color: "var(--chat-ink-muted)" }}
        >
          {formatWordCount(reasoning)}
        </span>
      </button>

      {open && (
        <div
          ref={bodyRef}
          className="px-4 py-3 border-t text-[12.5px] font-normal leading-[1.68] whitespace-pre-wrap break-words max-h-[300px] overflow-y-auto select-text"
          style={{
            borderColor: "var(--chat-border)",
            color: "var(--chat-ink-secondary)",
          }}
        >
          {reasoning}
        </div>
      )}
    </div>
  );
}

function ToolCallsBlock({ toolCalls }: { toolCalls: AiToolCall[] }) {
  const [open, setOpen] = useState(false);
  if (toolCalls.length === 0) return null;

  return (
    <div
      className="mb-3 border rounded-xl overflow-hidden"
      style={{
        borderColor: "var(--chat-border)",
        backgroundColor: "var(--chat-card-bg)",
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full h-9 px-3.5 flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] cursor-pointer select-none transition-colors"
      >
        <span className="flex items-center gap-2 min-w-0">
          {open ? (
            <ChevronDown className="w-3.5 h-3.5 stroke-[1.8] shrink-0" style={{ color: "var(--chat-ink-muted)" }} />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 stroke-[1.8] shrink-0" style={{ color: "var(--chat-ink-muted)" }} />
          )}
          <Wrench className="w-3.5 h-3.5 stroke-[1.7] shrink-0" style={{ color: "var(--accent)" }} />
          <span
            className="text-[12px] font-medium truncate"
            style={{ color: "var(--chat-ink-secondary)" }}
          >
            Used {toolCalls.map((tc) => formatToolLabel(tc.name)).join(", ")}
          </span>
        </span>
        <span className="text-[11px] shrink-0" style={{ color: "var(--chat-ink-muted)" }}>
          {toolCalls.length} {toolCalls.length === 1 ? "call" : "calls"}
        </span>
      </button>

      {open && (
        <div
          className="px-4 py-2.5 border-t space-y-2 font-mono-tech text-[11.5px] leading-[1.55] max-h-[240px] overflow-y-auto select-text"
          style={{ borderColor: "var(--chat-border)", color: "var(--chat-ink-secondary)" }}
        >
          {toolCalls.map((tc) => (
            <div key={tc.id} className="break-all">
              <span className="font-medium" style={{ color: "var(--accent)" }}>{tc.name}</span>
              <span style={{ color: "var(--chat-ink-muted)" }}>({tc.arguments})</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

interface ToolFileCardItem {
  relPath: string;
  name: string;
  ext?: string;
  category?: string;
  size?: string;
  modified?: string;
  tags?: string[];
  note?: string;
  snippet?: string;
}

function ToolResultRow({
  msg,
  onOpenFile,
  onLocateFile,
  onRevealFile,
  onAttachFile,
}: {
  msg: AiMessageDto;
  onOpenFile?: (relPath: string) => void;
  onLocateFile?: (relPath: string) => void;
  onRevealFile?: (relPath: string) => void;
  onAttachFile?: (relPath: string) => void;
}) {
  const [open, setOpen] = useState(false);

  const { summary, fileItems } = useMemo(() => {
    try {
      const parsed = JSON.parse(msg.content) as Record<string, unknown>;
      if (typeof parsed.error === "string") {
        return { summary: `Error: ${parsed.error}`, fileItems: [] as ToolFileCardItem[] };
      }
      if (parsed.applied === true && typeof parsed.relPath === "string") {
        const tags = Array.isArray(parsed.tags)
          ? parsed.tags.filter((t): t is string => typeof t === "string")
          : [];
        const name = parsed.relPath.split("/").pop() || parsed.relPath;
        return {
          summary: `Tagged ${parsed.relPath} (${tags.length} tags)`,
          fileItems: [
            {
              relPath: parsed.relPath,
              name,
              tags,
              note: typeof parsed.note === "string" ? parsed.note : undefined,
            },
          ],
        };
      }
      if (parsed.skipped === true && typeof parsed.relPath === "string") {
        return { summary: `Skipped ${parsed.relPath}`, fileItems: [] as ToolFileCardItem[] };
      }
      if (typeof parsed.count === "number") {
        const rawFiles = Array.isArray(parsed.files) ? parsed.files : [];
        const mapped: ToolFileCardItem[] = rawFiles
          .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === "object"))
          .filter((f) => typeof f.relPath === "string")
          .map((f) => ({
            relPath: f.relPath as string,
            name:
              typeof f.name === "string"
                ? f.name
                : (f.relPath as string).split("/").pop() || (f.relPath as string),
            ext: typeof f.ext === "string" ? f.ext : undefined,
            category: typeof f.category === "string" ? f.category : undefined,
            size: typeof f.size === "string" ? f.size : undefined,
            modified: typeof f.modified === "string" ? f.modified : undefined,
            tags: Array.isArray(f.tags)
              ? f.tags.filter((t): t is string => typeof t === "string")
              : undefined,
            note: typeof f.note === "string" ? f.note : undefined,
            snippet: typeof f.snippet === "string" ? f.snippet : undefined,
          }));
        return {
          summary: `Found ${parsed.count} file${parsed.count === 1 ? "" : "s"}`,
          fileItems: mapped,
        };
      }
      if (typeof parsed.relPath === "string") {
        const name =
          typeof parsed.name === "string"
            ? parsed.name
            : parsed.relPath.split("/").pop() || parsed.relPath;
        return {
          summary: `Read ${parsed.relPath}`,
          fileItems: [
            {
              relPath: parsed.relPath,
              name,
              category: typeof parsed.category === "string" ? parsed.category : undefined,
              modified: typeof parsed.modified === "string" ? parsed.modified : undefined,
              tags: Array.isArray(parsed.tags)
                ? parsed.tags.filter((t): t is string => typeof t === "string")
                : undefined,
              note: typeof parsed.note === "string" ? parsed.note : undefined,
            },
          ],
        };
      }
      if (Array.isArray(parsed.tags)) {
        return {
          summary: `${parsed.tags.length} workspace tags`,
          fileItems: [] as ToolFileCardItem[],
        };
      }
    } catch {
      // fallback
    }
    return { summary: `${msg.content.length} chars`, fileItems: [] as ToolFileCardItem[] };
  }, [msg.content]);

  return (
    <div
      className="border rounded-xl overflow-hidden"
      style={{
        borderColor: "var(--chat-border)",
        backgroundColor: "var(--chat-card-bg)",
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full h-9 px-3.5 flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] cursor-pointer select-none transition-colors"
      >
        <span className="flex items-center gap-2 min-w-0">
          {open ? (
            <ChevronDown className="w-3.5 h-3.5 stroke-[1.8] shrink-0" style={{ color: "var(--chat-ink-muted)" }} />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 stroke-[1.8] shrink-0" style={{ color: "var(--chat-ink-muted)" }} />
          )}
          <Wrench className="w-3.5 h-3.5 stroke-[1.6] shrink-0" style={{ color: "var(--chat-ink-muted)" }} />
          <span
            className="text-[12px] font-medium shrink-0"
            style={{ color: "var(--chat-ink)" }}
          >
            {formatToolLabel(msg.toolName)}
          </span>
          <span
            className="text-[12px] truncate"
            style={{ color: "var(--chat-ink-muted)" }}
          >
            · {summary}
          </span>
        </span>
      </button>

      {fileItems.length > 0 && (
        <div
          className="border-t divide-y"
          style={{ borderColor: "var(--chat-border)", backgroundColor: "var(--bg-elevated)" }}
        >
          {fileItems.slice(0, 8).map((item) => {
            const desc = item.note || item.snippet;
            return (
              <div
                key={item.relPath}
                className="px-3.5 py-2.5 flex items-start justify-between gap-3 hover:bg-[var(--bg-hover)] transition-colors"
                style={{ borderColor: "var(--chat-border)" }}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 min-w-0 flex-wrap">
                    {item.category === "image" ? (
                      <ImageIcon className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--accent)" }} />
                    ) : (
                      <FileText className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--accent)" }} />
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenFile?.(item.relPath)}
                      className="text-[13px] font-medium truncate text-left hover:underline cursor-pointer"
                      style={{ color: "var(--chat-ink)" }}
                      title={`Open ${item.relPath}`}
                    >
                      {item.name}
                    </button>
                    {item.ext && (
                      <span
                        className="font-mono-tech text-[10.5px] uppercase px-1.5 py-0.5 border rounded-md shrink-0"
                        style={{
                          borderColor: "var(--chat-border)",
                          color: "var(--chat-ink-muted)",
                          backgroundColor: "var(--chat-card-bg)",
                        }}
                      >
                        {item.ext}
                      </span>
                    )}
                    {item.size && (
                      <span className="text-[11px] shrink-0" style={{ color: "var(--chat-ink-muted)" }}>
                        {item.size}
                      </span>
                    )}
                    {item.modified && (
                      <span className="text-[11px] shrink-0" style={{ color: "var(--chat-ink-muted)" }}>
                        · {item.modified}
                      </span>
                    )}
                  </div>

                  {item.relPath !== item.name && (
                    <div
                      className="font-mono-tech text-[11px] truncate mt-0.5"
                      style={{ color: "var(--chat-ink-muted)" }}
                    >
                      {item.relPath}
                    </div>
                  )}

                  {desc && (
                    <div
                      className="text-[12px] leading-[1.5] line-clamp-2 mt-1"
                      style={{ color: "var(--chat-ink-secondary)" }}
                    >
                      {desc}
                    </div>
                  )}

                  {item.tags && item.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-1.5">
                      {item.tags.slice(0, 6).map((tag) => (
                        <span
                          key={tag}
                          className="text-[11px] px-2 py-0.5 rounded-full"
                          style={{
                            backgroundColor: "var(--chat-card-bg)",
                            color: "var(--chat-ink-secondary)",
                            border: "1px solid var(--chat-border)",
                          }}
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0 pt-0.5">
                  {onOpenFile && (
                    <button
                      type="button"
                      onClick={() => onOpenFile(item.relPath)}
                      title="Open in Aterves"
                      className="h-7 px-2.5 flex items-center gap-1.5 border rounded-md text-[11.5px] font-medium hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                      style={{
                        borderColor: "var(--chat-border-strong)",
                        color: "var(--chat-ink)",
                      }}
                    >
                      <ExternalLink className="w-3 h-3 stroke-[1.7]" />
                      <span>Open</span>
                    </button>
                  )}
                  {onLocateFile && (
                    <button
                      type="button"
                      onClick={() => onLocateFile(item.relPath)}
                      title="Locate in Aterves Explorer"
                      className="h-7 w-7 flex items-center justify-center border rounded-md hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                      style={{
                        borderColor: "var(--chat-border)",
                        color: "var(--chat-ink-secondary)",
                      }}
                    >
                      <FolderSearch className="w-3.5 h-3.5 stroke-[1.6]" />
                    </button>
                  )}
                  {onRevealFile && (
                    <button
                      type="button"
                      onClick={() => onRevealFile(item.relPath)}
                      title="Reveal in File Explorer"
                      className="h-7 w-7 flex items-center justify-center border rounded-md hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                      style={{
                        borderColor: "var(--chat-border)",
                        color: "var(--chat-ink-secondary)",
                      }}
                    >
                      <FolderOpen className="w-3.5 h-3.5 stroke-[1.6]" />
                    </button>
                  )}
                  {onAttachFile && (
                    <button
                      type="button"
                      onClick={() => onAttachFile(item.relPath)}
                      title="Attach to chat"
                      className="h-7 w-7 flex items-center justify-center border rounded-md hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                      style={{
                        borderColor: "var(--chat-border)",
                        color: "var(--chat-ink-secondary)",
                      }}
                    >
                      <Paperclip className="w-3.5 h-3.5 stroke-[1.6]" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          {fileItems.length > 8 && (
            <div
              className="px-3.5 py-2 text-[11.5px]"
              style={{ color: "var(--chat-ink-muted)" }}
            >
              +{fileItems.length - 8} more files (click header above to inspect raw JSON)
            </div>
          )}
        </div>
      )}

      {open && (
        <pre
          className="px-4 py-3 border-t font-mono-tech text-[11.5px] leading-[1.55] whitespace-pre-wrap break-words max-h-[240px] overflow-y-auto select-text"
          style={{ borderColor: "var(--chat-border)", color: "var(--chat-ink-secondary)" }}
        >
          {msg.content}
        </pre>
      )}
    </div>
  );
}

const STARTER_PROMPTS = [
  "Find recent files in this workspace and list any that are missing tags.",
  "Find me an invoice or receipt from the past week and summarize it.",
  "Help me brainstorm a structured outline for a creative project brief.",
];

export function AiChatPane({
  t,
  aiSettings,
  workspaceId,
  workspaceName,
  activeRelDir,
  chats,
  activeChatId,
  workspaceItems,
  onWorkspaceMutated,
  onStreamingChange,
  onSelectChat,
  onCreateChat,
  onUpdateChat,
  onDeleteChat,
  onRefreshChats,
  onSaveToNote,
  onExportChatToWorkspace,
  onSaveDefaults,
  onOpenAiSettings,
  onOpenWorkspaceFile,
  onLocateWorkspaceFile,
  onRevealWorkspaceFile,
  isActive = true,
  onFocusAiTab,
}: AiChatPaneProps) {
  const isActiveRef = useRef(isActive);
  isActiveRef.current = isActive;
  const onFocusAiTabRef = useRef(onFocusAiTab);
  onFocusAiTabRef.current = onFocusAiTab;
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [showScrollToBottom, setShowScrollToBottom] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [messages, setMessages] = useState<AiMessageDto[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);

  // Provider models
  const [models, setModels] = useState<AiModelInfo[]>([]);
  const [modelsOk, setModelsOk] = useState<boolean | null>(null);
  const [loadingModels, setLoadingModels] = useState(false);

  // Active chat model + live global AI settings
  const [chatModel, setChatModel] = useState(aiSettings.defaultModel);
  const systemPrompt = aiSettings.defaultSystemPrompt;
  const params = aiSettings.defaultParams;

  // Title rename state
  const [renamingChatId, setRenamingChatId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const manuallyRenamedChatIdsRef = useRef<Set<string>>(new Set());

  // Composer state
  const [draft, setDraft] = useState("");
  const [attachments, setAttachments] = useState<AiAttachment[]>([]);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [attachQuery, setAttachQuery] = useState("");

  // Streaming state
  const [streaming, setStreaming] = useState(false);
  const [streamingContent, setStreamingContent] = useState("");
  const [streamingReasoning, setStreamingReasoning] = useState("");
  const [activeToolStatus, setActiveToolStatus] = useState<string | null>(null);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [toolsEnabled, setToolsEnabled] = useState(true);
  const [modelCaps, setModelCaps] = useState<AiModelCapabilities | null>(null);
  const activeStreamIdRef = useRef<string | null>(null);
  const cancelRequestedRef = useRef(false);
  const requestInFlightRef = useRef(false);
  const activeChatIdRef = useRef<string | null>(null);

  useEffect(() => {
    onStreamingChange?.(streaming);
    return () => {
      if (streaming) onStreamingChange?.(false);
    };
  }, [streaming, onStreamingChange]);

  // Per-message editing / feedback state
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editMsgDraft, setEditMsgDraft] = useState("");
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [savedNoteMsgId, setSavedNoteMsgId] = useState<string | null>(null);
  const [exported, setExported] = useState(false);

  // Refs for scroll & debounced chat-config persistence
  const scrollRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const saveConfigTimerRef = useRef<number | null>(null);
  const stickToBottomRef = useRef(true);

  const lastAssistantMsgId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "assistant") return messages[i].id;
    }
    return null;
  }, [messages]);

  const filteredChats = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return chats;
    return chats.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.lastPreview.toLowerCase().includes(q) ||
        c.model.toLowerCase().includes(q)
    );
  }, [chats, searchQuery]);

  const activeChat = useMemo(() => {
    if (activeChatId) {
      const found = chats.find((c) => c.id === activeChatId);
      if (found) return found;
    }
    return null;
  }, [activeChatId, chats]);

  activeChatIdRef.current = activeChat?.id ?? null;

  // Fetch available models from provider
  const refreshModels = useCallback(async () => {
    setLoadingModels(true);
    try {
      const res = await fetchAiModels(
        aiSettings.baseUrl,
        aiSettings.apiKey,
        aiSettings.providerMode
      );
      setModelsOk(res.ok);
      setModels(res.models);
      if (res.ok && res.models.length > 0) {
        setChatModel((prev) =>
          prev && res.models.some((m) => m.id === prev)
            ? prev
            : res.models.some((m) => m.id === aiSettings.defaultModel)
            ? aiSettings.defaultModel
            : res.models[0].id
        );
      }
    } catch {
      setModelsOk(false);
    } finally {
      setLoadingModels(false);
    }
  }, [aiSettings.baseUrl, aiSettings.apiKey, aiSettings.providerMode, aiSettings.defaultModel]);

  useEffect(() => {
    void refreshModels();
  }, [refreshModels]);

  // Inspect active model capabilities (vision / tools / thinking)
  useEffect(() => {
    const target = (chatModel || aiSettings.defaultModel).trim();
    if (!target) {
      setModelCaps(null);
      return;
    }
    let cancelled = false;
    void inspectAiModel(
      aiSettings.baseUrl,
      aiSettings.apiKey,
      aiSettings.providerMode,
      target
    ).then((caps) => {
      if (!cancelled) setModelCaps(caps);
    });
    return () => {
      cancelled = true;
    };
  }, [chatModel, aiSettings.defaultModel, aiSettings.baseUrl, aiSettings.apiKey, aiSettings.providerMode]);

  // Load messages and per-chat config whenever activeChat changes
  useEffect(() => {
    setStreamError(null);
    setEditingMsgId(null);
    stickToBottomRef.current = true;
    setShowScrollToBottom(false);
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
          // Normalize the complete IPC payload before it reaches message renderers.
          // Older database rows or partially migrated data may omit fields that the
          // UI assumes are strings/numbers.
          const asString = (value: unknown) => typeof value === "string" ? value : "";
          const safeRows: AiMessageDto[] = Array.isArray(rows)
            ? rows.flatMap((row, index) => {
                if (!row || typeof row !== "object" || typeof row.id !== "string" || typeof row.content !== "string") return [];
                const role = row.role === "user" || row.role === "system" || row.role === "tool" ? row.role : "assistant";
                return [{
                  id: row.id || `history-${index}`,
                  chatId: asString(row.chatId) || activeChat.id,
                  role,
                  content: row.content,
                  reasoning: asString(row.reasoning),
                  attachmentsJson: asString(row.attachmentsJson),
                  model: asString(row.model),
                  usageJson: asString(row.usageJson),
                  toolCallsJson: asString(row.toolCallsJson),
                  toolCallId: asString(row.toolCallId),
                  toolName: asString(row.toolName),
                  createdAt: typeof row.createdAt === "number" && Number.isFinite(row.createdAt) ? row.createdAt : 0,
                }];
              })
            : [];
          setMessages(safeRows);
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

  // Refs for frame-batched live streaming updates
  const pendingContentRef = useRef("");
  const pendingReasoningRef = useRef("");
  const flushRafRef = useRef<number | null>(null);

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

  const handleMessagesScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    stickToBottomRef.current = distanceFromBottom < 120;
    setShowScrollToBottom(distanceFromBottom > 180);
  }, []);

  const scrollToBottom = useCallback((smooth = true) => {
    const el = scrollRef.current;
    if (!el) return;
    stickToBottomRef.current = true;
    setShowScrollToBottom(false);
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  }, []);

  // Auto-scroll smoothly when near bottom (never fights user reading earlier messages)
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (stickToBottomRef.current || distanceFromBottom < 140) {
      el.scrollTop = el.scrollHeight;
      setShowScrollToBottom(false);
    }
  }, [messages.length, streamingContent, streamingReasoning, streaming]);

  // Persist per-chat settings (debounced)
  const persistChatConfig = useCallback(
    (nextModel: string, nextSys: string, nextParams: AiGenParams) => {
      if (!activeChat) return;
      if (saveConfigTimerRef.current) {
        window.clearTimeout(saveConfigTimerRef.current);
      }
      const chatSnapshot = activeChat;
      saveConfigTimerRef.current = window.setTimeout(() => {
        saveConfigTimerRef.current = null;
        void onUpdateChat(
          chatSnapshot.id,
          chatSnapshot.title,
          nextModel,
          nextSys,
          nextParams,
          chatSnapshot.pinned
        );
      }, 320);
    },
    [activeChat, onUpdateChat]
  );

  const handleModelChange = (nextModel: string) => {
    setChatModel(nextModel);
    persistChatConfig(nextModel, systemPrompt, params);
  };

  // Auto-resize composer textarea
  useEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(200, Math.max(44, el.scrollHeight))}px`;
  }, [draft]);

  // Core streaming runner given a chat + message history
  const runGeneration = useCallback(
    async (
      chat: AiChatDto,
      historyMessages: AiMessageDto[],
      overrideModel?: string,
      overrideSystem?: string,
      overrideParams?: AiGenParams
    ) => {
      const targetModel = (overrideModel ?? chatModel ?? aiSettings.defaultModel).trim();
      if (!targetModel) {
        const msg = "No model selected. Pick a model or configure one in AI Settings.";
        setStreamError(msg);
        notifyError("AI model not configured", msg, {
          category: "ai",
          source: "PLG.13 AI",
          workspaceId,
          actions: [
            {
              label: "AI SETTINGS",
              accent: true,
              run: () => onOpenAiSettings(),
            },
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
      const useTools = Boolean(toolsEnabled && workspaceId && aiSettings.enabledTools.length > 0);

      const baseSystemPrompt = composeEffectiveSystemPrompt(sysPrompt, aiSettings);
      const effectiveSystemPrompt = useTools
        ? [
            baseSystemPrompt,
            buildAiToolsSystemAddendum({
              workspaceName,
              activeRelDir,
              supportsVision,
            }),
          ]
            .filter(Boolean)
            .join("\n\n")
        : baseSystemPrompt;

      const toInputMessage = (m: AiMessageDto) => {
        const rawAtts = parseAiAttachments(m.attachmentsJson);
        const filteredAtts = supportsVision
          ? rawAtts
          : rawAtts.filter((a) => a.kind !== "image");
        return {
          role: m.role,
          content: m.content,
          attachments: filteredAtts,
          toolCalls: parseAiToolCalls(m.toolCallsJson),
          toolCallId: m.toolCallId || undefined,
          toolName: m.toolName || undefined,
        };
      };

      const workingMessages: {
        role: string;
        content: string;
        attachments: AiAttachment[];
        toolCalls?: AiToolCall[];
        toolCallId?: string;
        toolName?: string;
      }[] = [];

      if (effectiveSystemPrompt) {
        workingMessages.push({
          role: "system",
          content: effectiveSystemPrompt,
          attachments: [],
        });
      }

      for (const m of historyMessages) {
        workingMessages.push(toInputMessage(m));
      }

      setActiveToolStatus(null);

      const MAX_TOOL_ROUNDS = 6;
      let finalAssistantText = "";
      let wasAborted = false;

        for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
          const streamId = `stream-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
          activeStreamIdRef.current = streamId;
          if (cancelRequestedRef.current) { wasAborted = true; break; }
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
              tools: useTools
                ? getEffectiveAiTools().filter(
                    (tool) =>
                      aiSettings.enabledTools.includes(tool.function.name) ||
                      !ATERVES_AI_TOOLS.some((core) => core.function.name === tool.function.name)
                  )
                : [],
            },
            (payload: AiStreamEventPayload) => {
              if (!payload || payload.streamId !== activeStreamIdRef.current) return;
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

          const finalContent = done.content;
          const finalReasoning = done.reasoning;
          const toolCalls = done.toolCalls ?? [];

          if (toolCalls.length > 0 && useTools && !done.aborted) {
            const savedToolCallMsg = await saveAiMessage(
              chat.id,
              "assistant",
              finalContent,
              finalReasoning,
              "[]",
              targetModel,
              JSON.stringify(done.usage ?? {}),
              { toolCallsJson: JSON.stringify(toolCalls) }
            );
            if (activeChatIdRef.current === chat.id) {
              setMessages((prev) => [...prev, savedToolCallMsg]);
            }
            workingMessages.push({
              role: "assistant",
              content: finalContent,
              attachments: [],
              toolCalls,
            });

            const pendingImageAttachments: AiAttachment[] = [];

            for (const tc of toolCalls) {
              if (cancelRequestedRef.current) { wasAborted = true; break; }
              setActiveToolStatus(`Running ${formatToolLabel(tc.name)}…`);
              const res = await executeAiToolCall(tc, {
                workspaceId,
                supportsVision,
                onWorkspaceMutated,
              });
              if (cancelRequestedRef.current) { wasAborted = true; break; }
              try {
                const parsedTool = JSON.parse(res.content);
                if (parsedTool && typeof parsedTool.error === "string") {
                  notifyWarning(`AI tool error: ${formatToolLabel(tc.name)}`, {
                    category: "ai",
                    source: "PLG.13 AI",
                    workspaceId,
                    message: parsedTool.error,
                    detail: `Tool: ${tc.name}\nArgs: ${tc.arguments}\nError: ${parsedTool.error}`,
                  });
                }
              } catch {
                // ignore non-JSON tool result
              }
              if (res.imageAttachment && supportsVision) {
                pendingImageAttachments.push(res.imageAttachment);
              }
              const savedToolRes = await saveAiMessage(
                chat.id,
                "tool",
                res.content,
                "",
                "[]",
                targetModel,
                "{}",
                { toolCallId: tc.id, toolName: tc.name }
              );
              if (activeChatIdRef.current === chat.id) {
                setMessages((prev) => [...prev, savedToolRes]);
              }
              workingMessages.push({
                role: "tool",
                content: res.content,
                attachments: [],
                toolCallId: tc.id,
                toolName: tc.name,
              });
            }

            if (pendingImageAttachments.length > 0 && supportsVision) {
              workingMessages.push({
                role: "user",
                content:
                  "Here is the attached image returned by read_file so you can visually inspect it for your answer or tagging.",
                attachments: pendingImageAttachments,
              });
            }

            await onRefreshChats();
            continue;
          }

          if (finalContent.trim() || finalReasoning.trim()) {
            finalAssistantText = finalContent;
            const saved = await saveAiMessage(
              chat.id,
              "assistant",
              finalContent,
              finalReasoning,
              "[]",
              targetModel,
              JSON.stringify(done.usage ?? {})
            );
            if (activeChatIdRef.current === chat.id) {
              setMessages((prev) => [...prev, saved]);
            }
            await onRefreshChats();

            if (!wasAborted) {
              const snippet = (finalContent || finalReasoning)
                .replace(/\s+/g, " ")
                .trim()
                .slice(0, 110);
              const awayFromAi =
                !isActiveRef.current ||
                document.hidden ||
                activeChatIdRef.current !== chat.id;
              if (awayFromAi) notifySuccess("AI response ready", {
                category: "ai",
                source: `PLG.13 AI · ${targetModel}`,
                workspaceId,
                message: snippet
                  ? `${chat.title || "Chat"}: ${snippet}${snippet.length >= 110 ? "…" : ""}`
                  : chat.title || targetModel,
                durationMs: awayFromAi ? 5500 : 3200,
                actions:
                  awayFromAi && onFocusAiTabRef.current
                    ? [
                        {
                          label: "OPEN AI",
                          accent: true,
                          run: () => onFocusAiTabRef.current?.(chat.id),
                        },
                      ]
                    : undefined,
              });
            }
          }
          break;
        }

        // Silent background AI title summary after the first completed exchange
        const isFirstExchange =
          !wasAborted &&
          finalAssistantText.trim().length > 0 &&
          historyMessages.length === 1 &&
          historyMessages[0].role === "user" &&
          !manuallyRenamedChatIdsRef.current.has(chat.id);

        if (isFirstExchange) {
          const firstUserText = historyMessages[0].content;
          const chatSnapshot = chat;
          void generateAiChatTitle({
            baseUrl: aiSettings.baseUrl,
            apiKey: aiSettings.apiKey,
            providerMode: aiSettings.providerMode,
            model: targetModel,
            userMessage: firstUserText,
            assistantMessage: finalAssistantText,
          }).then((smartTitle) => {
            if (!smartTitle || manuallyRenamedChatIdsRef.current.has(chatSnapshot.id)) {
              return;
            }
            void onUpdateChat(
              chatSnapshot.id,
              smartTitle,
              targetModel,
              chatSnapshot.systemPrompt,
              genParams,
              chatSnapshot.pinned
            );
          });
        }
      } catch (err) {
        const msg = typeof err === "string" ? err : err instanceof Error ? err.message : String(err);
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
      scheduleStreamFlush,
      flushStreamBuffers,
    ]
  );

  const handleStopStream = () => {
    cancelRequestedRef.current = true;
    if (requestInFlightRef.current && activeStreamIdRef.current) {
      void cancelAiStream(activeStreamIdRef.current).catch((err) => {
        console.error("Failed to stop AI generation:", err);
      });
    }
  };

  const handleNewChat = async () => {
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
      setDraft("");
      setAttachments([]);
      setStreamError(null);
      window.setTimeout(() => composerRef.current?.focus(), 40);
    }
  };

  const handleSend = async (explicitText?: string) => {
    if (streaming) return;
    const text = (explicitText ?? draft).trim();
    if (!text && attachments.length === 0) return;
    stickToBottomRef.current = true;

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
      const nextTitle = deriveChatTitle(text || attachments[0]?.name || "New Chat");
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
    setDraft("");
    setAttachments([]);
    setAttachMenuOpen(false);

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
  };

  const handleRegenerate = async (msg: AiMessageDto) => {
    if (streaming || !activeChat) return;
    const idx = messages.findIndex((m) => m.id === msg.id);
    if (idx < 0) return;

    if (msg.role === "assistant") {
      await truncateAiMessagesFrom(activeChat.id, msg.id, true);
      const kept = messages.slice(0, idx);
      setMessages(kept);
      await onRefreshChats();
      if (kept.length > 0) {
        await runGeneration(activeChat, kept);
      }
    } else if (msg.role === "user") {
      await truncateAiMessagesFrom(activeChat.id, msg.id, false);
      const kept = messages.slice(0, idx + 1);
      setMessages(kept);
      await onRefreshChats();
      await runGeneration(activeChat, kept);
    }
  };

  const handleRetryLast = async () => {
    if (streaming || !activeChat || messages.length === 0) return;
    const last = messages[messages.length - 1];
    if (last.role === "assistant") {
      await handleRegenerate(last);
    } else {
      await runGeneration(activeChat, messages);
    }
  };

  const handleStartEditMessage = (msg: AiMessageDto) => {
    setEditingMsgId(msg.id);
    setEditMsgDraft(msg.content);
  };

  const handleSaveEditMessage = async (msg: AiMessageDto, resend: boolean) => {
    if (!activeChat) return;
    const nextText = editMsgDraft.trim();
    if (!nextText) return;

    const updated = await updateAiMessage(msg.id, nextText, msg.reasoning);
    setEditingMsgId(null);

    if (resend && msg.role === "user") {
      await truncateAiMessagesFrom(activeChat.id, msg.id, false);
      const idx = messages.findIndex((m) => m.id === msg.id);
      const kept = [...messages.slice(0, idx), updated];
      setMessages(kept);
      await onRefreshChats();
      await runGeneration(activeChat, kept);
    } else {
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? updated : m)));
      await onRefreshChats();
    }
  };

  const handleDeleteMessage = async (msg: AiMessageDto) => {
    await deleteAiMessage(msg.id);
    setMessages((prev) => prev.filter((m) => m.id !== msg.id));
    await onRefreshChats();
  };

  const handleCopyMessage = (msg: AiMessageDto) => {
    void navigator.clipboard?.writeText(msg.content);
    setCopiedMsgId(msg.id);
    window.setTimeout(() => {
      setCopiedMsgId((prev) => (prev === msg.id ? null : prev));
    }, 1400);
  };

  const handleSaveMessageToNote = async (msg: AiMessageDto) => {
    const title = activeChat
      ? `${activeChat.title} — AI`
      : deriveChatTitle(msg.content);
    await onSaveToNote(title, msg.content);
    setSavedNoteMsgId(msg.id);
    window.setTimeout(() => {
      setSavedNoteMsgId((prev) => (prev === msg.id ? null : prev));
    }, 1500);
  };

  const handleExportChat = async () => {
    if (!activeChat || messages.length === 0) return;
    const lines: string[] = [
      `# ${activeChat.title}`,
      "",
      `- **Model:** \`${chatModel || activeChat.model}\``,
      `- **Exported:** ${new Date().toISOString()}`,
      "",
      "---",
      "",
    ];
    for (const m of messages) {
      lines.push(`## ${m.role === "user" ? "User" : `Assistant (${m.model || chatModel})`}`);
      lines.push("");
      if (m.reasoning.trim()) {
        lines.push("<details><summary>Thinking Process</summary>");
        lines.push("");
        lines.push(m.reasoning.trim());
        lines.push("");
        lines.push("</details>");
        lines.push("");
      }
      lines.push(m.content);
      lines.push("");
    }
    await onExportChatToWorkspace(activeChat.title, lines.join("\n"));
    setExported(true);
    window.setTimeout(() => setExported(false), 1600);
  };

  const handlePickDiskFile = async () => {
    if (!isTauriRuntime()) return;
    setAttachMenuOpen(false);
    const picked = await openFileDialog({
      multiple: true,
      directory: false,
      title: "Attach file or image to chat",
    });
    if (!picked) return;
    const paths = Array.isArray(picked) ? picked : [picked];
    const added: AiAttachment[] = paths.map((p) => {
      const name = p.split(/[\\/]/).pop() || p;
      const ext = name.includes(".") ? name.split(".").pop()!.toLowerCase() : "";
      return {
        kind: IMAGE_EXTS.has(ext) ? "image" : "file",
        name,
        path: p,
      };
    });
    setAttachments((prev) => {
      const existing = new Set(prev.map((a) => a.path));
      return [...prev, ...added.filter((a) => !existing.has(a.path))];
    });
  };

  const attachableWorkspaceFiles = useMemo(() => {
    const q = attachQuery.trim().toLowerCase();
    return workspaceItems
      .filter((it) => it.category === "code" || it.category === "text" || it.category === "image")
      .filter((it) => !q || it.name.toLowerCase().includes(q))
      .slice(0, 24);
  }, [workspaceItems, attachQuery]);

  const handleCommitRename = async (chat: AiChatDto) => {
    const next = renameDraft.trim();
    setRenamingChatId(null);
    if (!next || next === chat.title) return;
    manuallyRenamedChatIdsRef.current.add(chat.id);
    await onUpdateChat(
      chat.id,
      next,
      chat.model,
      chat.systemPrompt,
      parseAiParams(chat.paramsJson, aiSettings.defaultParams),
      chat.pinned
    );
  };

  const modelChoices = useMemo(() => {
    const set = new Set<string>();
    const out: AiModelInfo[] = [];
    for (const m of models) {
      if (!set.has(m.id)) {
        set.add(m.id);
        out.push(m);
      }
    }
    if (chatModel && !set.has(chatModel)) {
      out.unshift({ id: chatModel, ownedBy: "custom" });
    }
    return out;
  }, [models, chatModel]);

  return (
    <section
      className="ai-chat-readable flex-1 min-w-0 flex overflow-hidden"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      {/* Collapsible Left Thread Rail */}
      <aside
        aria-hidden={!sidebarOpen}
        inert={!sidebarOpen || undefined}
        className="aterves-sidebar-shell shrink-0 overflow-hidden"
        style={{ width: sidebarOpen ? 264 : 0 }}
      >
        <div
          className={`w-[264px] h-full border-r flex flex-col overflow-hidden select-none ${
            sidebarOpen
              ? "aterves-sidebar-layer-enter opacity-100 translate-x-0 pointer-events-auto"
              : "aterves-sidebar-layer opacity-0 -translate-x-3 pointer-events-none"
          }`}
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--chat-border)",
          }}
        >
          {/* Sidebar Header */}
          <div
            className="h-[52px] shrink-0 px-3.5 border-b flex items-center justify-between gap-2"
            style={{ borderColor: "var(--chat-border)" }}
          >
            <span
              className="text-[14px] font-semibold tracking-[-0.01em] truncate"
              style={{ color: "var(--chat-ink)" }}
            >
              {t.aiTitle}
            </span>

            <button
              type="button"
              onClick={() => void handleNewChat()}
              className="h-8 px-2.5 rounded-lg border flex items-center gap-1.5 text-[12px] font-medium hover:opacity-90 cursor-pointer transition-colors shrink-0"
              style={{
                borderColor: "var(--accent)",
                backgroundColor: "var(--accent-soft)",
                color: "var(--accent)",
              }}
              title={t.aiNewChat}
            >
              <MessageSquarePlus className="w-3.5 h-3.5 stroke-[1.8]" />
              <span>{t.aiNewChat}</span>
            </button>
          </div>

          {/* Search Threads */}
          <div className="p-3 border-b" style={{ borderColor: "var(--chat-border)" }}>
            <div
              className="h-9 px-2.5 rounded-lg border flex items-center gap-2"
              style={{
                borderColor: "var(--chat-border-strong)",
                backgroundColor: "var(--bg-elevated)",
              }}
            >
              <Search
                className="w-3.5 h-3.5 stroke-[1.7] shrink-0"
                style={{ color: "var(--chat-ink-muted)" }}
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.aiSearchPlaceholder}
                className="flex-1 min-w-0 bg-transparent text-[12.5px] font-normal outline-none placeholder:text-[var(--chat-ink-muted)]"
                style={{ color: "var(--chat-ink)" }}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="w-5 h-5 flex items-center justify-center rounded-md hover:bg-[var(--bg-hover)] cursor-pointer"
                  style={{ color: "var(--chat-ink-muted)" }}
                  title="Clear search"
                >
                  <X className="w-3.5 h-3.5 stroke-[1.7]" />
                </button>
              )}
            </div>
          </div>

          {/* Thread List */}
          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {filteredChats.length === 0 ? (
              <div className="px-3 py-10 text-center">
                <div
                  className="text-[12.5px] leading-relaxed"
                  style={{ color: "var(--chat-ink-muted)" }}
                >
                  {chats.length === 0 ? t.aiEmptyThreads : "No matching chats"}
                </div>
              </div>
            ) : (
              filteredChats.map((chat) => {
                const active = activeChat?.id === chat.id;
                const isRenaming = renamingChatId === chat.id;
                return (
                  <div
                    key={chat.id}
                    onClick={() => {
                      if (!isRenaming && !streaming) onSelectChat(chat.id);
                    }}
                    className="group px-3 py-2.5 rounded-lg border transition-colors cursor-pointer hover:bg-[var(--bg-hover)]"
                    style={{
                      backgroundColor: active ? "var(--bg-elevated)" : "transparent",
                      borderColor: active ? "var(--chat-border-strong)" : "transparent",
                    }}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      {isRenaming ? (
                        <input
                          autoFocus
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          onBlur={() => void handleCommitRename(chat)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") void handleCommitRename(chat);
                            if (e.key === "Escape") setRenamingChatId(null);
                          }}
                          onClick={(e) => e.stopPropagation()}
                          className="flex-1 min-w-0 h-6 px-2 rounded-md border text-[12.5px] font-medium outline-none"
                          style={{
                            borderColor: "var(--accent)",
                            backgroundColor: "var(--bg-canvas)",
                            color: "var(--chat-ink)",
                          }}
                        />
                      ) : (
                        <div className="flex items-center gap-1.5 min-w-0">
                          {chat.pinned && (
                            <Pin
                              className="w-3 h-3 stroke-[1.8] shrink-0"
                              style={{ color: "var(--accent)" }}
                            />
                          )}
                          <span
                            className="text-[13px] leading-snug truncate"
                            style={{
                              color: active ? "var(--chat-ink)" : "var(--chat-ink-secondary)",
                              fontWeight: active ? 600 : 500,
                            }}
                          >
                            {chat.title}
                          </span>
                        </div>
                      )}

                      {!isRenaming && (
                        <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void onUpdateChat(
                                chat.id,
                                chat.title,
                                chat.model,
                                chat.systemPrompt,
                                parseAiParams(chat.paramsJson, aiSettings.defaultParams),
                                !chat.pinned
                              );
                            }}
                            className="w-6 h-6 flex items-center justify-center rounded-md hover:bg-[var(--bg-active)] cursor-pointer"
                            style={{
                              color: chat.pinned ? "var(--accent)" : "var(--chat-ink-muted)",
                            }}
                            title={chat.pinned ? "Unpin chat" : "Pin chat"}
                          >
                            <Pin className="w-3 h-3 stroke-[1.7]" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setRenamingChatId(chat.id);
                              setRenameDraft(chat.title);
                            }}
                            className="w-6 h-6 flex items-center justify-center rounded-md hover:bg-[var(--bg-active)] cursor-pointer"
                            style={{ color: "var(--chat-ink-muted)" }}
                            title="Rename chat"
                          >
                            <Pencil className="w-3 h-3 stroke-[1.7]" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (streaming && activeChat?.id === chat.id) handleStopStream();
                              void onDeleteChat(chat.id);
                            }}
                            className="w-6 h-6 flex items-center justify-center rounded-md hover:bg-[var(--bg-active)] cursor-pointer"
                            style={{ color: "var(--chat-ink-muted)" }}
                            title="Delete chat"
                          >
                            <Trash2 className="w-3 h-3 stroke-[1.7]" />
                          </button>
                        </div>
                      )}
                    </div>

                    {chat.lastPreview && (
                      <div
                        className="text-[11.5px] leading-snug truncate mt-1"
                        style={{ color: "var(--chat-ink-muted)" }}
                      >
                        {chat.lastPreview.replace(/\s+/g, " ").trim()}
                      </div>
                    )}

                    <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px]">
                      <span className="truncate" style={{ color: "var(--chat-ink-muted)" }}>
                        {chat.model || aiSettings.defaultModel}
                      </span>
                      <span className="shrink-0 tabular-nums" style={{ color: "var(--chat-ink-muted)" }}>
                        {formatTime(chat.updatedAt)}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Bottom Connection Strip */}
          <div
            className="px-3.5 py-2.5 border-t flex items-center justify-between gap-2 text-[11.5px]"
            style={{ borderColor: "var(--chat-border)" }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{
                  backgroundColor:
                    modelsOk === true
                      ? "var(--syn-string)"
                      : modelsOk === false
                      ? "var(--accent)"
                      : "var(--chat-ink-muted)",
                }}
              />
              <span className="truncate" style={{ color: "var(--chat-ink-secondary)" }}>
                {modelsOk === true
                  ? `${formatProviderLabel(aiSettings.providerMode)} · ${models.length} ${models.length === 1 ? "model" : "models"}`
                  : modelsOk === false
                  ? "Provider offline"
                  : "Checking…"}
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenAiSettings}
              className="text-[11.5px] font-medium hover:underline cursor-pointer shrink-0"
              style={{ color: "var(--chat-ink)" }}
            >
              Configure
            </button>
          </div>
        </div>
      </aside>

      {/* Center Conversation Stage */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden relative">
        {/* Top Control Bar */}
        <div
          className="h-[52px] shrink-0 px-4 border-b flex items-center justify-between gap-3 select-none"
          style={{
            borderColor: "var(--chat-border)",
            backgroundColor: "var(--bg-canvas)",
          }}
        >
          {/* Left: Sidebar Toggle + Model Picker + Refresh + Thinking */}
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              className="w-8 h-8 rounded-lg border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer transition-colors shrink-0"
              style={{
                borderColor: "var(--chat-border)",
                color: "var(--chat-ink-secondary)",
              }}
              title={sidebarOpen ? "Hide chat list" : "Show chat list"}
            >
              <PanelLeft className="w-4 h-4 stroke-[1.7]" />
            </button>

            <div className="flex items-center gap-1.5 min-w-0">
              <Dropdown
                variant="field"
                fullWidth={false}
                size="md"
                value={chatModel}
                disabled={streaming}
                title="Active Model"
                ariaLabel="Active Model"
                className="max-w-[270px]"
                triggerClassName="rounded-lg text-[12.5px] font-medium"
                options={modelChoices.map((m) => ({
                  value: m.id,
                  label: m.id,
                  hint: m.parameterSize || undefined,
                }))}
                onChange={handleModelChange}
              />

              <button
                type="button"
                onClick={() => void refreshModels()}
                disabled={loadingModels}
                className="w-8 h-8 rounded-lg border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-40 transition-colors shrink-0"
                style={{
                  borderColor: "var(--chat-border)",
                  color: "var(--chat-ink-secondary)",
                }}
                title="Refresh available models"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 stroke-[1.7] ${loadingModels ? "animate-spin" : ""}`}
                />
              </button>
            </div>

            {/* Quick Thinking Toggle */}
            <button
              type="button"
              onClick={() =>
                onSaveDefaults({
                  defaultParams: { ...params, think: !params.think },
                })
              }
              disabled={streaming}
              className="h-8 px-3 rounded-lg border flex items-center gap-1.5 text-[12px] font-medium cursor-pointer transition-colors disabled:opacity-40 shrink-0"
              style={{
                borderColor: params.think ? "var(--accent)" : "var(--chat-border)",
                backgroundColor: params.think ? "var(--accent-soft)" : "transparent",
                color: params.think ? "var(--accent)" : "var(--chat-ink-secondary)",
              }}
              title="Toggle model thinking / reasoning trace"
            >
              <Brain className="w-3.5 h-3.5 stroke-[1.75]" />
              <span>Thinking</span>
              <span
                className="w-1.5 h-1.5 rounded-full"
                style={{
                  backgroundColor: params.think ? "var(--accent)" : "var(--chat-border-strong)",
                }}
              />
            </button>
          </div>

          {/* Right: Tools Toggle + Export + Settings */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                const currentlyActive = toolsEnabled && aiSettings.enabledTools.length > 0;
                if (currentlyActive) {
                  setToolsEnabled(false);
                  onSaveDefaults?.({ enabledTools: [] });
                } else {
                  setToolsEnabled(true);
                  onSaveDefaults?.({
                    enabledTools: ATERVES_AI_TOOLS.map((tool) => tool.function.name),
                  });
                }
              }}
              className="h-8 px-3 rounded-lg border flex items-center gap-1.5 text-[12px] font-medium hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
              style={{
                borderColor: toolsEnabled && aiSettings.enabledTools.length > 0 ? "var(--accent)" : "var(--chat-border)",
                backgroundColor: toolsEnabled && aiSettings.enabledTools.length > 0 ? "var(--accent-soft)" : "transparent",
                color: toolsEnabled && aiSettings.enabledTools.length > 0 ? "var(--accent)" : "var(--chat-ink-secondary)",
              }}
              title={
                aiSettings.enabledTools.length === 0
                  ? "No tools enabled in Settings → AI Tool Access"
                  : toolsEnabled
                    ? `Workspace tools ON (${aiSettings.enabledTools.join(", ")}${modelCaps ? ` · vision: ${modelCaps.vision ? "yes" : "no"}` : ""})`
                    : "Workspace tools OFF — click to enable file search & auto-tagging"
              }
            >
              <Wrench className="w-3.5 h-3.5 stroke-[1.75]" />
              <span>Tools</span>
            </button>

            {activeChat && messages.length > 0 && (
              <button
                type="button"
                onClick={() => void handleExportChat()}
                className="h-8 px-3 rounded-lg border flex items-center gap-1.5 text-[12px] font-medium hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                style={{
                  borderColor: "var(--chat-border)",
                  color: exported ? "var(--accent)" : "var(--chat-ink-secondary)",
                }}
                title="Export chat transcript as Markdown into workspace"
              >
                {exported ? (
                  <Check className="w-3.5 h-3.5 stroke-[1.9]" />
                ) : (
                  <Download className="w-3.5 h-3.5 stroke-[1.7]" />
                )}
                <span>{exported ? "Exported" : "Export"}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenAiSettings}
              className="h-8 px-3 rounded-lg border flex items-center gap-1.5 text-[12px] font-medium hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
              style={{
                borderColor: "var(--chat-border-strong)",
                color: "var(--chat-ink-secondary)",
              }}
              title="Open AI & Models Settings (Parameters, Prompts & Personalization)"
            >
              <Settings2 className="w-3.5 h-3.5 stroke-[1.7]" />
              <span>Settings</span>
            </button>
          </div>
        </div>

        {/* Message Stream */}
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
                  <Sparkles className="w-3.5 h-3.5 stroke-[1.8]" style={{ color: "var(--accent)" }} />
                  <span>{formatProviderLabel(aiSettings.providerMode)}</span>
                  <span style={{ color: "var(--chat-ink-muted)" }}>·</span>
                  <span style={{ color: "var(--chat-ink)" }}>{chatModel || "No model selected"}</span>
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
                        onClick={() => void handleSend(prompt)}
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
                        onAttachFile={(relPath) => {
                          void (async () => {
                            try {
                              const preview = await readWorkspaceFilePreview(workspaceId, relPath, 512);
                              const ext = preview.ext.toLowerCase();
                              const kind: "image" | "file" =
                                preview.category === "image" || IMAGE_EXTS.has(ext) ? "image" : "file";
                              setAttachments((prev) =>
                                prev.some((a) => a.path === preview.path)
                                  ? prev
                                  : [...prev, { kind, name: preview.name, path: preview.path }]
                              );
                              composerRef.current?.focus();
                            } catch (err) {
                              console.error("Failed to attach workspace file:", err);
                            }
                          })();
                        }}
                      />
                    );
                  }

                  const isUser = msg.role === "user";
                  const isEditing = editingMsgId === msg.id;
                  const msgAttachments = parseAiAttachments(msg.attachmentsJson);
                  const msgToolCalls = parseAiToolCalls(msg.toolCallsJson);
                  const usage = parseAiUsage(msg.usageJson);
                  const isLatestAssistant = !isUser && msg.id === lastAssistantMsgId;

                  if (isUser) {
                    return (
                      <article
                        key={msg.id}
                        className="group flex flex-col items-end"
                      >
                        {isEditing ? (
                          <div className="w-full space-y-2.5">
                            <textarea
                              autoFocus
                              value={editMsgDraft}
                              onChange={(e) => setEditMsgDraft(e.target.value)}
                              rows={Math.min(12, Math.max(3, editMsgDraft.split("\n").length + 1))}
                              onKeyDown={(e) => {
                                if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                                  e.preventDefault();
                                  void handleSaveEditMessage(msg, true);
                                }
                                if (e.key === "Escape") setEditingMsgId(null);
                              }}
                              className="w-full p-3.5 rounded-xl border text-[13.5px] font-normal leading-[1.65] outline-none resize-y select-text"
                              style={{
                                borderColor: "var(--accent)",
                                backgroundColor: "var(--bg-elevated)",
                                color: "var(--chat-ink)",
                              }}
                            />
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingMsgId(null)}
                                className="h-8 px-3 rounded-lg text-[12px] font-medium hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                                style={{ color: "var(--chat-ink-secondary)" }}
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleSaveEditMessage(msg, false)}
                                className="h-8 px-3 rounded-lg border text-[12px] font-medium hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                                style={{
                                  borderColor: "var(--chat-border-strong)",
                                  color: "var(--chat-ink)",
                                }}
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleSaveEditMessage(msg, true)}
                                className="h-8 px-3.5 rounded-lg text-[12px] font-medium hover:opacity-90 cursor-pointer transition-opacity"
                                style={{
                                  backgroundColor: "var(--accent)",
                                  color: "var(--accent-ink)",
                                }}
                              >
                                Save &amp; Resend
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div
                              className="max-w-[84%] rounded-2xl rounded-br-md px-4 py-3 border"
                              style={{
                                backgroundColor: "var(--chat-user-bg)",
                                borderColor: "var(--chat-user-border)",
                              }}
                            >
                              {msgAttachments.length > 0 && (
                                <div className="mb-2.5 flex flex-wrap gap-2">
                                  {msgAttachments.map((att, idx) =>
                                    att.kind === "image" && isTauriRuntime() ? (
                                      <div
                                        key={`${att.path}-${idx}`}
                                        className="border rounded-lg overflow-hidden max-w-[200px]"
                                        style={{
                                          borderColor: "var(--chat-border)",
                                          backgroundColor: "var(--bg-elevated)",
                                        }}
                                      >
                                        <img
                                          src={convertFileSrc(att.path)}
                                          alt={att.name}
                                          className="max-h-[140px] w-auto object-contain block"
                                        />
                                        <div
                                          className="px-2 py-1 text-[11px] truncate border-t"
                                          style={{
                                            borderColor: "var(--chat-border)",
                                            color: "var(--chat-ink-muted)",
                                          }}
                                        >
                                          {att.name}
                                        </div>
                                      </div>
                                    ) : (
                                      <span
                                        key={`${att.path}-${idx}`}
                                        className="px-2.5 py-1 rounded-lg border text-[11.5px] font-medium inline-flex items-center gap-1.5"
                                        style={{
                                          borderColor: "var(--chat-border)",
                                          backgroundColor: "var(--bg-elevated)",
                                          color: "var(--chat-ink-secondary)",
                                        }}
                                      >
                                        {att.kind === "image" ? (
                                          <ImageIcon className="w-3.5 h-3.5 stroke-[1.6]" style={{ color: "var(--accent)" }} />
                                        ) : (
                                          <FileText className="w-3.5 h-3.5 stroke-[1.6]" />
                                        )}
                                        <span className="truncate max-w-[220px]">{att.name}</span>
                                      </span>
                                    )
                                  )}
                                </div>
                              )}

                              {msg.content && (
                                <div
                                  className="text-[13.5px] font-normal leading-[1.65] whitespace-pre-wrap break-words select-text"
                                  style={{ color: "var(--chat-ink)" }}
                                >
                                  {msg.content}
                                </div>
                              )}
                            </div>

                            {/* User Message Footer (Time + Actions) */}
                            <div className="mt-1.5 px-1 flex items-center gap-1.5 select-none">
                              {!streaming && (
                                <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                                  <button
                                    type="button"
                                    onClick={() => handleCopyMessage(msg)}
                                    className="h-6 px-2 rounded-md flex items-center gap-1 text-[11px] font-medium hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                                    style={{
                                      color: copiedMsgId === msg.id ? "var(--accent)" : "var(--chat-ink-muted)",
                                    }}
                                    title="Copy message"
                                  >
                                    {copiedMsgId === msg.id ? (
                                      <Check className="w-3 h-3 stroke-[1.9]" />
                                    ) : (
                                      <Copy className="w-3 h-3 stroke-[1.6]" />
                                    )}
                                    <span>{copiedMsgId === msg.id ? "Copied" : "Copy"}</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => handleStartEditMessage(msg)}
                                    className="h-6 px-2 rounded-md flex items-center gap-1 text-[11px] font-medium hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                                    style={{ color: "var(--chat-ink-muted)" }}
                                    title="Edit message"
                                  >
                                    <Pencil className="w-3 h-3 stroke-[1.6]" />
                                    <span>Edit</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => void handleRegenerate(msg)}
                                    className="h-6 px-2 rounded-md flex items-center gap-1 text-[11px] font-medium hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                                    style={{ color: "var(--chat-ink-muted)" }}
                                    title="Re-run from this prompt"
                                  >
                                    <RotateCw className="w-3 h-3 stroke-[1.6]" />
                                    <span>Resend</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteMessage(msg)}
                                    className="h-6 w-6 rounded-md flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                                    style={{ color: "var(--chat-ink-muted)" }}
                                    title="Delete message"
                                  >
                                    <Trash2 className="w-3 h-3 stroke-[1.6]" />
                                  </button>
                                </div>
                              )}
                              <span
                                className="text-[11px] tabular-nums"
                                style={{ color: "var(--chat-ink-muted)" }}
                              >
                                {formatTime(msg.createdAt)}
                              </span>
                            </div>
                          </>
                        )}
                      </article>
                    );
                  }

                  // Assistant Message — Full-width Clean Reading Layout
                  return (
                    <article key={msg.id} className="group relative">
                      {/* Assistant Header */}
                      <div className="flex items-center justify-between gap-2 mb-2.5 select-none">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-6 h-6 rounded-full flex items-center justify-center shrink-0"
                            style={{
                              backgroundColor: "var(--accent-soft)",
                              color: "var(--accent)",
                            }}
                          >
                            <Sparkles className="w-3.5 h-3.5 stroke-[1.8]" />
                          </span>
                          <span
                            className="text-[13px] font-semibold shrink-0"
                            style={{ color: "var(--chat-ink)" }}
                          >
                            Assistant
                          </span>
                          {msg.model && (
                            <span
                              className="text-[11.5px] truncate"
                              style={{ color: "var(--chat-ink-muted)" }}
                            >
                              · {msg.model}
                            </span>
                          )}
                          <span
                            className="text-[11px] tabular-nums shrink-0"
                            style={{ color: "var(--chat-ink-muted)" }}
                          >
                            · {formatTime(msg.createdAt)}
                          </span>
                        </div>

                        {(usage.completionTokens !== undefined || usage.tokensPerSec !== undefined) && (
                          <div
                            className="text-[11px] tabular-nums flex items-center gap-2 shrink-0"
                            style={{ color: "var(--chat-ink-muted)" }}
                          >
                            {usage.completionTokens !== undefined && (
                              <span>{usage.completionTokens} tokens</span>
                            )}
                            {usage.tokensPerSec !== undefined && (
                              <span>· {usage.tokensPerSec.toFixed(1)} tok/s</span>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Reasoning Trace & Tool Calls */}
                      {!isEditing && (
                        <>
                          <ReasoningBlock reasoning={msg.reasoning} />
                          <ToolCallsBlock toolCalls={msgToolCalls} />
                        </>
                      )}

                      {/* Body or Inline Editor */}
                      {isEditing ? (
                        <div className="space-y-2.5">
                          <textarea
                            autoFocus
                            value={editMsgDraft}
                            onChange={(e) => setEditMsgDraft(e.target.value)}
                            rows={Math.min(14, Math.max(4, editMsgDraft.split("\n").length + 1))}
                            onKeyDown={(e) => {
                              if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                                e.preventDefault();
                                void handleSaveEditMessage(msg, false);
                              }
                              if (e.key === "Escape") setEditingMsgId(null);
                            }}
                            className="w-full p-3.5 rounded-xl border text-[13.5px] font-normal leading-[1.65] outline-none resize-y select-text"
                            style={{
                              borderColor: "var(--accent)",
                              backgroundColor: "var(--bg-elevated)",
                              color: "var(--chat-ink)",
                            }}
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleSaveEditMessage(msg, false)}
                              className="h-8 px-3.5 rounded-lg text-[12px] font-medium hover:opacity-90 cursor-pointer transition-opacity"
                              style={{
                                backgroundColor: "var(--accent)",
                                color: "var(--accent-ink)",
                              }}
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingMsgId(null)}
                              className="h-8 px-3 rounded-lg text-[12px] font-medium hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                              style={{ color: "var(--chat-ink-secondary)" }}
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        msg.content && <MarkdownMessage content={msg.content} />
                      )}

                      {/* Assistant Action Bar */}
                      {!isEditing && !streaming && (
                        <div
                          className={`mt-2.5 flex items-center gap-1 select-none transition-opacity ${
                            isLatestAssistant
                              ? "opacity-75 group-hover:opacity-100"
                              : "opacity-0 group-hover:opacity-100 focus-within:opacity-100"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleCopyMessage(msg)}
                            className="h-7 px-2 rounded-md flex items-center gap-1.5 text-[11.5px] font-medium hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                            style={{
                              color:
                                copiedMsgId === msg.id
                                  ? "var(--accent)"
                                  : "var(--chat-ink-muted)",
                            }}
                            title="Copy response"
                          >
                            {copiedMsgId === msg.id ? (
                              <Check className="w-3.5 h-3.5 stroke-[1.9]" />
                            ) : (
                              <Copy className="w-3.5 h-3.5 stroke-[1.6]" />
                            )}
                            <span>{copiedMsgId === msg.id ? "Copied" : "Copy"}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleStartEditMessage(msg)}
                            className="h-7 px-2 rounded-md flex items-center gap-1.5 text-[11.5px] font-medium hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                            style={{ color: "var(--chat-ink-muted)" }}
                            title="Edit message"
                          >
                            <Pencil className="w-3.5 h-3.5 stroke-[1.6]" />
                            <span>Edit</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => void handleRegenerate(msg)}
                            className="h-7 px-2 rounded-md flex items-center gap-1.5 text-[11.5px] font-medium hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                            style={{ color: "var(--chat-ink-muted)" }}
                            title="Regenerate this response"
                          >
                            <RotateCw className="w-3.5 h-3.5 stroke-[1.6]" />
                            <span>Regenerate</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => void handleSaveMessageToNote(msg)}
                            className="h-7 px-2 rounded-md flex items-center gap-1.5 text-[11.5px] font-medium hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                            style={{
                              color:
                                savedNoteMsgId === msg.id
                                  ? "var(--accent)"
                                  : "var(--chat-ink-muted)",
                            }}
                            title="Save response to Aterves Notes"
                          >
                            {savedNoteMsgId === msg.id ? (
                              <Check className="w-3.5 h-3.5 stroke-[1.9]" />
                            ) : (
                              <StickyNote className="w-3.5 h-3.5 stroke-[1.6]" />
                            )}
                            <span>
                              {savedNoteMsgId === msg.id ? "Saved" : "Save to Notes"}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => void handleDeleteMessage(msg)}
                            className="h-7 w-7 rounded-md flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                            style={{ color: "var(--chat-ink-muted)" }}
                            title="Delete message"
                          >
                            <Trash2 className="w-3.5 h-3.5 stroke-[1.6]" />
                          </button>
                        </div>
                      )}
                    </article>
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
                        onClick={() => void handleRetryLast()}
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
                        onClick={() => setStreamError(null)}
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

        {/* Bottom Composer */}
        <div
          className="shrink-0 px-6 sm:px-8 pt-2 pb-5 relative"
          style={{ backgroundColor: "var(--bg-canvas)" }}
        >
          <div className="max-w-[760px] mx-auto">
            {/* Elevated Rounded Input Card */}
            <div
              className="ai-chat-composer border rounded-2xl transition-all"
              style={{
                borderColor: "var(--chat-border-strong)",
                backgroundColor: "var(--bg-elevated)",
                boxShadow: "var(--chat-shadow)",
              }}
            >
              {/* Attached files/images chips inside top of composer */}
              {attachments.length > 0 && (
                <div
                  className="px-3.5 pt-3 pb-1 flex flex-wrap gap-2"
                >
                  {attachments.map((att) => (
                    <span
                      key={att.path}
                      className="h-8 pl-2 pr-1.5 rounded-lg border inline-flex items-center gap-2 text-[12px]"
                      style={{
                        borderColor: "var(--chat-border)",
                        backgroundColor: "var(--chat-card-bg)",
                        color: "var(--chat-ink)",
                      }}
                    >
                      {att.kind === "image" && isTauriRuntime() ? (
                        <img
                          src={convertFileSrc(att.path)}
                          alt={att.name}
                          className="w-5 h-5 rounded object-cover shrink-0"
                        />
                      ) : att.kind === "image" ? (
                        <ImageIcon className="w-3.5 h-3.5 stroke-[1.6]" style={{ color: "var(--accent)" }} />
                      ) : (
                        <FileText className="w-3.5 h-3.5 stroke-[1.6]" style={{ color: "var(--chat-ink-muted)" }} />
                      )}
                      <span className="max-w-[180px] truncate">{att.name}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setAttachments((prev) => prev.filter((a) => a.path !== att.path))
                        }
                        className="w-5 h-5 flex items-center justify-center rounded-md hover:bg-[var(--bg-hover)] cursor-pointer"
                        style={{ color: "var(--chat-ink-muted)" }}
                        title="Remove attachment"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <textarea
                ref={composerRef}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                placeholder={t.aiInputPlaceholder}
                rows={1}
                className="w-full px-4 pt-3.5 pb-2 bg-transparent text-[13.5px] font-normal leading-[1.6] outline-none resize-none select-text placeholder:text-[var(--chat-ink-muted)]"
                style={{ color: "var(--chat-ink)" }}
              />

              {/* Composer Bottom Strip */}
              <div className="px-3 py-2 flex items-center justify-between gap-2 select-none">
                <div className="flex items-center gap-2 relative min-w-0">
                  <button
                    type="button"
                    onClick={() => setAttachMenuOpen((v) => !v)}
                    disabled={streaming}
                    className="h-8 px-2.5 rounded-lg flex items-center gap-1.5 text-[12px] font-medium hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-40 transition-colors shrink-0"
                    style={{ color: "var(--chat-ink-secondary)" }}
                    title="Attach workspace file or image"
                  >
                    <Paperclip className="w-3.5 h-3.5 stroke-[1.7]" />
                    <span>Attach</span>
                  </button>

                  {/* Workspace File Picker Popover */}
                  {attachMenuOpen && (
                    <div
                      className="absolute bottom-10 left-0 z-30 w-[310px] border rounded-xl backdrop-blur-xl overflow-hidden"
                      style={{
                        borderColor: "var(--chat-border-strong)",
                        backgroundColor: "var(--bg-elevated)",
                        boxShadow: "0 8px 28px rgba(0, 0, 0, 0.16)",
                      }}
                    >
                      <div
                        className="p-2.5 border-b flex items-center justify-between gap-2"
                        style={{ borderColor: "var(--chat-border)" }}
                      >
                        <input
                          autoFocus
                          value={attachQuery}
                          onChange={(e) => setAttachQuery(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Escape") setAttachMenuOpen(false);
                          }}
                          placeholder="Filter workspace files…"
                          className="flex-1 min-w-0 h-8 px-2.5 rounded-lg border text-[12.5px] font-normal outline-none placeholder:text-[var(--chat-ink-muted)]"
                          style={{
                            borderColor: "var(--chat-border)",
                            backgroundColor: "var(--bg-canvas)",
                            color: "var(--chat-ink)",
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => setAttachMenuOpen(false)}
                          className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                          style={{ color: "var(--chat-ink-muted)" }}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="max-h-[220px] overflow-y-auto p-1.5 space-y-0.5">
                        {attachableWorkspaceFiles.length === 0 ? (
                          <div
                            className="px-3 py-4 text-[12px] text-center"
                            style={{ color: "var(--chat-ink-muted)" }}
                          >
                            No text, code, or image files in current folder
                          </div>
                        ) : (
                          attachableWorkspaceFiles.map((it) => (
                            <button
                              key={it.id}
                              type="button"
                              onClick={() => {
                                const next: AiAttachment = {
                                  kind: it.category === "image" ? "image" : "file",
                                  name: it.name,
                                  path: it.path,
                                };
                                setAttachments((prev) =>
                                  prev.some((a) => a.path === next.path)
                                    ? prev
                                    : [...prev, next]
                                );
                                setAttachMenuOpen(false);
                              }}
                              className="w-full px-2.5 py-2 rounded-lg flex items-center gap-2 text-left hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                            >
                              {it.category === "image" ? (
                                <ImageIcon
                                  className="w-3.5 h-3.5 stroke-[1.6] shrink-0"
                                  style={{ color: "var(--accent)" }}
                                />
                              ) : (
                                <FileText
                                  className="w-3.5 h-3.5 stroke-[1.6] shrink-0"
                                  style={{ color: "var(--chat-ink-muted)" }}
                                />
                              )}
                              <span
                                className="text-[12.5px] truncate"
                                style={{ color: "var(--chat-ink)" }}
                              >
                                {it.name}
                              </span>
                            </button>
                          ))
                        )}
                      </div>

                      <div
                        className="p-2 border-t"
                        style={{ borderColor: "var(--chat-border)" }}
                      >
                        <button
                          type="button"
                          onClick={() => void handlePickDiskFile()}
                          className="w-full h-8 px-2.5 rounded-lg text-[12px] font-medium hover:bg-[var(--bg-hover)] cursor-pointer text-left transition-colors"
                          style={{ color: "var(--accent)" }}
                        >
                          + Browse file or image from disk…
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Active Parameter Summary */}
                  <button
                    type="button"
                    onClick={onOpenAiSettings}
                    className="hidden sm:inline-flex items-center gap-1.5 text-[11px] hover:underline cursor-pointer truncate"
                    style={{ color: "var(--chat-ink-muted)" }}
                    title="Open AI & Models Settings to adjust generation parameters"
                  >
                    <span>Temp {params.temperature.toFixed(2)}</span>
                    <span>·</span>
                    <span>Top-P {params.topP.toFixed(2)}</span>
                    {aiSettings.providerMode !== "openai" && (
                      <>
                        <span>·</span>
                        <span>Top-K {params.topK}</span>
                      </>
                    )}
                    {aiSettings.providerMode === "ollama" && (
                      <>
                        <span>·</span>
                        <span>{formatCtxShort(params.numCtx)} ctx</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Send / Stop */}
                {streaming ? (
                  <button
                    type="button"
                    onClick={handleStopStream}
                    className="h-8 px-3.5 rounded-lg flex items-center gap-1.5 text-[12.5px] font-medium hover:opacity-90 cursor-pointer transition-opacity shrink-0"
                    style={{
                      backgroundColor: "var(--accent)",
                      color: "var(--accent-ink)",
                    }}
                  >
                    <Square className="w-3 h-3 fill-current" />
                    <span>Stop</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleSend()}
                    disabled={!draft.trim() && attachments.length === 0}
                    className="h-8 px-3.5 rounded-lg flex items-center gap-1.5 text-[12.5px] font-medium hover:opacity-90 cursor-pointer transition-opacity disabled:opacity-35 disabled:cursor-not-allowed shrink-0"
                    style={{
                      backgroundColor: "var(--chat-ink)",
                      color: "var(--bg-canvas)",
                    }}
                  >
                    <ArrowUp className="w-3.5 h-3.5 stroke-[2.2]" />
                    <span>Send</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
