import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  Clipboard,
  Download,
  Film,
  Image as ImageIcon,
  Link2,
  Music,
  PlaySquare,
  StickyNote,
} from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import { Button, Input, Modal, SegmentedButton, cn } from "../../core/ui";
import { getYoutubeThumbnail } from "../youtube/api";
import type { SmartClipboardPayload } from "./classifier";

const FORMAT_OPTIONS = [
  { ext: ".txt", label: "Text" },
  { ext: ".md", label: "Markdown" },
  { ext: ".py", label: "Python" },
  { ext: ".html", label: "HTML" },
  { ext: ".css", label: "CSS" },
  { ext: ".ts", label: "TypeScript" },
  { ext: ".js", label: "JavaScript" },
  { ext: ".json", label: "JSON" },
  { ext: ".yaml", label: "YAML" },
  { ext: ".rs", label: "Rust" },
  { ext: ".sh", label: "Shell" },
] as const;

interface SmartClipboardModalProps {
  t: Dictionary;
  payload: SmartClipboardPayload;
  onClose: () => void;
  onSaveTextFile: (filename: string, content: string) => Promise<void>;
  onSaveQuickNote: (title: string, content: string) => Promise<void>;
  onSaveClipboardImage: (filename: string, base64Data: string) => Promise<void>;
  onDownloadUrl: (url: string, filename: string) => Promise<void>;
  onDownloadYoutube: (url: string, format: "mp4" | "mp3") => Promise<void>;
  onEmbedYoutube: (videoId: string, url: string, title: string) => Promise<void>;
}

function resolveFilename(rawInput: string, selectedFormat: string): {
  filename: string;
  hasManualExt: boolean;
} {
  const trimmed = rawInput.trim();
  if (!trimmed) return { filename: "", hasManualExt: false };
  const lastDot = trimmed.lastIndexOf(".");
  const hasManualExt =
    (lastDot > 0 && lastDot < trimmed.length - 1) ||
    (trimmed.startsWith(".") && trimmed.length > 1);
  if (hasManualExt) {
    return { filename: trimmed, hasManualExt: true };
  }
  const base = trimmed.endsWith(".") ? trimmed.slice(0, -1) : trimmed;
  if (!base) return { filename: "", hasManualExt: false };
  return { filename: `${base}${selectedFormat}`, hasManualExt: false };
}

