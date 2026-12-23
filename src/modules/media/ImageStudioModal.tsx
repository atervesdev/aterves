import { useEffect, useMemo, useState } from "react";
import { Play, Sliders, Terminal } from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import type { WorkspaceItem } from "../../core/types";
import {
  Button,
  Checkbox,
  Input,
  Modal,
  SectionLabel,
  SegmentedButton,
  Slider,
  Textarea,
  cn,
} from "../../core/ui";
import type { ImageJobRequest } from "./api";

interface ImageStudioModalProps {
  t: Dictionary;
  item: WorkspaceItem;
  items?: WorkspaceItem[];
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
  items,
  onClose,
  onSubmit,
}: ImageStudioModalProps) {
  const batchItems = items && items.length > 1 ? items : null;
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

  const handleRun = (e: React.FormEvent) => {
    e.preventDefault();
    if (batchItems) {
      for (const target of batchItems) {
        const stem = stemOf(target.name);
        const sameExt = target.ext.toLowerCase() === format;
        const outName = sameExt ? `${stem}_opt.${format}` : `${stem}.${format}`;
        onSubmit({
          inputPath: target.path,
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
      }
      onClose();
      return;
    }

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
    <Modal
      title={batchItems ? "BATCH IMAGE STUDIO" : "IMAGE STUDIO"}
      subtitle={
        batchItems
          ? `${batchItems.length} images selected`
          : `${item.name} · ${item.media?.resolution || item.sizeLabel}`
      }
      size="lg"
      overflowHidden
      onClose={onClose}
    >
      {/* Mode Tabs */}
      <div className="px-5 pt-3 border-b border-rule flex items-center gap-4">
        <button
          type="button"
          onClick={() => setTab("ui")}
          className={cn(
            "pb-2.5 text-[11.5px] flex items-center gap-1.5 border-b-2 transition-colors cursor-pointer",
            tab === "ui"
              ? "border-accent text-ink-primary font-normal"
              : "border-transparent text-ink-muted font-light"
          )}
        >
          <Sliders className="w-3.5 h-3.5 stroke-[1.3]" />
          <span>{t.mediaUiMode}</span>
        </button>

        <button
          type="button"
          onClick={() => setTab("raw")}
          className={cn(
            "pb-2.5 text-[11.5px] flex items-center gap-1.5 border-b-2 transition-colors cursor-pointer",
            tab === "raw"
              ? "border-accent text-ink-primary font-normal"
              : "border-transparent text-ink-muted font-light"
          )}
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
              <SectionLabel className="mb-2">FORMAT</SectionLabel>
              <div className="grid grid-cols-4 gap-1.5">
                {IMAGE_FORMATS.map((opt) => (
                  <SegmentedButton
                    key={opt.id}
                    active={format === opt.id}
                    tone="ink"
                    size="md"
                    onClick={() => setFormat(opt.id)}
                  >
                    {opt.label}
                  </SegmentedButton>
                ))}
              </div>
            </div>

            {/* Quality & Lossless */}
            <div className="pt-2 border-t border-rule space-y-2">
              <div className="flex items-center justify-between">
                <SectionLabel as="span">QUALITY</SectionLabel>
                {(format === "webp" || format === "png") && (
                  <Checkbox
                    checked={lossless}
                    onChange={(e) => setLossless(e.target.checked)}
                    className="text-[11px] font-light text-ink-secondary gap-1.5"
                    label={<span>Lossless</span>}
                  />
                )}
              </div>
              <div className="flex items-center gap-3">
                <Slider
                  min={10}
                  max={100}
                  disabled={lossless && (format === "webp" || format === "png")}
                  value={quality}
                  onChange={(e) => setQuality(Number(e.target.value))}
                  className="flex-1"
                />
                <span className="font-mono-tech text-[11px] w-10 text-right text-ink-primary">
                  {lossless && (format === "webp" || format === "png")
                    ? "100%"
                    : `${quality}%`}
                </span>
              </div>
            </div>

            {/* Resize (Lanczos) */}
            <div className="pt-2 border-t border-rule space-y-2.5">
              <div className="flex items-center justify-between">
                <SectionLabel as="span">RESIZE (PX)</SectionLabel>
                <div className="flex items-center gap-1">
                  {[
                    { label: "Orig", w: "" },
                    { label: "2560", w: "2560" },
                    { label: "1920", w: "1920" },
                    { label: "1280", w: "1280" },
                    { label: "800", w: "800" },
                  ].map((preset) => (
                    <SegmentedButton
                      key={preset.label}
                      active={width === preset.w && height === ""}
                      tone="accent"
                      size="xs"
                      mono
                      onClick={() => {
                        setWidth(preset.w);
                        setHeight("");
                      }}
                    >
                      {preset.label}
                    </SegmentedButton>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <Input
                  type="number"
                  min={16}
                  size="sm"
                  mono
                  value={width}
                  onChange={(e) => setWidth(e.target.value)}
                  placeholder="Width (auto)"
                />
                <Input
                  type="number"
                  min={16}
                  size="sm"
                  mono
                  value={height}
                  onChange={(e) => setHeight(e.target.value)}
                  placeholder="Height (auto)"
                />
              </div>
            </div>

            {/* Options */}
            <div className="pt-2 border-t border-rule flex flex-wrap items-center gap-5 text-[11.5px] font-light text-ink-secondary">
              <Checkbox
                checked={keepAspect}
                onChange={(e) => setKeepAspect(e.target.checked)}
                className="gap-1.5"
                label={<span>Keep aspect</span>}
              />

              <Checkbox
                checked={stripMetadata}
                onChange={(e) => setStripMetadata(e.target.checked)}
                className="gap-1.5"
                label={<span>Strip EXIF</span>}
              />

              <Checkbox
                checked={grayscale}
                onChange={(e) => setGrayscale(e.target.checked)}
                className="gap-1.5"
                label={<span>Grayscale</span>}
              />
            </div>
          </>
        ) : (
          <div className="space-y-3">
            <div className="text-[11px] font-light text-ink-secondary">
              Pass raw FFmpeg filter/encoder arguments for this image:
            </div>
            <Textarea
              autoFocus
              mono
              value={rawArgs}
              onChange={(e) => setRawArgs(e.target.value)}
              rows={4}
            />
          </div>
        )}

        {/* Output Filename & Submit */}
        <div className="pt-3 border-t border-rule flex items-end gap-3">
          {batchItems ? (
            <div className="flex-1 min-w-0">
              <SectionLabel className="text-[9.5px] mb-1.5">
                BATCH OUTPUT ({batchItems.length} FILES)
              </SectionLabel>
              <div
                className="h-8 px-2.5 rounded-[2px] border flex items-center font-mono-tech text-[11px] truncate"
                style={{
                  borderColor: "var(--rule)",
                  backgroundColor: "var(--bg-elevated)",
                  color: "var(--ink-secondary)",
                }}
              >
                {`{name}.${format} (or {name}_opt.${format} if already .${format})`}
              </div>
            </div>
          ) : (
            <div className="flex-1 min-w-0">
              <SectionLabel as="label" className="text-[9.5px] mb-1.5">
                OUTPUT FILE
              </SectionLabel>
              <Input
                type="text"
                size="sm"
                mono
                value={outputFilename}
                onChange={(e) => {
                  setOutputFilename(e.target.value);
                  setManualName(true);
                }}
                className="w-full"
              />
            </div>
          )}

          <Button variant="ghost" onClick={onClose} className="px-3">
            {t.newFileCancel}
          </Button>

          <Button
            type="submit"
            variant="accent"
            disabled={
              batchItems
                ? false
                : !outputFilename.trim() || outputFilename.trim() === item.name
            }
            className="px-4"
          >
            <Play className="w-3 h-3 stroke-[1.6]" />
            <span>{batchItems ? `Run (${batchItems.length})` : t.mediaRun}</span>
          </Button>
        </div>
      </form>
    </Modal>
  );
}
