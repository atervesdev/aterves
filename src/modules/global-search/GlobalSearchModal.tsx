import { useEffect, useMemo, useRef, useState } from "react";
import {
  Bookmark,
  Boxes,
  FileCode2,
  FileText,
  Film,
  Globe,
  Image as ImageIcon,
  LayoutDashboard,
  Music,
  PlaySquare,
  Search,
  StickyNote,
  X,
} from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import { isTauriRuntime } from "../../core/ipc";
import { getPluginSearchProviders } from "../../core/registry";
import type { ModuleRuntimeContext } from "../../core/types";
import {
  runGlobalSearch,
  type GlobalSearchHit,
  type GlobalSearchKind,
} from "./api";

interface GlobalSearchModalProps {
  t: Dictionary;
  ctx: ModuleRuntimeContext;
  onClose: () => void;
  onSelectHit: (hit: GlobalSearchHit) => void;
}

const KIND_TABS: { id: "all" | GlobalSearchKind; label: string }[] = [
  { id: "all", label: "ALL" },
  { id: "file", label: "FILES" },
  { id: "note", label: "NOTES" },
  { id: "bookmark", label: "BOOKMARKS" },
  { id: "moodboard", label: "MOODBOARD" },
  { id: "youtube", label: "YOUTUBE" },
  { id: "plugin", label: "PLUGINS" },
];

function hitIcon(hit: GlobalSearchHit) {
  const cls = "w-3.5 h-3.5 stroke-[1.4] shrink-0";
  if (hit.kind === "note") return <StickyNote className={cls} />;
  if (hit.kind === "bookmark") return <Bookmark className={cls} />;
  if (hit.kind === "moodboard") return <LayoutDashboard className={cls} />;
  if (hit.kind === "youtube") return <PlaySquare className={cls} />;
  if (hit.kind === "plugin") return <Boxes className={cls} />;
  switch (hit.category) {
    case "code":
      return <FileCode2 className={cls} />;
    case "video":
      return <Film className={cls} />;
    case "audio":
      return <Music className={cls} />;
    case "image":
      return <ImageIcon className={cls} />;
    default:
      return <FileText className={cls} />;
  }
}

