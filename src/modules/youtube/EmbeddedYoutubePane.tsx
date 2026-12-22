import { useMemo, useState } from "react";
import {
  ArrowUp,
  ExternalLink,
  Film,
  Folder,
  FolderPlus,
  GripVertical,
  Music,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import type { Dictionary, Locale } from "../../core/i18n";
import { getSubLabel } from "../../core/i18n";
import type { EmbeddedYoutubeItem } from "../../core/types";
import {
  ExplorerCommandStrip,
  type ExplorerFilterValue,
} from "../../core/components/ExplorerCommandStrip";
import type { DropdownOption } from "../../core/ui";
import { useExplorerDisplayPrefs } from "../../core/hooks/useExplorerDisplayPrefs";
import { ZineEmptyArt, ZineKanjiStamp } from "../../core/components/ZineArt";
import { extractYoutubeVideoId, getYoutubeEmbedUrl } from "./api";

interface EmbeddedYoutubePaneProps {
  t: Dictionary;
  locale: Locale;
  bilingual: boolean;
  items: EmbeddedYoutubeItem[];
  onAdd: (
    videoId: string,
    url: string,
    title: string
  ) => Promise<EmbeddedYoutubeItem | void> | void;
  onUpdate: (id: string, title: string, note: string) => void;
  onRemove: (id: string) => void;
  onDownload: (url: string, format: "mp4" | "mp3") => void;
  onOpenExternal: (url: string) => void;
}

interface Playlist {
  id: string;
  name: string;
  itemIds: string[];
}

const PLAYLISTS_KEY = "atelier:youtube:playlists:v1";

const YOUTUBE_FILTER_OPTIONS: DropdownOption<ExplorerFilterValue>[] = [
  { value: "all", label: "All" },
  { value: "folder", label: "Playlists" },
  { value: "video", label: "Videos" },
];

function readPlaylists(): Playlist[] {
  try {
    const value = JSON.parse(localStorage.getItem(PLAYLISTS_KEY) || "[]");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function pauseOtherEmbeds(active: HTMLIFrameElement) {
  document
    .querySelectorAll<HTMLIFrameElement>('iframe[src*="youtube-nocookie.com/embed/"]')
    .forEach((frame) => {
      if (frame !== active) {
        frame.contentWindow?.postMessage(
          JSON.stringify({ event: "command", func: "pauseVideo", args: [] }),
          "*"
        );
      }
    });
}

function getGridClass(viewMode: string): string {
  switch (viewMode) {
    case "extra-large":
      return "grid-cols-1 lg:grid-cols-2";
    case "large":
      return "grid-cols-1 md:grid-cols-2 xl:grid-cols-2";
    case "small":
      return "grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4";
    case "medium":
    default:
      return "grid-cols-1 md:grid-cols-2 xl:grid-cols-3";
  }
}

function YoutubeEmbedRow({
  item,
  t,
  onUpdate,
  onRemove,
  onDownload,
  onOpenExternal,
  onRemoveFromPlaylist,
  draggable = false,
  isDragging = false,
  isDropTarget = false,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
  onPointerDown,
  dataYtDrop,
}: {
  item: EmbeddedYoutubeItem;
  t: Dictionary;
  onUpdate: (id: string, title: string, note: string) => void;
  onRemove: (id: string) => void;
  onDownload: (url: string, format: "mp4" | "mp3") => void;
  onOpenExternal: (url: string) => void;
  onRemoveFromPlaylist?: () => void;
  draggable?: boolean;
  isDragging?: boolean;
  isDropTarget?: boolean;
  onDragStart?: (e: React.DragEvent) => void;
  onDragOver?: (e: React.DragEvent) => void;
  onDragLeave?: () => void;
  onDrop?: (e: React.DragEvent) => void;
  onPointerDown?: (e: React.PointerEvent) => void;
  dataYtDrop?: string;
}) {
  const [title, setTitle] = useState(item.title);
  const [note, setNote] = useState(item.note);

  return (
    <article
      draggable={draggable}
      data-yt-drop={dataYtDrop}
      onPointerDown={onPointerDown}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      className="border rounded-[2px] overflow-hidden flex flex-col transition-colors"
      style={{
        backgroundColor: isDropTarget ? "var(--accent-soft)" : "var(--bg-surface)",
        borderColor: isDropTarget ? "var(--accent)" : "var(--rule)",
        opacity: isDragging ? 0.5 : 1,
      }}
    >
      <div
        className="flex items-center justify-between px-2 py-1 border-b cursor-grab active:cursor-grabbing select-none"
        style={{
          borderColor: "var(--rule)",
          backgroundColor: "var(--bg-elevated)",
          color: "var(--ink-faint)",
        }}
        title="Drag to playlist or another video"
      >
        <div className="flex items-center gap-1 text-[9.5px] font-mono-tech uppercase tracking-wider">
          <GripVertical className="w-3 h-3 stroke-[1.5]" />
          <span>Drag</span>
        </div>
      </div>
      {/* Straight YouTube Embed */}
      <div className="w-full aspect-video bg-black">
        <iframe
          src={getYoutubeEmbedUrl(item.videoId)}
          title={item.title}
          className="w-full h-full border-0"
          loading="lazy"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
          onPointerDown={(event) => pauseOtherEmbeds(event.currentTarget)}
        />
      </div>

      {/* Title, Note & Actions */}
      <div className="p-3.5 space-y-2.5 flex-1 flex flex-col justify-between">
        <div className="space-y-1.5">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => {
              const trimmed = title.trim();
              if (trimmed && trimmed !== item.title) {
                onUpdate(item.id, trimmed, note);
              }
            }}
            className="w-full bg-transparent text-[13px] font-normal outline-none border-b border-transparent focus:border-[var(--rule-strong)] pb-0.5 truncate"
            style={{ color: "var(--ink-primary)" }}
            title={title}
          />

          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onBlur={() => {
              if (note !== item.note) {
                onUpdate(item.id, title.trim() || item.title, note);
              }
            }}
            placeholder={t.metaNotesPlaceholder}
            className="w-full bg-transparent text-[11.5px] font-light outline-none border-b border-transparent focus:border-[var(--rule)] pb-0.5 placeholder:text-[var(--ink-faint)]"
            style={{ color: "var(--ink-muted)" }}
          />
        </div>

        <div
          className="pt-2 border-t flex items-center justify-between gap-2"
          style={{ borderColor: "var(--rule)" }}
        >
          <span
            className="font-mono-tech text-[9.5px] truncate"
            style={{ color: "var(--ink-faint)" }}
          >
            {item.id} · {item.videoId}
          </span>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onDownload(item.url, "mp4")}
              className="h-6 px-2 rounded-[2px] border flex items-center gap-1 font-mono-tech text-[10px] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
              style={{
                borderColor: "var(--rule-strong)",
                color: "var(--ink-secondary)",
              }}
              title="Download MP4 with yt-dlp"
            >
              <Film className="w-3 h-3 stroke-[1.3]" />
              <span>mp4</span>
            </button>
            <button
              type="button"
              onClick={() => onDownload(item.url, "mp3")}
              className="h-6 px-2 rounded-[2px] border flex items-center gap-1 font-mono-tech text-[10px] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
              style={{
                borderColor: "var(--rule)",
                color: "var(--ink-muted)",
              }}
              title="Download MP3 with yt-dlp"
            >
              <Music className="w-3 h-3 stroke-[1.3]" />
              <span>mp3</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenExternal(item.url)}
              className="h-6 w-6 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
              style={{
                borderColor: "var(--rule)",
                color: "var(--ink-muted)",
              }}
              title={t.ctxOpenInBrowser}
            >
              <ExternalLink className="w-3 h-3 stroke-[1.3]" />
            </button>
            {onRemoveFromPlaylist && (
              <button
                type="button"
                onClick={onRemoveFromPlaylist}
                className="h-6 w-6 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                style={{
                  borderColor: "var(--rule)",
                  color: "var(--ink-muted)",
                }}
                title="Remove from playlist"
              >
                <X className="w-3 h-3 stroke-[1.3]" />
              </button>
            )}
            <button
              type="button"
              onClick={() => onRemove(item.id)}
              className="h-6 w-6 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
              style={{
                borderColor: "var(--rule)",
                color: "var(--accent)",
              }}
              title={t.youtubeRemove}
            >
              <Trash2 className="w-3 h-3 stroke-[1.3]" />
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}

