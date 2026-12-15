import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ChevronDown, ChevronRight, Sparkles } from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import type { WorkspaceItem } from "../../core/types";
import {
  Button,
  Input,
  Modal,
  SectionLabel,
  SegmentedButton,
} from "../../core/ui";
import { checkMediaTools, type MediaToolsStatus } from "../media/api";
import type {
  Waifu2xJobRequest,
  Waifu2xModelId,
  Waifu2xNoise,
  Waifu2xScale,
} from "./api";

interface Waifu2xModalProps {
  t: Dictionary;
  items: WorkspaceItem[];
  onClose: () => void;
  onSubmit: (request: Waifu2xJobRequest) => void;
}

const MODEL_OPTIONS: {
  id: Waifu2xModelId;
  label: string;
  hint: string;
}[] = [
  {
    id: "models-upconv_7_anime_style_art_rgb",
    label: "Illustration / Anime",
    hint: "Crisp lines & flat colors",
  },
  {
    id: "models-cunet",
    label: "General (CUNet)",
    hint: "Balanced + 1× denoise",
  },
  {
    id: "models-upconv_7_photo",
    label: "Photo",
    hint: "Natural textures & grain",
  },
];

const SCALE_OPTIONS: { value: Waifu2xScale; label: string }[] = [
  { value: 1, label: "1× Denoise" },
  { value: 2, label: "2×" },
  { value: 4, label: "4×" },
  { value: 8, label: "8×" },
];

const NOISE_OPTIONS: { value: Waifu2xNoise; label: string }[] = [
  { value: -1, label: "Off (-1)" },
  { value: 0, label: "Low (0)" },
  { value: 1, label: "Med (1)" },
  { value: 2, label: "High (2)" },
  { value: 3, label: "Max (3)" },
];

function stemOf(filename: string): string {
  const dot = filename.lastIndexOf(".");
  return dot > 0 ? filename.slice(0, dot) : filename;
}

function parseResolution(res?: string): { w: number; h: number } | null {
  if (!res) return null;
  const m = /(\d+)\s*[x×]\s*(\d+)/i.exec(res);
  if (!m) return null;
  const w = Number(m[1]);
  const h = Number(m[2]);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return null;
  return { w, h };
}

