import type { PointerEvent as ReactPointerEvent } from "react";
import {
  Bold,
  Check,
  CheckSquare,
  ExternalLink,
  Italic,
  List,
  Palette,
  X,
} from "lucide-react";
import type { Dictionary } from "../../../core/i18n";
import { NOTE_COLORS, type NoteColorTheme } from "../colors";

interface QuickNoteHeaderProps {
  t: Dictionary;
  color: NoteColorTheme;
  paletteOpen: boolean;
  onPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onTogglePalette: () => void;
  onSelectColor: (colorId: string) => void;
  onOpenInNotes: () => void;
  onClose: () => void;
}

export function QuickNoteHeader({
  t,
  color,
  paletteOpen,
  onPointerDown,
  onTogglePalette,
  onSelectColor,
  onOpenInNotes,
  onClose,
}: QuickNoteHeaderProps) {
  return (
    <>
      <div
        className="h-[3px] w-full shrink-0"
        style={{ backgroundColor: color.swatch }}
      />

      <div
        onPointerDown={onPointerDown}
        className="h-[32px] shrink-0 px-2.5 flex items-center justify-between gap-2 select-none cursor-grab active:cursor-grabbing border-b"
        style={{ backgroundColor: color.headerBg, borderColor: "var(--rule)" }}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: color.swatch }}
          />
          <span
            className="font-mono-tech text-[9.5px] tracking-[0.14em] uppercase truncate"
            style={{ color: "var(--ink-secondary)" }}
          >
            {t.notesQuickAdd}
          </span>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={onTogglePalette}
            className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
            style={{ color: paletteOpen ? "var(--ink-primary)" : "var(--ink-muted)" }}
            title="Note color"
            aria-label="Note color"
          >
            <Palette className="w-3.5 h-3.5 stroke-[1.4]" />
          </button>

          <button
            type="button"
            onClick={onOpenInNotes}
            className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
            style={{ color: "var(--ink-muted)" }}
            title={`Open in ${t.notesTitle}`}
            aria-label={`Open in ${t.notesTitle}`}
          >
            <ExternalLink className="w-3.5 h-3.5 stroke-[1.4]" />
          </button>

          <button
            type="button"
            onClick={onClose}
            className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
            style={{ color: "var(--ink-muted)" }}
            title="Close (Esc)"
            aria-label="Close sticky note"
          >
            <X className="w-3.5 h-3.5 stroke-[1.5]" />
          </button>
        </div>
      </div>

      {paletteOpen && (
        <div
          className="px-3 py-2 flex items-center justify-between gap-2 border-b shrink-0"
          style={{ backgroundColor: color.headerBg, borderColor: "var(--rule)" }}
        >
          {NOTE_COLORS.map((c) => {
            const selected = c.id === color.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => onSelectColor(c.id)}
                title={c.label}
                aria-label={`${c.label} color`}
                className="flex-1 h-5 rounded-[2px] flex items-center justify-center cursor-pointer transition-transform hover:scale-[1.04]"
                style={{
                  backgroundColor: c.swatch,
                  outline: selected ? "1.5px solid var(--ink-primary)" : "none",
                  outlineOffset: "1px",
                }}
              >
                {selected && (
                  <Check className="w-3 h-3 stroke-[2.2]" style={{ color: "#1a1a1a" }} />
                )}
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}

interface QuickNoteFooterProps {
  t: Dictionary;
  color: NoteColorTheme;
  saveState: "idle" | "saving" | "saved";
  onApplyFormat: (mode: "bold" | "italic" | "bullet" | "check") => void;
  onResizePointerDown: (e: ReactPointerEvent<HTMLDivElement>) => void;
}

export function QuickNoteFooter({
  t,
  color,
  saveState,
  onApplyFormat,
  onResizePointerDown,
}: QuickNoteFooterProps) {
  return (
    <div
      className="h-[34px] shrink-0 px-2 border-t flex items-center justify-between gap-2 relative select-none"
      style={{ borderColor: "var(--rule)", backgroundColor: color.headerBg }}
    >
      <div className="flex items-center gap-0.5">
        <button
          type="button"
          onClick={() => onApplyFormat("bold")}
          className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
          style={{ color: "var(--ink-muted)" }}
          title="Bold (Ctrl+B)"
          aria-label="Bold"
        >
          <Bold className="w-3.5 h-3.5 stroke-[1.6]" />
        </button>
        <button
          type="button"
          onClick={() => onApplyFormat("italic")}
          className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
          style={{ color: "var(--ink-muted)" }}
          title="Italic (Ctrl+I)"
          aria-label="Italic"
        >
          <Italic className="w-3.5 h-3.5 stroke-[1.6]" />
        </button>
        <button
          type="button"
          onClick={() => onApplyFormat("bullet")}
          className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
          style={{ color: "var(--ink-muted)" }}
          title="Bullet list"
          aria-label="Bullet list"
        >
          <List className="w-3.5 h-3.5 stroke-[1.6]" />
        </button>
        <button
          type="button"
          onClick={() => onApplyFormat("check")}
          className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
          style={{ color: "var(--ink-muted)" }}
          title="Checklist"
          aria-label="Checklist"
        >
          <CheckSquare className="w-3.5 h-3.5 stroke-[1.6]" />
        </button>
      </div>

      <span
        className="font-mono-tech text-[9.5px] tracking-[0.06em] flex items-center gap-1 pr-3"
        style={{ color: "var(--ink-faint)" }}
      >
        {saveState === "saving" ? (
          "SAVING…"
        ) : saveState === "saved" ? (
          <>
            <Check className="w-3 h-3 stroke-[1.6]" />
            <span>{t.notesSaved.toUpperCase()}</span>
          </>
        ) : (
          "AUTO-SAVE"
        )}
      </span>

      <div
        onPointerDown={onResizePointerDown}
        title="Drag to resize"
        className="absolute right-0 bottom-0 w-3.5 h-3.5 cursor-nwse-resize flex items-end justify-end p-[2px]"
        style={{ color: "var(--ink-faint)" }}
      >
        <svg viewBox="0 0 8 8" className="w-2 h-2 opacity-60">
          <path
            d="M7 1L1 7M7 4L4 7"
            stroke="currentColor"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
        </svg>
      </div>
    </div>
  );
}