export function EmbeddedYoutubePane({
  t,
  locale,
  bilingual,
  items,
  onAdd,
  onUpdate,
  onRemove,
  onDownload,
  onOpenExternal,
}: EmbeddedYoutubePaneProps) {
  const {
    categoryFilter,
    sortBy,
    sortDir,
    viewMode,
    setCategoryFilter,
    setSortBy,
    toggleSortDir,
    setViewMode,
  } = useExplorerDisplayPrefs("youtube");

  const [playlists, setPlaylists] = useState<Playlist[]>(readPlaylists);
  const [playlistName, setPlaylistName] = useState("");
  const [activePlaylist, setActivePlaylist] = useState("");
  const [renamingPlaylistId, setRenamingPlaylistId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [draggedVideo, setDraggedVideo] = useState<string | null>(null);

  const startPointerDrag = (videoId: string, e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest("button, input, textarea, select, a, iframe")) return;
    const startX = e.clientX;
    const startY = e.clientY;
    let active = false;

    const onMove = (ev: PointerEvent) => {
      if (!active) {
        if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < 6) return;
        active = true;
        setDraggedVideo(videoId);
      }
      const el = document
        .elementFromPoint(ev.clientX, ev.clientY)
        ?.closest("[data-yt-drop]") as HTMLElement | null;
      const key = el?.getAttribute("data-yt-drop") ?? null;
      setDropTargetKey(key && key !== `video:${videoId}` ? key : null);
    };

    const onUp = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      if (!active) return;
      const el = document
        .elementFromPoint(ev.clientX, ev.clientY)
        ?.closest("[data-yt-drop]") as HTMLElement | null;
      const key = el?.getAttribute("data-yt-drop") ?? "";
      if (key.startsWith("playlist:")) {
        assignToPlaylist(
          key.slice("playlist:".length),
          videoId,
          ev.ctrlKey || ev.altKey ? true : undefined
        );
      } else if (key.startsWith("video:")) {
        const targetId = key.slice("video:".length);
        const targetItem = items.find((i) => i.id === targetId);
        if (targetItem && targetId !== videoId) {
          createPlaylistFromPair(targetItem, videoId);
        }
      }
      setDraggedVideo(null);
      setDropTargetKey(null);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };
  const [dropTargetKey, setDropTargetKey] = useState<string | null>(null);
  const [quickUrl, setQuickUrl] = useState("");
  const [quickTitle, setQuickTitle] = useState("");
  const [showAddBar, setShowAddBar] = useState(false);

  const subTitle = getSubLabel("youtubeTitle", locale, bilingual);

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const vid = extractYoutubeVideoId(quickUrl);
    if (!vid) return;
    onAdd(vid, quickUrl.trim(), quickTitle.trim());
    setQuickUrl("");
    setQuickTitle("");
    setShowAddBar(false);
  };

  const quickVid = extractYoutubeVideoId(quickUrl);

  const savePlaylists = (next: Playlist[]) => {
    setPlaylists(next);
    localStorage.setItem(PLAYLISTS_KEY, JSON.stringify(next));
  };

  const activePlaylistObj = playlists.find((list) => list.id === activePlaylist) ?? null;

  const visiblePlaylists = useMemo(() => {
    if (activePlaylist) return [];
    if (categoryFilter === "video") return [];
    const copy = [...playlists];
    copy.sort((a, b) => {
      const cmp =
        sortBy === "size"
          ? a.itemIds.length - b.itemIds.length
          : a.name.localeCompare(b.name);
      return sortDir === "asc" ? cmp : -cmp;
    });
    return copy;
  }, [activePlaylist, categoryFilter, playlists, sortBy, sortDir]);

  const visibleItems = useMemo(() => {
    if (!activePlaylist && categoryFilter === "folder") return [];
    const playlistItemIds = new Set(playlists.flatMap((p) => p.itemIds));
    const base = activePlaylist
      ? items.filter((item) => activePlaylistObj?.itemIds.includes(item.id))
      : items.filter((item) => !playlistItemIds.has(item.id));
    const copy = [...base];
    copy.sort((a, b) => {
      const cmp =
        sortBy === "modified"
          ? a.createdAt - b.createdAt
          : a.title.localeCompare(b.title);
      return sortDir === "asc" ? cmp : -cmp;
    });
    return copy;
  }, [activePlaylist, activePlaylistObj, categoryFilter, items, sortBy, sortDir]);

  const createPlaylist = (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    savePlaylists([
      ...playlists,
      { id: `playlist-${Date.now()}`, name: trimmed, itemIds: [] },
    ]);
    setPlaylistName("");
  };

  const assignToPlaylist = async (
    listId: string,
    videoIdOverride?: string,
    copyOverride?: boolean
  ) => {
    const vid = videoIdOverride || draggedVideo;
    if (!vid) return;
    const shouldCopy = copyOverride ?? false;
    if (shouldCopy) {
      const source = items.find((i) => i.id === vid);
      const created = source
        ? await onAdd(source.videoId, source.url, source.title)
        : undefined;
      const targetId = created?.id ?? vid;
      const next = playlists.map((list) =>
        list.id === listId
          ? { ...list, itemIds: [...new Set([...list.itemIds, targetId])] }
          : list
      );
      savePlaylists(next);
    } else {
      const next = playlists.map((list) =>
        list.id === listId
          ? { ...list, itemIds: [...new Set([...list.itemIds, vid])] }
          : { ...list, itemIds: list.itemIds.filter((id) => id !== vid) }
      );
      savePlaylists(next);
    }
    setDraggedVideo(null);
    setDropTargetKey(null);
  };

  const createPlaylistFromPair = (
    targetItem: EmbeddedYoutubeItem,
    draggedId: string
  ) => {
    if (!draggedId || draggedId === targetItem.id) return;
    const baseName = `Playlist ${playlists.length + 1}`;
    const cleaned = playlists.map((list) => ({
      ...list,
      itemIds: list.itemIds.filter(
        (id) => id !== draggedId && id !== targetItem.id
      ),
    }));
    const newList: Playlist = {
      id: `playlist-${Date.now()}`,
      name: baseName,
      itemIds: [targetItem.id, draggedId],
    };
    savePlaylists([...cleaned, newList]);
    setDraggedVideo(null);
    setDropTargetKey(null);
  };

  const removeFromPlaylist = (listId: string, itemId: string) => {
    savePlaylists(
      playlists.map((list) =>
        list.id === listId
          ? { ...list, itemIds: list.itemIds.filter((id) => id !== itemId) }
          : list
      )
    );
  };

  const commitRenamePlaylist = (listId: string) => {
    const trimmed = renameValue.trim();
    if (trimmed) {
      savePlaylists(
        playlists.map((list) =>
          list.id === listId ? { ...list, name: trimmed } : list
        )
      );
    }
    setRenamingPlaylistId(null);
  };

  const totalVisibleCount = visiblePlaylists.length + visibleItems.length;
  const isListOrDetails = viewMode === "list" || viewMode === "details";

  return (
    <main
      className="flex-1 min-w-0 flex flex-col overflow-hidden"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      {/* Top Bar (46px matching ExplorerPane & AshtrayPane) */}
      <div
        className="h-[46px] shrink-0 px-6 border-b flex items-center justify-between gap-4"
        style={{ borderColor: "var(--rule)" }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {activePlaylistObj && (
            <button
              type="button"
              onClick={() => setActivePlaylist("")}
              className="w-7 h-7 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer shrink-0"
              style={{ color: "var(--ink-secondary)" }}
              title="Back to YouTube root"
            >
              <ArrowUp className="w-3.5 h-3.5 stroke-[1.35]" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setActivePlaylist("")}
            className="atelier-title text-[12px] hover:underline cursor-pointer truncate"
            style={{ color: "var(--ink-primary)" }}
          >
            {t.youtubeTitle}
          </button>
          {activePlaylistObj && (
            <>
              <span className="text-[11px]" style={{ color: "var(--ink-faint)" }}>
                /
              </span>
              <span
                className="text-[12px] font-light truncate"
                style={{ color: "var(--ink-secondary)" }}
              >
                {activePlaylistObj.name}
              </span>
            </>
          )}
          {bilingual && <ZineKanjiStamp kanji="映" label={subTitle} />}
          <span
            className="font-mono-tech text-[10px] ml-1"
            style={{ color: "var(--ink-faint)" }}
          >
            {String(totalVisibleCount).padStart(2, "0")}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setShowAddBar((v) => !v)}
          className="atelier-btn atelier-btn-outline h-7 px-2.5 border flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
          style={{
            borderColor: "var(--rule-strong)",
            color: "var(--ink-primary)",
          }}
        >
          <Plus className="w-3 h-3 stroke-[1.4]" />
          <span>{t.youtubeAddUrl}</span>
        </button>
      </div>

      {/* Standard Explorer Command Strip (Filter | Sort | View Modes) */}
      <ExplorerCommandStrip
        filterValue={categoryFilter}
        onFilterChange={setCategoryFilter}
        filterOptions={YOUTUBE_FILTER_OPTIONS}
        sortBy={sortBy}
        onSortByChange={setSortBy}
        sortDir={sortDir}
        onToggleSortDir={toggleSortDir}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        filteredCount={totalVisibleCount}
        totalCount={playlists.length + items.length}
        isFiltered={categoryFilter !== "all" || Boolean(activePlaylist)}
      />

      {/* Inline Quick-Add Bar */}
      {showAddBar && (
        <form
          onSubmit={handleQuickAdd}
          className="px-6 py-3 border-b flex flex-wrap items-center gap-2"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--rule)",
          }}
        >
          <input
            type="text"
            value={quickUrl}
            onChange={(e) => setQuickUrl(e.target.value)}
            placeholder="https://www.youtube.com/watch?v=..."
            className="flex-1 min-w-[220px] h-8 px-3 rounded-[2px] border bg-transparent text-[12px] font-light outline-none"
            style={{
              borderColor: "var(--rule-strong)",
              backgroundColor: "var(--bg-elevated)",
              color: "var(--ink-primary)",
            }}
            autoFocus
          />
          <input
            type="text"
            value={quickTitle}
            onChange={(e) => setQuickTitle(e.target.value)}
            placeholder={t.youtubeTitlePlaceholder}
            className="w-[200px] h-8 px-3 rounded-[2px] border bg-transparent text-[12px] font-light outline-none"
            style={{
              borderColor: "var(--rule-strong)",
              backgroundColor: "var(--bg-elevated)",
              color: "var(--ink-primary)",
            }}
          />
          <button
            type="submit"
            disabled={!quickVid}
            className="atelier-btn atelier-btn-primary h-8 px-3.5 text-[11.5px] font-normal cursor-pointer disabled:opacity-35 disabled:cursor-default"
            style={{
              backgroundColor: "var(--ink-primary)",
              color: "var(--bg-canvas)",
            }}
          >
            {t.youtubeEmbedAction}
          </button>
        </form>
      )}

      {/* Playlist Creation & Drag Hint Bar */}
      <div
        className="px-6 py-2 border-b flex flex-wrap items-center gap-2"
        style={{ borderColor: "var(--rule)" }}
      >
        <input
          className="h-7 px-2 border rounded-[2px] bg-[var(--bg-elevated)] text-xs outline-none"
          style={{ borderColor: "var(--rule-strong)", color: "var(--ink-primary)" }}
          placeholder="New playlist folder..."
          value={playlistName}
          onChange={(e) => setPlaylistName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && playlistName.trim()) {
              createPlaylist(playlistName);
            }
          }}
        />
        <button
          type="button"
          className="h-7 px-2.5 border rounded-[2px] text-xs flex items-center gap-1.5 hover:bg-[var(--bg-hover)] cursor-pointer"
          style={{ borderColor: "var(--rule-strong)", color: "var(--ink-primary)" }}
          onClick={() => createPlaylist(playlistName)}
        >
          <FolderPlus className="w-3.5 h-3.5 stroke-[1.3]" />
          <span>New Playlist</span>
        </button>
        <span className="text-[10.5px] opacity-60 ml-auto">
          Drag a video onto a playlist folder or another video to group into a playlist (hold Ctrl/Alt to copy).
        </span>
      </div>

      {/* Body: Playlist Folders + YouTube Embeds */}
      {items.length === 0 && playlists.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center px-8 text-center">
          <ZineEmptyArt
            variant="youtube"
            title={t.youtubeEmpty}
            hint={t.youtubePasteHint}
            bilingual={bilingual}
          />
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto px-6 py-5">
          {isListOrDetails ? (
            <div
              className="border rounded-[2px] divide-y"
              style={{ borderColor: "var(--rule)" }}
            >
              {viewMode === "details" && (
                <div
                  className="px-3 py-1.5 grid grid-cols-[1fr_140px_140px_120px] gap-3 text-[10px] font-mono-tech uppercase tracking-[0.08em]"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    color: "var(--ink-faint)",
                  }}
                >
                  <span>Name</span>
                  <span>Type</span>
                  <span>ID / Items</span>
                  <span className="text-right">Actions</span>
                </div>
              )}

              {visiblePlaylists.map((list) => {
                const isDrop = dropTargetKey === `playlist:${list.id}`;
                return (
                  <div
                    key={list.id}
                    onDoubleClick={() => setActivePlaylist(list.id)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDropTargetKey(`playlist:${list.id}`);
                    }}
                    onDragLeave={() => setDropTargetKey(null)}
                    onDrop={(e) => {
                      e.preventDefault();
                      const droppedId =
                        e.dataTransfer.getData("text/plain") || draggedVideo || "";
                      assignToPlaylist(list.id, droppedId);
                    }}
                    className={`px-3 py-2 flex items-center justify-between gap-3 hover:bg-[var(--bg-hover)] cursor-pointer ${
                      viewMode === "details"
                        ? "grid grid-cols-[1fr_140px_140px_120px]"
                        : ""
                    }`}
                    style={{
                      backgroundColor: isDrop ? "var(--accent-soft)" : undefined,
                    }}
                  >
                    <div
                      className="flex items-center gap-2 min-w-0"
                      onClick={() => setActivePlaylist(list.id)}
                    >
                      <Folder
                        className="w-4 h-4 stroke-[1.4] shrink-0"
                        style={{ color: "var(--accent)" }}
                      />
                      {renamingPlaylistId === list.id ? (
                        <input
                          type="text"
                          autoFocus
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          onBlur={() => commitRenamePlaylist(list.id)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") commitRenamePlaylist(list.id);
                            if (e.key === "Escape") setRenamingPlaylistId(null);
                          }}
                          onClick={(e) => e.stopPropagation()}
                          className="h-6 px-1.5 border rounded-[2px] text-[12px] bg-[var(--bg-canvas)] outline-none"
                          style={{ borderColor: "var(--accent)" }}
                        />
                      ) : (
                        <span
                          className="text-[12.5px] font-normal truncate"
                          style={{ color: "var(--ink-primary)" }}
                        >
                          {list.name}
                        </span>
                      )}
                    </div>
                    {viewMode === "details" && (
                      <>
                        <span
                          className="text-[11px] font-mono-tech"
                          style={{ color: "var(--ink-muted)" }}
                        >
                          Playlist Folder
                        </span>
                        <span
                          className="text-[11px] font-mono-tech"
                          style={{ color: "var(--ink-faint)" }}
                        >
                          {list.itemIds.length} items
                        </span>
                      </>
                    )}
                    <div className="flex items-center justify-end gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setRenamingPlaylistId(list.id);
                          setRenameValue(list.name);
                        }}
                        className="w-6 h-6 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                        style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
                        title="Rename playlist"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          savePlaylists(playlists.filter((p) => p.id !== list.id));
                          if (activePlaylist === list.id) setActivePlaylist("");
                        }}
                        className="w-6 h-6 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                        style={{ borderColor: "var(--rule)", color: "var(--accent)" }}
                        title="Delete playlist"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}

              {visibleItems.map((item) => {
                const isDrop = dropTargetKey === `video:${item.id}`;
                return (
                  <div
                    key={item.id}
                    data-yt-drop={`video:${item.id}`}
                    onPointerDown={(e) => startPointerDrag(item.id, e)}
                    className={`px-3 py-2 flex items-center justify-between gap-3 hover:bg-[var(--bg-hover)] ${
                      viewMode === "details"
                        ? "grid grid-cols-[1fr_140px_140px_120px]"
                        : ""
                    }`}
                    style={{
                      backgroundColor: isDrop ? "var(--accent-soft)" : undefined,
                    }}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Film
                        className="w-4 h-4 stroke-[1.35] shrink-0"
                        style={{ color: "var(--ink-secondary)" }}
                      />
                      <span
                        className="text-[12.5px] font-light truncate"
                        style={{ color: "var(--ink-primary)" }}
                      >
                        {item.title}
                      </span>
                    </div>
                    {viewMode === "details" && (
                      <>
                        <span
                          className="text-[11px] font-mono-tech"
                          style={{ color: "var(--ink-muted)" }}
                        >
                          YouTube Video
                        </span>
                        <span
                          className="text-[11px] font-mono-tech truncate"
                          style={{ color: "var(--ink-faint)" }}
                        >
                          {item.videoId}
                        </span>
                      </>
                    )}
                    <div className="flex items-center justify-end gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onOpenExternal(item.url)}
                        className="w-6 h-6 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                        style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
                        title={t.ctxOpenInBrowser}
                      >
                        <ExternalLink className="w-3 h-3" />
                      </button>
                      {activePlaylistObj && (
                        <button
                          type="button"
                          onClick={() =>
                            removeFromPlaylist(activePlaylistObj.id, item.id)
                          }
                          className="w-6 h-6 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                          style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
                          title="Remove from playlist"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onRemove(item.id)}
                        className="w-6 h-6 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                        style={{ borderColor: "var(--rule)", color: "var(--accent)" }}
                        title={t.youtubeRemove}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className={`grid gap-4 ${getGridClass(viewMode)}`}>
              {visiblePlaylists.map((list) => {
                const isDrop = dropTargetKey === `playlist:${list.id}`;
                return (
                  <div
                    key={list.id}
                    data-yt-drop={`playlist:${list.id}`}
                    onClick={() => setActivePlaylist(list.id)}
                    onDragEnter={(e) => e.preventDefault()}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDropTargetKey(`playlist:${list.id}`);
                    }}
                    onDragLeave={() => setDropTargetKey(null)}
                    onDrop={(e) => {
                      e.preventDefault();
                      const droppedId =
                        e.dataTransfer.getData("text/plain") || draggedVideo || "";
                      assignToPlaylist(list.id, droppedId);
                    }}
                    className="border rounded-[2px] p-4 flex flex-col justify-between gap-3 cursor-pointer hover:bg-[var(--bg-hover)] transition-colors"
                    style={{
                      backgroundColor: isDrop
                        ? "var(--accent-soft)"
                        : "var(--bg-surface)",
                      borderColor: isDrop ? "var(--accent)" : "var(--rule)",
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Folder
                          className="w-5 h-5 stroke-[1.4] shrink-0"
                          style={{ color: "var(--accent)" }}
                        />
                        {renamingPlaylistId === list.id ? (
                          <input
                            type="text"
                            autoFocus
                            value={renameValue}
                            onChange={(e) => setRenameValue(e.target.value)}
                            onBlur={() => commitRenamePlaylist(list.id)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") commitRenamePlaylist(list.id);
                              if (e.key === "Escape") setRenamingPlaylistId(null);
                            }}
                            onClick={(e) => e.stopPropagation()}
                            className="h-6 px-1.5 border rounded-[2px] text-[13px] bg-[var(--bg-canvas)] outline-none w-full"
                            style={{ borderColor: "var(--accent)" }}
                          />
                        ) : (
                          <span
                            className="text-[13.5px] font-normal truncate"
                            style={{ color: "var(--ink-primary)" }}
                          >
                            {list.name}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setRenamingPlaylistId(list.id);
                            setRenameValue(list.name);
                          }}
                          className="w-6 h-6 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                          style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
                          title="Rename playlist"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            savePlaylists(playlists.filter((p) => p.id !== list.id));
                          }}
                          className="w-6 h-6 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                          style={{ borderColor: "var(--rule)", color: "var(--accent)" }}
                          title="Delete playlist"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    <div
                      className="pt-2 border-t flex items-center justify-between font-mono-tech text-[10px]"
                      style={{
                        borderColor: "var(--rule)",
                        color: "var(--ink-faint)",
                      }}
                    >
                      <span>PLAYLIST FOLDER</span>
                      <span>{list.itemIds.length} videos</span>
                    </div>
                  </div>
                );
              })}

              {visibleItems.map((item) => (
                <YoutubeEmbedRow
                  key={item.id}
                  item={item}
                  t={t}
                  onUpdate={onUpdate}
                  onRemove={onRemove}
                  onDownload={onDownload}
                  onOpenExternal={onOpenExternal}
                  onRemoveFromPlaylist={
                    activePlaylistObj
                      ? () => removeFromPlaylist(activePlaylistObj.id, item.id)
                      : undefined
                  }
                  dataYtDrop={`video:${item.id}`}
                  onPointerDown={(e) => startPointerDrag(item.id, e)}
                  isDragging={draggedVideo === item.id}
                  isDropTarget={dropTargetKey === `video:${item.id}`}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </main>
  );
}
