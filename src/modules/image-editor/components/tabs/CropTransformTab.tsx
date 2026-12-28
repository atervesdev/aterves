import { FlipHorizontal2, FlipVertical2, RotateCw, Scissors } from "lucide-react";
import { Slider } from "../../../../core/ui";
import type { CropRect } from "../../api";
import type { TrimEdges } from "../../cropMath";

interface CropTransformTabProps {
  crop: CropRect | null;
  effectiveCrop: CropRect | null;
  natSize: { w: number; h: number };
  aspectLock: number | null;
  trimTolerance: number;
  manualTrim: TrimEdges;
  flipH: boolean;
  flipV: boolean;
  rotateDeg: number;
  outputName: string;
  onResetCrop: () => void;
  onApplyAspectPreset: (ratio: number | null) => void;
  onCropFieldChange: (field: keyof CropRect, value: number) => void;
  onTrimToleranceChange: (v: number) => void;
  onAutoTrim: () => void;
  onManualTrimChange: (next: TrimEdges) => void;
  onToggleFlipH: () => void;
  onToggleFlipV: () => void;
  onRotate90: () => void;
  onSaveCopy: () => void;
}

export function CropTransformTab({
  crop,
  effectiveCrop,
  natSize,
  aspectLock,
  trimTolerance,
  manualTrim,
  flipH,
  flipV,
  rotateDeg,
  outputName,
  onResetCrop,
  onApplyAspectPreset,
  onCropFieldChange,
  onTrimToleranceChange,
  onAutoTrim,
  onManualTrimChange,
  onToggleFlipH,
  onToggleFlipV,
  onRotate90,
  onSaveCopy,
}: CropTransformTabProps) {
  return (
    <>
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[9.5px] tracking-[0.16em]" style={{ color: "var(--ink-muted)" }}>
            CROP (GRAB EDGES OR MOVE)
          </span>
          {effectiveCrop && natSize.w > 0 && natSize.h > 0 && (
            <button
              onClick={onResetCrop}
              className="text-[10.5px] hover:underline cursor-pointer"
              style={{ color: "var(--accent)" }}
            >
              Reset
            </button>
          )}
        </div>
        <div className="grid grid-cols-5 gap-1">
          {(
            [
              { label: "Free", r: null },
              { label: "1:1", r: 1 },
              { label: "16:9", r: 16 / 9 },
              { label: "4:3", r: 4 / 3 },
              { label: "9:16", r: 9 / 16 },
            ] as const
          ).map((p) => (
            <button
              key={p.label}
              onClick={() => onApplyAspectPreset(p.r)}
              className="h-7 rounded-[2px] font-mono-tech text-[10px] cursor-pointer"
              style={{
                backgroundColor: aspectLock === p.r ? "var(--ink-primary)" : "var(--bg-elevated)",
                color: aspectLock === p.r ? "var(--bg-canvas)" : "var(--ink-secondary)",
              }}
            >
              {p.label}
            </button>
          ))}
        </div>

        {crop && (
          <div className="grid grid-cols-2 gap-2 pt-1 font-mono-tech text-[10.5px]">
            {(
              [
                { k: "x", label: "X", v: crop.x },
                { k: "y", label: "Y", v: crop.y },
                { k: "w", label: "W", v: crop.w },
                { k: "h", label: "H", v: crop.h },
              ] as const
            ).map((field) => (
              <div key={field.k} className="flex items-center gap-1.5">
                <span className="w-3" style={{ color: "var(--ink-faint)" }}>
                  {field.label}
                </span>
                <input
                  type="number"
                  min={field.k === "w" || field.k === "h" ? 1 : 0}
                  value={field.v}
                  onChange={(e) => onCropFieldChange(field.k, Math.max(0, Number(e.target.value) || 0))}
                  className="flex-1 h-7 px-2 rounded-[2px] border outline-none"
                  style={{
                    borderColor: "var(--rule-strong)",
                    backgroundColor: "var(--bg-elevated)",
                    color: "var(--ink-primary)",
                  }}
                />
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="pt-4 border-t space-y-2.5" style={{ borderColor: "var(--rule)" }}>
        <div className="text-[9.5px] tracking-[0.16em]" style={{ color: "var(--ink-muted)" }}>
          TRIM BORDERS
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[10.5px] font-light" style={{ color: "var(--ink-muted)" }}>
            Tolerance
          </span>
          <Slider
            min={2}
            max={64}
            value={trimTolerance}
            onChange={(e) => onTrimToleranceChange(Number(e.target.value))}
            className="flex-1"
          />
          <span className="font-mono-tech text-[10px] w-6 text-right" style={{ color: "var(--ink-secondary)" }}>
            {trimTolerance}
          </span>
        </div>

        <button
          onClick={onAutoTrim}
          className="w-full h-8 px-3 rounded-[2px] border flex items-center justify-center gap-2 text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
          style={{ borderColor: "var(--rule-strong)", color: "var(--ink-primary)" }}
        >
          <Scissors className="w-3.5 h-3.5 stroke-[1.35]" />
          <span>Auto-trim edges</span>
        </button>

        <div className="grid grid-cols-4 gap-1.5 font-mono-tech text-[10px]">
          {(["t", "r", "b", "l"] as const).map((side) => (
            <div key={side}>
              <div className="text-[9px] uppercase mb-0.5" style={{ color: "var(--ink-faint)" }}>
                {side}
              </div>
              <input
                type="number"
                min={0}
                value={manualTrim[side]}
                onChange={(e) =>
                  onManualTrimChange({
                    ...manualTrim,
                    [side]: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full h-7 px-1.5 rounded-[2px] border outline-none"
                style={{
                  borderColor: "var(--rule-strong)",
                  backgroundColor: "var(--bg-elevated)",
                  color: "var(--ink-primary)",
                }}
              />
            </div>
          ))}
        </div>
      </div>

      <div className="pt-4 border-t space-y-2" style={{ borderColor: "var(--rule)" }}>
        <div className="text-[9.5px] tracking-[0.16em]" style={{ color: "var(--ink-muted)" }}>
          MIRROR &amp; ROTATE
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          <button
            onClick={onToggleFlipH}
            className="h-8 rounded-[2px] flex items-center justify-center gap-1.5 text-[11px] cursor-pointer"
            style={{
              backgroundColor: flipH ? "var(--ink-primary)" : "var(--bg-elevated)",
              color: flipH ? "var(--bg-canvas)" : "var(--ink-secondary)",
            }}
          >
            <FlipHorizontal2 className="w-3.5 h-3.5 stroke-[1.3]" />
            <span>H</span>
          </button>
          <button
            onClick={onToggleFlipV}
            className="h-8 rounded-[2px] flex items-center justify-center gap-1.5 text-[11px] cursor-pointer"
            style={{
              backgroundColor: flipV ? "var(--ink-primary)" : "var(--bg-elevated)",
              color: flipV ? "var(--bg-canvas)" : "var(--ink-secondary)",
            }}
          >
            <FlipVertical2 className="w-3.5 h-3.5 stroke-[1.3]" />
            <span>V</span>
          </button>
          <button
            onClick={onRotate90}
            className="h-8 rounded-[2px] flex items-center justify-center gap-1.5 text-[11px] cursor-pointer"
            style={{
              backgroundColor: rotateDeg % 360 !== 0 ? "var(--ink-primary)" : "var(--bg-elevated)",
              color: rotateDeg % 360 !== 0 ? "var(--bg-canvas)" : "var(--ink-secondary)",
            }}
          >
            <RotateCw className="w-3.5 h-3.5 stroke-[1.3]" />
            <span>{rotateDeg}°</span>
          </button>
        </div>
      </div>

      <div className="pt-4 border-t" style={{ borderColor: "var(--rule)" }}>
        <button
          onClick={onSaveCopy}
          className="w-full h-8 rounded-[2px] text-[11.5px] font-normal transition-opacity hover:opacity-90 cursor-pointer"
          style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}
        >
          Save Edited Copy ({outputName})
        </button>
      </div>
    </>
  );
}
