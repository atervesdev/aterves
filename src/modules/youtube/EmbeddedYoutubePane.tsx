import { useState } from "react";
import {
  ExternalLink,
  Film,
  Music,
  Play,
  Plus,
  Trash2,
} from "lucide-react";
import type { Dictionary, Locale } from "../../core/i18n";
import { getSubLabel } from "../../core/i18n";
import type { EmbeddedYoutubeItem } from "../../core/types";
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

function YoutubeEmbedRow({
  item,
  t,
  onUpdate,
  onRemove,
  onDownload,
  onOpenExternal,
}: {
  item: EmbeddedYoutubeItem;
  t: Dictionary;
  onUpdate: (id: string, title: string, note: string) => void;
  onRemove: (id: string) => void;
  onDownload: (url: string, format: "mp4" | "mp3") => void;
  onOpenExternal: (url: string) => void;
}) {
  const [title, setTitle] = useState(item.title);
  const [note, setNote] = useState(item.note);

  return (
    <article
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
        <div className="flex items-baseline gap-2.5 min-w-0">
          <span
            className="text-[11px] tracking-[0.18em] font-normal uppercase"
            style={{ color: "var(--ink-primary)" }}
          >
            {t.youtubeTitle}
          </span>
          {subTitle && (
            <span
              className="text-[10.5px] font-extralight"
              style={{ color: "var(--ink-faint)" }}
            >
              {subTitle}
            </span>
          )}
          <span
            className="font-mono-tech text-[10px] ml-1"
            style={{ color: "var(--ink-faint)" }}
          >
            {String(items.length).padStart(2, "0")}
          </span>
        </div>

        <button
          onClick={() => setShowAddBar((v) => !v)}
          className="h-7 px-2.5 rounded-[2px] border flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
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
            className="h-8 px-3.5 rounded-[2px] text-[11.5px] font-normal cursor-pointer disabled:opacity-35 disabled:cursor-default"
            style={{
              backgroundColor: "var(--ink-primary)",
              color: "var(--bg-canvas)",
            }}
          >
            {t.youtubeEmbedAction}
          </button>
        </form>
      )}

      {/* Body: Straight YouTube Embeds List */}
      {items.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center px-8 text-center">
          <div
            className="w-11 h-11 rounded-[2px] border flex items-center justify-center mb-4"
            style={{
              borderColor: "var(--rule-strong)",
              color: "var(--ink-faint)",
            }}
          >
            <Play className="w-4 h-4 stroke-[1.3]" />
          </div>
          <p
            className="text-[13px] font-light mb-1.5"
            style={{ color: "var(--ink-secondary)" }}
          >
            {t.youtubeEmpty}
          </p>
          <p
            className="font-mono-tech text-[10.5px] tracking-[0.06em]"
            style={{ color: "var(--ink-faint)" }}
          >
            {t.youtubePasteHint}
          </p>
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto px-6 py-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {items.map((item) => (
              <YoutubeEmbedRow
                key={item.id}
                item={item}
                t={t}
                onUpdate={onUpdate}
                onRemove={onRemove}
                onDownload={onDownload}
                onOpenExternal={onOpenExternal}
              />
            ))}
          </div>
        </div>
      )}
    </main>
  );
}