export function GlobalSearchModal({
  t,
  ctx,
  onClose,
  onSelectHit,
}: GlobalSearchModalProps) {
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<"active" | "all">("active");
  const [kindFilter, setKindFilter] = useState<"all" | GlobalSearchKind>("all");
  const [hits, setHits] = useState<GlobalSearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const previewItemsRef = useRef(ctx.items);
  const previewNotesRef = useRef(ctx.notes);
  previewItemsRef.current = ctx.items;
  previewNotesRef.current = ctx.notes;

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // Live debounced search (with browser preview fallback against ctx.items & ctx.notes)
  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setHits([]);
      setLoading(false);
      setSearchError(null);
      setActiveIdx(0);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (!isTauriRuntime()) {
        const lower = q.toLowerCase();
        const fallback: GlobalSearchHit[] = [];
        if (kindFilter === "all" || kindFilter === "file") {
          for (const it of previewItemsRef.current) {
            if (
              it.name.toLowerCase().includes(lower) ||
              it.relPath.toLowerCase().includes(lower) ||
              it.tags.some((tg) => tg.toLowerCase().includes(lower)) ||
              it.note.toLowerCase().includes(lower)
            ) {
              fallback.push({
                kind: "file",
                id: it.id,
                workspaceId: ctx.activeWorkspace?.id ?? "",
                workspaceName: ctx.activeWorkspace?.name ?? "Workspace",
                title: it.name,
                subtitle: it.relPath,
                snippet: it.note,
                score: 50,
                relPath: it.relPath,
                category: it.category,
                ext: it.ext,
                tags: it.tags,
              });
            }
          }
        }
        if (kindFilter === "all" || kindFilter === "note") {
          for (const n of previewNotesRef.current) {
            if (
              n.title.toLowerCase().includes(lower) ||
              n.content.toLowerCase().includes(lower)
            ) {
              fallback.push({
                kind: "note",
                id: n.id,
                workspaceId: n.workspaceId,
                workspaceName: ctx.activeWorkspace?.name ?? "Notes",
                title: n.title || "Untitled Note",
                subtitle: "Studio Note",
                snippet: n.content.slice(0, 120),
                score: 45,
                tags: [],
              });
            }
          }
        }
        setHits(fallback);
        setActiveIdx(0);
        return;
      }

      setLoading(true);
      setSearchError(null);
      const activeWsId = ctx.activeWorkspace?.id ?? "";
      const wantCore = kindFilter !== "plugin";
      const wantPlugins = kindFilter === "all" || kindFilter === "plugin";

      const corePromise = wantCore
        ? runGlobalSearch({
            query: q,
            scope,
            activeWorkspaceId: activeWsId || undefined,
            kinds: kindFilter === "all" ? undefined : [kindFilter],
            limit: 60,
          })
        : Promise.resolve<GlobalSearchHit[]>([]);

      const pluginPromise: Promise<GlobalSearchHit[]> = wantPlugins
        ? Promise.all(
            getPluginSearchProviders().map(async (mod) => {
              try {
                const items = await mod.searchProvider!(q, {
                  activeWorkspaceId: activeWsId,
                  scopeAll: scope === "all",
                });
                return items.map<GlobalSearchHit>((p) => ({
                  kind: "plugin",
                  id: `${p.pluginId}:${p.id}`,
                  workspaceId: activeWsId,
                  workspaceName: p.kindLabel || mod.name,
                  title: p.title,
                  subtitle: p.subtitle,
                  snippet: p.snippet ?? "",
                  score: p.score,
                  pluginId: p.pluginId,
                  onPluginOpen: p.onOpen,
                  tags: p.tags ?? [],
                }));
              } catch {
                return [];
              }
            })
          ).then((lists) => lists.flat())
        : Promise.resolve<GlobalSearchHit[]>([]);

      void Promise.all([corePromise, pluginPromise])
        .then(([coreHits, pluginHits]) => {
          if (cancelled) return;
          const merged = [...coreHits, ...pluginHits]
            .sort((a, b) => b.score - a.score)
            .slice(0, 60);
          setHits(merged);
          setActiveIdx(0);
        })
        .catch((err) => {
          console.error("Global search failed:", err);
          if (!cancelled) {
            setHits([]);
            setSearchError(err instanceof Error ? err.message : String(err));
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 150);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, scope, kindFilter, ctx.activeWorkspace?.id, ctx.activeWorkspace?.name]);

  const activeHit = useMemo(() => hits[activeIdx] ?? null, [hits, activeIdx]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (hits.length > 0) setActiveIdx((i) => (i + 1) % hits.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (hits.length > 0) setActiveIdx((i) => (i - 1 + hits.length) % hits.length);
    } else if (e.key === "Enter" && activeHit) {
      e.preventDefault();
      onSelectHit(activeHit);
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] px-4 backdrop-blur-[3px]"
      style={{ backgroundColor: "rgba(0,0,0,0.42)" }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={handleKeyDown}
    >
      <div
        className="w-full max-w-[700px] border rounded-[3px] shadow-2xl overflow-hidden flex flex-col max-h-[76vh]"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--rule-strong)",
        }}
      >
        {/* Search Input Row */}
        <div
          className="h-12 px-3.5 border-b flex items-center gap-2.5"
          style={{ borderColor: "var(--rule)" }}
        >
          <Search className="w-4 h-4 stroke-[1.45] shrink-0" style={{ color: "var(--accent)" }} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              t.globalSearchPlaceholder ||
              "Search files, contents, tags, notes, moodboards, YouTube & ledger…"
            }
            className="flex-1 bg-transparent outline-none text-[13.5px] font-light"
            style={{ color: "var(--ink-primary)" }}
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="w-6 h-6 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ color: "var(--ink-faint)" }}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setScope((s) => (s === "active" ? "all" : "active"))}
            className="h-6 px-2 rounded-[2px] border flex items-center gap-1 font-mono-tech text-[9.5px] cursor-pointer shrink-0"
            style={{
              borderColor: scope === "all" ? "var(--accent)" : "var(--rule)",
              color: scope === "all" ? "var(--accent)" : "var(--ink-muted)",
            }}
            title="Toggle search scope"
          >
            <Globe className="w-3 h-3 stroke-[1.4]" />
            <span>{scope === "all" ? "ALL WORKSPACES" : ctx.activeWorkspace?.name || "ACTIVE"}</span>
          </button>
        </div>

        {/* Kind Filter Tabs */}
        <div
          className="px-3 py-1.5 border-b flex items-center gap-1 overflow-x-auto"
          style={{ borderColor: "var(--rule)", backgroundColor: "var(--bg-canvas)" }}
        >
          {KIND_TABS.map((tab) => {
            const active = kindFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setKindFilter(tab.id)}
                className="h-6 px-2 rounded-[2px] font-mono-tech text-[9.5px] tracking-[0.1em] cursor-pointer transition-colors"
                style={{
                  backgroundColor: active ? "var(--accent)" : "transparent",
                  color: active ? "var(--accent-ink)" : "var(--ink-muted)",
                }}
              >
                {tab.label}
              </button>
            );
          })}
          <span
            className="ml-auto font-mono-tech text-[9.5px] shrink-0"
            style={{ color: "var(--ink-faint)" }}
          >
            {loading ? "SEARCHING…" : query.trim() ? `${hits.length} HITS` : "CTRL+SHIFT+F"}
          </span>
        </div>

        {/* Results */}
        <div className="flex-1 overflow-y-auto divide-y" style={{ borderColor: "var(--rule)" }}>
          {!query.trim() ? (
            <div className="py-12 px-6 text-center space-y-2">
              <div
                className="font-mono-tech text-[10px] tracking-[0.18em]"
                style={{ color: "var(--ink-faint)" }}
              >
                PLG.18 // UNIFIED STUDIO SEARCH
              </div>
              <p className="text-[12.5px] font-light" style={{ color: "var(--ink-muted)" }}>
                Search filenames, text/code contents, SQLite tags, Notes, Moodboard cards, YouTube bookmarks, and Ledger transactions in one place.
              </p>
            </div>
          ) : searchError ? (
            <div className="py-10 px-6 text-center text-[12.5px] font-light" style={{ color: "var(--accent)" }}>
              Search error: {searchError}
            </div>
          ) : hits.length === 0 && !loading ? (
            <div className="py-10 text-center text-[12.5px] font-light" style={{ color: "var(--ink-muted)" }}>
              No matches for "{query}"
            </div>
          ) : (
            hits.map((hit, idx) => {
              const selected = idx === activeIdx;
              return (
                <button
                  key={`${hit.kind}-${hit.workspaceId}-${hit.id}-${idx}`}
                  type="button"
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => {
                    onSelectHit(hit);
                    onClose();
                  }}
                  className="w-full px-3.5 py-2.5 text-left flex items-start gap-3 transition-colors cursor-pointer"
                  style={{
                    backgroundColor: selected ? "var(--bg-active)" : "transparent",
                  }}
                >
                  <span
                    className="mt-0.5"
                    style={{ color: selected ? "var(--accent)" : "var(--ink-muted)" }}
                  >
                    {hitIcon(hit)}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="text-[12.5px] font-medium truncate"
                        style={{ color: "var(--ink-primary)" }}
                      >
                        {hit.title}
                      </span>
                      <span
                        className="font-mono-tech text-[9px] uppercase px-1.5 py-[1px] rounded-[2px] border shrink-0"
                        style={{ borderColor: "var(--rule)", color: "var(--ink-faint)" }}
                      >
                        {hit.kind}
                      </span>
                      {scope === "all" && (
                        <span
                          className="font-mono-tech text-[9px] truncate shrink-0"
                          style={{ color: "var(--ink-faint)" }}
                        >
                          {hit.workspaceName}
                        </span>
                      )}
                    </div>
                    <div
                      className="font-mono-tech text-[10px] truncate mt-0.5"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      {hit.subtitle}
                    </div>
                    {hit.snippet && (
                      <div
                        className="text-[11px] font-light line-clamp-1 mt-0.5"
                        style={{ color: "var(--ink-secondary)" }}
                      >
                        {hit.snippet}
                      </div>
                    )}
                    {hit.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1">
                        {hit.tags.slice(0, 5).map((tag) => (
                          <span
                            key={tag}
                            className="font-mono-tech text-[9px] px-1 py-[0.5px] rounded-[2px]"
                            style={{
                              backgroundColor: "var(--bg-hover)",
                              color: "var(--ink-muted)",
                            }}
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div
          className="h-8 px-3.5 border-t flex items-center justify-between font-mono-tech text-[9.5px]"
          style={{
            borderColor: "var(--rule)",
            backgroundColor: "var(--bg-canvas)",
            color: "var(--ink-faint)",
          }}
        >
          <span>↑↓ Navigate · Enter Open · Esc Close</span>
          <span>PLG.18 // 横断検索</span>
        </div>
      </div>
    </div>
  );
}
