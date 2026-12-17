import { useState } from "react";
import {
  ExternalLink,
  Film,
  Music,
  Plus,
  Trash2,
} from "lucide-react";
import type { Dictionary, Locale } from "../../core/i18n";
import { getSubLabel } from "../../core/i18n";
import type { EmbeddedYoutubeItem } from "../../core/types";
import { ZineEmptyArt, ZineKanjiStamp } from "../../core/components/ZineArt";
import { extractYoutubeVideoId, getYoutubeEmbedUrl } from "./api";

interface EmbeddedYoutubePaneProps {
  t: Dictionary;
  locale: Locale;
  bilingual: boolean;
  items: EmbeddedYoutubeItem[];
  onAdd: (videoId: string, url: string, title: string) => void;
  onUpdate: (id: string, title: string, note: string) => void;
  onRemove: (id: string) => void;
  onDownload: (url: string, format: "mp4" | "mp3") => void;
  onOpenExternal: (url: string) => void;
}

interface Playlist { id: string; name: string; itemIds: string[] }
const PLAYLISTS_KEY = "atelier:youtube:playlists:v1";
const GRID_KEY = "atelier:youtube:grid:v1";
function readPlaylists(): Playlist[] { try { const value = JSON.parse(localStorage.getItem(PLAYLISTS_KEY) || "[]"); return Array.isArray(value) ? value : []; } catch { return []; } }
function pauseOtherEmbeds(active: HTMLIFrameElement) { document.querySelectorAll<HTMLIFrameElement>('iframe[src*="youtube-nocookie.com/embed/"]').forEach((frame) => { if (frame !== active) frame.contentWindow?.postMessage(JSON.stringify({ event: "command", func: "pauseVideo", args: [] }), "*"); }); }

function YoutubeEmbedRow({
  item,
  t,
  onUpdate,
  onRemove,
  onDownload,
  onOpenExternal,
  draggable = false,
  onDragStart,
}: {
  item: EmbeddedYoutubeItem;
  t: Dictionary;
  onUpdate: (id: string, title: string, note: string) => void;
  onRemove: (id: string) => void;
  onDownload: (url: string, format: "mp4" | "mp3") => void;
  onOpenExternal: (url: string) => void;
  draggable?: boolean;
  onDragStart?: () => void;
}) {
  const [title, setTitle] = useState(item.title);
  const [note, setNote] = useState(item.note);

  return (
    <article
      draggable={draggable}
      onDragStart={onDragStart}
      className="border rounded-[2px] overflow-hidden flex flex-col"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--rule)",
      }}
    >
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
            <button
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
  const [gridMode, setGridMode] = useState<"many" | "few" | "big">(() => (localStorage.getItem(GRID_KEY) as "many" | "few" | "big") || "few");
  const [playlists, setPlaylists] = useState<Playlist[]>(readPlaylists);
  const [playlistName, setPlaylistName] = useState("");
  const [activePlaylist, setActivePlaylist] = useState("");
  const [playlistCopy, setPlaylistCopy] = useState(false);
  const [draggedVideo, setDraggedVideo] = useState<string | null>(null);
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
  const savePlaylists = (next: Playlist[]) => { setPlaylists(next); localStorage.setItem(PLAYLISTS_KEY, JSON.stringify(next)); };
  const visibleItems = activePlaylist ? items.filter((item) => playlists.find((list) => list.id === activePlaylist)?.itemIds.includes(item.id)) : items;
  const assignToPlaylist = (listId: string) => {
    if (!draggedVideo) return;
    const next = playlists.map((list) => list.id === listId
      ? { ...list, itemIds: [...new Set([...list.itemIds, draggedVideo])] }
      : playlistCopy ? list : { ...list, itemIds: list.itemIds.filter((id) => id !== draggedVideo) });
    savePlaylists(next); setDraggedVideo(null);
  };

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
          <span
            className="atelier-title text-[12px]"
            style={{ color: "var(--ink-primary)" }}
          >
            {t.youtubeTitle}
          </span>
          {bilingual && <ZineKanjiStamp kanji="映" label={subTitle} />}
          <span
            className="font-mono-tech text-[10px] ml-1"
            style={{ color: "var(--ink-faint)" }}
          >
            {String(items.length).padStart(2, "0")}
          </span>
        </div>

        <button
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

      <div className="px-6 py-2 border-b flex flex-wrap items-center gap-2" style={{ borderColor: "var(--rule)" }}>
        <select className="h-7 px-2 border bg-[var(--bg-elevated)] text-xs" value={activePlaylist} onChange={(e) => setActivePlaylist(e.target.value)}>
          <option value="">All videos</option>{playlists.map((list) => <option key={list.id} value={list.id}>{list.name}</option>)}
        </select>
        <input className="h-7 px-2 border bg-[var(--bg-elevated)] text-xs" placeholder="New playlist" value={playlistName} onChange={(e) => setPlaylistName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && playlistName.trim()) { savePlaylists([...playlists, { id: `playlist-${Date.now()}`, name: playlistName.trim(), itemIds: [] }]); setPlaylistName(""); } }} />
        <button className="h-7 px-2 border text-xs" onClick={() => { if (!playlistName.trim()) return; savePlaylists([...playlists, { id: `playlist-${Date.now()}`, name: playlistName.trim(), itemIds: [] }]); setPlaylistName(""); }}>Create playlist</button>
        <label className="text-[10px] flex items-center gap-1"><input type="checkbox" checked={playlistCopy} onChange={(e) => setPlaylistCopy(e.target.checked)} />Copy membership when dragging</label>
        {activePlaylist && <button className="h-7 px-2 border text-xs" onClick={() => { savePlaylists(playlists.filter((list) => list.id !== activePlaylist)); setActivePlaylist(""); }}>Delete playlist</button>}
        <span className="text-[10px] opacity-60">Drag a video card onto the playlist selector to group it.</span>
        {playlists.map((list) => <button key={list.id} className="h-7 px-2 border text-xs" onClick={() => setActivePlaylist(list.id)} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); assignToPlaylist(list.id); }}>{list.name} · {list.itemIds.length}</button>)}
      </div>

      {/* Body: Straight YouTube Embeds List */}
      {items.length === 0 ? (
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
          <div className="flex justify-end gap-1 mb-3">{(["many", "few", "big"] as const).map((mode) => <button key={mode} onClick={() => { setGridMode(mode); localStorage.setItem(GRID_KEY, mode); }} className={`h-6 px-2 border text-[10px] ${gridMode === mode ? "bg-[var(--bg-active)]" : ""}`}>{mode}</button>)}</div>
          <div className={`grid gap-4 ${gridMode === "many" ? "grid-cols-1 md:grid-cols-3 xl:grid-cols-4" : gridMode === "big" ? "grid-cols-1 lg:grid-cols-2" : "grid-cols-1 md:grid-cols-2 xl:grid-cols-3"}`}>
            {visibleItems.map((item) => (
              <YoutubeEmbedRow
                key={item.id}
                item={item}
                t={t}
                onUpdate={onUpdate}
                onRemove={onRemove}
                onDownload={onDownload}
                onOpenExternal={onOpenExternal}
                draggable
                onDragStart={() => setDraggedVideo(item.id)}
              />
            ))}
          </div>
        </div>
      )}
    </main>
  );
}
