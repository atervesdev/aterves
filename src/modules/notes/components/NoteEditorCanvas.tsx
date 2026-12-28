import type { RefObject } from "react";
import {
  Check,
  Code2,
  Download,
  ExternalLink,
  Eye,
  FolderOpen,
  History,
  Palette,
  PictureInPicture2,
  Pin,
  Trash2,
  X,
} from "lucide-react";
import type { EditorView } from "@codemirror/view";
import type { Dictionary, Locale } from "../../../core/i18n";
import type { NoteItem, WorkspaceItem } from "../../../core/types";
import { revealInExplorer } from "../../explorer/api";
import { EditorFindBar } from "../../text-editor/EditorFindBar";
import type { NoteHistoryItem } from "../api";
import { NOTE_COLORS, getNoteColor } from "../colors";

interface NoteEditorCanvasProps {
  t: Dictionary;
  locale: Locale;
  activeNote: NoteItem;
  titleDraft: string;
  justSaved: boolean;
  exported: boolean;
  exportTargetDir: string;
  exportNotice: { displayPath: string; item: WorkspaceItem | null } | null;
  colorPickerOpen: boolean;
  mdMode: "live" | "source";
  selectedHistory: NoteHistoryItem | null;
  findOpen: boolean;
  findReplaceInitial: boolean;
  findFocusNonce: number;
  containerRef: RefObject<HTMLDivElement | null>;
  historyEditorRef: RefObject<HTMLDivElement | null>;
  viewRef: RefObject<EditorView | null>;
  onTitleChange: (val: string) => void;
  onTitleBlur: () => void;
  onToggleColorPicker: () => void;
  onChangeColor: (colorId: string) => void;
  onTogglePin: () => void;
  onDetachSticky: () => void;
  onToggleMdMode: () => void;
  onOpenHistory: () => void;
  onExport: () => void;
  onDelete: () => void;
  onOpenExportedItem?: (item: WorkspaceItem) => void;
  onDismissExportNotice: () => void;
  onCloseFind: () => void;
  historySidebar: React.ReactNode;
}

