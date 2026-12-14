import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { open as openFileDialog } from "@tauri-apps/plugin-dialog";
import {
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
  Paperclip,
  Pencil,
  Pin,
  RefreshCw,
  RotateCw,
  Search,
  Send,
  Settings2,
  Sparkles,
  Square,
  StickyNote,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import type { Dictionary, Locale } from "../../core/i18n";
import { getSubLabel } from "../../core/i18n";
import { isTauriRuntime } from "../../core/ipc";
import type { WorkspaceItem } from "../../core/types";
import { ZineKanjiStamp } from "../../core/components/ZineArt";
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
  ATELIER_AI_TOOLS,
  buildAiToolsSystemAddendum,
  executeAiToolCall,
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
}

const IMAGE_EXTS = new Set(["png", "jpg", "jpeg", "webp", "gif", "bmp"]);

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
  return `${pad(d.getMonth() + 1)}.${pad(d.getDate())}`;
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
      className="mb-3 border rounded-[2px] overflow-hidden"
      style={{
        borderColor: "var(--rule)",
        backgroundColor: "var(--bg-surface)",
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full h-7 px-2.5 flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] cursor-pointer select-none"
      >
        <span className="flex items-center gap-1.5 min-w-0">
          {open ? (
            <ChevronDown className="w-3 h-3 stroke-[1.35] shrink-0" style={{ color: "var(--ink-muted)" }} />
          ) : (
            <ChevronRight className="w-3 h-3 stroke-[1.35] shrink-0" style={{ color: "var(--ink-muted)" }} />
          )}
          <Brain
            className={`w-3 h-3 stroke-[1.3] shrink-0 ${streaming ? "animate-pulse" : ""}`}
            style={{ color: "var(--accent)" }}
          />
          <span
            className="font-mono-tech text-[9.5px] uppercase tracking-[0.14em]"
            style={{ color: "var(--ink-muted)" }}
          >
            {streaming ? "THINKING..." : "THINKING PROCESS"}
          </span>
        </span>
        <span
          className="font-mono-tech text-[9px] shrink-0"
          style={{ color: "var(--ink-faint)" }}
        >
          {reasoning.length} CH
        </span>
      </button>

      {open && (
        <div
          ref={bodyRef}
          className="px-3 py-2.5 border-t font-mono-tech text-[11px] leading-[1.6] whitespace-pre-wrap break-words max-h-[260px] overflow-y-auto select-text"
          style={{
            borderColor: "var(--rule)",
            color: "var(--ink-muted)",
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
      className="mb-2.5 border rounded-[2px] overflow-hidden"
      style={{
        borderColor: "var(--rule)",
        backgroundColor: "var(--bg-surface)",
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full h-7 px-2.5 flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] cursor-pointer select-none"
      >
        <span className="flex items-center gap-1.5 min-w-0">
          {open ? (
            <ChevronDown className="w-3 h-3 stroke-[1.35] shrink-0" style={{ color: "var(--ink-muted)" }} />
          ) : (
            <ChevronRight className="w-3 h-3 stroke-[1.35] shrink-0" style={{ color: "var(--ink-muted)" }} />
          )}
          <Wrench className="w-3 h-3 stroke-[1.3] shrink-0" style={{ color: "var(--accent)" }} />
          <span
            className="font-mono-tech text-[9.5px] uppercase tracking-[0.12em] truncate"
            style={{ color: "var(--ink-muted)" }}
          >
            {toolCalls.map((tc) => tc.name).join(", ")}
          </span>
        </span>
        <span className="font-mono-tech text-[9px] shrink-0" style={{ color: "var(--ink-faint)" }}>
          {toolCalls.length} CALL{toolCalls.length > 1 ? "S" : ""}
        </span>
      </button>

      {open && (
        <div
          className="px-3 py-2 border-t space-y-1.5 font-mono-tech text-[10.5px] leading-[1.5] max-h-[220px] overflow-y-auto select-text"
          style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
        >
          {toolCalls.map((tc) => (
            <div key={tc.id} className="break-all">
              <span style={{ color: "var(--accent)" }}>{tc.name}</span>
              <span style={{ color: "var(--ink-faint)" }}>({tc.arguments})</span>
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
      className="border rounded-[2px] overflow-hidden"
      style={{
        borderColor: "var(--rule)",
        backgroundColor: "var(--bg-surface)",
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full h-7 px-2.5 flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] cursor-pointer select-none"
      >
        <span className="flex items-center gap-1.5 min-w-0">
          {open ? (
            <ChevronDown className="w-3 h-3 stroke-[1.35] shrink-0" style={{ color: "var(--ink-muted)" }} />
          ) : (
            <ChevronRight className="w-3 h-3 stroke-[1.35] shrink-0" style={{ color: "var(--ink-muted)" }} />
          )}
          <Wrench className="w-3 h-3 stroke-[1.3] shrink-0" style={{ color: "var(--ink-faint)" }} />
          <span
            className="font-mono-tech text-[9.5px] uppercase tracking-[0.1em] shrink-0"
            style={{ color: "var(--ink-secondary)" }}
          >
            {msg.toolName || "TOOL"}
          </span>
          <span
            className="font-mono-tech text-[9.5px] truncate"
            style={{ color: "var(--ink-muted)" }}
          >
            · {summary}
          </span>
        </span>
      </button>

      {fileItems.length > 0 && (
        <div
          className="border-t divide-y"
          style={{ borderColor: "var(--rule)", backgroundColor: "var(--bg-canvas)" }}
        >
          {fileItems.slice(0, 8).map((item) => {
            const desc = item.note || item.snippet;
            return (
              <div
                key={item.relPath}
                className="px-2.5 py-2 flex items-start justify-between gap-2.5 hover:bg-[var(--bg-hover)] transition-colors"
                style={{ borderColor: "var(--rule)" }}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {item.category === "image" ? (
                      <ImageIcon className="w-3 h-3 shrink-0" style={{ color: "var(--accent)" }} />
                    ) : (
                      <FileText className="w-3 h-3 shrink-0" style={{ color: "var(--accent)" }} />
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenFile?.(item.relPath)}
                      className="font-mono-tech text-[11px] font-medium truncate text-left hover:underline cursor-pointer"
                      style={{ color: "var(--ink-primary)" }}
                      title={`Open ${item.relPath}`}
                    >
                      {item.name}
                    </button>
                    {item.ext && (
                      <span
                        className="font-mono-tech text-[8.5px] uppercase px-1 py-0.5 border rounded-[2px] shrink-0"
                        style={{
                          borderColor: "var(--rule)",
                          color: "var(--ink-muted)",
                          backgroundColor: "var(--bg-surface)",
                        }}
                      >
                        {item.ext}
                      </span>
                    )}
                    {item.size && (
                      <span className="font-mono-tech text-[9px] shrink-0" style={{ color: "var(--ink-faint)" }}>
                        {item.size}
                      </span>
                    )}
                    {item.modified && (
                      <span className="font-mono-tech text-[9px] shrink-0" style={{ color: "var(--ink-faint)" }}>
                        · {item.modified}
                      </span>
                    )}
                  </div>

                  {item.relPath !== item.name && (
                    <div
                      className="font-mono-tech text-[9.5px] truncate mt-0.5"
                      style={{ color: "var(--ink-faint)" }}
                    >
                      {item.relPath}
                    </div>
                  )}

                  {desc && (
                    <div
                      className="text-[11px] leading-[1.45] line-clamp-2 mt-1"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      {desc}
                    </div>
                  )}

                  {item.tags && item.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {item.tags.slice(0, 6).map((tag) => (
                        <span
                          key={tag}
                          className="font-mono-tech text-[8.5px] uppercase tracking-[0.06em] px-1.5 py-0.5 rounded-[2px]"
                          style={{
                            backgroundColor: "var(--bg-surface)",
                            color: "var(--ink-secondary)",
                            border: "1px solid var(--rule)",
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
                      title="Open in Atelier"
                      className="h-6 px-2 flex items-center gap-1 border rounded-[2px] font-mono-tech text-[9.5px] uppercase tracking-[0.08em] hover:bg-[var(--bg-surface)] cursor-pointer"
                      style={{
                        borderColor: "var(--rule-strong)",
                        color: "var(--ink-primary)",
                      }}
                    >
                      <ExternalLink className="w-2.5 h-2.5 stroke-[1.5]" />
                      OPEN
                    </button>
                  )}
                  {onLocateFile && (
                    <button
                      type="button"
                      onClick={() => onLocateFile(item.relPath)}
                      title="Locate in Atelier Explorer"
                      className="h-6 w-6 flex items-center justify-center border rounded-[2px] hover:bg-[var(--bg-surface)] cursor-pointer"
                      style={{
                        borderColor: "var(--rule)",
                        color: "var(--ink-secondary)",
                      }}
                    >
                      <FolderSearch className="w-3 h-3 stroke-[1.4]" />
                    </button>
                  )}
                  {onRevealFile && (
                    <button
                      type="button"
                      onClick={() => onRevealFile(item.relPath)}
                      title="Reveal in File Explorer"
                      className="h-6 w-6 flex items-center justify-center border rounded-[2px] hover:bg-[var(--bg-surface)] cursor-pointer"
                      style={{
                        borderColor: "var(--rule)",
                        color: "var(--ink-secondary)",
                      }}
                    >
                      <FolderOpen className="w-3 h-3 stroke-[1.4]" />
                    </button>
                  )}
                  {onAttachFile && (
                    <button
                      type="button"
                      onClick={() => onAttachFile(item.relPath)}
                      title="Attach to chat"
                      className="h-6 w-6 flex items-center justify-center border rounded-[2px] hover:bg-[var(--bg-surface)] cursor-pointer"
                      style={{
                        borderColor: "var(--rule)",
                        color: "var(--ink-secondary)",
                      }}
                    >
                      <Paperclip className="w-3 h-3 stroke-[1.4]" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          {fileItems.length > 8 && (
            <div
              className="px-2.5 py-1.5 font-mono-tech text-[9.5px]"
              style={{ color: "var(--ink-faint)" }}
            >
              +{fileItems.length - 8} more files (expand JSON above to view all)
            </div>
          )}
        </div>
      )}

      {open && (
        <pre
          className="px-3 py-2 border-t font-mono-tech text-[10px] leading-[1.5] whitespace-pre-wrap break-words max-h-[220px] overflow-y-auto select-text"
          style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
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
  locale,
  bilingual,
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
}: AiChatPaneProps) {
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

  const subTitle = getSubLabel("aiTitle", locale, bilingual);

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
    if (!activeChat) {
      setMessages([]);
      setChatModel(aiSettings.defaultModel);
      return;
    }

    setChatModel(activeChat.model || aiSettings.defaultModel);

    let cancelled = false;
    setLoadingMessages(true);
    void listAiMessages(activeChat.id)
      .then((rows) => {
        if (!cancelled) setMessages(rows);
      })
      .catch((err) => {
        console.error("Failed to load AI messages:", err);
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

  // Auto-scroll smoothly when near bottom
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (distanceFromBottom < 180 || streaming) {
      el.scrollTop = el.scrollHeight;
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
        setStreamError("No model selected. Pick a model or configure one in AI Settings.");
        return;
      }

      const sysPrompt = overrideSystem ?? systemPrompt;
      const genParams = overrideParams ?? params;

      const caps = await inspectAiModel(
        aiSettings.baseUrl,
        aiSettings.apiKey,
        aiSettings.providerMode,
        targetModel
      );
      const supportsVision = caps.vision;
      const useTools = Boolean(toolsEnabled && workspaceId);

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

      setStreaming(true);
      setStreamError(null);
      setActiveToolStatus(null);

      const MAX_TOOL_ROUNDS = 6;
      let finalAssistantText = "";
      let wasAborted = false;

      try {
        for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
          const streamId = `stream-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
          activeStreamIdRef.current = streamId;
          pendingContentRef.current = "";
          pendingReasoningRef.current = "";
          setStreamingContent("");
          setStreamingReasoning("");
          setActiveToolStatus(null);

          const done = await streamAiChat(
            {
              streamId,
              baseUrl: aiSettings.baseUrl,
              apiKey: aiSettings.apiKey,
              providerMode: aiSettings.providerMode,
              model: targetModel,
              messages: workingMessages,
              params: genParams,
              tools: useTools ? ATELIER_AI_TOOLS : [],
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
              setActiveToolStatus(`Running ${tc.name}…`);
              const res = await executeAiToolCall(tc, {
                workspaceId,
                supportsVision,
                onWorkspaceMutated,
              });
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
      } finally {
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
    if (activeStreamIdRef.current) {
      void cancelAiStream(activeStreamIdRef.current);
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
      className="flex-1 min-w-0 flex overflow-hidden"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      {/* Left Thread Rail */}
      <div
        className="w-[236px] shrink-0 border-r flex flex-col overflow-hidden select-none"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--rule)",
        }}
      >
        {/* 46px Header */}
        <div
          className="h-[46px] shrink-0 px-3.5 border-b flex items-center justify-between gap-2"
          style={{ borderColor: "var(--rule)" }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="atelier-title text-[10.5px] truncate"
              style={{ color: "var(--ink-primary)" }}
            >
              {t.aiTitle}
            </span>
            {bilingual && <ZineKanjiStamp kanji="対" label={subTitle} />}
          </div>

          <button
            type="button"
            onClick={() => void handleNewChat()}
            className="h-6 px-2 rounded-[2px] border flex items-center gap-1 text-[10.5px] font-normal hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
            style={{
              borderColor: "var(--accent)",
              backgroundColor: "var(--accent-soft)",
              color: "var(--accent)",
            }}
            title={t.aiNewChat}
          >
            <MessageSquarePlus className="w-3 h-3 stroke-[1.5]" />
            <span className="font-mono-tech text-[9.5px]">NEW</span>
          </button>
        </div>

        {/* Search Threads */}
        <div className="p-2.5 border-b" style={{ borderColor: "var(--rule)" }}>
          <div
            className="h-7 px-2 rounded-[2px] border flex items-center gap-1.5"
            style={{
              borderColor: "var(--rule-strong)",
              backgroundColor: "var(--bg-elevated)",
            }}
          >
            <Search
              className="w-3 h-3 stroke-[1.3] shrink-0"
              style={{ color: "var(--ink-faint)" }}
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.aiSearchPlaceholder}
              className="flex-1 min-w-0 bg-transparent text-[11px] font-light outline-none placeholder:text-[var(--ink-faint)]"
              style={{ color: "var(--ink-primary)" }}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="cursor-pointer"
                style={{ color: "var(--ink-faint)" }}
              >
                <X className="w-3 h-3 stroke-[1.3]" />
              </button>
            )}
          </div>
        </div>

        {/* Thread List */}
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {filteredChats.length === 0 ? (
            <div className="px-3 py-8 text-center">
              <div
                className="text-[11px] font-light"
                style={{ color: "var(--ink-muted)" }}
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
                  className="group px-2.5 py-2 rounded-[2px] border transition-colors cursor-pointer"
                  style={{
                    backgroundColor: active ? "var(--bg-elevated)" : "transparent",
                    borderColor: active ? "var(--rule-strong)" : "transparent",
                  }}
                >
                  <div className="flex items-start justify-between gap-1.5">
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
                        className="flex-1 min-w-0 h-5 px-1 rounded-[2px] border text-[11.5px] font-normal outline-none"
                        style={{
                          borderColor: "var(--accent)",
                          backgroundColor: "var(--bg-canvas)",
                          color: "var(--ink-primary)",
                        }}
                      />
                    ) : (
                      <div className="flex items-center gap-1.5 min-w-0">
                        {chat.pinned && (
                          <Pin
                            className="w-2.5 h-2.5 stroke-[1.5] shrink-0"
                            style={{ color: "var(--accent)" }}
                          />
                        )}
                        <span
                          className="text-[11.5px] truncate"
                          style={{
                            color: active ? "var(--ink-primary)" : "var(--ink-secondary)",
                            fontWeight: active ? 500 : 300,
                          }}
                        >
                          {chat.title}
                        </span>
                      </div>
                    )}

                    {!isRenaming && (
                      <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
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
                          className="w-5 h-5 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer"
                          style={{
                            color: chat.pinned ? "var(--accent)" : "var(--ink-muted)",
                          }}
                          title="Pin chat"
                        >
                          <Pin className="w-2.5 h-2.5 stroke-[1.4]" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setRenamingChatId(chat.id);
                            setRenameDraft(chat.title);
                          }}
                          className="w-5 h-5 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer"
                          style={{ color: "var(--ink-muted)" }}
                          title="Rename chat"
                        >
                          <Pencil className="w-2.5 h-2.5 stroke-[1.4]" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (streaming && activeChat?.id === chat.id) handleStopStream();
                            void onDeleteChat(chat.id);
                          }}
                          className="w-5 h-5 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer"
                          style={{ color: "var(--ink-muted)" }}
                          title="Delete chat"
                        >
                          <Trash2 className="w-2.5 h-2.5 stroke-[1.4]" />
                        </button>
                      </div>
                    )}
                  </div>

                  {chat.lastPreview && (
                    <div
                      className="text-[10.5px] font-light truncate mt-0.5"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      {chat.lastPreview.replace(/\s+/g, " ").trim()}
                    </div>
                  )}

                  <div className="mt-1 flex items-center justify-between gap-2 font-mono-tech text-[9px]">
                    <span className="truncate" style={{ color: "var(--ink-faint)" }}>
                      {chat.model || aiSettings.defaultModel}
                    </span>
                    <span className="shrink-0" style={{ color: "var(--ink-faint)" }}>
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
          className="px-3 py-2 border-t flex items-center justify-between gap-2 font-mono-tech text-[9.5px]"
          style={{ borderColor: "var(--rule)" }}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{
                backgroundColor:
                  modelsOk === true
                    ? "var(--syn-string)"
                    : modelsOk === false
                    ? "var(--accent)"
                    : "var(--ink-faint)",
              }}
            />
            <span className="truncate" style={{ color: "var(--ink-muted)" }}>
              {modelsOk === true
                ? `${aiSettings.providerMode.toUpperCase()} · ${models.length}`
                : modelsOk === false
                ? "OFFLINE"
                : "CHECKING"}
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenAiSettings}
            className="hover:underline cursor-pointer shrink-0"
            style={{ color: "var(--ink-secondary)" }}
          >
            CONFIG
          </button>
        </div>
      </div>

      {/* Center Conversation Stage */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        {/* 46px Top Control Bar */}
        <div
          className="h-[46px] shrink-0 px-5 border-b flex items-center justify-between gap-3 select-none"
          style={{ borderColor: "var(--rule)" }}
        >
          {/* Left: Model Picker + Refresh */}
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles
              className="w-3.5 h-3.5 stroke-[1.35] shrink-0"
              style={{ color: "var(--accent)" }}
            />
            <select
              value={chatModel}
              onChange={(e) => handleModelChange(e.target.value)}
              disabled={streaming}
              className="h-7 max-w-[240px] px-2 rounded-[2px] border font-mono-tech text-[11px] font-light outline-none cursor-pointer disabled:opacity-50"
              style={{
                borderColor: "var(--rule-strong)",
                backgroundColor: "var(--bg-elevated)",
                color: "var(--ink-primary)",
              }}
              title="Active Model"
            >
              {modelChoices.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.id}
                  {m.parameterSize ? ` (${m.parameterSize})` : ""}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => void refreshModels()}
              disabled={loadingModels}
              className="w-7 h-7 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-40"
              style={{
                borderColor: "var(--rule)",
                color: "var(--ink-muted)",
              }}
              title="Refresh available models"
            >
              <RefreshCw
                className={`w-3 h-3 stroke-[1.35] ${loadingModels ? "animate-spin" : ""}`}
              />
            </button>

            {/* Quick Thinking Toggle */}
            <button
              type="button"
              onClick={() =>
                onSaveDefaults({
                  defaultParams: { ...params, think: !params.think },
                })
              }
              disabled={streaming}
              className="h-7 px-2 rounded-[2px] border flex items-center gap-1.5 font-mono-tech text-[9.5px] tracking-[0.08em] cursor-pointer transition-colors disabled:opacity-40"
              style={{
                borderColor: params.think ? "var(--accent)" : "var(--rule)",
                backgroundColor: params.think ? "var(--accent-soft)" : "transparent",
                color: params.think ? "var(--accent)" : "var(--ink-muted)",
              }}
              title="Toggle model thinking / reasoning trace"
            >
              <Brain className="w-3 h-3 stroke-[1.35]" />
              <span>THINK {params.think ? "ON" : "OFF"}</span>
            </button>
          </div>

          {/* Right: Tools Toggle + Export + Provider Settings */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setToolsEnabled((v) => !v)}
              className="h-7 px-2.5 rounded-[2px] border flex items-center gap-1.5 font-mono-tech text-[9.5px] tracking-[0.08em] hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
              style={{
                borderColor: toolsEnabled ? "var(--accent)" : "var(--rule)",
                backgroundColor: toolsEnabled ? "var(--accent-soft)" : "transparent",
                color: toolsEnabled ? "var(--accent)" : "var(--ink-muted)",
              }}
              title={
                toolsEnabled
                  ? `Workspace tools ON (search_files, read_file, tag_file${modelCaps ? ` · vision: ${modelCaps.vision ? "yes" : "no"}` : ""})`
                  : "Workspace tools OFF — click to enable file search & auto-tagging"
              }
            >
              <Wrench className="w-3 h-3 stroke-[1.35]" />
              <span>TOOLS</span>
            </button>

            {activeChat && messages.length > 0 && (
              <button
                type="button"
                onClick={() => void handleExportChat()}
                className="h-7 px-2.5 rounded-[2px] border flex items-center gap-1.5 text-[10.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{
                  borderColor: "var(--rule)",
                  color: exported ? "var(--accent)" : "var(--ink-secondary)",
                }}
                title="Export chat transcript as Markdown into workspace"
              >
                {exported ? (
                  <Check className="w-3 h-3 stroke-[1.4]" />
                ) : (
                  <Download className="w-3 h-3 stroke-[1.3]" />
                )}
                <span className="font-mono-tech text-[9.5px]">
                  {exported ? "SAVED .MD" : "EXPORT"}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenAiSettings}
              className="h-7 px-2.5 rounded-[2px] border flex items-center gap-1.5 font-mono-tech text-[9.5px] tracking-[0.08em] hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
              style={{
                borderColor: "var(--rule-strong)",
                color: "var(--ink-secondary)",
              }}
              title="Open AI & Models Settings (Parameters, Prompts & Personalization)"
            >
              <Settings2 className="w-3 h-3 stroke-[1.35]" />
              <span>AI SETTINGS</span>
            </button>
          </div>
        </div>

        {/* Message Stream */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto">
          <div className="max-w-[780px] mx-auto px-6 py-6">
            {loadingMessages && !streaming ? (
              <div
                className="py-16 text-center font-mono-tech text-[11px]"
                style={{ color: "var(--ink-faint)" }}
              >
                LOADING TRANSCRIPT…
              </div>
            ) : messages.length === 0 && !streaming ? (
              <div className="py-14 flex flex-col items-center text-center">
                <div
                  className="font-mono-tech text-[9.5px] tracking-[0.2em] uppercase mb-2"
                  style={{ color: "var(--accent)" }}
                >
                  {aiSettings.providerMode.toUpperCase()} // {chatModel || "NO MODEL"}
                </div>
                <h2
                  className="atelier-masthead-title text-[20px] font-light mb-2"
                  style={{ color: "var(--ink-primary)" }}
                >
                  {activeChat ? activeChat.title : t.aiWelcomeTitle}
                </h2>
                <p
                  className="text-[12px] font-light max-w-[440px] mb-6"
                  style={{ color: "var(--ink-muted)" }}
                >
                  {modelsOk === false
                    ? `Cannot reach ${aiSettings.baseUrl}. Start Ollama or check your API endpoint in AI Settings.`
                    : t.aiWelcomeHint}
                </p>

                {modelsOk === false ? (
                  <button
                    type="button"
                    onClick={onOpenAiSettings}
                    className="atelier-btn atelier-btn-accent h-8 px-4 text-[11.5px] cursor-pointer"
                    style={{
                      backgroundColor: "var(--accent)",
                      color: "var(--accent-ink)",
                    }}
                  >
                    Open AI Settings
                  </button>
                ) : (
                  <div className="w-full max-w-[540px] space-y-2 text-left">
                    {STARTER_PROMPTS.map((prompt, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => void handleSend(prompt)}
                        className="atelier-card w-full px-3.5 py-2.5 border flex items-baseline gap-3 hover:bg-[var(--bg-hover)] cursor-pointer text-left"
                        style={{
                          borderColor: "var(--rule)",
                          backgroundColor: "var(--bg-surface)",
                        }}
                      >
                        <span
                          className="font-mono-tech text-[9.5px] shrink-0"
                          style={{ color: "var(--accent)" }}
                        >
                          0{idx + 1}
                        </span>
                        <span
                          className="text-[12px] font-light"
                          style={{ color: "var(--ink-secondary)" }}
                        >
                          {prompt}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-6">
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

                  return (
                    <article
                      key={msg.id}
                      className="group relative"
                      style={{
                        borderLeft: isUser
                          ? "2px solid var(--rule-strong)"
                          : "2px solid var(--accent)",
                        paddingLeft: "16px",
                      }}
                    >
                      {/* Message Metadata Row */}
                      <div className="flex items-center justify-between gap-2 mb-1.5 select-none">
                        <div className="flex items-center gap-2 font-mono-tech text-[9.5px] tracking-[0.12em]">
                          <span
                            style={{
                              color: isUser ? "var(--ink-secondary)" : "var(--accent)",
                              fontWeight: 500,
                            }}
                          >
                            {isUser ? "YOU" : "ASSISTANT"}
                          </span>
                          {!isUser && msg.model && (
                            <span style={{ color: "var(--ink-faint)" }}>
                              // {msg.model}
                            </span>
                          )}
                          <span style={{ color: "var(--ink-faint)" }}>
                            {formatTime(msg.createdAt)}
                          </span>
                        </div>

                        {!isUser && (usage.completionTokens || usage.tokensPerSec) && (
                          <div
                            className="font-mono-tech text-[9.5px] flex items-center gap-2"
                            style={{ color: "var(--ink-faint)" }}
                          >
                            {usage.completionTokens !== undefined && (
                              <span>{usage.completionTokens} tok</span>
                            )}
                            {usage.tokensPerSec !== undefined && (
                              <span>{usage.tokensPerSec.toFixed(1)} tok/s</span>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Message Attachments */}
                      {msgAttachments.length > 0 && (
                        <div className="mb-2.5 flex flex-wrap gap-2">
                          {msgAttachments.map((att, idx) =>
                            att.kind === "image" && isTauriRuntime() ? (
                              <div
                                key={`${att.path}-${idx}`}
                                className="border rounded-[2px] overflow-hidden max-w-[180px]"
                                style={{
                                  borderColor: "var(--rule-strong)",
                                  backgroundColor: "var(--bg-surface)",
                                }}
                              >
                                <img
                                  src={convertFileSrc(att.path)}
                                  alt={att.name}
                                  className="max-h-[120px] w-auto object-contain block"
                                />
                                <div
                                  className="px-1.5 py-0.5 font-mono-tech text-[9px] truncate border-t"
                                  style={{
                                    borderColor: "var(--rule)",
                                    color: "var(--ink-muted)",
                                  }}
                                >
                                  {att.name}
                                </div>
                              </div>
                            ) : (
                              <span
                                key={`${att.path}-${idx}`}
                                className="px-2 py-0.5 rounded-[2px] border font-mono-tech text-[10px] inline-flex items-center gap-1.5"
                                style={{
                                  borderColor: "var(--rule-strong)",
                                  backgroundColor: "var(--bg-surface)",
                                  color: "var(--ink-secondary)",
                                }}
                              >
                                {att.kind === "image" ? (
                                  <ImageIcon className="w-3 h-3 stroke-[1.3]" />
                                ) : (
                                  <FileText className="w-3 h-3 stroke-[1.3]" />
                                )}
                                <span className="truncate max-w-[200px]">{att.name}</span>
                              </span>
                            )
                          )}
                        </div>
                      )}

                      {/* Reasoning Trace & Tool Calls (Assistant) */}
                      {!isUser && !isEditing && (
                        <>
                          <ReasoningBlock reasoning={msg.reasoning} />
                          <ToolCallsBlock toolCalls={msgToolCalls} />
                        </>
                      )}

                      {/* Body or Inline Editor */}
                      {isEditing ? (
                        <div className="space-y-2">
                          <textarea
                            autoFocus
                            value={editMsgDraft}
                            onChange={(e) => setEditMsgDraft(e.target.value)}
                            rows={Math.min(12, Math.max(3, editMsgDraft.split("\n").length + 1))}
                            onKeyDown={(e) => {
                              if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                                e.preventDefault();
                                void handleSaveEditMessage(msg, isUser);
                              }
                              if (e.key === "Escape") setEditingMsgId(null);
                            }}
                            className="w-full p-3 rounded-[2px] border text-[12.5px] font-light leading-relaxed outline-none resize-y select-text"
                            style={{
                              borderColor: "var(--accent)",
                              backgroundColor: "var(--bg-elevated)",
                              color: "var(--ink-primary)",
                            }}
                          />
                          <div className="flex items-center gap-2">
                            {isUser && (
                              <button
                                type="button"
                                onClick={() => void handleSaveEditMessage(msg, true)}
                                className="h-7 px-3 rounded-[2px] text-[11px] font-normal cursor-pointer"
                                style={{
                                  backgroundColor: "var(--accent)",
                                  color: "var(--accent-ink)",
                                }}
                              >
                                Save &amp; Resend
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void handleSaveEditMessage(msg, false)}
                              className="h-7 px-3 rounded-[2px] border text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
                              style={{
                                borderColor: "var(--rule-strong)",
                                color: "var(--ink-primary)",
                              }}
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingMsgId(null)}
                              className="h-7 px-2.5 rounded-[2px] text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
                              style={{ color: "var(--ink-muted)" }}
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : isUser ? (
                        <div
                          className="text-[13px] font-light leading-[1.68] whitespace-pre-wrap break-words select-text"
                          style={{ color: "var(--ink-primary)" }}
                        >
                          {msg.content}
                        </div>
                      ) : (
                        <MarkdownMessage content={msg.content} />
                      )}

                      {/* Message Action Bar */}
                      {!isEditing && !streaming && (
                        <div className="mt-2 flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity select-none">
                          <button
                            type="button"
                            onClick={() => handleCopyMessage(msg)}
                            className="h-6 px-1.5 rounded-[2px] flex items-center gap-1 font-mono-tech text-[9.5px] hover:bg-[var(--bg-hover)] cursor-pointer"
                            style={{
                              color:
                                copiedMsgId === msg.id
                                  ? "var(--accent)"
                                  : "var(--ink-muted)",
                            }}
                            title="Copy markdown"
                          >
                            {copiedMsgId === msg.id ? (
                              <Check className="w-3 h-3 stroke-[1.4]" />
                            ) : (
                              <Copy className="w-3 h-3 stroke-[1.3]" />
                            )}
                            <span>{copiedMsgId === msg.id ? "COPIED" : "COPY"}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleStartEditMessage(msg)}
                            className="h-6 px-1.5 rounded-[2px] flex items-center gap-1 font-mono-tech text-[9.5px] hover:bg-[var(--bg-hover)] cursor-pointer"
                            style={{ color: "var(--ink-muted)" }}
                            title="Edit message"
                          >
                            <Pencil className="w-3 h-3 stroke-[1.3]" />
                            <span>EDIT</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => void handleRegenerate(msg)}
                            className="h-6 px-1.5 rounded-[2px] flex items-center gap-1 font-mono-tech text-[9.5px] hover:bg-[var(--bg-hover)] cursor-pointer"
                            style={{ color: "var(--ink-muted)" }}
                            title={
                              isUser
                                ? "Re-run from this prompt"
                                : "Regenerate this response"
                            }
                          >
                            <RotateCw className="w-3 h-3 stroke-[1.3]" />
                            <span>{isUser ? "RERUN" : "REGEN"}</span>
                          </button>

                          {!isUser && (
                            <button
                              type="button"
                              onClick={() => void handleSaveMessageToNote(msg)}
                              className="h-6 px-1.5 rounded-[2px] flex items-center gap-1 font-mono-tech text-[9.5px] hover:bg-[var(--bg-hover)] cursor-pointer"
                              style={{
                                color:
                                  savedNoteMsgId === msg.id
                                    ? "var(--accent)"
                                    : "var(--ink-muted)",
                              }}
                              title="Save response to Atelier Notes"
                            >
                              {savedNoteMsgId === msg.id ? (
                                <Check className="w-3 h-3 stroke-[1.4]" />
                              ) : (
                                <StickyNote className="w-3 h-3 stroke-[1.3]" />
                              )}
                              <span>
                                {savedNoteMsgId === msg.id ? "NOTED" : "NOTE"}
                              </span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => void handleDeleteMessage(msg)}
                            className="h-6 px-1.5 rounded-[2px] flex items-center gap-1 font-mono-tech text-[9.5px] hover:bg-[var(--bg-hover)] cursor-pointer"
                            style={{ color: "var(--ink-faint)" }}
                            title="Delete message"
                          >
                            <Trash2 className="w-3 h-3 stroke-[1.3]" />
                          </button>
                        </div>
                      )}
                    </article>
                  );
                })}

                {/* Active Streaming Assistant Bubble */}
                {streaming && (
                  <article
                    style={{
                      borderLeft: "2px solid var(--accent)",
                      paddingLeft: "16px",
                    }}
                  >
                    <div className="flex items-center gap-2 mb-1.5 font-mono-tech text-[9.5px] tracking-[0.12em] select-none">
                      <span style={{ color: "var(--accent)", fontWeight: 500 }}>
                        ASSISTANT
                      </span>
                      <span style={{ color: "var(--ink-faint)" }}>
                        // {chatModel}
                      </span>
                      <span
                        className="animate-pulse"
                        style={{ color: "var(--accent)" }}
                      >
                        STREAMING
                      </span>
                    </div>

                    <ReasoningBlock reasoning={streamingReasoning} streaming />

                    {activeToolStatus && (
                      <div
                        className="mb-2.5 px-2.5 h-7 border rounded-[2px] flex items-center gap-2 font-mono-tech text-[10px]"
                        style={{
                          borderColor: "var(--accent)",
                          backgroundColor: "var(--accent-soft)",
                          color: "var(--accent)",
                        }}
                      >
                        <Wrench className="w-3 h-3 stroke-[1.4] animate-spin" />
                        <span>{activeToolStatus}</span>
                      </div>
                    )}

                    {streamingContent ? (
                      <MarkdownMessage content={streamingContent} streaming />
                    ) : !streamingReasoning && !activeToolStatus ? (
                      <div
                        className="font-mono-tech text-[11px] animate-pulse"
                        style={{ color: "var(--ink-faint)" }}
                      >
                        Generating…
                      </div>
                    ) : null}
                  </article>
                )}

                {/* Stream Error Banner */}
                {streamError && (
                  <div
                    className="p-3 border rounded-[2px] flex items-start justify-between gap-3"
                    style={{
                      borderColor: "var(--accent)",
                      backgroundColor: "var(--accent-soft)",
                    }}
                  >
                    <div className="min-w-0">
                      <div
                        className="font-mono-tech text-[9.5px] uppercase tracking-[0.12em] mb-0.5"
                        style={{ color: "var(--accent)" }}
                      >
                        REQUEST ERROR
                      </div>
                      <div
                        className="font-mono-tech text-[11px] break-words select-text"
                        style={{ color: "var(--ink-primary)" }}
                      >
                        {streamError}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleRetryLast()}
                        className="h-6 px-2 rounded-[2px] border font-mono-tech text-[9.5px] cursor-pointer"
                        style={{
                          borderColor: "var(--accent)",
                          color: "var(--accent)",
                        }}
                      >
                        RETRY
                      </button>
                      <button
                        type="button"
                        onClick={() => setStreamError(null)}
                        className="w-6 h-6 flex items-center justify-center cursor-pointer"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Bottom Composer */}
        <div
          className="shrink-0 border-t px-6 py-3.5 relative"
          style={{
            borderColor: "var(--rule)",
            backgroundColor: "var(--bg-surface)",
          }}
        >
          <div className="max-w-[780px] mx-auto space-y-2">
            {/* Attached files/images chips */}
            {attachments.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {attachments.map((att) => (
                  <span
                    key={att.path}
                    className="h-6 pl-2 pr-1 rounded-[2px] border inline-flex items-center gap-1.5 font-mono-tech text-[10px]"
                    style={{
                      borderColor: "var(--rule-strong)",
                      backgroundColor: "var(--bg-elevated)",
                      color: "var(--ink-secondary)",
                    }}
                  >
                    {att.kind === "image" ? (
                      <ImageIcon className="w-3 h-3 stroke-[1.3]" style={{ color: "var(--accent)" }} />
                    ) : (
                      <FileText className="w-3 h-3 stroke-[1.3]" />
                    )}
                    <span className="max-w-[180px] truncate">{att.name}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setAttachments((prev) => prev.filter((a) => a.path !== att.path))
                      }
                      className="w-4 h-4 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            {/* Input Box */}
            <div
              className="border rounded-[2px] overflow-hidden"
              style={{
                borderColor: "var(--rule-strong)",
                backgroundColor: "var(--bg-elevated)",
              }}
            >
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
                className="w-full px-3.5 pt-3 pb-2 bg-transparent text-[13px] font-light leading-relaxed outline-none resize-none select-text placeholder:text-[var(--ink-faint)]"
                style={{ color: "var(--ink-primary)" }}
              />

              {/* Composer Bottom Strip */}
              <div
                className="px-2.5 py-1.5 border-t flex items-center justify-between gap-2 select-none"
                style={{ borderColor: "var(--rule)" }}
              >
                <div className="flex items-center gap-2 relative">
                  <button
                    type="button"
                    onClick={() => setAttachMenuOpen((v) => !v)}
                    disabled={streaming}
                    className="h-6 px-2 rounded-[2px] flex items-center gap-1.5 text-[10.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-40"
                    style={{ color: "var(--ink-secondary)" }}
                    title="Attach workspace file or image (Vision)"
                  >
                    <Paperclip className="w-3 h-3 stroke-[1.35]" />
                    <span className="font-mono-tech text-[9.5px]">ATTACH</span>
                  </button>

                  {/* Workspace File Picker Popover */}
                  {attachMenuOpen && (
                    <div
                      className="absolute bottom-8 left-0 z-30 w-[290px] border rounded-[3px] backdrop-blur-xl overflow-hidden"
                      style={{
                        borderColor: "var(--rule-strong)",
                        backgroundColor: "var(--bg-glass)",
                      }}
                    >
                      <div
                        className="p-2 border-b flex items-center justify-between gap-1.5"
                        style={{ borderColor: "var(--rule)" }}
                      >
                        <input
                          autoFocus
                          value={attachQuery}
                          onChange={(e) => setAttachQuery(e.target.value)}
                          placeholder="Filter workspace files…"
                          className="flex-1 min-w-0 h-6 px-2 rounded-[2px] border text-[11px] font-light outline-none placeholder:text-[var(--ink-faint)]"
                          style={{
                            borderColor: "var(--rule)",
                            backgroundColor: "var(--bg-elevated)",
                            color: "var(--ink-primary)",
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => setAttachMenuOpen(false)}
                          className="w-6 h-6 flex items-center justify-center cursor-pointer"
                          style={{ color: "var(--ink-muted)" }}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>

                      <div className="max-h-[200px] overflow-y-auto p-1 space-y-0.5">
                        {attachableWorkspaceFiles.length === 0 ? (
                          <div
                            className="px-2.5 py-3 text-[11px] font-light text-center"
                            style={{ color: "var(--ink-faint)" }}
                          >
                            No text/code/image files in current folder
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
                              className="w-full px-2 py-1.5 rounded-[2px] flex items-center gap-2 text-left hover:bg-[var(--bg-hover)] cursor-pointer"
                            >
                              {it.category === "image" ? (
                                <ImageIcon
                                  className="w-3 h-3 stroke-[1.3] shrink-0"
                                  style={{ color: "var(--accent)" }}
                                />
                              ) : (
                                <FileText
                                  className="w-3 h-3 stroke-[1.3] shrink-0"
                                  style={{ color: "var(--ink-muted)" }}
                                />
                              )}
                              <span
                                className="text-[11px] font-light truncate"
                                style={{ color: "var(--ink-primary)" }}
                              >
                                {it.name}
                              </span>
                            </button>
                          ))
                        )}
                      </div>

                      <div
                        className="p-1.5 border-t"
                        style={{ borderColor: "var(--rule)" }}
                      >
                        <button
                          type="button"
                          onClick={() => void handlePickDiskFile()}
                          className="w-full h-7 px-2 rounded-[2px] font-mono-tech text-[10px] hover:bg-[var(--bg-hover)] cursor-pointer text-left"
                          style={{ color: "var(--accent)" }}
                        >
                          + Browse file or image from disk…
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Active Parameter Telemetry */}
                  <button
                    type="button"
                    onClick={onOpenAiSettings}
                    className="hidden sm:inline-flex items-center gap-1.5 font-mono-tech text-[9.5px] hover:underline cursor-pointer"
                    style={{ color: "var(--ink-faint)" }}
                    title="Open AI & Models Settings to adjust generation parameters"
                  >
                    <span>T {params.temperature.toFixed(2)}</span>
                    <span>·</span>
                    <span>P {params.topP.toFixed(2)}</span>
                    {aiSettings.providerMode !== "openai" && (
                      <>
                        <span>·</span>
                        <span>K {params.topK}</span>
                      </>
                    )}
                    {aiSettings.providerMode === "ollama" && (
                      <>
                        <span>·</span>
                        <span>CTX {params.numCtx}</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Send / Stop */}
                {streaming ? (
                  <button
                    type="button"
                    onClick={handleStopStream}
                    className="atelier-btn h-7 px-3 flex items-center gap-1.5 text-[11px] font-normal cursor-pointer"
                    style={{
                      backgroundColor: "var(--accent)",
                      color: "var(--accent-ink)",
                    }}
                  >
                    <Square className="w-2.5 h-2.5 fill-current" />
                    <span className="font-mono-tech text-[10px]">STOP</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleSend()}
                    disabled={!draft.trim() && attachments.length === 0}
                    className="atelier-btn atelier-btn-primary h-7 px-3 flex items-center gap-1.5 text-[11px] font-normal cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                    style={{
                      backgroundColor: "var(--ink-primary)",
                      color: "var(--bg-canvas)",
                    }}
                  >
                    <Send className="w-3 h-3 stroke-[1.4]" />
                    <span className="font-mono-tech text-[10px]">SEND</span>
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
