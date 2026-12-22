import { useEffect, useState } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { probeMedia, type VideoSubtitleStream } from "../../modules/media/api";
import {
  X,
  Scissors,
  Sliders,
  Film,
  Music,
  Image as ImageIcon,
  Copy,
  Check,
  Pencil,
  FilePenLine,
  Eye,
  Globe,
  StickyNote,
  FilePlus2,
  FolderPlus,
  Clipboard,
  Play,
  PlaySquare,
  LayoutDashboard,
  Sparkles,
  Pin,
  Calculator,
  Search,
  Timer,
  Wallet,
  Bookmark,
  CheckSquare,
  GitBranch,
  GitCompare,
  HardDrive,
  Palette,
  Shield,
  Wrench,
  Inbox,
  SlidersHorizontal,
  ClipboardPaste,
  FolderOpen,
  Terminal,
  RefreshCw,
  Trash2,
} from "lucide-react";
import type { LibrarySidebarActions } from "./ExplorerShellHeader";
import type { Dictionary, Locale } from "../i18n";
import { getSubLabel } from "../i18n";
import { isTauriRuntime } from "../ipc";
import type {
  MediaSpecs,
  NoteItem,
  QuickAction,
  WorkspaceEntry,
  WorkspaceItem,
} from "../types";
import { useVideoThumbnail } from "../../modules/video-player/thumbnails";
import { ZineKanjiStamp } from "./ZineArt";

interface InspectorPaneProps {
  open?: boolean;
  readOnly?: boolean;
  t: Dictionary;
  locale: Locale;
  bilingual: boolean;
  workspace: WorkspaceEntry;
  itemCount: number;
  workspaceItems?: WorkspaceItem[];
  workspaceMemo: string;
  onChangeWorkspaceMemo: (value: string) => void;
  quickActions: QuickAction[];
  onRunQuickAction: (action: QuickAction) => void;
  recentNotes: NoteItem[];
  onOpenNote: (noteId?: string | null) => void;
  item: WorkspaceItem | null;
  onClose: () => void;
  onOpenInEditor: (item: WorkspaceItem) => void;
  onOpenInBrowser: (path: string) => void;
  onOpenMediaStudio: (item: WorkspaceItem) => void;
  onOpenImageStudio: (item: WorkspaceItem) => void;
  onOpenWaifu2x?: (item: WorkspaceItem) => void;
  onUpdateMedia: (id: string, patch: Partial<MediaSpecs>) => void;
  onUpdateNote: (id: string, note: string) => void;
  onAddTag: (id: string, tag: string) => void;
  onRemoveTag: (id: string, tag: string) => void;
  onAiAutoTag?: (item: WorkspaceItem) => Promise<void>;
  aiAutoTaggingId?: string | null;
  aiSupportsVision?: boolean;
  onTriggerMediaJob: (item: WorkspaceItem, actionLabel: string) => void;
  isHome?: boolean;
  libraryActions?: LibrarySidebarActions | null;
}

function QuickActionIcon({ icon }: { icon?: QuickAction["icon"] }) {
  const cls = "w-3.5 h-3.5 stroke-[1.35] shrink-0";
  switch (icon) {
    case "note":
      return <StickyNote className={cls} />;
    case "file":
      return <FilePlus2 className={cls} />;
    case "folder":
      return <FolderPlus className={cls} />;
    case "paste":
      return <Clipboard className={cls} />;
    case "youtube":
      return <PlaySquare className={cls} />;
    case "moodboard":
      return <LayoutDashboard className={cls} />;
    case "calculator":
      return <Calculator className={cls} />;
    case "search":
      return <Search className={cls} />;
    case "timer":
      return <Timer className={cls} />;
    case "wallet":
      return <Wallet className={cls} />;
    case "tasks":
      return <CheckSquare className={cls} />;
    case "compare":
      return <GitCompare className={cls} />;
    case "storage":
      return <HardDrive className={cls} />;
    case "git":
      return <GitBranch className={cls} />;
    case "swatches":
      return <Palette className={cls} />;
    case "bookmarks":
      return <Bookmark className={cls} />;
    case "devtools":
      return <Wrench className={cls} />;
    case "vpn":
      return <Shield className={cls} />;
    case "clipboard":
      return <Clipboard className={cls} />;
    default:
      return <Sparkles className={cls} />;
  }
}

const QUICK_ACTION_JP: Record<string, string> = {
  note: "記録",
  file: "新規",
  folder: "階層",
  paste: "貼付",
  youtube: "映像",
  moodboard: "画廊",
  sparkles: "対話",
  calculator: "電卓",
  search: "検索",
  timer: "集中",
  wallet: "出納",
  tasks: "課題",
  compare: "差分",
  storage: "容量",
  git: "版管理",
  swatches: "色彩",
  bookmarks: "栞",
  devtools: "工具",
  vpn: "通信",
  clipboard: "履歴",
};