export function NoteEditorCanvas({
  t,
  locale,
  activeNote,
  titleDraft,
  justSaved,
  exported,
  exportTargetDir,
  exportNotice,
  colorPickerOpen,
  mdMode,
  selectedHistory,
  findOpen,
  findReplaceInitial,
  findFocusNonce,
  containerRef,
  historyEditorRef,
  viewRef,
  onTitleChange,
  onTitleBlur,
  onToggleColorPicker,
  onChangeColor,
  onTogglePin,
  onDetachSticky,
  onToggleMdMode,
  onOpenHistory,
  onExport,
  onDelete,
  onOpenExportedItem,
  onDismissExportNotice,
  onCloseFind,
  historySidebar,
}: NoteEditorCanvasProps) {
  const activeColor = getNoteColor(activeNote.color);

  return (
    <div
      className="flex-1 min-w-0 flex flex-col overflow-hidden"
      style={{ backgroundColor: activeColor.bodyBg }}
    >
      {!activeColor.isDefault && (
        <div
          className="h-[3px] w-full shrink-0"
          style={{ backgroundColor: activeColor.swatch }}
        />
      )}

      {/* Note Toolbar */}
      <div
        className={`h-[42px] shrink-0 px-5 border-b ${
          selectedHistory ? "grid grid-cols-2" : "flex items-center justify-between"
        } gap-3 relative`}
        style={{
          borderColor: "var(--rule)",
          backgroundColor: activeColor.headerBg,
        }}
      >
        <div
          className={`flex items-center min-w-0 ${
            selectedHistory ? "border-r pr-3" : "flex-1"
          }`}
          style={selectedHistory ? { borderColor: "var(--rule)" } : undefined}
        >
          <input
            type="text"
            value={titleDraft}
            onChange={(e) => onTitleChange(e.target.value)}
            onBlur={onTitleBlur}
            placeholder={t.notesTitlePlaceholder}
            className="flex-1 min-w-0 bg-transparent text-[14px] font-normal outline-none placeholder:text-[var(--ink-faint)]"
            style={{ color: "var(--ink-primary)" }}
          />

          <div
            className={`flex items-center gap-1.5 shrink-0 ${
              selectedHistory ? "hidden" : ""
            }`}
          >
            {justSaved && (
              <span
                className="font-mono-tech text-[10px] flex items-center gap-1 mr-1"
                style={{ color: "var(--ink-faint)" }}
              >
                <Check className="w-3 h-3 stroke-[1.5]" />
                {t.notesSaved}
              </span>
            )}

            {/* Color Picker */}
            <div className="relative">
              <button
                type="button"
                onClick={onToggleColorPicker}
                className="h-7 px-2 rounded-[2px] border flex items-center gap-1.5 text-[10.5px] font-light hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                style={{
                  borderColor: !activeColor.isDefault
                    ? activeColor.border
                    : "var(--rule)",
                  color: "var(--ink-muted)",
                }}
                title="Note color"
                aria-label="Note color"
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: activeColor.swatch }}
                />
                <Palette className="w-3 h-3 stroke-[1.35]" />
              </button>

              {colorPickerOpen && (
                <div
                  className="absolute right-0 top-8 z-30 p-1.5 rounded-[3px] border shadow-lg flex items-center gap-1.5 backdrop-blur-xl"
                  style={{
                    backgroundColor: "var(--bg-glass)",
                    borderColor: "var(--rule-strong)",
                  }}
                >
                  {NOTE_COLORS.map((c) => {
                    const isCurrent = c.id === activeColor.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => onChangeColor(c.id)}
                        title={c.label}
                        aria-label={`${c.label} color`}
                        className="w-5 h-5 rounded-[2px] flex items-center justify-center cursor-pointer transition-transform hover:scale-110"
                        style={{
                          backgroundColor: c.swatch,
                          outline: isCurrent
                            ? "1.5px solid var(--ink-primary)"
                            : "none",
                          outlineOffset: "1px",
                        }}
                      >
                        {isCurrent && (
                          <Check
                            className="w-3 h-3 stroke-[2.2]"
                            style={{ color: "#1a1a1a" }}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <button
              onClick={onTogglePin}
              className="h-7 px-2 rounded-[2px] border flex items-center gap-1 text-[10.5px] font-light hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
              style={{
                borderColor: activeNote.pinned ? "var(--accent)" : "var(--rule)",
                color: activeNote.pinned ? "var(--accent)" : "var(--ink-muted)",
              }}
              title={activeNote.pinned ? t.notesUnpin : t.notesPin}
            >
              <Pin className="w-3 h-3 stroke-[1.35]" />
            </button>

            <button
              type="button"
              onClick={onDetachSticky}
              className="h-7 px-2 rounded-[2px] border flex items-center gap-1 text-[10.5px] font-light hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
              style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
              title={
                locale === "ja"
                  ? "フローティング付箋として開く（元のノートは保持）"
                  : "Detach to floating window (keeps note here)"
              }
              aria-label="Detach note to floating window"
            >
              <PictureInPicture2 className="w-3 h-3 stroke-[1.35]" />
            </button>

            <button
              onClick={onToggleMdMode}
              className="h-7 px-2 rounded-[2px] border flex items-center gap-1 text-[10.5px] font-light hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
              style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
              title={mdMode === "live" ? "Source mode" : "Live preview"}
            >
              {mdMode === "live" ? (
                <>
                  <Eye className="w-3 h-3 stroke-[1.35]" />
                  <span className="hidden sm:inline">Live</span>
                </>
              ) : (
                <>
                  <Code2 className="w-3 h-3 stroke-[1.35]" />
                  <span className="hidden sm:inline">Source</span>
                </>
              )}
            </button>

            <button
              onClick={onOpenHistory}
              className="h-7 px-2 rounded-[2px] border flex items-center gap-1 text-[10.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
              title="Note history"
            >
              <History className="w-3 h-3" />
              <span className="hidden sm:inline">History</span>
            </button>

            <button
              onClick={onExport}
              className="h-7 px-2 rounded-[2px] border flex items-center gap-1 text-[10.5px] font-light hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
              style={{
                borderColor: "var(--rule)",
                color: exported ? "var(--accent)" : "var(--ink-muted)",
              }}
              title={`${t.notesExportMd} → ${exportTargetDir}`}
            >
              {exported ? (
                <Check className="w-3 h-3 stroke-[1.4]" />
              ) : (
                <Download className="w-3 h-3 stroke-[1.35]" />
              )}
              <span className="hidden sm:inline">{t.notesExportMd}</span>
            </button>

            <button
              onClick={onDelete}
              className="h-7 w-7 rounded-[2px] border flex items-center justify-center hover:bg-[var(--accent-soft)] transition-colors cursor-pointer"
              style={{ borderColor: "var(--rule)", color: "var(--accent)" }}
              title={t.notesDelete}
            >
              <Trash2 className="w-3 h-3 stroke-[1.35]" />
            </button>
          </div>
        </div>

        {selectedHistory && (
          <div className="min-w-0 flex flex-col justify-center pl-1">
            <div
              className="font-mono-tech text-[8px] tracking-[0.08em]"
              style={{ color: "var(--accent)" }}
            >
              SELECTED REVISION ·{" "}
              {new Date(selectedHistory.createdAt * 1000).toLocaleString()}
            </div>
            <div className="text-[12px] truncate" style={{ color: "var(--ink-primary)" }}>
              {selectedHistory.title || "Untitled Note"}
            </div>
          </div>
        )}
      </div>

      {/* Export Destination Confirmation Bar */}
      {exportNotice && (
        <div
          className="px-5 py-1.5 border-b flex items-center justify-between gap-3 shrink-0"
          style={{
            borderColor: "var(--rule)",
            backgroundColor: "var(--accent-soft)",
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Check
              className="w-3.5 h-3.5 stroke-[1.8] shrink-0"
              style={{ color: "var(--accent)" }}
            />
            <span
              className="text-[11px] font-light truncate"
              style={{ color: "var(--ink-primary)" }}
            >
              Exported to{" "}
              <span className="font-mono-tech text-[10.5px]">
                {exportNotice.displayPath}
              </span>
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {exportNotice.item && onOpenExportedItem && (
              <button
                type="button"
                onClick={() => {
                  if (exportNotice.item) onOpenExportedItem(exportNotice.item);
                }}
                className="h-6 px-2 rounded-[2px] border flex items-center gap-1 text-[10.5px] font-normal hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{ borderColor: "var(--accent)", color: "var(--accent)" }}
              >
                <ExternalLink className="w-3 h-3 stroke-[1.4]" />
                <span>Open</span>
              </button>
            )}
            {exportNotice.item?.path && (
              <button
                type="button"
                onClick={() =>
                  void revealInExplorer(exportNotice.item!.path).catch(console.error)
                }
                className="h-6 px-2 rounded-[2px] border flex items-center gap-1 text-[10.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{
                  borderColor: "var(--rule-strong)",
                  color: "var(--ink-secondary)",
                }}
                title="Reveal in Explorer"
              >
                <FolderOpen className="w-3 h-3 stroke-[1.35]" />
                <span>Reveal</span>
              </button>
            )}
            <button
              type="button"
              onClick={onDismissExportNotice}
              className="w-5 h-5 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ color: "var(--ink-muted)" }}
              aria-label="Dismiss"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}

      {/* Current note, optional revision comparison, and history sidebar */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <div
          className="flex-1 min-w-0 min-h-0 relative overflow-hidden"
          style={
            !activeColor.isDefault
              ? ({ ["--bg-canvas" as string]: activeColor.bodyBg } as React.CSSProperties)
              : undefined
          }
        >
          <EditorFindBar
            viewRef={viewRef}
            open={findOpen}
            showReplaceInitial={findReplaceInitial}
            focusNonce={findFocusNonce}
            onClose={onCloseFind}
          />
          <div ref={containerRef} className="w-full h-full overflow-hidden" />
        </div>
        {selectedHistory && (
          <section
            className="flex-1 min-w-0 min-h-0 border-l overflow-hidden"
            style={{ borderColor: "var(--rule)", backgroundColor: activeColor.bodyBg }}
          >
            <div ref={historyEditorRef} className="w-full h-full overflow-hidden" />
          </section>
        )}
        {historySidebar}
      </div>
    </div>
  );
}