export function SmartClipboardModal({
  t,
  payload,
  onClose,
  onSaveTextFile,
  onSaveQuickNote,
  onSaveClipboardImage,
  onDownloadUrl,
  onDownloadYoutube,
  onEmbedYoutube,
}: SmartClipboardModalProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Text / URL state
  const [name, setName] = useState(
    payload.kind === "text" || payload.kind === "url"
      ? payload.suggestedName
      : payload.kind === "image"
      ? payload.suggestedName
      : ""
  );
  const [format, setFormat] = useState<string>(
    payload.kind === "text" || payload.kind === "url"
      ? payload.suggestedExt
      : ".txt"
  );
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [urlSaveMode, setUrlSaveMode] = useState<"download" | "link">(
    payload.kind === "url" && payload.isRawLink ? "download" : "link"
  );

  // YouTube state
  const [ytTitle, setYtTitle] = useState("");
  const [ytFormat, setYtFormat] = useState<"mp4" | "mp3">("mp4");

  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const runAction = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      onClose();
    } catch (err) {
      setError(typeof err === "string" ? err : String(err));
      setBusy(false);
    }
  };

  const headerIcon =
    payload.kind === "youtube" ? (
      <PlaySquare className="w-3.5 h-3.5 stroke-[1.3] text-accent" />
    ) : payload.kind === "image" ? (
      <ImageIcon className="w-3.5 h-3.5 stroke-[1.3] text-accent" />
    ) : payload.kind === "url" ? (
      <Link2 className="w-3.5 h-3.5 stroke-[1.3] text-accent" />
    ) : (
      <Clipboard className="w-3.5 h-3.5 stroke-[1.3] text-accent" />
    );

  const headerTitle =
    payload.kind === "youtube"
      ? t.clipYoutubeTitle
      : payload.kind === "image"
      ? t.clipImageTitle
      : payload.kind === "url"
      ? t.clipUrlTitle
      : `${t.clipTextTitle} · ${payload.detectedLabel}`;

  const resolved =
    payload.kind === "text" || payload.kind === "url"
      ? resolveFilename(name, format)
      : { filename: name.trim(), hasManualExt: true };

  return (
    <Modal title={headerTitle} icon={headerIcon} size="md" onClose={onClose}>
      {/* Body by payload kind */}
      {payload.kind === "youtube" ? (
        <div className="p-5 space-y-4">
          <div className="relative aspect-video rounded-[2px] overflow-hidden border border-rule bg-black">
            <img
              src={getYoutubeThumbnail(payload.videoId)}
              alt={payload.videoId}
              className="w-full h-full object-cover"
            />
            <span className="absolute bottom-2 right-2 font-mono-tech text-[10px] px-1.5 py-0.5 rounded-[2px] bg-black/75 text-white">
              {payload.videoId}
            </span>
          </div>

          <div className="font-mono-tech text-[10.5px] truncate px-2.5 py-1.5 rounded-[2px] border border-rule bg-elevated text-ink-muted">
            {payload.url}
          </div>

          <Input
            ref={inputRef}
            type="text"
            value={ytTitle}
            onChange={(e) => setYtTitle(e.target.value)}
            placeholder={t.youtubeTitlePlaceholder}
            className="w-full text-[12.5px]"
          />

          {/* yt-dlp format toggle */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-light text-ink-muted">
              {t.clipYoutubeFormat}
            </span>
            <div className="flex items-center gap-1">
              {(["mp4", "mp3"] as const).map((fmt) => (
                <SegmentedButton
                  key={fmt}
                  active={ytFormat === fmt}
                  tone="accent-outline"
                  size="sm"
                  mono
                  className="text-[10.5px]"
                  onClick={() => setYtFormat(fmt)}
                >
                  {fmt === "mp4" ? (
                    <Film className="w-3 h-3 stroke-[1.3]" />
                  ) : (
                    <Music className="w-3 h-3 stroke-[1.3]" />
                  )}
                  <span>{fmt.toUpperCase()}</span>
                </SegmentedButton>
              ))}
            </div>
          </div>

          {error && <p className="text-[11px] text-accent">{error}</p>}

          <div className="flex items-center justify-end gap-2 pt-1">
            <Button
              variant="outline"
              disabled={busy}
              onClick={() =>
                void runAction(() =>
                  onEmbedYoutube(
                    payload.videoId,
                    payload.url,
                    ytTitle.trim()
                  )
                )
              }
            >
              <PlaySquare className="w-3.5 h-3.5 stroke-[1.3]" />
              <span>{t.youtubeEmbedAction}</span>
            </Button>

            <Button
              variant="primary"
              disabled={busy}
              className="px-4"
              onClick={() =>
                void runAction(() => onDownloadYoutube(payload.url, ytFormat))
              }
            >
              <Download className="w-3.5 h-3.5 stroke-[1.3]" />
              <span>{t.clipDownloadYtdlp}</span>
            </Button>
          </div>
        </div>
      ) : payload.kind === "image" ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!resolved.filename || busy) return;
            if (payload.source === "clipboard" && payload.base64Data) {
              void runAction(() =>
                onSaveClipboardImage(resolved.filename, payload.base64Data!)
              );
            } else if (payload.sourceUrl) {
              void runAction(() =>
                onDownloadUrl(payload.sourceUrl!, resolved.filename)
              );
            }
          }}
          className="p-5 space-y-4"
        >
          <div className="max-h-[210px] rounded-[2px] overflow-hidden border border-rule bg-elevated flex items-center justify-center p-2">
            <img
              src={payload.previewUrl}
              alt="Clipboard preview"
              className="max-h-[190px] max-w-full object-contain"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[10.5px]">
              <span className="text-ink-muted">
                {payload.source === "url"
                  ? t.clipImageFromUrl
                  : t.clipImageFromClipboard}
              </span>
              {payload.sizeLabel && (
                <span className="font-mono-tech text-ink-faint">
                  {payload.sizeLabel}
                </span>
              )}
            </div>

            <Input
              ref={inputRef}
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full"
            />
          </div>

          {error && <p className="text-[11px] text-accent">{error}</p>}

          <div className="flex items-center justify-end gap-2 pt-1">
            <Button variant="ghost" onClick={onClose}>
              {t.newFileCancel}
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={!resolved.filename || busy}
              className="px-4"
            >
              <Download className="w-3.5 h-3.5 stroke-[1.3]" />
              <span>
                {payload.source === "url" ? t.clipDownloadImage : t.clipAddImage}
              </span>
            </Button>
          </div>
        </form>
      ) : (
        /* Text / Code / Raw URL -> Add New File Modal */
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!resolved.filename || busy) return;
            if (payload.kind === "url" && urlSaveMode === "download") {
              void runAction(() => onDownloadUrl(payload.url, resolved.filename));
            } else {
              const body = payload.kind === "url" ? payload.url : payload.content;
              void runAction(() => onSaveTextFile(resolved.filename, body));
            }
          }}
          className="p-5 space-y-4"
        >
          {/* Preview Box */}
          <pre className="max-h-[110px] overflow-hidden p-2.5 rounded-[2px] border border-rule bg-elevated text-ink-secondary font-mono-tech text-[10.5px] leading-relaxed whitespace-pre-wrap break-all">
            {(payload.kind === "url" ? payload.url : payload.content).slice(0, 320)}
          </pre>

          {/* URL Save Mode Toggle */}
          {payload.kind === "url" && (
            <div className="flex items-center gap-1.5">
              <SegmentedButton
                active={urlSaveMode === "download"}
                tone="accent-outline"
                size="sm"
                className="flex-1 font-light"
                onClick={() => setUrlSaveMode("download")}
              >
                {t.clipUrlFetchRaw}
              </SegmentedButton>
              <SegmentedButton
                active={urlSaveMode === "link"}
                tone="accent-outline"
                size="sm"
                className="flex-1 font-light"
                onClick={() => setUrlSaveMode("link")}
              >
                {t.clipUrlSaveText}
              </SegmentedButton>
            </div>
          )}

          {/* Name + Format Dropdown Row */}
          <div className="flex items-stretch gap-2">
            <Input
              ref={inputRef}
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t.newFileNamePlaceholder}
              className="flex-1"
            />

            <div className="relative">
              <button
                type="button"
                onClick={() => setDropdownOpen((v) => !v)}
                className={cn(
                  "h-9 px-3 rounded-[2px] border border-rule-strong bg-elevated flex items-center gap-2 font-mono-tech text-[11.5px] font-light hover:bg-hover transition-colors cursor-pointer",
                  resolved.hasManualExt
                    ? "text-ink-faint opacity-55"
                    : "text-ink-primary"
                )}
                title={t.newFileFormat}
              >
                <span>{format}</span>
                <ChevronDown className="w-3 h-3 stroke-[1.3]" />
              </button>

              {dropdownOpen && (
                <div className="absolute right-0 top-[calc(100%+4px)] w-[148px] max-h-[210px] overflow-y-auto border border-rule-strong bg-elevated rounded-[3px] py-1 z-50 backdrop-blur-xl">
                  {FORMAT_OPTIONS.map((opt) => {
                    const active = opt.ext === format;
                    return (
                      <button
                        key={opt.ext}
                        type="button"
                        onClick={() => {
                          setFormat(opt.ext);
                          setDropdownOpen(false);
                          inputRef.current?.focus();
                        }}
                        className="w-full px-3 py-1.5 flex items-center justify-between text-left hover:bg-hover transition-colors cursor-pointer"
                      >
                        <span
                          className={cn(
                            "font-mono-tech text-[11px]",
                            active ? "text-accent" : "text-ink-primary"
                          )}
                        >
                          {opt.ext}
                        </span>
                        <span className="text-[10.5px] font-light text-ink-muted">
                          {opt.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="min-h-[18px] flex items-center justify-between text-[11px]">
            {resolved.filename ? (
              <span className="font-mono-tech text-[11px] text-ink-secondary">
                → {resolved.filename}
              </span>
            ) : (
              <span className="font-light text-ink-muted">
                {t.newFileManualHint}
              </span>
            )}
          </div>

          {error && <p className="text-[11px] text-accent">{error}</p>}

          <div className="flex items-center justify-between gap-2 pt-1">
            <Button variant="ghost" onClick={onClose}>
              {t.newFileCancel}
            </Button>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => {
                  const body =
                    payload.kind === "url" ? payload.url : payload.content;
                  const noteTitle =
                    name.trim() && !name.trim().startsWith("clip_")
                      ? name.trim()
                      : payload.kind === "url"
                      ? payload.host
                      : "";
                  void runAction(() => onSaveQuickNote(noteTitle, body));
                }}
              >
                <StickyNote className="w-3.5 h-3.5 stroke-[1.35] text-accent" />
                <span>{t.clipSaveQuickNote}</span>
              </Button>
              <Button
                type="submit"
                variant="primary"
                disabled={!resolved.filename || busy}
                className="px-4"
              >
                {t.newFileCreate}
              </Button>
            </div>
          </div>
        </form>
      )}
    </Modal>
  );
}