export function InspectorPane({
  open = true,
  readOnly = false,
  t,
  locale,
  bilingual,
  workspace,
  itemCount,
  workspaceItems = [],
  quickActions,
  onRunQuickAction,
  recentNotes,
  onOpenNote,
  item,
  onClose,
  onOpenInEditor,
  onOpenInBrowser,
  onOpenMediaStudio,
  onOpenImageStudio,
  onOpenWaifu2x,
  onUpdateMedia,
  onUpdateNote,
  onAddTag,
  onRemoveTag,
  onAiAutoTag,
  aiAutoTaggingId,
  aiSupportsVision = false,
  onTriggerMediaJob,
  isHome = false,
  libraryActions = null,
}: InspectorPaneProps) {
  const [editingMeta, setEditingMeta] = useState(false);
  const [newTag, setNewTag] = useState("");
  const [copiedPath, setCopiedPath] = useState(false);
  const [probedSubs, setProbedSubs] = useState<VideoSubtitleStream[]>([]);

  useEffect(() => {
    setProbedSubs([]);
    if (!item || item.category !== "video") return;
    if (item.media?.subtitleTracks && item.media.subtitleTracks.length > 0) return;
    let cancelled = false;
    void probeMedia(item.id, item.path)
      .then((res) => {
        if (!cancelled && res?.subtitleStreams) {
          setProbedSubs(res.subtitleStreams);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [item?.id, item?.path, item?.category, item?.media?.subtitleTracks]);
  const [thumbFailed, setThumbFailed] = useState(false);
  const videoThumbUrl = useVideoThumbnail(
    item,
    Boolean(open && item?.category === "video")
  );

  // Reset edit mode & thumbnail error state when switching selected file
  useEffect(() => {
    setEditingMeta(false);
    setNewTag("");
    setThumbFailed(false);
  }, [item?.id, item?.path]);

  const headerTitle = item
    ? t.inspectorTitle
    : libraryActions
      ? "Library Actions"
      : t.quickActionsTitle;
  const subTitle = item
    ? getSubLabel("inspectorTitle", locale, bilingual)
    : libraryActions
      ? (bilingual ? "蔵書操作" : "")
      : getSubLabel("quickActionsTitle", locale, bilingual);

  const handleCopyPath = () => {
    if (!item) return;
    void navigator.clipboard?.writeText(item.path);
    setCopiedPath(true);
    window.setTimeout(() => setCopiedPath(false), 1400);
  };

  return (
    <aside
      aria-hidden={!open}
      inert={!open || undefined}
      className="atelier-sidebar-shell shrink-0 overflow-hidden"
      style={{
        width: open ? 296 : 0,
      }}
    >
      <div
        className={`w-[296px] h-full border-l flex flex-col overflow-y-auto ${
          open
            ? "atelier-sidebar-layer-enter opacity-100 translate-x-0 pointer-events-auto"
            : "atelier-sidebar-layer opacity-0 translate-x-4 pointer-events-none"
        }`}
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--rule)",
        }}
      >
      {/* Header with Edit Metadata + Collapse Button */}
      <div
        className="h-[46px] shrink-0 px-5 border-b flex items-center justify-between"
        style={{ borderColor: "var(--rule)" }}
      >
        <div className="flex items-center gap-2">
          <span
            className="atelier-title text-[10.5px]"
            style={{ color: "var(--ink-primary)" }}
          >
            {headerTitle}
          </span>
          {bilingual && (
            <ZineKanjiStamp kanji={item ? "検" : libraryActions ? "庫" : "速"} label={subTitle} />
          )}
        </div>

        <div className="flex items-center gap-1">
          {item && !readOnly && (
            <button
              onClick={() => setEditingMeta((v) => !v)}
              className="h-6 px-2 flex items-center gap-1 text-[11px] font-light rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
              style={{
                color: editingMeta ? "var(--accent)" : "var(--ink-muted)",
              }}
              title={editingMeta ? t.metaDone : t.metaEdit}
            >
              {!editingMeta && <Pencil className="w-3 h-3 stroke-[1.3]" />}
              <span>{editingMeta ? t.metaDone : t.metaEdit}</span>
            </button>
          )}
          <button
            onClick={onClose}
            className="w-6 h-6 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
            style={{ color: "var(--ink-muted)" }}
            aria-label="Hide Dossier"
          >
            <X className="w-3.5 h-3.5 stroke-[1.3]" />
          </button>
        </div>
      </div>

      {!item && libraryActions ? (
        <div className="flex-1 flex flex-col p-5 gap-3 select-none">
          <div className="font-mono-tech text-[10px] tracking-[0.14em] uppercase" style={{ color: "var(--ink-faint)" }}>
            {libraryActions.bucketLabel}
          </div>

          {libraryActions.hasOsIntake && libraryActions.onSweepOsIntake && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={libraryActions.onSweepOsIntake}
                className="flex-1 h-8 px-3 rounded-[2px] border flex items-center gap-2 text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{
                  borderColor: libraryActions.osIntakePendingCount > 0 ? "var(--accent)" : "var(--rule-strong)",
                  color: libraryActions.osIntakePendingCount > 0 ? "var(--accent)" : "var(--ink-primary)",
                  backgroundColor: libraryActions.osIntakePendingCount > 0 ? "var(--accent-soft)" : "var(--bg-elevated)",
                }}
              >
                <Inbox className="w-3.5 h-3.5 stroke-[1.35] shrink-0" />
                <span className="truncate">
                  OS Intake{libraryActions.osIntakePendingCount > 0 ? ` (${libraryActions.osIntakePendingCount})` : ""}
                </span>
              </button>
              {libraryActions.onOpenIntakeSettings && (
                <button
                  type="button"
                  onClick={libraryActions.onOpenIntakeSettings}
                  className="w-8 h-8 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                  style={{ borderColor: "var(--rule-strong)", color: "var(--ink-secondary)" }}
                  title="Configure System Drive → Library Intake rules"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 stroke-[1.3]" />
                </button>
              )}
            </div>
          )}

          {libraryActions.fileClipboardCount > 0 && libraryActions.onPaste && (
            <button
              type="button"
              disabled={libraryActions.busy}
              onClick={libraryActions.onPaste}
              className="w-full h-8 px-3 rounded-[2px] border flex items-center gap-2 text-[11px] font-mono-tech hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-50"
              style={{
                borderColor: "var(--accent)",
                color: "var(--accent)",
                backgroundColor: "var(--accent-soft)",
              }}
            >
              <ClipboardPaste className="w-3.5 h-3.5 stroke-[1.4] shrink-0" />
              <span>PASTE ({libraryActions.fileClipboardCount})</span>
            </button>
          )}

          <div className="space-y-1.5">
            <button
              type="button"
              onClick={libraryActions.onNewFile}
              className="w-full h-8 px-3 rounded-[2px] border flex items-center gap-2 text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ borderColor: "var(--rule)", backgroundColor: "var(--bg-elevated)", color: "var(--ink-primary)" }}
            >
              <FilePlus2 className="w-3.5 h-3.5 stroke-[1.35] shrink-0" />
              <span>New File</span>
            </button>
            <button
              type="button"
              onClick={libraryActions.onNewFolder}
              className="w-full h-8 px-3 rounded-[2px] border flex items-center gap-2 text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ borderColor: "var(--rule)", backgroundColor: "var(--bg-elevated)", color: "var(--ink-primary)" }}
            >
              <FolderPlus className="w-3.5 h-3.5 stroke-[1.35] shrink-0" />
              <span>New Folder</span>
            </button>
            <button
              type="button"
              onClick={libraryActions.onRefresh}
              disabled={libraryActions.refreshing}
              className="w-full h-8 px-3 rounded-[2px] border flex items-center gap-2 text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-50"
              style={{ borderColor: "var(--rule)", backgroundColor: "var(--bg-elevated)", color: "var(--ink-primary)" }}
            >
              <RefreshCw className={`w-3.5 h-3.5 stroke-[1.35] shrink-0 ${libraryActions.refreshing ? "animate-spin" : ""}`} />
              <span>Refresh</span>
            </button>
          </div>

          {libraryActions.currentDir && (
            <div className="pt-2 border-t space-y-1.5" style={{ borderColor: "var(--rule)" }}>
              <button
                type="button"
                onClick={libraryActions.onCopyPath}
                className="w-full h-8 px-3 rounded-[2px] border flex items-center gap-2 text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{
                  borderColor: "var(--rule)",
                  color: libraryActions.copiedPath ? "var(--accent)" : "var(--ink-secondary)",
                }}
              >
                {libraryActions.copiedPath ? (
                  <Check className="w-3.5 h-3.5 stroke-[1.4] shrink-0" />
                ) : (
                  <Copy className="w-3.5 h-3.5 stroke-[1.35] shrink-0" />
                )}
                <span>{libraryActions.copiedPath ? t.copied : t.copyPath}</span>
              </button>
              <button
                type="button"
                onClick={libraryActions.onOpenTerminal}
                className="w-full h-8 px-3 rounded-[2px] border flex items-center gap-2 text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{ borderColor: "var(--rule)", color: "var(--ink-secondary)" }}
              >
                <Terminal className="w-3.5 h-3.5 stroke-[1.35] shrink-0" />
                <span>Open in Terminal</span>
              </button>
              <button
                type="button"
                onClick={libraryActions.onRevealInExplorer}
                className="w-full h-8 px-3 rounded-[2px] border flex items-center gap-2 text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{ borderColor: "var(--rule)", color: "var(--ink-secondary)" }}
              >
                <FolderOpen className="w-3.5 h-3.5 stroke-[1.35] shrink-0" />
                <span>Open in Explorer</span>
              </button>
            </div>
          )}

          {libraryActions.isCustomLibrary && libraryActions.onRemoveCustomLibrary && (
            <div className="pt-2 border-t" style={{ borderColor: "var(--rule)" }}>
              <button
                type="button"
                onClick={libraryActions.onRemoveCustomLibrary}
                className="w-full h-8 px-3 rounded-[2px] border flex items-center gap-2 text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{ borderColor: "var(--rule-strong)", color: "var(--ink-muted)" }}
              >
                <Trash2 className="w-3.5 h-3.5 stroke-[1.35] shrink-0" />
                <span>Remove Library</span>
              </button>
            </div>
          )}
        </div>
      ) : !item && isHome ? (
        <div className="flex-1 flex flex-col justify-between p-5 gap-4 select-none">
          {/* Top: Extensible Module Quick Actions + Recent Notes */}
          <div className="space-y-4">
            <div className="space-y-2">
              {quickActions.map((action, idx) => {
                const label = action.labelKey ? t[action.labelKey] : action.label ?? action.id;
                const desc = action.descriptionKey
                  ? t[action.descriptionKey]
                  : action.description;
                const jpMicro = action.icon ? QUICK_ACTION_JP[action.icon] : undefined;
                return (
                  <button
                    key={`${action.moduleId}:${action.id}`}
                    onClick={() => onRunQuickAction(action)}
                    className={`atelier-card w-full px-3 py-2.5 border flex items-start justify-between gap-2.5 text-left cursor-pointer hover:bg-[var(--bg-hover)] ${
                      action.accent ? "atelier-btn-accent" : ""
                    }`}
                    style={{
                      backgroundColor: action.accent
                        ? "var(--accent-soft)"
                        : "var(--bg-elevated)",
                      borderColor: action.accent
                        ? "var(--accent)"
                        : "var(--rule)",
                    }}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span
                        className="font-mono-tech text-[9px] mt-0.5 shrink-0"
                        style={{
                          color: action.accent
                            ? "var(--accent)"
                            : "var(--ink-faint)",
                        }}
                      >
                        {String(idx + 1).padStart(2, "0")}
                      </span>
                      <span
                        className="mt-0.5"
                        style={{
                          color: action.accent
                            ? "var(--accent)"
                            : "var(--ink-muted)",
                        }}
                      >
                        <QuickActionIcon icon={action.icon} />
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-baseline gap-1.5 min-w-0">
                          <span
                            className="atelier-control text-[12px] font-normal truncate"
                            style={{ color: "var(--ink-primary)" }}
                          >
                            {label}
                          </span>
                          {bilingual && jpMicro && (
                            <span
                              className="font-jp-display text-[9px] tracking-[0.12em] shrink-0"
                              style={{ color: "var(--ink-faint)" }}
                            >
                              {jpMicro}
                            </span>
                          )}
                        </div>
                        {desc && (
                          <div
                            className="text-[10.5px] font-light truncate mt-0.5"
                            style={{ color: "var(--ink-muted)" }}
                          >
                            {desc}
                          </div>
                        )}
                      </div>
                    </div>
                    {action.shortcut && (
                      <span
                        className="font-mono-tech text-[9px] tracking-[0.06em] uppercase shrink-0 mt-0.5"
                        style={{
                          color: action.accent
                            ? "var(--accent)"
                            : "var(--ink-faint)",
                        }}
                      >
                        {action.shortcut}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Recent Notes Peek */}
            {recentNotes.length > 0 && (
              <div className="pt-4 border-t space-y-2" style={{ borderColor: "var(--rule)" }}>
                <div className="flex items-center justify-between">
                  <span
                    className="text-[10px] tracking-[0.16em] uppercase"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    {t.notesTitle}
                  </span>
                  <button
                    onClick={() => onOpenNote(null)}
                    className="font-mono-tech text-[9.5px] hover:underline cursor-pointer"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    {String(recentNotes.length).padStart(2, "0")} →
                  </button>
                </div>

                <div className="space-y-1">
                  {recentNotes.slice(0, 4).map((note) => (
                    <button
                      key={note.id}
                      onClick={() => onOpenNote(note.id)}
                      className="w-full px-2.5 py-1.5 rounded-[2px] flex items-center gap-2 text-left hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                    >
                      {note.pinned ? (
                        <Pin
                          className="w-2.5 h-2.5 stroke-[1.5] shrink-0"
                          style={{ color: "var(--accent)" }}
                        />
                      ) : (
                        <StickyNote
                          className="w-3 h-3 stroke-[1.25] shrink-0"
                          style={{ color: "var(--ink-faint)" }}
                        />
                      )}
                      <span
                        className="text-[11.5px] font-light truncate"
                        style={{ color: "var(--ink-secondary)" }}
                      >
                        {note.title}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Bottom: Editorial Smoke / Brush Typography + Archive Count */}
          <div className="mt-auto pt-4 border-t space-y-3" style={{ borderColor: "var(--rule)" }}>
            <div className="py-1 flex flex-col items-center">
              <svg
                viewBox="0 0 220 190"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                className="w-[168px] h-[142px]"
                style={{ color: "var(--ink-primary)" }}
                aria-hidden="true"
              >
                {/* Thin architectural frame line */}
                <line
                  x1="28"
                  y1="158"
                  x2="192"
                  y2="158"
                  stroke="currentColor"
                  strokeWidth="0.7"
                  opacity="0.16"
                />

                {/* Rising smoke wisp (continuous fine single stroke) */}
                <path
                  d="M110 144 C110 120, 92 114, 96 92 C100 70, 126 66, 120 44 C116 30, 102 24, 106 14"
                  stroke="currentColor"
                  strokeWidth="1"
                  strokeLinecap="round"
                  opacity="0.28"
                />
                <path
                  d="M114 144 C122 124, 134 114, 126 94 C118 76, 94 74, 98 52 C100 38, 112 30, 112 20"
                  stroke="currentColor"
                  strokeWidth="0.65"
                  strokeLinecap="round"
                  opacity="0.15"
                />

                {/* Crisp angular street-tag cross slash */}
                <path
                  d="M44 116 L176 74"
                  stroke="currentColor"
                  strokeWidth="0.85"
                  opacity="0.22"
                />
                <path
                  d="M62 128 L148 100"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  opacity="0.08"
                />

                {/* Single lit ember point at base of smoke */}
                <circle cx="110" cy="146" r="2.2" fill="var(--accent)" opacity="0.9" />
                <circle cx="110" cy="146" r="5.5" stroke="var(--accent)" strokeWidth="0.6" opacity="0.3" />

                {/* Ghosted oversized watermark kanji */}
                <text
                  x="110"
                  y="112"
                  textAnchor="middle"
                  fontSize="54"
                  fill="currentColor"
                  opacity="0.055"
                  style={{ fontFamily: "var(--font-jp-display)", fontWeight: 300 }}
                >
                  間
                </text>
              </svg>

              <div className="text-center mt-1">
                <div
                  className="atelier-title text-[12.5px]"
                  style={{ color: "var(--ink-secondary)" }}
                >
                  {workspace.name.replace(/_/g, " ")}
                </div>
                {workspace.jpLabel && (
                  <div
                    className="font-jp-display text-[10.5px] font-extralight tracking-[0.16em] mt-1"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    {workspace.jpLabel}
                  </div>
                )}
              </div>
            </div>

            {/* Bottom Quiet Edition Line */}
            <div
              className="pt-2.5 border-t flex items-center justify-between font-mono-tech text-[9.5px] tracking-[0.16em]"
              style={{ borderColor: "var(--rule)", color: "var(--ink-faint)" }}
            >
              <span>ARCHIVE</span>
              <span>{String(itemCount).padStart(2, "0")}</span>
            </div>
          </div>
        </div>
      ) : !item ? null : (
        <div className="flex-1 flex flex-col p-5 space-y-5">
          {/* Media Preview Stage: real scaled thumbnail for images/videos, dark stage for audio */}
          {item.category === "image" && isTauriRuntime() && !thumbFailed ? (
            <button
              type="button"
              onClick={() => onOpenInEditor(item)}
              className="w-full rounded-[3px] border overflow-hidden flex items-center justify-center cursor-pointer hover:opacity-95 transition-opacity"
              style={{
                borderColor: "var(--rule)",
                backgroundColor: "var(--bg-elevated)",
              }}
              title={t.ctxEditInAtelier}
            >
              <img
                src={convertFileSrc(item.path)}
                alt={item.name}
                onError={() => setThumbFailed(true)}
                className="w-full h-auto max-h-[260px] object-contain block"
                draggable={false}
              />
            </button>
          ) : item.category === "video" ? (
            <button
              type="button"
              onClick={() => onOpenInEditor(item)}
              className="w-full h-[140px] rounded-[3px] border flex flex-col items-center justify-center relative overflow-hidden cursor-pointer group"
              style={{
                borderColor: "var(--rule)",
                backgroundColor: "var(--ink-primary)",
                color: "var(--bg-canvas)",
              }}
              title={t.ctxPlayInAtelier}
            >
              {videoThumbUrl ? (
                <img
                  src={videoThumbUrl}
                  alt={item.name}
                  className="w-full h-full object-cover block group-hover:scale-[1.02] transition-transform duration-200"
                  draggable={false}
                />
              ) : (
                <div className="opacity-35">
                  <Film className="w-6 h-6 stroke-[1.1]" />
                </div>
              )}

              <div
                className="absolute inset-0 flex items-center justify-center transition-colors"
                style={{
                  backgroundColor: videoThumbUrl
                    ? "rgba(10, 10, 12, 0.28)"
                    : "transparent",
                }}
              >
                <span
                  className="w-9 h-9 rounded-full flex items-center justify-center border backdrop-blur-sm group-hover:scale-105 transition-transform"
                  style={{
                    backgroundColor: "rgba(10, 10, 12, 0.65)",
                    borderColor: "rgba(255, 255, 255, 0.25)",
                    color: "#ffffff",
                  }}
                >
                  <Play className="w-4 h-4 ml-0.5 fill-current stroke-[1.4]" />
                </span>
              </div>

              {item.media && (
                <div
                  className="absolute bottom-0 inset-x-0 px-2.5 py-1.5 flex items-center justify-between font-mono-tech text-[9.5px]"
                  style={{
                    background:
                      "linear-gradient(to top, rgba(10, 10, 12, 0.78), transparent)",
                    color: "rgba(255, 255, 255, 0.88)",
                  }}
                >
                  <span>{item.media.resolution || item.ext}</span>
                  <span>{item.media.duration || item.media.codec}</span>
                </div>
              )}
            </button>
          ) : (
            item.media && (
              <div
                className="h-[116px] rounded-[3px] flex flex-col items-center justify-center relative overflow-hidden"
                style={{
                  backgroundColor: "var(--ink-primary)",
                  color: "var(--bg-canvas)",
                }}
              >
                <div className="opacity-35">
                  {item.category === "audio" ? (
                    <Music className="w-6 h-6 stroke-[1.1]" />
                  ) : (
                    <ImageIcon className="w-6 h-6 stroke-[1.1]" />
                  )}
                </div>
                <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between font-mono-tech text-[10px] opacity-70">
                  <span>
                    {item.media.resolution || item.media.sampleRate || item.ext}
                  </span>
                  <span>{item.media.duration || item.media.codec}</span>
                </div>
              </div>
            )
          )}

          {/* Title, File ID & Copy Path */}
          <div>
            <h2
              className="text-[16px] font-light tracking-[-0.01em] break-all leading-snug mb-1.5"
              style={{ color: "var(--ink-primary)" }}
            >
              {item.name}
            </h2>
            <div
              className="font-mono-tech text-[11px] font-light flex items-center gap-2 mb-3"
              style={{ color: "var(--ink-muted)" }}
            >
              <span>{item.sizeLabel}</span>
              <span style={{ color: "var(--ink-faint)" }}>·</span>
              <span>{item.modified}</span>
            </div>

            {/* File ID + Copy Path Row */}
            <div
              className="flex items-center justify-between gap-2 pt-2.5 border-t"
              style={{ borderColor: "var(--rule)" }}
            >
              <div className="flex items-center gap-1.5 font-mono-tech text-[10.5px]">
                <span style={{ color: "var(--ink-faint)" }}>{t.metaFileId}</span>
                <span style={{ color: "var(--ink-secondary)" }}>
                  {item.id.toUpperCase()}
                </span>
              </div>
              <button
                onClick={handleCopyPath}
                className="h-6 px-2 flex items-center gap-1.5 text-[11px] font-light rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                style={{
                  color: copiedPath ? "var(--accent)" : "var(--ink-muted)",
                }}
                title={item.path}
              >
                {copiedPath ? (
                  <Check className="w-3 h-3 stroke-[1.4]" />
                ) : (
                  <Copy className="w-3 h-3 stroke-[1.3]" />
                )}
                <span>{copiedPath ? t.copied : t.copyPath}</span>
              </button>
            </div>
          </div>

          {/* Media Telemetry Metadata (Editable in Edit Metadata mode) */}
          {item.media && (
            <div
              className="pt-4 border-t grid grid-cols-2 gap-y-3 gap-x-3"
              style={{ borderColor: "var(--rule)" }}
            >
              {/* Codec */}
              <div>
                <div
                  className="text-[9.5px] tracking-[0.12em] mb-1"
                  style={{ color: "var(--ink-faint)" }}
                >
                  CODEC
                </div>
                {editingMeta && !readOnly ? (
                  <input
                    value={item.media.codec}
                    onChange={(e) =>
                      onUpdateMedia(item.id, { codec: e.target.value })
                    }
                    className="w-full h-7 px-2 rounded-[2px] border font-mono-tech text-[11px] font-light outline-none"
                    style={{
                      borderColor: "var(--rule-strong)",
                      backgroundColor: "var(--bg-elevated)",
                      color: "var(--ink-primary)",
                    }}
                  />
                ) : (
                  <div
                    className="font-mono-tech text-[11px] font-light"
                    style={{ color: "var(--ink-primary)" }}
                  >
                    {item.media.codec || "—"}
                  </div>
                )}
              </div>

              {/* Bitrate */}
              <div>
                <div
                  className="text-[9.5px] tracking-[0.12em] mb-1"
                  style={{ color: "var(--ink-faint)" }}
                >
                  BITRATE
                </div>
                {editingMeta && !readOnly ? (
                  <input
                    value={item.media.bitrate}
                    onChange={(e) =>
                      onUpdateMedia(item.id, { bitrate: e.target.value })
                    }
                    className="w-full h-7 px-2 rounded-[2px] border font-mono-tech text-[11px] font-light outline-none"
                    style={{
                      borderColor: "var(--rule-strong)",
                      backgroundColor: "var(--bg-elevated)",
                      color: "var(--ink-primary)",
                    }}
                  />
                ) : (
                  <div
                    className="font-mono-tech text-[11px] font-light"
                    style={{ color: "var(--ink-primary)" }}
                  >
                    {item.media.bitrate || "—"}
                  </div>
                )}
              </div>

              {/* Resolution (video / image, or always shown while editing media) */}
              {(item.media.resolution !== undefined ||
                editingMeta ||
                item.category === "video" ||
                item.category === "image") && (
                <div>
                  <div
                    className="text-[9.5px] tracking-[0.12em] mb-1"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    RESOLUTION
                  </div>
                  {editingMeta && !readOnly ? (
                    <input
                      value={item.media.resolution ?? ""}
                      onChange={(e) =>
                        onUpdateMedia(item.id, { resolution: e.target.value })
                      }
                      placeholder="1920 × 1080"
                      className="w-full h-7 px-2 rounded-[2px] border font-mono-tech text-[11px] font-light outline-none placeholder:text-[var(--ink-faint)]"
                      style={{
                        borderColor: "var(--rule-strong)",
                        backgroundColor: "var(--bg-elevated)",
                        color: "var(--ink-primary)",
                      }}
                    />
                  ) : (
                    <div
                      className="font-mono-tech text-[11px] font-light"
                      style={{ color: "var(--ink-primary)" }}
                    >
                      {item.media.resolution || "—"}
                    </div>
                  )}
                </div>
              )}

              {/* Frame Rate (video) or Sample Rate (audio) */}
              {(item.media.fps !== undefined ||
                item.category === "video" ||
                (editingMeta && item.category !== "audio")) && (
                <div>
                  <div
                    className="text-[9.5px] tracking-[0.12em] mb-1"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    FRAME RATE
                  </div>
                  {editingMeta && !readOnly ? (
                    <input
                      value={item.media.fps ?? ""}
                      onChange={(e) =>
                        onUpdateMedia(item.id, { fps: e.target.value })
                      }
                      placeholder="24.000 FPS"
                      className="w-full h-7 px-2 rounded-[2px] border font-mono-tech text-[11px] font-light outline-none placeholder:text-[var(--ink-faint)]"
                      style={{
                        borderColor: "var(--rule-strong)",
                        backgroundColor: "var(--bg-elevated)",
                        color: "var(--ink-primary)",
                      }}
                    />
                  ) : (
                    <div
                      className="font-mono-tech text-[11px] font-light"
                      style={{ color: "var(--ink-primary)" }}
                    >
                      {item.media.fps || "—"}
                    </div>
                  )}
                </div>
              )}

              {/* Sample Rate (audio) */}
              {(item.media.sampleRate !== undefined || item.category === "audio") && (
                <div>
                  <div
                    className="text-[9.5px] tracking-[0.12em] mb-1"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    SAMPLE RATE
                  </div>
                  {editingMeta && !readOnly ? (
                    <input
                      value={item.media.sampleRate ?? ""}
                      onChange={(e) =>
                        onUpdateMedia(item.id, { sampleRate: e.target.value })
                      }
                      placeholder="48.0 kHz"
                      className="w-full h-7 px-2 rounded-[2px] border font-mono-tech text-[11px] font-light outline-none placeholder:text-[var(--ink-faint)]"
                      style={{
                        borderColor: "var(--rule-strong)",
                        backgroundColor: "var(--bg-elevated)",
                        color: "var(--ink-primary)",
                      }}
                    />
                  ) : (
                    <div
                      className="font-mono-tech text-[11px] font-light"
                      style={{ color: "var(--ink-primary)" }}
                    >
                      {item.media.sampleRate || "—"}
                    </div>
                  )}
                </div>
              )}

              {/* Duration (video / audio) */}
              {(item.media.duration !== undefined ||
                item.category === "video" ||
                item.category === "audio") && (
                <div>
                  <div
                    className="text-[9.5px] tracking-[0.12em] mb-1"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    DURATION
                  </div>
                  {editingMeta && !readOnly ? (
                    <input
                      value={item.media.duration ?? ""}
                      onChange={(e) =>
                        onUpdateMedia(item.id, { duration: e.target.value })
                      }
                      placeholder="00:00.0"
                      className="w-full h-7 px-2 rounded-[2px] border font-mono-tech text-[11px] font-light outline-none placeholder:text-[var(--ink-faint)]"
                      style={{
                        borderColor: "var(--rule-strong)",
                        backgroundColor: "var(--bg-elevated)",
                        color: "var(--ink-primary)",
                      }}
                    />
                  ) : (
                    <div
                      className="font-mono-tech text-[11px] font-light"
                      style={{ color: "var(--ink-primary)" }}
                    >
                      {item.media.duration || "—"}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {item.category === "video" && (
            <div className="pt-3 border-t grid grid-cols-2 gap-3" style={{ borderColor: "var(--rule)" }}>
              <div><div className="text-[9.5px] tracking-[0.12em] mb-1" style={{ color: "var(--ink-faint)" }}>CONTAINER</div><div className="font-mono-tech text-[11px]" style={{ color: "var(--ink-primary)" }}>{item.media?.format || item.ext.toUpperCase()}</div></div>
              <div><div className="text-[9.5px] tracking-[0.12em] mb-1" style={{ color: "var(--ink-faint)" }}>FILE SIZE</div><div className="font-mono-tech text-[11px]" style={{ color: "var(--ink-primary)" }}>{item.sizeLabel}</div></div>
              <div><div className="text-[9.5px] tracking-[0.12em] mb-1" style={{ color: "var(--ink-faint)" }}>AUDIO</div><div className="font-mono-tech text-[11px]" style={{ color: "var(--ink-primary)" }}>{item.media?.audio || item.media?.codec || "—"}</div></div>
              <div><div className="text-[9.5px] tracking-[0.12em] mb-1" style={{ color: "var(--ink-faint)" }}>SUBTITLES</div><div className="font-mono-tech text-[11px]" style={{ color: "var(--ink-primary)" }}>{(() => {
                const norm = (p: string) => p.replace(/\\/g, "/").toLowerCase();
                const videoStem = norm(item.relPath).replace(/\.[^.]+$/, "");
                const extSubs = workspaceItems
                  .filter((f) => {
                    const ext = f.ext.toLowerCase();
                    const p = norm(f.relPath);
                    return (
                      ["srt", "vtt", "ass"].includes(ext) &&
                      (p.replace(/\.[^.]+$/, "") === videoStem || p.startsWith(`${videoStem}.`))
                    );
                  })
                  .map((f) => f.name);
                const embeddedSubs =
                  item.media?.subtitleTracks && item.media.subtitleTracks.length > 0
                    ? item.media.subtitleTracks
                    : probedSubs.map(
                        (s) => `${s.title || s.language || `Track ${s.streamIndex}`} (${s.codec.toUpperCase()})`
                      );
                const allSubs = [...embeddedSubs, ...extSubs];
                return allSubs.length > 0 ? allSubs.join(", ") : "None detected";
              })()}</div></div>
            </div>
          )}

          {/* Text / Code Quick Open in Atelier Editor (+ Browser for HTML) */}
          {!editingMeta &&
            (item.category === "code" || item.category === "text") && (
              <div className="space-y-2">
                <button
                  onClick={() => onOpenInEditor(item)}
                  className="atelier-btn atelier-btn-primary w-full h-8 px-3 flex items-center justify-between text-[11.5px] font-normal cursor-pointer"
                  style={{
                    backgroundColor: "var(--ink-primary)",
                    color: "var(--bg-canvas)",
                  }}
                >
                  <span className="flex items-center gap-2">
                    {item.ext.toLowerCase() === "docx" ||
                    item.ext.toLowerCase() === "pdf" ? (
                      <>
                        <Eye className="w-3.5 h-3.5 stroke-[1.4]" />
                        View in Atelier
                      </>
                    ) : (
                      <>
                        <FilePenLine className="w-3.5 h-3.5 stroke-[1.4]" />
                        {t.ctxEditInAtelier}
                      </>
                    )}
                  </span>
                  <span className="font-mono-tech text-[9.5px] opacity-70">
                    ENTER
                  </span>
                </button>

                {(item.ext.toLowerCase() === "html" ||
                  item.ext.toLowerCase() === "htm") && (
                  <button
                    onClick={() => onOpenInBrowser(item.path)}
                    className="atelier-btn atelier-btn-outline w-full h-8 px-3 border flex items-center justify-between text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
                    style={{
                      borderColor: "var(--rule-strong)",
                      color: "var(--ink-primary)",
                    }}
                  >
                    <span className="flex items-center gap-2">
                      <Globe className="w-3.5 h-3.5 stroke-[1.3]" />
                      {t.ctxOpenInBrowser}
                    </span>
                  </button>
                )}
              </div>
            )}

          {/* Media Actions */}
          {!editingMeta &&
            (item.category === "video" || item.category === "audio") && (
              <div className="space-y-2">
                {item.category === "video" && (
                  <button
                    onClick={() => onOpenInEditor(item)}
                    className="atelier-btn atelier-btn-primary w-full h-8 px-3 flex items-center justify-between text-[11.5px] font-normal cursor-pointer"
                    style={{
                      backgroundColor: "var(--ink-primary)",
                      color: "var(--bg-canvas)",
                    }}
                  >
                    <span className="flex items-center gap-2">
                      <Play className="w-3.5 h-3.5 stroke-[1.4]" />
                      {t.ctxPlayInAtelier}
                    </span>
                    <span className="font-mono-tech text-[9.5px] opacity-70">
                      ENTER
                    </span>
                  </button>
                )}

                <button
                  onClick={() => onOpenMediaStudio(item)}
                  className="atelier-btn atelier-btn-accent w-full h-8 px-3 flex items-center justify-between text-[11.5px] font-normal cursor-pointer"
                  style={{
                    backgroundColor: "var(--accent)",
                    color: "var(--accent-ink)",
                  }}
                >
                  <span className="flex items-center gap-2">
                    <Sliders className="w-3.5 h-3.5 stroke-[1.4]" />
                    {t.ctxOpenFfmpegStudio}
                  </span>
                  <span className="font-mono-tech text-[9.5px] opacity-80">
                    FFMPEG
                  </span>
                </button>

                <button
                  onClick={() => onTriggerMediaJob(item, "AUTO-COMPRESS → 8MB")}
                  className="atelier-btn atelier-btn-outline w-full h-8 px-3 border flex items-center justify-between text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
                  style={{
                    borderColor: "var(--rule-strong)",
                    color: "var(--ink-primary)",
                  }}
                >
                  <span className="flex items-center gap-2">
                    <Scissors className="w-3.5 h-3.5 stroke-[1.3]" />
                    {t.ctxCompressTarget8mb}
                  </span>
                </button>
              </div>
            )}

          {!editingMeta && item.category === "image" && (
            <div className="space-y-2">
              <button
                onClick={() => onOpenInEditor(item)}
                className="atelier-btn atelier-btn-primary w-full h-8 px-3 flex items-center justify-between text-[11.5px] font-normal cursor-pointer"
                style={{
                  backgroundColor: "var(--ink-primary)",
                  color: "var(--bg-canvas)",
                }}
              >
                <span className="flex items-center gap-2">
                  <FilePenLine className="w-3.5 h-3.5 stroke-[1.4]" />
                  {t.ctxEditInAtelier}
                </span>
                <span className="font-mono-tech text-[9.5px] opacity-70">
                  ENTER
                </span>
              </button>

              <button
                onClick={() => onOpenImageStudio(item)}
                className="atelier-btn atelier-btn-outline w-full h-8 px-3 border flex items-center justify-between text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{
                  borderColor: "var(--rule-strong)",
                  color: "var(--ink-primary)",
                }}
              >
                <span className="flex items-center gap-2">
                  <Sliders className="w-3.5 h-3.5 stroke-[1.3]" />
                  {t.ctxOpenImageStudio}
                </span>
              </button>

              {onOpenWaifu2x && (
                <button
                  onClick={() => onOpenWaifu2x(item)}
                  className="atelier-btn atelier-btn-outline w-full h-8 px-3 border flex items-center justify-between text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
                  style={{
                    borderColor: "var(--rule-strong)",
                    color: "var(--ink-primary)",
                  }}
                >
                  <span className="flex items-center gap-2">
                    <Sparkles className="w-3.5 h-3.5 stroke-[1.3]" style={{ color: "var(--accent)" }} />
                    {t.ctxOpenWaifu2x}
                  </span>
                </button>
              )}
            </div>
          )}

          {/* Tags & Notes */}
          <div
            className="pt-4 border-t space-y-4"
            style={{ borderColor: "var(--rule)" }}
          >
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <div
                  className="text-[10px] tracking-[0.16em]"
                  style={{ color: "var(--ink-muted)" }}
                >
                  {t.metaTags}
                </div>

                {onAiAutoTag && item.category !== "folder" && (() => {
                  const isBusy = aiAutoTaggingId === item.id || item.aiTagStatus === "running";
                  const isFailed = item.aiTagStatus === "failed";
                  const unsupported =
                    item.category === "video" ||
                    (item.category === "image" && !aiSupportsVision);
                  return (
                    <button
                      type="button"
                      disabled={isBusy || unsupported}
                      onClick={() => void onAiAutoTag(item)}
                      className="h-5 px-1.5 rounded-[2px] flex items-center gap-1 font-mono-tech text-[9px] tracking-[0.08em] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                      style={{
                        color: isBusy || isFailed ? "var(--accent)" : "var(--ink-muted)",
                      }}
                      title={
                        unsupported
                          ? item.category === "video"
                            ? "Video files are skipped for AI auto-tagging"
                            : "Active AI model does not support vision/multimodal"
                          : isFailed
                          ? `Last auto-tag failed: ${item.aiTagError || "Unknown error"} — click to retry`
                          : "AI auto-tag & generate note"
                      }
                    >
                      <Sparkles
                        className={`w-2.5 h-2.5 stroke-[1.4] ${isBusy ? "animate-pulse" : ""}`}
                        style={{ color: isBusy || isFailed || !unsupported ? "var(--accent)" : "var(--ink-faint)" }}
                      />
                      <span>{isBusy ? "TAGGING…" : isFailed ? "RETRY" : "AUTO"}</span>
                    </button>
                  );
                })()}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {item.tags.length === 0 ? (
                  <span
                    className="text-[11px] font-light"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    —
                  </span>
                ) : (
                  item.tags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 text-[11px] font-light px-2 py-0.5 rounded-[2px]"
                      style={{
                        backgroundColor: "var(--bg-elevated)",
                        color: "var(--ink-secondary)",
                      }}
                    >
                      {tag.toLowerCase()}
                      {editingMeta && !readOnly && (
                        <button
                          onClick={() => onRemoveTag(item.id, tag)}
                          className="hover:text-[var(--accent)] cursor-pointer"
                          aria-label={`Remove ${tag}`}
                        >
                          <X className="w-2.5 h-2.5" />
                        </button>
                      )}
                    </span>
                  ))
                )}
              </div>

              {editingMeta && !readOnly && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const clean = newTag.trim().toUpperCase();
                    if (clean) {
                      onAddTag(item.id, clean);
                      setNewTag("");
                    }
                  }}
                  className="mt-2 flex gap-1.5"
                >
                  <input
                    value={newTag}
                    onChange={(e) => setNewTag(e.target.value)}
                    placeholder="add tag..."
                    className="flex-1 h-7 px-2.5 rounded-[2px] border bg-transparent text-[11.5px] font-light outline-none"
                    style={{
                      borderColor: "var(--rule-strong)",
                      color: "var(--ink-primary)",
                    }}
                  />
                  <button
                    type="submit"
                    className="h-7 px-2.5 rounded-[2px] text-[10.5px] cursor-pointer"
                    style={{
                      backgroundColor: "var(--ink-primary)",
                      color: "var(--bg-canvas)",
                    }}
                  >
                    +
                  </button>
                </form>
              )}
            </div>

            {/* Notes */}
            <div className="flex flex-col">
              <span
                className="text-[10px] tracking-[0.16em] mb-1.5"
                style={{ color: "var(--ink-muted)" }}
              >
                {t.metaNotes}
              </span>
              {editingMeta && !readOnly ? (
                <textarea
                  value={item.note}
                  onChange={(e) => onUpdateNote(item.id, e.target.value)}
                  placeholder={t.metaNotesPlaceholder}
                  rows={4}
                  className="w-full p-2.5 rounded-[2px] border text-[12.5px] font-light leading-relaxed outline-none resize-none placeholder:text-[var(--ink-faint)]"
                  style={{
                    borderColor: "var(--rule-strong)",
                    backgroundColor: "var(--bg-elevated)",
                    color: "var(--ink-primary)",
                  }}
                />
              ) : (
                <p
                  className="text-[12.5px] font-light leading-relaxed whitespace-pre-wrap"
                  style={{
                    color: item.note
                      ? "var(--ink-secondary)"
                      : "var(--ink-faint)",
                  }}
                >
                  {item.note || "—"}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
      </div>
    </aside>
  );
}