export function Waifu2xModal({
  t,
  items,
  onClose,
  onSubmit,
}: Waifu2xModalProps) {
  const isBatch = items.length > 1;
  const primary = items[0];

  const [model, setModel] = useState<Waifu2xModelId>(
    "models-upconv_7_anime_style_art_rgb"
  );
  const [scale, setScale] = useState<Waifu2xScale>(2);
  const [noise, setNoise] = useState<Waifu2xNoise>(1);
  const [tta, setTta] = useState<boolean>(false);
  const [tileSize, setTileSize] = useState<number>(0);
  const [gpuId, setGpuId] = useState<string>("");
  const [advancedOpen, setAdvancedOpen] = useState<boolean>(false);
  const [toolsStatus, setToolsStatus] = useState<MediaToolsStatus | null>(null);

  useEffect(() => {
    let cancelled = false;
    void checkMediaTools()
      .then((res) => {
        if (!cancelled) setToolsStatus(res);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Only models-cunet includes 1x denoise-only models.
  useEffect(() => {
    if (scale === 1 && model !== "models-cunet") {
      setScale(2);
    }
  }, [model, scale]);

  const suggestedFilename = useMemo(() => {
    if (!primary) return "enlarged.png";
    const stem = stemOf(primary.name);
    return scale === 1 ? `${stem}_denoise.png` : `${stem}_${scale}x.png`;
  }, [primary, scale]);

  const [outputFilename, setOutputFilename] = useState<string>(suggestedFilename);
  const [manualName, setManualName] = useState<boolean>(false);

  useEffect(() => {
    if (!manualName) setOutputFilename(suggestedFilename);
  }, [suggestedFilename, manualName]);

  const dims = useMemo(() => parseResolution(primary?.media?.resolution), [primary?.media?.resolution]);
  const projectedDims = dims
    ? `${dims.w * scale} × ${dims.h * scale}`
    : null;
  const hugeOutputWarning = Boolean(
    dims && (dims.w * scale > 8192 || dims.h * scale > 8192)
  );

  const subtitle = isBatch
    ? `${items.length} images selected · Lossless PNG enlarge`
    : `${primary.name}${
        dims
          ? ` · ${dims.w} × ${dims.h}${projectedDims ? ` → ${projectedDims}` : ""}`
          : primary.sizeLabel
          ? ` · ${primary.sizeLabel}`
          : ""
      }`;

  const missingModel = Boolean(
    toolsStatus?.waifu2xFound &&
      toolsStatus.waifu2xModels.length > 0 &&
      !toolsStatus.waifu2xModels.includes(model)
  );

  const handleRun = (e: React.FormEvent) => {
    e.preventDefault();
    if (items.length === 0) return;
    if (!isBatch) {
      const outName = outputFilename.trim();
      if (!outName || outName === primary.name) return;
    }

    const parsedGpu =
      gpuId.trim() === "" ? null : Number.isFinite(Number(gpuId)) ? Number(gpuId) : null;

    onSubmit({
      inputPaths: items.map((it) => it.path),
      outputFilename: isBatch ? null : outputFilename.trim(),
      scale,
      noise,
      model,
      tta,
      tileSize,
      gpuId: parsedGpu,
    });
    onClose();
  };

  return (
    <Modal
      title="WAIFU2X ENLARGE"
      subtitle={subtitle}
      size="lg"
      overflowHidden
      onClose={onClose}
    >
      <form onSubmit={handleRun} className="p-5 space-y-4">
        {toolsStatus && !toolsStatus.waifu2xFound && (
          <div
            className="px-3 py-2 border rounded-[2px] flex items-start gap-2 text-[11px]"
            style={{
              borderColor: "var(--accent)",
              backgroundColor: "var(--accent-soft)",
              color: "var(--ink-primary)",
            }}
          >
            <AlertTriangle
              className="w-3.5 h-3.5 stroke-[1.5] shrink-0 mt-0.5"
              style={{ color: "var(--accent)" }}
            />
            <span className="font-light">
              <strong className="font-mono-tech font-medium">waifu2x-ncnn-vulkan</strong> was
              not found. Set its executable path in{" "}
              <span className="font-mono-tech">Settings → Tools &amp; Binaries</span>.
            </span>
          </div>
        )}

        {/* Model */}
        <div>
          <SectionLabel className="mb-2">MODEL</SectionLabel>
          <div className="grid grid-cols-3 gap-1.5">
            {MODEL_OPTIONS.map((opt) => {
              const active = model === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setModel(opt.id)}
                  className="p-2.5 rounded-[2px] border text-left transition-colors cursor-pointer"
                  style={{
                    borderColor: active ? "var(--accent)" : "var(--rule-strong)",
                    backgroundColor: active ? "var(--bg-active)" : "var(--bg-elevated)",
                  }}
                >
                  <div
                    className="text-[11.5px] font-normal truncate"
                    style={{ color: "var(--ink-primary)" }}
                  >
                    {opt.label}
                  </div>
                  <div
                    className="text-[10px] font-light mt-0.5 truncate"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    {opt.hint}
                  </div>
                </button>
              );
            })}
          </div>
          {missingModel && (
            <div
              className="mt-1.5 font-mono-tech text-[10px]"
              style={{ color: "var(--accent)" }}
            >
              Warning: {model} folder was not detected beside the executable.
            </div>
          )}
        </div>

        {/* Scale */}
        <div className="pt-2 border-t border-rule">
          <div className="flex items-center justify-between mb-2">
            <SectionLabel as="span">SCALE</SectionLabel>
            {projectedDims && (
              <span
                className="font-mono-tech text-[10.5px]"
                style={{ color: hugeOutputWarning ? "var(--accent)" : "var(--ink-muted)" }}
              >
                {projectedDims} px{hugeOutputWarning ? " (large)" : ""}
              </span>
            )}
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {SCALE_OPTIONS.map((opt) => {
              const disabled = opt.value === 1 && model !== "models-cunet";
              return (
                <SegmentedButton
                  key={opt.value}
                  active={scale === opt.value}
                  disabled={disabled}
                  tone="ink"
                  size="md"
                  mono
                  onClick={() => setScale(opt.value)}
                >
                  {opt.label}
                </SegmentedButton>
              );
            })}
          </div>
        </div>

        {/* Denoise Level */}
        <div className="pt-2 border-t border-rule">
          <SectionLabel className="mb-2">DENOISE</SectionLabel>
          <div className="grid grid-cols-5 gap-1.5">
            {NOISE_OPTIONS.map((opt) => (
              <SegmentedButton
                key={opt.value}
                active={noise === opt.value}
                tone="accent"
                size="sm"
                mono
                onClick={() => setNoise(opt.value)}
              >
                {opt.label}
              </SegmentedButton>
            ))}
          </div>
        </div>

        {/* Advanced Options */}
        <div className="pt-2 border-t border-rule">
          <button
            type="button"
            onClick={() => setAdvancedOpen((v) => !v)}
            className="flex items-center gap-1.5 text-[11px] font-light text-ink-muted hover:text-ink-primary cursor-pointer"
          >
            {advancedOpen ? (
              <ChevronDown className="w-3.5 h-3.5 stroke-[1.4]" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 stroke-[1.4]" />
            )}
            <span className="font-mono-tech text-[10px] tracking-[0.12em] uppercase">
              Advanced (TTA · Tile · GPU)
            </span>
          </button>

          {advancedOpen && (
            <div className="mt-3 space-y-3 pl-1">
              <label className="flex items-center gap-2 text-[11.5px] font-light text-ink-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={tta}
                  onChange={(e) => setTta(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
                <span>Enable TTA mode (-x) — higher detail, ~8× slower</span>
              </label>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <SectionLabel as="label" className="text-[9.5px] mb-1.5">
                    TILE SIZE (-t)
                  </SectionLabel>
                  <div className="grid grid-cols-4 gap-1">
                    {[0, 400, 200, 100].map((val) => (
                      <SegmentedButton
                        key={val}
                        active={tileSize === val}
                        tone="ink"
                        size="xs"
                        mono
                        onClick={() => setTileSize(val)}
                      >
                        {val === 0 ? "Auto" : val}
                      </SegmentedButton>
                    ))}
                  </div>
                </div>

                <div>
                  <SectionLabel as="label" className="text-[9.5px] mb-1.5">
                    DEVICE (-g)
                  </SectionLabel>
                  <div className="grid grid-cols-3 gap-1">
                    {[
                      { label: "Auto", val: "" },
                      { label: "GPU 0", val: "0" },
                      { label: "CPU", val: "-1" },
                    ].map((opt) => (
                      <SegmentedButton
                        key={opt.label}
                        active={gpuId === opt.val}
                        tone="ink"
                        size="xs"
                        mono
                        onClick={() => setGpuId(opt.val)}
                      >
                        {opt.label}
                      </SegmentedButton>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Output & Submit */}
        <div className="pt-3 border-t border-rule space-y-2.5">
          <div className="flex items-end gap-3">
            <div className="flex-1 min-w-0">
              <SectionLabel as="label" className="text-[9.5px] mb-1.5">
                {isBatch ? "BATCH OUTPUT (LOSSLESS PNG)" : "OUTPUT FILE (LOSSLESS PNG)"}
              </SectionLabel>
              {isBatch ? (
                <div
                  className="h-8 px-2.5 rounded-[2px] border flex items-center font-mono-tech text-[11px] truncate"
                  style={{
                    borderColor: "var(--rule)",
                    backgroundColor: "var(--bg-elevated)",
                    color: "var(--ink-secondary)",
                  }}
                >
                  {scale === 1
                    ? `{name}_denoise.png (${items.length} files)`
                    : `{name}_${scale}x.png (${items.length} files)`}
                </div>
              ) : (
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
              )}
            </div>

            <Button variant="ghost" onClick={onClose} className="px-3">
              {t.newFileCancel}
            </Button>

            <Button
              type="submit"
              variant="accent"
              disabled={
                items.length === 0 ||
                (!isBatch &&
                  (!outputFilename.trim() || outputFilename.trim() === primary.name))
              }
              className="px-4"
            >
              <Sparkles className="w-3 h-3 stroke-[1.6]" />
              <span>Enlarge</span>
            </Button>
          </div>

          <p className="text-[10.5px] font-light" style={{ color: "var(--ink-faint)" }}>
            Enlarges to lossless PNG. Use Image Studio or Image Editor to convert or compress.
          </p>
        </div>
      </form>
    </Modal>
  );
}
