import { Checkbox, Slider } from "../../../../core/ui";
import type { ImageFormat } from "../../cropMath";

interface ExportTabProps {
  itemName: string;
  format: ImageFormat;
  onFormatChange: (fmt: ImageFormat) => void;
  quality: number;
  onQualityChange: (q: number) => void;
  lossless: boolean;
  onLosslessChange: (v: boolean) => void;
  resizeW: string;
  onResizeWChange: (v: string) => void;
  resizeH: string;
  onResizeHChange: (v: string) => void;
  keepAspect: boolean;
  onKeepAspectChange: (v: boolean) => void;
  stripMetadata: boolean;
  onStripMetadataChange: (v: boolean) => void;
  grayscale: boolean;
  onGrayscaleChange: (v: boolean) => void;
  outputName: string;
  onOutputNameChange: (v: string) => void;
  onExport: () => void;
}

export function ExportTab({
  itemName,
  format,
  onFormatChange,
  quality,
  onQualityChange,
  lossless,
  onLosslessChange,
  resizeW,
  onResizeWChange,
  resizeH,
  onResizeHChange,
  keepAspect,
  onKeepAspectChange,
  stripMetadata,
  onStripMetadataChange,
  grayscale,
  onGrayscaleChange,
  outputName,
  onOutputNameChange,
  onExport,
}: ExportTabProps) {
  return (
    <>
      <div>
        <div className="text-[9.5px] tracking-[0.16em] mb-2" style={{ color: "var(--ink-muted)" }}>
          CONVERT
        </div>
        <div className="grid grid-cols-4 gap-1">
          {(["webp", "jpg", "png", "avif"] as const).map((fmt) => (
            <button
              key={fmt}
              onClick={() => onFormatChange(fmt)}
              className="h-7 rounded-[2px] text-[11px] uppercase transition-colors cursor-pointer"
              style={{
                backgroundColor: format === fmt ? "var(--ink-primary)" : "var(--bg-elevated)",
                color: format === fmt ? "var(--bg-canvas)" : "var(--ink-secondary)",
                fontWeight: format === fmt ? 400 : 300,
              }}
            >
              {fmt}
            </button>
          ))}
        </div>
      </div>

      <div className="pt-4 border-t space-y-2" style={{ borderColor: "var(--rule)" }}>
        <div className="flex items-center justify-between">
          <span className="text-[9.5px] tracking-[0.16em]" style={{ color: "var(--ink-muted)" }}>
            COMPRESS
          </span>
          {(format === "webp" || format === "png") && (
            <Checkbox
              checked={lossless}
              onChange={(e) => onLosslessChange(e.target.checked)}
              className="text-[11px] font-light gap-1.5"
              label={<span style={{ color: "var(--ink-secondary)" }}>Lossless</span>}
            />
          )}
        </div>
        <div className="flex items-center gap-3">
          <Slider
            min={10}
            max={100}
            disabled={lossless && (format === "webp" || format === "png")}
            value={quality}
            onChange={(e) => onQualityChange(Number(e.target.value))}
            className="flex-1"
          />
          <span className="font-mono-tech text-[11px] w-9 text-right" style={{ color: "var(--ink-primary)" }}>
            {lossless && (format === "webp" || format === "png") ? "100%" : `${quality}%`}
          </span>
        </div>
      </div>

      <div className="pt-4 border-t space-y-2.5" style={{ borderColor: "var(--rule)" }}>
        <div className="flex items-center justify-between">
          <span className="text-[9.5px] tracking-[0.16em]" style={{ color: "var(--ink-muted)" }}>
            RESIZE
          </span>
          <div className="flex gap-1">
            {["", "1920", "1280", "800"].map((w) => (
              <button
                key={w || "orig"}
                onClick={() => {
                  onResizeWChange(w);
                  onResizeHChange("");
                }}
                className="h-5 px-1.5 rounded-[2px] font-mono-tech text-[9.5px] cursor-pointer"
                style={{
                  backgroundColor:
                    resizeW === w && resizeH === "" ? "var(--accent-soft)" : "var(--bg-elevated)",
                  color: resizeW === w && resizeH === "" ? "var(--accent)" : "var(--ink-muted)",
                }}
              >
                {w || "Orig"}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <input
            type="number"
            min={16}
            value={resizeW}
            onChange={(e) => onResizeWChange(e.target.value)}
            placeholder="Width"
            className="h-8 px-2.5 rounded-[2px] border font-mono-tech text-[11px] font-light outline-none placeholder:text-[var(--ink-faint)]"
            style={{
              borderColor: "var(--rule-strong)",
              backgroundColor: "var(--bg-elevated)",
              color: "var(--ink-primary)",
            }}
          />
          <input
            type="number"
            min={16}
            value={resizeH}
            onChange={(e) => onResizeHChange(e.target.value)}
            placeholder="Height"
            className="h-8 px-2.5 rounded-[2px] border font-mono-tech text-[11px] font-light outline-none placeholder:text-[var(--ink-faint)]"
            style={{
              borderColor: "var(--rule-strong)",
              backgroundColor: "var(--bg-elevated)",
              color: "var(--ink-primary)",
            }}
          />
        </div>
        <Checkbox
          checked={keepAspect}
          onChange={(e) => onKeepAspectChange(e.target.checked)}
          className="text-[11.5px] font-light"
          label={<span style={{ color: "var(--ink-secondary)" }}>Keep aspect ratio</span>}
        />
      </div>

      <div className="pt-4 border-t space-y-2 flex flex-col" style={{ borderColor: "var(--rule)" }}>
        <Checkbox
          checked={stripMetadata}
          onChange={(e) => onStripMetadataChange(e.target.checked)}
          className="text-[11.5px] font-light"
          label={<span style={{ color: "var(--ink-secondary)" }}>Strip EXIF metadata</span>}
        />
        <Checkbox
          checked={grayscale}
          onChange={(e) => onGrayscaleChange(e.target.checked)}
          className="text-[11.5px] font-light"
          label={<span style={{ color: "var(--ink-secondary)" }}>Grayscale</span>}
        />
      </div>

      <div className="pt-4 border-t space-y-2.5" style={{ borderColor: "var(--rule)" }}>
        <div className="text-[9.5px] tracking-[0.16em]" style={{ color: "var(--ink-muted)" }}>
          OUTPUT
        </div>
        <input
          type="text"
          value={outputName}
          onChange={(e) => onOutputNameChange(e.target.value)}
          className="w-full h-8 px-2.5 rounded-[2px] border font-mono-tech text-[11px] font-light outline-none"
          style={{
            borderColor: "var(--rule-strong)",
            backgroundColor: "var(--bg-elevated)",
            color: "var(--ink-primary)",
          }}
        />
        <button
          onClick={onExport}
          disabled={!outputName.trim() || outputName.trim() === itemName}
          className="w-full h-8 rounded-[2px] text-[11.5px] font-normal transition-opacity hover:opacity-90 cursor-pointer disabled:opacity-35"
          style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}
        >
          Export Image
        </button>
      </div>
    </>
  );
}
