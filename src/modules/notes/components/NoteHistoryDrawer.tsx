import { X } from "lucide-react";
import type { NoteHistoryItem } from "../api";

interface NoteHistoryDrawerProps {
  historyItems: NoteHistoryItem[];
  selectedHistory: NoteHistoryItem | null;
  confirmRestoreId: string | null;
  confirmDeleteHistoryId: string | null;
  onClose: () => void;
  onSelectRevision: (rev: NoteHistoryItem) => void;
  onRequestRestore: (rev: NoteHistoryItem) => void;
  onCancelRestore: () => void;
  onConfirmRestore: (rev: NoteHistoryItem) => void;
  onRequestDelete: (id: string) => void;
  onCancelDelete: () => void;
  onConfirmDelete: (rev: NoteHistoryItem) => void;
}

export function NoteHistoryDrawer({
  historyItems,
  selectedHistory,
  confirmRestoreId,
  confirmDeleteHistoryId,
  onClose,
  onSelectRevision,
  onRequestRestore,
  onCancelRestore,
  onConfirmRestore,
  onRequestDelete,
  onCancelDelete,
  onConfirmDelete,
}: NoteHistoryDrawerProps) {
  return (
    <aside
      className="w-[280px] shrink-0 min-h-0 border-l flex flex-col overflow-hidden"
      style={{ borderColor: "var(--rule)", backgroundColor: "var(--bg-surface)" }}
    >
      <header
        className="shrink-0 px-3 py-3 border-b flex items-center justify-between"
        style={{ borderColor: "var(--rule)" }}
      >
        <div>
          <div className="text-[12px] font-medium" style={{ color: "var(--ink-primary)" }}>
            Note history
          </div>
          <div className="font-mono-tech text-[9px]" style={{ color: "var(--ink-faint)" }}>
            {historyItems.length} SAVED VERSIONS
          </div>
        </div>
        <button
          onClick={onClose}
          className="w-6 h-6 flex items-center justify-center cursor-pointer"
          title="Close history"
        >
          <X className="w-3 h-3" />
        </button>
      </header>

      <div className="flex-1 min-h-0 overflow-auto p-2 space-y-1.5">
        {historyItems.length === 0 ? (
          <div
            className="px-3 py-6 text-center text-[11px]"
            style={{ color: "var(--ink-faint)" }}
          >
            No earlier versions yet.
          </div>
        ) : (
          historyItems.map((rev, index) => (
            <article
              key={rev.id}
              className="rounded border p-2.5"
              style={{
                borderColor:
                  selectedHistory?.id === rev.id ? "var(--accent)" : "var(--rule)",
                backgroundColor:
                  selectedHistory?.id === rev.id ? "var(--accent-soft)" : "transparent",
              }}
            >
              <button
                onClick={() => onSelectRevision(rev)}
                className="w-full text-left cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="font-mono-tech text-[9px]"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    VERSION {String(historyItems.length - index).padStart(2, "0")}
                  </span>
                  <span className="text-[9px]" style={{ color: "var(--ink-faint)" }}>
                    {new Date(rev.createdAt * 1000).toLocaleString()}
                  </span>
                </div>
                <div
                  className="mt-1 text-[11px] font-medium truncate"
                  style={{ color: "var(--ink-primary)" }}
                >
                  {rev.title || "Untitled Note"}
                </div>
                <div
                  className="mt-1 text-[10px] line-clamp-2"
                  style={{ color: "var(--ink-muted)" }}
                >
                  {rev.content || "(empty note)"}
                </div>
              </button>

              {confirmRestoreId === rev.id ? (
                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="text-[9px]" style={{ color: "var(--ink-muted)" }}>
                    Replace current note with this version?
                  </span>
                  <div className="flex gap-1">
                    <button
                      onClick={onCancelRestore}
                      className="h-6 px-2 border rounded text-[9px] cursor-pointer"
                      style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
                    >
                      Cancel
                    </button>
                    <button
                      onClick={() => onConfirmRestore(rev)}
                      className="h-6 px-2 rounded text-[9px] cursor-pointer"
                      style={{
                        backgroundColor: "var(--accent)",
                        color: "var(--accent-ink)",
                      }}
                    >
                      Confirm
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mt-2 flex items-center justify-between gap-2">
                  <button
                    onClick={() => onRequestRestore(rev)}
                    className="h-6 px-2 border rounded text-[9px] cursor-pointer"
                    style={{
                      borderColor: "var(--rule-strong)",
                      color: "var(--ink-secondary)",
                    }}
                  >
                    Restore
                  </button>
                  {confirmDeleteHistoryId === rev.id ? (
                    <div className="flex items-center gap-1">
                      <span className="text-[9px]" style={{ color: "var(--accent)" }}>
                        Delete forever?
                      </span>
                      <button
                        onClick={onCancelDelete}
                        className="h-6 px-2 border rounded text-[9px] cursor-pointer"
                        style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
                      >
                        Cancel
                      </button>
                      <button
                        onClick={() => onConfirmDelete(rev)}
                        className="h-6 px-2 rounded text-[9px] cursor-pointer"
                        style={{
                          backgroundColor: "var(--accent)",
                          color: "var(--accent-ink)",
                        }}
                      >
                        Confirm
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => onRequestDelete(rev.id)}
                      className="h-6 px-2 border rounded text-[9px] cursor-pointer"
                      style={{ borderColor: "var(--rule)", color: "var(--accent)" }}
                    >
                      Delete
                    </button>
                  )}
                </div>
              )}
            </article>
          ))
        )}
      </div>
    </aside>
  );
}
