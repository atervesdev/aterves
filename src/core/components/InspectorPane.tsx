import { useEffect, useState } from "react";
import { Check, Copy, Pencil, X } from "lucide-react";
import { RightSidebarShell } from "./RightSidebarShell";
import { probeMedia, type VideoSubtitleStream } from "../mediaApi";
import type { LibrarySidebarActions } from "./ExplorerShellHeader";
import type { Dictionary, Locale } from "../i18n";
import { getSubLabel } from "../i18n";
import type {
  AtervesModule,
  MediaSpecs,
  ModuleInspectorAction,
  NoteItem,
  QuickAction,
  WorkspaceEntry,
  WorkspaceItem,
} from "../types";
import { ZineKanjiStamp } from "./ZineArt";
import { formatInspectorFileId } from "./inspector/inspectorHelpers";
import { ItemActionsSection } from "./inspector/ItemActionsSection";
import { ItemPreviewStage } from "./inspector/ItemPreviewStage";
import { LibraryActionsPanel } from "./inspector/LibraryActionsPanel";
import { MediaSpecsSection } from "./inspector/MediaSpecsSection";
import { MetadataTagsNotesSection } from "./inspector/MetadataTagsNotesSection";
import { QuickActionsPanel } from "./inspector/QuickActionsPanel";

interface InspectorPaneProps {
  open?: boolean;
  width?: number;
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
  inspectorActions?: Array<{
    module: AtervesModule;
    action: ModuleInspectorAction;
  }>;
  onRunInspectorAction?: (
    action: ModuleInspectorAction,
    item: WorkspaceItem
  ) => void;
  onUpdateMedia: (id: string, patch: Partial<MediaSpecs>) => void;
  onUpdateNote: (id: string, note: string) => void;
  onAddTag: (id: string, tag: string) => void;
  onRemoveTag: (id: string, tag: string) => void;
  onAiAutoTag?: (item: WorkspaceItem) => Promise<void>;
  aiAutoTaggingId?: string | null;
  aiSupportsVision?: boolean;
  isHome?: boolean;
  libraryActions?: LibrarySidebarActions | null;
}

export function InspectorPane({
  open = true,
  width = 296,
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
  inspectorActions = [],
  onRunInspectorAction,
  onUpdateMedia,
  onUpdateNote,
  onAddTag,
  onRemoveTag,
  onAiAutoTag,
  aiAutoTaggingId,
  aiSupportsVision = false,
  libraryActions = null,
}: InspectorPaneProps) {
  const [editingMeta, setEditingMeta] = useState(false);
  const [copiedPath, setCopiedPath] = useState(false);
  const [probedSubs, setProbedSubs] = useState<VideoSubtitleStream[]>([]);

  const hasMediaSubtitleTracks = Boolean(
    item?.media?.subtitleTracks && item.media.subtitleTracks.length > 0
  );

  useEffect(() => {
    setProbedSubs([]);
    if (!item || item.category !== "video") return;
    if (hasMediaSubtitleTracks) return;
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
  }, [item?.id, item?.path, item?.category, hasMediaSubtitleTracks]);

  // Reset edit mode only when switching to a different file path
  // (item.id may change mid-edit when a lazy record is materialized in SQLite)
  useEffect(() => {
    setEditingMeta(false);
  }, [item?.path]);

  const headerTitle = item
    ? t.inspectorTitle
    : libraryActions
    ? "Library Actions"
    : t.quickActionsTitle;
  const subTitle = item
    ? getSubLabel("inspectorTitle", locale, bilingual)
    : libraryActions
    ? bilingual
      ? "蔵書操作"
      : ""
    : getSubLabel("quickActionsTitle", locale, bilingual);

  const handleCopyPath = () => {
    if (!item) return;
    void navigator.clipboard?.writeText(item.path);
    setCopiedPath(true);
    window.setTimeout(() => setCopiedPath(false), 1400);
  };

  return (
    <RightSidebarShell
      open={open}
      width={width}
      innerClassName="flex flex-col overflow-y-auto"
    >
      {/* Header with Edit Metadata + Collapse Button */}
      <div
        className="h-[46px] shrink-0 px-5 border-b flex items-center justify-between"
        style={{ borderColor: "var(--rule)" }}
      >
        <div className="flex items-center gap-2">
          <span
            className="aterves-title text-[10.5px]"
            style={{ color: "var(--ink-primary)" }}
          >
            {headerTitle}
          </span>
          {bilingual && (
            <ZineKanjiStamp
              kanji={item ? "検" : libraryActions ? "庫" : "速"}
              label={subTitle}
            />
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
        <LibraryActionsPanel t={t} libraryActions={libraryActions} />
      ) : !item ? (
        <QuickActionsPanel
          t={t}
          bilingual={bilingual}
          workspace={workspace}
          itemCount={itemCount}
          quickActions={quickActions}
          onRunQuickAction={onRunQuickAction}
          recentNotes={recentNotes}
          onOpenNote={onOpenNote}
        />
      ) : (
        <div className="flex-1 flex flex-col p-5 space-y-5">
          <ItemPreviewStage
            item={item}
            open={open}
            t={t}
            onOpenInEditor={onOpenInEditor}
          />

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

            <div
              className="flex items-center justify-between gap-2 pt-2.5 border-t"
              style={{ borderColor: "var(--rule)" }}
            >
              <div className="flex items-center gap-1.5 font-mono-tech text-[10.5px] min-w-0">
                <span
                  className="shrink-0"
                  style={{ color: "var(--ink-faint)" }}
                >
                  {t.metaFileId}
                </span>
                <span
                  className="truncate"
                  style={{ color: "var(--ink-secondary)" }}
                  title={item.id}
                >
                  {formatInspectorFileId(item.id)}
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

          <MediaSpecsSection
            item={item}
            editingMeta={editingMeta}
            readOnly={readOnly}
            workspaceItems={workspaceItems}
            probedSubs={probedSubs}
            onUpdateMedia={onUpdateMedia}
          />

          <ItemActionsSection
            item={item}
            t={t}
            editingMeta={editingMeta}
            inspectorActions={inspectorActions}
            onOpenInEditor={onOpenInEditor}
            onOpenInBrowser={onOpenInBrowser}
            onRunInspectorAction={onRunInspectorAction}
          />

          <MetadataTagsNotesSection
            item={item}
            t={t}
            editingMeta={editingMeta}
            readOnly={readOnly}
            onAddTag={onAddTag}
            onRemoveTag={onRemoveTag}
            onUpdateNote={onUpdateNote}
            onAiAutoTag={onAiAutoTag}
            aiAutoTaggingId={aiAutoTaggingId}
            aiSupportsVision={aiSupportsVision}
          />
        </div>
      )}
    </RightSidebarShell>
  );
}
