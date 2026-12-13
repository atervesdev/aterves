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
  X,
} from "lucide-react";
import type { Dictionary } from "../../core/i18n";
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
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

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
      <PlaySquare className="w-3.5 h-3.5 stroke-[1.3]" style={{ color: "var(--accent)" }} />
    ) : payload.kind === "image" ? (
      <ImageIcon className="w-3.5 h-3.5 stroke-[1.3]" style={{ color: "var(--accent)" }} />
    ) : payload.kind === "url" ? (
      <Link2 className="w-3.5 h-3.5 stroke-[1.3]" style={{ color: "var(--accent)" }} />
    ) : (
      <Clipboard className="w-3.5 h-3.5 stroke-[1.3]" style={{ color: "var(--accent)" }} />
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
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: "rgba(0, 0, 0, 0.28)" }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[440px] border rounded-[3px] backdrop-blur-xl"
        style={{
          backgroundColor: "var(--bg-glass)",
          borderColor: "var(--rule-strong)",
        }}
      >
        {/* Header */}
        <div
          className="px-5 py-3.5 border-b flex items-center justify-between"
          style={{ borderColor: "var(--rule)" }}
        >
          <div className="flex items-center gap-2 min-w-0">
            {headerIcon}
            <span
              className="text-[10.5px] tracking-[0.18em] font-normal uppercase truncate"
              style={{ color: "var(--ink-muted)" }}
            >
              {headerTitle}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-6 h-6 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
            style={{ color: "var(--ink-muted)" }}
            aria-label="Close"
          >
            <X className="w-3.5 h-3.5 stroke-[1.3]" />
          </button>
        </div>

        {/* Body by payload kind */}
        {payload.kind === "youtube" ? (
          <div className="p-5 space-y-4">
            <div
              className="relative aspect-video rounded-[2px] overflow-hidden border bg-black"
              style={{ borderColor: "var(--rule)" }}
            >
              <img
                src={getYoutubeThumbnail(payload.videoId)}
                alt={payload.videoId}
                className="w-full h-full object-cover"
              />
              <span
                className="absolute bottom-2 right-2 font-mono-tech text-[10px] px-1.5 py-0.5 rounded-[2px]"
                style={{ backgroundColor: "rgba(0,0,0,0.75)", color: "#fff" }}
              >
                {payload.videoId}
              </span>
            </div>

            <div
              className="font-mono-tech text-[10.5px] truncate px-2.5 py-1.5 rounded-[2px] border"
              style={{
                borderColor: "var(--rule)",
                backgroundColor: "var(--bg-elevated)",
                color: "var(--ink-muted)",
              }}
            >
              {payload.url}
            </div>

            <input
              ref={inputRef}
              type="text"
              value={ytTitle}
              onChange={(e) => setYtTitle(e.target.value)}
              placeholder={t.youtubeTitlePlaceholder}
              className="w-full h-9 px-3 rounded-[2px] border bg-transparent text-[12.5px] font-light outline-none placeholder:text-[var(--ink-faint)]"
              style={{
                borderColor: "var(--rule-strong)",
                backgroundColor: "var(--bg-elevated)",
                color: "var(--ink-primary)",
              }}
            />

            {/* yt-dlp format toggle */}
            <div className="flex items-center justify-between gap-2">
              <span
                className="text-[11px] font-light"
                style={{ color: "var(--ink-muted)" }}
              >
                {t.clipYoutubeFormat}
              </span>
              <div className="flex items-center gap-1">
                {(["mp4", "mp3"] as const).map((fmt) => {
                  const active = ytFormat === fmt;
                  return (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => setYtFormat(fmt)}
                      className="h-7 px-2.5 rounded-[2px] border flex items-center gap-1.5 font-mono-tech text-[10.5px] cursor-pointer"
                      style={{
                        borderColor: active ? "var(--accent)" : "var(--rule)",
                        backgroundColor: active ? "var(--accent-soft)" : "transparent",
                        color: active ? "var(--accent)" : "var(--ink-secondary)",
                      }}
                    >
                      {fmt === "mp4" ? (
                        <Film className="w-3 h-3 stroke-[1.3]" />
                      ) : (
                        <Music className="w-3 h-3 stroke-[1.3]" />
                      )}
                      <span>{fmt.toUpperCase()}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {error && (
              <p className="text-[11px]" style={{ color: "var(--accent)" }}>
                {error}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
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
                className="h-8 px-3.5 rounded-[2px] border flex items-center gap-1.5 text-[11.5px] font-normal hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-40"
                style={{
                  borderColor: "var(--rule-strong)",
                  color: "var(--ink-primary)",
                }}
              >
                <PlaySquare className="w-3.5 h-3.5 stroke-[1.3]" />
                <span>{t.youtubeEmbedAction}</span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void runAction(() => onDownloadYoutube(payload.url, ytFormat))
                }
                className="h-8 px-4 rounded-[2px] flex items-center gap-1.5 text-[11.5px] font-normal cursor-pointer disabled:opacity-40"
                style={{
                  backgroundColor: "var(--ink-primary)",
                  color: "var(--bg-canvas)",
                }}
              >
                <Download className="w-3.5 h-3.5 stroke-[1.3]" />
                <span>{t.clipDownloadYtdlp}</span>
              </button>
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
            <div
              className="max-h-[210px] rounded-[2px] overflow-hidden border flex items-center justify-center p-2"
              style={{
                borderColor: "var(--rule)",
                backgroundColor: "var(--bg-elevated)",
              }}
            >
              <img
                src={payload.previewUrl}
                alt="Clipboard preview"
                className="max-h-[190px] max-w-full object-contain"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[10.5px]">
                <span style={{ color: "var(--ink-muted)" }}>
                  {payload.source === "url" ? t.clipImageFromUrl : t.clipImageFromClipboard}
                </span>
                {payload.sizeLabel && (
                  <span
                    className="font-mono-tech"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    {payload.sizeLabel}
                  </span>
                )}
              </div>

              <input
                ref={inputRef}
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full h-9 px-3 rounded-[2px] border bg-transparent text-[13px] font-light outline-none"
                style={{
                  borderColor: "var(--rule-strong)",
                  backgroundColor: "var(--bg-elevated)",
                  color: "var(--ink-primary)",
                }}
              />
            </div>

            {error && (
              <p className="text-[11px]" style={{ color: "var(--accent)" }}>
                {error}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="h-8 px-3.5 rounded-[2px] text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{ color: "var(--ink-secondary)" }}
              >
                {t.newFileCancel}
              </button>
              <button
                type="submit"
                disabled={!resolved.filename || busy}
                className="h-8 px-4 rounded-[2px] flex items-center gap-1.5 text-[11.5px] font-normal cursor-pointer disabled:opacity-35"
                style={{
                  backgroundColor: "var(--ink-primary)",
                  color: "var(--bg-canvas)",
                }}
              >
                <Download className="w-3.5 h-3.5 stroke-[1.3]" />
                <span>
                  {payload.source === "url" ? t.clipDownloadImage : t.clipAddImage}
                </span>
              </button>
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
            <pre
              className="max-h-[110px] overflow-hidden p-2.5 rounded-[2px] border font-mono-tech text-[10.5px] leading-relaxed whitespace-pre-wrap break-all"
              style={{
                borderColor: "var(--rule)",
                backgroundColor: "var(--bg-elevated)",
                color: "var(--ink-secondary)",
              }}
            >
              {(payload.kind === "url" ? payload.url : payload.content).slice(0, 320)}
            </pre>

            {/* URL Save Mode Toggle */}
            {payload.kind === "url" && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setUrlSaveMode("download")}
                  className="flex-1 h-7 px-2.5 rounded-[2px] border text-[11px] font-light cursor-pointer"
                  style={{
                    borderColor:
                      urlSaveMode === "download" ? "var(--accent)" : "var(--rule)",
                    backgroundColor:
                      urlSaveMode === "download" ? "var(--accent-soft)" : "transparent",
                    color:
                      urlSaveMode === "download"
                        ? "var(--accent)"
                        : "var(--ink-secondary)",
                  }}
                >
                  {t.clipUrlFetchRaw}
                </button>
                <button
                  type="button"
                  onClick={() => setUrlSaveMode("link")}
                  className="flex-1 h-7 px-2.5 rounded-[2px] border text-[11px] font-light cursor-pointer"
                  style={{
                    borderColor:
                      urlSaveMode === "link" ? "var(--accent)" : "var(--rule)",
                    backgroundColor:
                      urlSaveMode === "link" ? "var(--accent-soft)" : "transparent",
                    color:
                      urlSaveMode === "link"
                        ? "var(--accent)"
                        : "var(--ink-secondary)",
                  }}
                >
                  {t.clipUrlSaveText}
                </button>
              </div>
            )}

            {/* Name + Format Dropdown Row */}
            <div className="flex items-stretch gap-2">
              <input
                ref={inputRef}
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t.newFileNamePlaceholder}
                className="flex-1 h-9 px-3 rounded-[2px] border bg-transparent text-[13px] font-light outline-none placeholder:text-[var(--ink-faint)]"
                style={{
                  borderColor: "var(--rule-strong)",
                  backgroundColor: "var(--bg-elevated)",
                  color: "var(--ink-primary)",
                }}
              />

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setDropdownOpen((v) => !v)}
                  className="h-9 px-3 rounded-[2px] border flex items-center gap-2 font-mono-tech text-[11.5px] font-light hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                  style={{
                    borderColor: "var(--rule-strong)",
                    backgroundColor: "var(--bg-elevated)",
                    color: resolved.hasManualExt
                      ? "var(--ink-faint)"
                      : "var(--ink-primary)",
                    opacity: resolved.hasManualExt ? 0.55 : 1,
                  }}
                  title={t.newFileFormat}
                >
                  <span>{format}</span>
                  <ChevronDown className="w-3 h-3 stroke-[1.3]" />
                </button>

                {dropdownOpen && (
                  <div
                    className="absolute right-0 top-[calc(100%+4px)] w-[148px] max-h-[210px] overflow-y-auto border rounded-[3px] py-1 z-50 backdrop-blur-xl"
                    style={{
                      backgroundColor: "var(--bg-elevated)",
                      borderColor: "var(--rule-strong)",
                    }}
                  >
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
                          className="w-full px-3 py-1.5 flex items-center justify-between text-left hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                        >
                          <span
                            className="font-mono-tech text-[11px]"
                            style={{
                              color: active
                                ? "var(--accent)"
                                : "var(--ink-primary)",
                            }}
                          >
                            {opt.ext}
                          </span>
                          <span
                            className="text-[10.5px] font-light"
                            style={{ color: "var(--ink-muted)" }}
                          >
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
                <span
                  className="font-mono-tech text-[11px]"
                  style={{ color: "var(--ink-secondary)" }}
                >
                  → {resolved.filename}
                </span>
              ) : (
                <span
                  className="font-light"
                  style={{ color: "var(--ink-muted)" }}
                >
                  {t.newFileManualHint}
                </span>
              )}
            </div>

            {error && (
              <p className="text-[11px]" style={{ color: "var(--accent)" }}>
                {error}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="h-8 px-3.5 rounded-[2px] text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{ color: "var(--ink-secondary)" }}
              >
                {t.newFileCancel}
              </button>
              <button
                type="submit"
                disabled={!resolved.filename || busy}
                className="h-8 px-4 rounded-[2px] text-[11.5px] font-normal cursor-pointer disabled:opacity-35"
                style={{
                  backgroundColor: "var(--ink-primary)",
                  color: "var(--bg-canvas)",
                }}
              >
                {t.newFileCreate}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
