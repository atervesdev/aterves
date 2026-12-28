import { Download, Pin, Trash2, X } from "lucide-react";
import type { Dictionary } from "../../../core/i18n";
import type { NoteItem } from "../../../core/types";
import { getNoteColor } from "../colors";

function formatNoteTime(unixSec: number): string {
  if (!unixSec) return "";
  const d = new Date(unixSec * 1000);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const pad = (n: number) => String(n).padStart(2, "0");
  if (sameDay) {
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  return `${pad(d.getMonth() + 1)}.${pad(d.getDate())}`;
}

function noteExcerpt(content: string): string {
  const lines = content
    .split(/\r?\n/)
    .map((l) => l.trim().replace(/^#+\s*/, ""))
    .filter(Boolean);
  if (lines.length === 0) return "—";
  const joined = lines.slice(0, 2).join(" · ");
  return joined.length > 96 ? `${joined.slice(0, 96)}…` : joined;
}

interface NotesListRailProps {
  t: Dictionary;
  filteredNotes: NoteItem[];
  activeNoteId: string | null;
  selectedNotesCount: number;
  confirmBatchDelete: boolean;
  isSelected: (id: string) => boolean;
  onBatchExport: () => void;
  onBatchDelete: () => void;
  onSetConfirmBatchDelete: (v: boolean) => void;
  onClearSelection: () => void;
  onNoteClick: (note: NoteItem, e: React.MouseEvent<HTMLButtonElement>) => void;
}

export function NotesListRail({
  t,
  filteredNotes,
  activeNoteId,
  selectedNotesCount,
  confirmBatchDelete,
  isSelected,
  onBatchExport,
  onBatchDelete,
  onSetConfirmBatchDelete,
  onClearSelection,
  onNoteClick,
}: NotesListRailProps) {
  return (
    <div
      className="w-[248px] shrink-0 border-r flex flex-col overflow-y-auto p-2 space-y-1 select-none"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--rule)",
      }}
    >
      {selectedNotesCount > 1 && (
        <div
          className="mb-1 px-2 py-1.5 rounded-[2px] border flex items-center justify-between gap-1.5"
          style={{
            borderColor: "var(--accent)",
            backgroundColor: "var(--accent-soft)",
          }}
        >
          <span
            className="font-mono-tech text-[9.5px] font-medium"
            style={{ color: "var(--accent)" }}
          >
            {selectedNotesCount} SEL
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onBatchExport}
              className="h-5 px-1.5 rounded-[2px] flex items-center gap-1 text-[10px] hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ color: "var(--ink-primary)" }}
              title="Export selected notes to workspace"
            >
              <Download className="w-2.5 h-2.5 stroke-[1.5]" />
            </button>
            {confirmBatchDelete ? (
              <button
                type="button"
                onClick={onBatchDelete}
                onBlur={() => onSetConfirmBatchDelete(false)}
                className="h-5 px-1.5 rounded-[2px] text-[9.5px] font-normal cursor-pointer"
                style={{
                  backgroundColor: "var(--accent)",
                  color: "var(--accent-ink)",
                }}
              >
                Confirm
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onSetConfirmBatchDelete(true)}
                className="h-5 px-1.5 rounded-[2px] flex items-center gap-1 text-[10px] hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{ color: "var(--ink-primary)" }}
                title="Delete selected notes"
              >
                <Trash2 className="w-2.5 h-2.5 stroke-[1.5]" />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onClearSelection();
                onSetConfirmBatchDelete(false);
              }}
              className="h-5 w-5 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ color: "var(--ink-muted)" }}
              title="Clear selection"
            >
              <X className="w-2.5 h-2.5" />
            </button>
          </div>
        </div>
      )}

      {filteredNotes.length === 0 ? (
        <div
          className="py-10 text-center text-[11.5px] font-light"
          style={{ color: "var(--ink-faint)" }}
        >
          {t.paletteEmpty}
        </div>
      ) : (
        filteredNotes.map((note) => {
          const selected = activeNoteId === note.id;
          const multiSelected = selectedNotesCount > 1 && isSelected(note.id);
          const noteColor = getNoteColor(note.color);
          return (
            <button
              key={note.id}
              onClick={(e) => onNoteClick(note, e)}
              className="group w-full text-left px-2.5 py-2 rounded-[2px] border transition-colors cursor-pointer"
              style={{
                backgroundColor: multiSelected
                  ? "var(--accent-soft)"
                  : !noteColor.isDefault
                  ? selected
                    ? noteColor.headerBg
                    : noteColor.cardBg
                  : selected
                  ? "var(--bg-active)"
                  : "transparent",
                borderColor: multiSelected
                  ? "var(--accent)"
                  : selected
                  ? !noteColor.isDefault
                    ? noteColor.border
                    : "var(--rule-strong)"
                  : "transparent",
                borderLeftWidth: !noteColor.isDefault ? "3px" : undefined,
                borderLeftColor: !noteColor.isDefault ? noteColor.swatch : undefined,
              }}
            >
              <div className="flex items-center justify-between gap-2 mb-0.5">
                <span
                  className="text-[12.5px] truncate flex items-center gap-1.5 min-w-0"
                  style={{
                    color: selected ? "var(--ink-primary)" : "var(--ink-secondary)",
                    fontWeight: selected ? 400 : 300,
                  }}
                >
                  {!noteColor.isDefault && (
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: noteColor.swatch }}
                    />
                  )}
                  {note.pinned && (
                    <Pin
                      className="w-2.5 h-2.5 stroke-[1.5] shrink-0"
                      style={{ color: "var(--accent)" }}
                    />
                  )}
                  <span className="truncate">{note.title}</span>
                </span>
                <span
                  className="font-mono-tech text-[9.5px] shrink-0"
                  style={{ color: "var(--ink-faint)" }}
                >
                  {formatNoteTime(note.updatedAt)}
                </span>
              </div>
              <p
                className="text-[11px] font-light truncate"
                style={{ color: "var(--ink-muted)" }}
              >
                {noteExcerpt(note.content)}
              </p>
            </button>
          );
        })
      )}
    </div>
  );
}
