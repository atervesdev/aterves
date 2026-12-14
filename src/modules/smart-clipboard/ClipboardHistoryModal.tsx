import { useCallback, useEffect, useState } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import {
  Check,
  ClipboardList,
  Copy,
  Pin,
  Plus,
  Search,
  StickyNote,
  Trash2,
} from "lucide-react";
import { isTauriRuntime } from "../../core/ipc";
import type { ModuleRuntimeContext } from "../../core/types";
import { Button, Modal, SegmentedButton } from "../../core/ui";
import { notifySuccess, notifyWarning } from "../../core/notifications";
import {
  clearClipboardHistory,
  deleteClipboardEntry,
  listClipboardHistory,
  recordClipboardEntry,
  togglePinClipboardEntry,
  type ClipboardHistoryEntry,
} from "./historyApi";

const KINDS = ["all", "text", "code", "url", "path", "image"] as const;

function formatRelTime(unixSec: number): string {
  const diff = Math.max(0, Math.floor(Date.now() / 1000) - unixSec);
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return new Date(unixSec * 1000).toLocaleDateString();
}

export function ClipboardHistoryModal({
  ctx,
  onClose,
}: {
  ctx: ModuleRuntimeContext;
  onClose: () => void;
}) {
  const [entries, setEntries] = useState<ClipboardHistoryEntry[]>([]);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<string>("all");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const load = useCallback(async () => {
    const list = await listClipboardHistory(query, kind, 150);
    setEntries(list);
  }, [query, kind]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCaptureNow = async () => {
    try {
      const txt = await navigator.clipboard.readText();
      if (!txt.trim()) {
        setToast("Clipboard text is empty");
        return;
      }
      await recordClipboardEntry({
        workspaceId: ctx.activeWorkspaceId,
        content: txt,
      });
      setToast("Captured current clipboard");
      notifySuccess("Captured current clipboard", {
        category: "downloads",
        source: "MOD.04 Clipboard",
        workspaceId: ctx.activeWorkspaceId,
        toast: false,
      });
      await load();
    } catch {
      const msg = "Unable to read clipboard directly — press Ctrl+C inside Atelier or Ctrl+V to log";
      setToast(msg);
      notifyWarning("Clipboard read blocked", {
        category: "downloads",
        source: "MOD.04 Clipboard",
        message: msg,
        toast: false,
      });
    }
  };

  const handleCopyBack = (entry: ClipboardHistoryEntry) => {
    if (!entry.content) return;
    void navigator.clipboard.writeText(entry.content).then(() => {
      setCopiedId(entry.id);
      window.setTimeout(() => setCopiedId(null), 1400);
    });
  };

  const handleSendToNote = async (entry: ClipboardHistoryEntry) => {
    const created = await ctx.addQuickNote(
      entry.preview.slice(0, 48),
      entry.content
    );
    onClose();
    if (created) ctx.openNotes(created.id);
  };

  return (
    <Modal
      title="Clipboard History"
      subtitle="MOD.04 // 履歴 · Ctrl+Shift+V"
      icon={<ClipboardList className="w-4 h-4 stroke-[1.4]" style={{ color: "var(--accent)" }} />}
      size="lg"
      onClose={onClose}
    >
      <div className="p-4 space-y-3 max-h-[72vh] flex flex-col">
        {/* Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search
              className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2"
              style={{ color: "var(--ink-faint)" }}
            />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search clipboard history…"
              className="w-full h-8 pl-8 pr-3 text-[12px] rounded-[2px] border bg-transparent outline-none"
              style={{ borderColor: "var(--rule-strong)", color: "var(--ink-primary)" }}
            />
          </div>
          <Button variant="outline" size="sm" onClick={() => void handleCaptureNow()}>
            <Plus className="w-3 h-3 mr-1" />
            <span>Capture Now</span>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void clearClipboardHistory(true).then(() => load())}
          >
            Clear Unpinned
          </Button>
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 flex-wrap">
            {KINDS.map((k) => (
              <SegmentedButton key={k} active={kind === k} onClick={() => setKind(k)}>
                {k.toUpperCase()}
              </SegmentedButton>
            ))}
          </div>
          {toast && (
            <span className="font-mono-tech text-[10px]" style={{ color: "var(--accent)" }}>
              {toast}
            </span>
          )}
        </div>

        {/* Entries */}
        <div className="flex-1 overflow-y-auto border rounded-[2px] divide-y min-h-[280px]" style={{ borderColor: "var(--rule)" }}>
          {entries.map((entry) => (
            <div
              key={entry.id}
              className="p-3 hover:bg-[var(--bg-hover)] flex items-start justify-between gap-3"
              style={{ borderColor: "var(--rule)" }}
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2 font-mono-tech text-[9.5px]">
                  <span
                    className="px-1.5 py-[1px] rounded-[2px] uppercase"
                    style={{ backgroundColor: "var(--bg-active)", color: "var(--ink-secondary)" }}
                  >
                    {entry.kind}
                  </span>
                  {entry.pinned && (
                    <span style={{ color: "var(--accent)" }}>PINNED</span>
                  )}
                  <span style={{ color: "var(--ink-faint)" }}>
                    {formatRelTime(entry.createdAt)}
                  </span>
                </div>

                {entry.kind === "image" && entry.imagePath ? (
                  <img
                    src={isTauriRuntime() ? convertFileSrc(entry.imagePath) : entry.imagePath}
                    alt="Clipped"
                    className="max-h-24 rounded-[2px] border mt-1"
                    style={{ borderColor: "var(--rule)" }}
                  />
                ) : (
                  <pre
                    className="font-mono-tech text-[11px] whitespace-pre-wrap break-all line-clamp-3"
                    style={{ color: "var(--ink-primary)" }}
                  >
                    {entry.content || entry.preview}
                  </pre>
                )}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {entry.content && (
                  <>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleCopyBack(entry)}
                      title="Copy to clipboard"
                    >
                      {copiedId === entry.id ? (
                        <Check className="w-3 h-3" style={{ color: "var(--accent)" }} />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void handleSendToNote(entry)}
                      title="Save as Quick Note"
                    >
                      <StickyNote className="w-3 h-3" />
                    </Button>
                  </>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void togglePinClipboardEntry(entry.id).then(() => load())}
                  title={entry.pinned ? "Unpin" : "Pin"}
                >
                  <Pin
                    className="w-3 h-3"
                    style={{ color: entry.pinned ? "var(--accent)" : "var(--ink-faint)" }}
                  />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void deleteClipboardEntry(entry.id).then(() => load())}
                  title="Delete"
                >
                  <Trash2 className="w-3 h-3" />
                </Button>
              </div>
            </div>
          ))}

          {entries.length === 0 && (
            <div className="py-14 text-center font-mono-tech text-[11px]" style={{ color: "var(--ink-muted)" }}>
              CLIPBOARD HISTORY IS EMPTY — COPY OR PASTE ANYTHING IN ATELIER TO LOG IT
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
