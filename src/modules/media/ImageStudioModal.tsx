import { useEffect, useMemo, useState } from "react";
import { Play, Sliders, Terminal, X } from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import type { WorkspaceItem } from "../../core/types";
import type { ImageJobRequest } from "./api";

interface ImageStudioModalProps {
  t: Dictionary;
  item: WorkspaceItem;
  onClose: () => void;
  onSubmit: (request: ImageJobRequest) => void;
}

type ImageFormat = "webp" | "jpg" | "png" | "avif";

const IMAGE_FORMATS: { id: ImageFormat; label: string }[] = [
  { id: "webp", label: "WebP" },
  { id: "jpg", label: "JPEG" },
  { id: "png", label: "PNG" },
  { id: "avif", label: "AVIF" },
];

function stemOf(filename: string): string {
  const dot = filename.lastIndexOf(".");
  return dot > 0 ? filename.slice(0, dot) : filename;
}

export function ImageStudioModal({
  t,
  item,
  onClose,
  onSubmit,
}: ImageStudioModalProps) {
  const [tab, setTab] = useState<"ui" | "raw">("ui");
  const [format, setFormat] = useState<ImageFormat>("webp");
  const [quality, setQuality] = useState<number>(82);
  const [lossless, setLossless] = useState<boolean>(false);
  const [width, setWidth] = useState<string>("");
  const [height, setHeight] = useState<string>("");
  const [keepAspect, setKeepAspect] = useState<boolean>(true);
  const [stripMetadata, setStripMetadata] = useState<boolean>(true);
  const [grayscale, setGrayscale] = useState<boolean>(false);
  const [rawArgs, setRawArgs] = useState<string>(
    "-vf scale=1920:-1:flags=lanczos -map_metadata -1 -c:v libwebp -quality 82"
  );

  const suggestedFilename = useMemo(() => {
    const stem = stemOf(item.name);
    const sameExt = item.ext.toLowerCase() === format;
    return sameExt ? `${stem}_opt.${format}` : `${stem}.${format}`;
  }, [item.name, item.ext, format]);

  const [outputFilename, setOutputFilename] = useState<string>(suggestedFilename);
  const [manualName, setManualName] = useState<boolean>(false);

  useEffect(() => {
    if (!manualName) setOutputFilename(suggestedFilename);
  }, [suggestedFilename, manualName]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const handleRun = (e: React.FormEvent) => {
    e.preventDefault();
    const outName = outputFilename.trim();
    if (!outName || outName === item.name) return;

    onSubmit({
      inputPath: item.path,
      outputFilename: outName,
      format,
      quality,
      lossless,
      resizeWidth: Number(width) > 0 ? Number(width) : null,
      resizeHeight: Number(height) > 0 ? Number(height) : null,
      keepAspect,
      stripMetadata,
      grayscale,
      rawArgs: tab === "raw" ? rawArgs.trim() : null,
    });
    onClose();
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: "rgba(0, 0, 0, 0.28)" }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[490px] border rounded-[3px] backdrop-blur-xl overflow-hidden"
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
          <div className="min-w-0 flex items-baseline gap-2.5">
            <span
              className="text-[10.5px] tracking-[0.2em] font-normal shrink-0"
              style={{ color: "var(--ink-muted)" }}
            >
              IMAGE STUDIO
            </span>
            <span
              className="font-mono-tech text-[11px] truncate"
              style={{ color: "var(--ink-secondary)" }}
            >
              {item.name} · {item.media?.resolution || item.sizeLabel}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-6 h-6 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ color: "var(--ink-muted)" }}
          >
            <X className="w-3.5 h-3.5 stroke-[1.3]" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div
          className="px-5 pt-3 border-b flex items-center gap-4"
          style={{ borderColor: "var(--rule)" }}
        >
          <button
            type="button"
            onClick={() => setTab("ui")}
            className="pb-2.5 text-[11.5px] flex items-center gap-1.5 border-b-2 transition-colors cursor-pointer"
            style={{
              borderColor: tab === "ui" ? "var(--accent)" : "transparent",
              color: tab === "ui" ? "var(--ink-primary)" : "var(--ink-muted)",
              fontWeight: tab === "ui" ? 400 : 300,
            }}
          >
            <Sliders className="w-3.5 h-3.5 stroke-[1.3]" />
            <span>{t.mediaUiMode}</span>
          </button>

          <button
            type="button"
            onClick={() => setTab("raw")}
            className="pb-2.5 text-[11.5px] flex items-center gap-1.5 border-b-2 transition-colors cursor-pointer"
            style={{
              borderColor: tab === "raw" ? "var(--accent)" : "transparent",
              color: tab === "raw" ? "var(--ink-primary)" : "var(--ink-muted)",
              fontWeight: tab === "raw" ? 400 : 300,
            }}
          >
            <Terminal className="w-3.5 h-3.5 stroke-[1.3]" />
            <span>{t.mediaRawMode}</span>
          </button>
        </div>

        <form onSubmit={handleRun} className="p-5 space-y-4">
          {tab === "ui" ? (
            <>
              {/* Output Format */}
              <div>
                <div
                  className="text-[10px] tracking-[0.16em] mb-2"
                  style={{ color: "var(--ink-muted)" }}
                >
                  FORMAT
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {IMAGE_FORMATS.map((opt) => {
                    const active = format === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setFormat(opt.id)}
                        className="h-8 rounded-[2px] text-[11.5px] transition-colors cursor-pointer"
                        style={{
                          backgroundColor: active
                            ? "var(--ink-primary)"
                            : "var(--bg-surface)",
                          color: active
                            ? "var(--bg-canvas)"
                            : "var(--ink-secondary)",
                          fontWeight: active ? 400 : 300,
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Quality & Lossless */}
              <div className="pt-2 border-t space-y-2" style={{ borderColor: "var(--rule)" }}>
                <div className="flex items-center justify-between">
                  <span
                    className="text-[10px] tracking-[0.16em]"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    QUALITY
                  </span>
                  {(format === "webp" || format === "png") && (
                    <label className="flex items-center gap-1.5 text-[11px] font-light cursor-pointer">
                      <input
                        type="checkbox"
                        checked={lossless}
                        onChange={(e) => setLossless(e.target.checked)}
                        className="accent-[var(--accent)]"
                      />
                      <span style={{ color: "var(--ink-secondary)" }}>Lossless</span>
                    </label>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <input
                    type="range"
                    min={10}
                    max={100}
                    disabled={lossless && (format === "webp" || format === "png")}
                    value={quality}
                    onChange={(e) => setQuality(Number(e.target.value))}
                    className="flex-1 accent-[var(--accent)] cursor-pointer disabled:opacity-40"
                  />
                  <span
                    className="font-mono-tech text-[11px] w-10 text-right"
                    style={{ color: "var(--ink-primary)" }}
                  >
                    {lossless && (format === "webp" || format === "png")
                      ? "100%"
                      : `${quality}%`}
                  </span>
                </div>
              </div>

              {/* Resize (Lanczos) */}
              <div className="pt-2 border-t space-y-2.5" style={{ borderColor: "var(--rule)" }}>
                <div className="flex items-center justify-between">
                  <span
                    className="text-[10px] tracking-[0.16em]"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    RESIZE (PX)
                  </span>
                  <div className="flex items-center gap-1">
                    {[
                      { label: "Orig", w: "" },
                      { label: "2560", w: "2560" },
                      { label: "1920", w: "1920" },
                      { label: "1280", w: "1280" },
                      { label: "800", w: "800" },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setWidth(preset.w);
                          setHeight("");
                        }}
                        className="h-6 px-2 rounded-[2px] font-mono-tech text-[10px] cursor-pointer"
                        style={{
                          backgroundColor:
                            width === preset.w && height === ""
                              ? "var(--accent-soft)"
                              : "var(--bg-surface)",
                          color:
                            width === preset.w && height === ""
                              ? "var(--accent)"
                              : "var(--ink-muted)",
                        }}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    type="number"
                    min={16}
                    value={width}
                    onChange={(e) => setWidth(e.target.value)}
                    placeholder="Width (auto)"
                    className="h-8 px-2.5 rounded-[2px] border bg-transparent font-mono-tech text-[11.5px] font-light outline-none placeholder:text-[var(--ink-faint)]"
                    style={{
                      borderColor: "var(--rule-strong)",
                      backgroundColor: "var(--bg-elevated)",
                      color: "var(--ink-primary)",
                    }}
                  />
                  <input
                    type="number"
                    min={16}
                    value={height}
                    onChange={(e) => setHeight(e.target.value)}
                    placeholder="Height (auto)"
                    className="h-8 px-2.5 rounded-[2px] border bg-transparent font-mono-tech text-[11.5px] font-light outline-none placeholder:text-[var(--ink-faint)]"
                    style={{
                      borderColor: "var(--rule-strong)",
                      backgroundColor: "var(--bg-elevated)",
                      color: "var(--ink-primary)",
                    }}
                  />
                </div>
              </div>

              {/* Options */}
              <div
                className="pt-2 border-t flex flex-wrap items-center gap-5 text-[11.5px] font-light"
                style={{ borderColor: "var(--rule)", color: "var(--ink-secondary)" }}
              >
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={keepAspect}
                    onChange={(e) => setKeepAspect(e.target.checked)}
                    className="accent-[var(--accent)]"
                  />
                  <span>Keep aspect</span>
                </label>

                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={stripMetadata}
                    onChange={(e) => setStripMetadata(e.target.checked)}
                    className="accent-[var(--accent)]"
                  />
                  <span>Strip EXIF</span>
                </label>

                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={grayscale}
                    onChange={(e) => setGrayscale(e.target.checked)}
                    className="accent-[var(--accent)]"
                  />
                  <span>Grayscale</span>
                </label>
              </div>
            </>
          ) : (
            <div className="space-y-3">
              <div
                className="text-[11px] font-light"
                style={{ color: "var(--ink-secondary)" }}
              >
                Pass raw FFmpeg filter/encoder arguments for this image:
              </div>
              <textarea
                autoFocus
                value={rawArgs}
                onChange={(e) => setRawArgs(e.target.value)}
                rows={4}
                className="w-full p-3 rounded-[2px] border font-mono-tech text-[12px] font-light leading-relaxed outline-none resize-none"
                style={{
                  borderColor: "var(--rule-strong)",
                  backgroundColor: "var(--bg-elevated)",
                  color: "var(--ink-primary)",
                }}
              />
            </div>
          )}

          {/* Output Filename & Submit */}
          <div
            className="pt-3 border-t flex items-end gap-3"
            style={{ borderColor: "var(--rule)" }}
          >
            <div className="flex-1 min-w-0">
              <label
                className="block text-[9.5px] tracking-[0.16em] mb-1.5"
                style={{ color: "var(--ink-muted)" }}
              >
                OUTPUT FILE
              </label>
              <input
                type="text"
                value={outputFilename}
                onChange={(e) => {
                  setOutputFilename(e.target.value);
                  setManualName(true);
                }}
                className="w-full h-8 px-2.5 rounded-[2px] border font-mono-tech text-[11.5px] font-light outline-none"
                style={{
                  borderColor: "var(--rule-strong)",
                  backgroundColor: "var(--bg-elevated)",
                  color: "var(--ink-primary)",
                }}
              />
            </div>

            <button
              type="button"
              onClick={onClose}
              className="h-8 px-3 rounded-[2px] text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ color: "var(--ink-secondary)" }}
            >
              {t.newFileCancel}
            </button>

            <button
              type="submit"
              disabled={!outputFilename.trim() || outputFilename.trim() === item.name}
              className="h-8 px-4 rounded-[2px] flex items-center gap-1.5 text-[11.5px] font-normal transition-opacity hover:opacity-90 cursor-pointer disabled:opacity-35 disabled:cursor-default"
              style={{
                backgroundColor: "var(--accent)",
                color: "var(--accent-ink)",
              }}
            >
              <Play className="w-3 h-3 stroke-[1.6]" />
              <span>{t.mediaRun}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
