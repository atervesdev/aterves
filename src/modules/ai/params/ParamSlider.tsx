import { Slider } from "../../../core/ui";
import type { AiGenParams } from "../types";

export const CTX_PRESETS = [4096, 8192, 16384, 32768, 65536, 131072];

export interface SamplingPreset {
  id: string;
  label: string;
  meta: string;
  patch: Partial<AiGenParams>;
}

export const QWEN35_PRESETS: SamplingPreset[] = [
  {
    id: "general-think",
    label: "General Think",
    meta: "T 1.0 · PP 1.5",
    patch: {
      think: true,
      temperature: 1.0,
      topP: 0.95,
      topK: 20,
      minP: 0.0,
      presencePenalty: 1.5,
      repeatPenalty: 1.0,
    },
  },
  {
    id: "coding-think",
    label: "Coding Think",
    meta: "T 0.6 · PP 0.0",
    patch: {
      think: true,
      temperature: 0.6,
      topP: 0.95,
      topK: 20,
      minP: 0.0,
      presencePenalty: 0.0,
      repeatPenalty: 1.0,
    },
  },
  {
    id: "fast-9b",
    label: "Fast 9B",
    meta: "No-Think · T 0.7",
    patch: {
      think: false,
      temperature: 0.7,
      topP: 0.8,
      topK: 20,
      minP: 0.0,
      presencePenalty: 1.5,
      repeatPenalty: 1.0,
    },
  },
  {
    id: "fast-2b",
    label: "Fast 2B",
    meta: "No-Think · T 1.0",
    patch: {
      think: false,
      temperature: 1.0,
      topP: 1.0,
      topK: 20,
      minP: 0.0,
      presencePenalty: 2.0,
      repeatPenalty: 1.0,
    },
  },
];

export function isPresetActive(
  params: AiGenParams,
  preset: SamplingPreset
): boolean {
  const p = preset.patch;
  return (
    params.think === p.think &&
    Math.abs(params.temperature - (p.temperature ?? 0)) < 0.001 &&
    Math.abs(params.topP - (p.topP ?? 0)) < 0.001 &&
    params.topK === p.topK &&
    Math.abs(params.minP - (p.minP ?? 0)) < 0.001 &&
    Math.abs(params.presencePenalty - (p.presencePenalty ?? 0)) < 0.001 &&
    Math.abs(params.repeatPenalty - (p.repeatPenalty ?? 0)) < 0.001
  );
}

export function formatCtx(n: number): string {
  return n >= 1024 ? `${Math.round(n / 1024)}K` : String(n);
}

export function ParamSlider({
  label,
  hint,
  value,
  min,
  max,
  step,
  onChange,
  disabled,
}: {
  label: string;
  hint?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (val: number) => void;
  disabled?: boolean;
}) {
  return (
    <div className={disabled ? "opacity-45" : ""}>
      <div className="flex items-center justify-between gap-2 mb-1">
        <span
          className="text-[10.5px] font-light tracking-[0.04em]"
          style={{ color: "var(--ink-secondary)" }}
          title={hint}
        >
          {label}
        </span>
        <input
          type="number"
          value={value}
          min={min}
          max={max}
          step={step}
          disabled={disabled}
          onChange={(e) => {
            const parsed = Number(e.target.value);
            if (!Number.isNaN(parsed)) onChange(parsed);
          }}
          className="w-[64px] h-6 px-1.5 text-right rounded-[2px] border font-mono-tech text-[10.5px] outline-none"
          style={{
            borderColor: "var(--rule-strong)",
            backgroundColor: "var(--bg-elevated)",
            color: "var(--ink-primary)",
          }}
        />
      </div>
      <Slider
        value={Math.min(max, Math.max(min, value))}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}
