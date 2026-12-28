import {
  ArrowLeft,
  Flame,
  Maximize2,
  Minus,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import type { Dictionary } from "../../../core/i18n";
import type { MoodboardEntry } from "../../../core/types";

interface CanvasTopBarProps {
  t: Dictionary;
  board: MoodboardEntry;
  subLabel: string;
  itemCount: number;
  zoom: number;
  editingTitle: boolean;
  titleDraft: string;
  confirmDeleteBoard: boolean;
  onBackToList: () => void;
  onStartEditTitle: () => void;
  onTitleDraftChange: (val: string) => void;
  onCommitTitleRename: () => void;
  onCancelTitleRename: () => void;
  onZoomOut: () => void;
  onZoomReset100: () => void;
  onZoomIn: () => void;
  onResetView: () => void;
  onRequestDeleteBoard: () => void;
  onCancelDeleteBoard: () => void;
  onConfirmDeleteBoard: () => void;
}

export function CanvasTopBar({
  t,
  board,
  subLabel,
  itemCount,
  zoom,
  editingTitle,
  titleDraft,
  confirmDeleteBoard,
  onBackToList,
  onStartEditTitle,
  onTitleDraftChange,
  onCommitTitleRename,
  onCancelTitleRename,
  onZoomOut,
  onZoomReset100,
  onZoomIn,
  onResetView,
  onRequestDeleteBoard,
  onCancelDeleteBoard,
  onConfirmDeleteBoard,
}: CanvasTopBarProps) {
  return (
    <div
      className="h-[46px] shrink-0 border-b px-4 flex items-center justify-between gap-3 z-20"
      style={{
        borderColor: "var(--rule)",
        backgroundColor: "var(--bg-canvas)",
      }}
    >
      <div className="flex items-center gap-2 min-w-0">
        <button
          onClick={onBackToList}
          className="w-7 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
          style={{ color: "var(--ink-muted)" }}
          title={t.moodboardTitle}
        >
          <ArrowLeft className="w-3.5 h-3.5 stroke-[1.4]" />
        </button>
        {editingTitle ? (
          <input
            autoFocus
            value={titleDraft}
            onChange={(e) => onTitleDraftChange(e.target.value)}
            onBlur={onCommitTitleRename}
            onKeyDown={(e) => {
              if (e.key === "Enter") onCommitTitleRename();
              if (e.key === "Escape") onCancelTitleRename();
            }}
            className="h-7 px-2 text-[12px] rounded-[2px] border outline-none min-w-[160px]"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--accent)",
              color: "var(--ink-primary)",
            }}
          />
        ) : (
          <button
            onClick={onStartEditTitle}
            title={t.moodboardRename}
            className="group/title flex items-center gap-1.5 text-[12px] tracking-[0.06em] font-normal truncate px-1.5 py-0.5 rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ color: "var(--ink-primary)" }}
          >
            <span className="truncate">{board.name}</span>
            <Pencil
              className="w-3 h-3 stroke-[1.35] opacity-40 group-hover/title:opacity-100 shrink-0 transition-opacity"
              style={{ color: "var(--ink-muted)" }}
            />
          </button>
        )}
        {subLabel && (
          <span
            className="text-[10px] font-extralight hidden md:inline"
            style={{ color: "var(--ink-faint)" }}
          >
            {subLabel}
          </span>
        )}
        <span
          className="font-mono-tech text-[10px] shrink-0"
          style={{ color: "var(--ink-faint)" }}
        >
          · {String(itemCount).padStart(2, "0")}
        </span>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <div className="flex items-center gap-0.5">
          <button
            onClick={onZoomOut}
            className="w-6 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ color: "var(--ink-muted)" }}
            title="Zoom out (Ctrl+-)"
          >
            <Minus className="w-3 h-3 stroke-[1.35]" />
          </button>
          <button
            onClick={onZoomReset100}
            className="h-7 px-1.5 rounded-[2px] font-mono-tech text-[10px] hover:bg-[var(--bg-hover)] cursor-pointer min-w-[42px] text-center"
            style={{ color: "var(--ink-secondary)" }}
            title="100% (Ctrl+0)"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            onClick={onZoomIn}
            className="w-6 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ color: "var(--ink-muted)" }}
            title="Zoom in (Ctrl++)"
          >
            <Plus className="w-3 h-3 stroke-[1.35]" />
          </button>
          <button
            onClick={onResetView}
            className="w-7 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ color: "var(--ink-muted)" }}
            title={`${t.moodboardResetView} (Shift+1)`}
          >
            <Maximize2 className="w-3 h-3 stroke-[1.35]" />
          </button>
        </div>

        <div
          className="h-4 w-[1px] mx-1"
          style={{ backgroundColor: "var(--rule)" }}
        />

        {confirmDeleteBoard ? (
          <button
            onClick={onConfirmDeleteBoard}
            onBlur={onCancelDeleteBoard}
            className="h-7 px-2.5 rounded-[2px] flex items-center gap-1.5 text-[11px] font-normal cursor-pointer"
            style={{
              backgroundColor: "var(--accent)",
              color: "var(--accent-ink)",
            }}
          >
            <Flame className="w-3 h-3 stroke-[1.5]" />
            <span>{t.moodboardDeleteConfirm}</span>
          </button>
        ) : (
          <button
            onClick={onRequestDeleteBoard}
            className="w-7 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--accent-soft)] cursor-pointer"
            style={{ color: "var(--ink-faint)" }}
            title={t.moodboardDeleteBoard}
          >
            <Trash2 className="w-3.5 h-3.5 stroke-[1.3]" />
          </button>
        )}
      </div>
    </div>
  );
}
