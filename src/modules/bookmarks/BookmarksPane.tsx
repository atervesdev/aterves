import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bookmark,
  ExternalLink,
  FileDown,
  Globe,
  Pin,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import { Button, Input, SegmentedButton, Textarea } from "../../core/ui";
import { notifyError, notifySuccess } from "../../core/notifications";
import { openInBrowser } from "../explorer/api";
import {
  createBookmark,
  deleteBookmark,
  exportBookmarkSnapshot,
  fetchBookmarkMetadata,
  listBookmarks,
  updateBookmark,
  type BookmarkItem,
} from "./api";

interface BookmarksPaneProps {
  t: Dictionary;
  workspaceId: string;
  workspaceName: string;
  onRefreshWorkspace?: () => Promise<void>;
}

const CATEGORIES = ["all", "article", "repo", "design", "docs", "other"] as const;

export function BookmarksPane({
  workspaceId,
  workspaceName,
  onRefreshWorkspace,
}: BookmarksPaneProps) {
  const [items, setItems] = useState<BookmarkItem[]>([]);
  const [scope, setScope] = useState<"workspace" | "all">("workspace");
  const [catFilter, setCatFilter] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [urlInput, setUrlInput] = useState("");
  const [tagsInput, setTagsInput] = useState("");
  const [captureSnapshot, setCaptureSnapshot] = useState(true);
  const [adding, setAdding] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState("");
  const [toast, setToast] = useState<string | null>(null);

  const load = useCallback(async () => {
    const list = await listBookmarks(workspaceId, scope).catch(() => []);
    setItems(list);
  }, [workspaceId, scope]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((bm) => {
      if (catFilter !== "all" && bm.category !== catFilter) return false;
      if (!q) return true;
      return (
        bm.title.toLowerCase().includes(q) ||
        bm.url.toLowerCase().includes(q) ||
        bm.siteName.toLowerCase().includes(q) ||
        bm.description.toLowerCase().includes(q) ||
        bm.note.toLowerCase().includes(q) ||
        bm.tags.some((tg) => tg.toLowerCase().includes(q))
      );
    });
  }, [items, catFilter, query]);

  const active = useMemo(
    () => items.find((b) => b.id === selectedId) ?? null,
    [items, selectedId]
  );

  useEffect(() => {
    setNoteDraft(active?.note ?? "");
  }, [active?.id]);

  const handleAdd = async () => {
    const raw = urlInput.trim();
    if (!raw || adding) return;
    const normalized = raw.startsWith("http://") || raw.startsWith("https://") ? raw : `https://${raw}`;
    setAdding(true);
    setToast(null);
    try {
      let meta = null;
      try {
        meta = await fetchBookmarkMetadata(normalized, captureSnapshot);
      } catch {
        // fallback to bare URL if offline/blocked
      }
      const tags = tagsInput
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const created = await createBookmark({
        workspaceId,
        url: normalized,
        title: meta?.title,
        description: meta?.description,
        siteName: meta?.siteName,
        imageUrl: meta?.imageUrl,
        faviconUrl: meta?.faviconUrl,
        category: meta?.category,
        tags,
        snapshotMd: meta?.snapshotMd,
      });
      setUrlInput("");
      setTagsInput("");
      setSelectedId(created.id);
      const msg = meta ? `Clipped "${created.title}"` : `Saved bookmark (metadata offline)`;
      setToast(msg);
      notifySuccess(msg, {
        category: "module",
        source: "MOD.28 Bookmarks",
        workspaceId,
      });
      await load();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setToast(msg);
      notifyError("Failed to save bookmark", err, {
        category: "module",
        source: "MOD.28 Bookmarks",
        workspaceId,
      });
    } finally {
      setAdding(false);
    }
  };

  const handleSaveNote = async () => {
    if (!active) return;
    try {
      await updateBookmark({ id: active.id, note: noteDraft });
      setToast("Note saved");
      notifySuccess("Bookmark note saved", {
        category: "module",
        source: "MOD.28 Bookmarks",
        workspaceId,
        toast: false,
      });
      await load();
    } catch (err) {
      notifyError("Failed to save bookmark note", err, {
        category: "module",
        source: "MOD.28 Bookmarks",
        workspaceId,
      });
    }
  };

  const handleExportSnapshot = async (bm: BookmarkItem) => {
    try {
      const outPath = await exportBookmarkSnapshot(bm.id, workspaceId);
      const msg = `Saved Markdown clipping → ${outPath.split(/[\\/]/).pop()}`;
      setToast(msg);
      notifySuccess("Bookmark snapshot exported", {
        category: "module",
        source: "MOD.28 Bookmarks",
        workspaceId,
        message: msg,
      });
      await onRefreshWorkspace?.();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setToast(msg);
      notifyError("Bookmark snapshot export failed", err, {
        category: "module",
        source: "MOD.28 Bookmarks",
        workspaceId,
      });
    }
  };

  return (
    <div
      className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      {/* Header */}
      <div
        className="h-[46px] shrink-0 px-4 border-b flex items-center justify-between gap-3 select-none"
        style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
      >
        <div className="flex items-center gap-2.5">
          <Bookmark className="w-3.5 h-3.5 stroke-[1.4]" style={{ color: "var(--accent)" }} />
          <span className="text-[12.5px] font-light" style={{ color: "var(--ink-primary)" }}>
            Reference Bookmarks &amp; Clippings
          </span>
          <span className="font-mono-tech text-[9.5px]" style={{ color: "var(--ink-faint)" }}>
            MOD.28 // 栞 · {items.length}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1">
            <SegmentedButton active={scope === "workspace"} onClick={() => setScope("workspace")}>
              {workspaceName || "Workspace"}
            </SegmentedButton>
            <SegmentedButton active={scope === "all"} onClick={() => setScope("all")}>
              All
            </SegmentedButton>
          </div>
        </div>
      </div>

      {/* Add URL Strip */}
      <div
        className="px-4 py-2.5 border-b space-y-2"
        style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--rule)" }}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleAdd();
          }}
          className="flex flex-wrap items-center gap-2"
        >
          <Input
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="Paste URL (article, GitHub repo, docs, design ref)…"
            className="flex-1 min-w-[260px] h-7"
          />
          <Input
            value={tagsInput}
            onChange={(e) => setTagsInput(e.target.value)}
            placeholder="tags (comma separated)"
            className="w-44 h-7"
          />
          <Button
            type="button"
            variant={captureSnapshot ? "primary" : "ghost"}
            size="sm"
            onClick={() => setCaptureSnapshot((v) => !v)}
            title="Fetch a Markdown reading snapshot alongside metadata"
          >
            <Sparkles className="w-3 h-3 mr-1" />
            <span>Snapshot</span>
          </Button>
          <Button type="submit" variant="accent" size="sm" disabled={adding}>
            <Plus className="w-3.5 h-3.5 mr-1" />
            <span>{adding ? "Fetching…" : "Clip URL"}</span>
          </Button>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            {CATEGORIES.map((c) => (
              <SegmentedButton key={c} active={catFilter === c} onClick={() => setCatFilter(c)}>
                {c.toUpperCase()}
              </SegmentedButton>
            ))}
          </div>
          <div className="relative w-56">
            <Search
              className="w-3 h-3 absolute left-2 top-1/2 -translate-y-1/2"
              style={{ color: "var(--ink-faint)" }}
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search bookmarks…"
              className="w-full h-6 pl-7 pr-2 text-[11px] rounded-[2px] border bg-transparent outline-none"
              style={{ borderColor: "var(--rule-strong)", color: "var(--ink-primary)" }}
            />
          </div>
        </div>

        {toast && (
          <div className="font-mono-tech text-[10.5px]" style={{ color: "var(--accent)" }}>
            {toast}
          </div>
        )}
      </div>

      {/* Main Grid + Detail Split */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <div className="flex-1 overflow-y-auto p-4">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {filtered.map((bm) => {
              const isSel = bm.id === active?.id;
              return (
                <div
                  key={bm.id}
                  onClick={() => setSelectedId(bm.id)}
                  className="border rounded-[2px] p-3.5 flex flex-col gap-2 cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                  style={{
                    backgroundColor: isSel ? "var(--bg-active)" : "var(--bg-surface)",
                    borderColor: isSel ? "var(--accent)" : "var(--rule)",
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Globe className="w-3 h-3 shrink-0" style={{ color: "var(--ink-faint)" }} />
                      <span className="font-mono-tech text-[9.5px] uppercase truncate" style={{ color: "var(--ink-muted)" }}>
                        {bm.siteName || bm.category}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => void updateBookmark({ id: bm.id, pinned: !bm.pinned }).then(() => load())}
                        className="p-1 rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer"
                        style={{ color: bm.pinned ? "var(--accent)" : "var(--ink-faint)" }}
                        title="Pin"
                      >
                        <Pin className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void openInBrowser(bm.url).catch(() => window.open(bm.url, "_blank"))}
                        className="p-1 rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer"
                        style={{ color: "var(--ink-muted)" }}
                        title="Open in Browser"
                      >
                        <ExternalLink className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void deleteBookmark(bm.id).then(() => {
                            if (selectedId === bm.id) setSelectedId(null);
                            return load();
                          })
                        }
                        className="p-1 rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer"
                        style={{ color: "var(--ink-faint)" }}
                        title="Delete"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  <div className="text-[13px] font-light leading-snug line-clamp-2" style={{ color: "var(--ink-primary)" }}>
                    {bm.title}
                  </div>
                  {bm.description && (
                    <p className="text-[11px] font-light line-clamp-2" style={{ color: "var(--ink-muted)" }}>
                      {bm.description}
                    </p>
                  )}

                  <div className="mt-auto pt-1 flex items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1">
                      <span
                        className="font-mono-tech text-[9px] uppercase px-1.5 py-[1px] rounded-[2px]"
                        style={{ backgroundColor: "var(--bg-active)", color: "var(--ink-secondary)" }}
                      >
                        {bm.category}
                      </span>
                      {bm.tags.slice(0, 3).map((tg) => (
                        <span
                          key={tg}
                          className="font-mono-tech text-[9px] px-1 py-[1px] rounded-[2px]"
                          style={{ color: "var(--ink-muted)" }}
                        >
                          #{tg}
                        </span>
                      ))}
                    </div>
                    {bm.snapshotMd && (
                      <span className="font-mono-tech text-[8.5px]" style={{ color: "var(--accent)" }}>
                        MD
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {filtered.length === 0 && (
            <div className="py-16 text-center font-mono-tech text-[11px]" style={{ color: "var(--ink-muted)" }}>
              NO BOOKMARKS SAVED YET — PASTE ANY URL ABOVE TO CLIP
            </div>
          )}
        </div>

        {/* Right Detail / Snapshot Reader */}
        {active && (
          <div
            className="w-[360px] shrink-0 border-l flex flex-col min-h-0"
            style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
          >
            <div className="p-4 border-b space-y-2" style={{ borderColor: "var(--rule)" }}>
              <div className="text-[13.5px] font-light leading-snug" style={{ color: "var(--ink-primary)" }}>
                {active.title}
              </div>
              <a
                href={active.url}
                onClick={(e) => {
                  e.preventDefault();
                  void openInBrowser(active.url).catch(() => window.open(active.url, "_blank"));
                }}
                className="block font-mono-tech text-[10px] truncate hover:underline"
                style={{ color: "var(--accent)" }}
              >
                {active.url}
              </a>
              <div className="flex items-center gap-1.5 pt-1">
                <Button variant="outline" size="sm" onClick={() => void handleExportSnapshot(active)}>
                  <FileDown className="w-3 h-3 mr-1" />
                  <span>Export .md to Workspace</span>
                </Button>
              </div>
            </div>

            <div className="p-4 border-b space-y-2" style={{ borderColor: "var(--rule)" }}>
              <div className="flex items-center justify-between">
                <span className="font-mono-tech text-[9.5px] uppercase tracking-[0.14em]" style={{ color: "var(--ink-muted)" }}>
                  STUDIO NOTE
                </span>
                <Button variant="ghost" size="sm" onClick={() => void handleSaveNote()}>
                  Save Note
                </Button>
              </div>
              <Textarea
                rows={3}
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                placeholder="Add personal takeaway or context…"
              />
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              <div className="font-mono-tech text-[9.5px] uppercase tracking-[0.14em]" style={{ color: "var(--ink-muted)" }}>
                MARKDOWN SNAPSHOT
              </div>
              <pre
                className="font-mono-tech text-[10.5px] leading-relaxed whitespace-pre-wrap break-words"
                style={{ color: "var(--ink-secondary)" }}
              >
                {active.snapshotMd || "No snapshot captured for this bookmark."}
              </pre>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
