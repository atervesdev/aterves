import type {
  AiGenParams,
  AiModelInfo,
  AiProviderMode,
} from "../../../../modules/ai/types";

export type AiSubTab =
  | "connection"
  | "personalization"
  | "tools"
  | "parameters";

export interface AiConnectionStatus {
  ok: boolean;
  latencyMs: number;
  error?: string | null;
}

export interface SamplingPreset {
  id: string;
  label: string;
  meta: string;
  patch: Partial<AiGenParams>;
}

export const CTX_PRESETS = [4096, 8192, 16384, 32768, 65536, 131072];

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

export const PROTOCOL_DESC: Record<AiProviderMode, string> = {
  ollama: "Native Ollama API with full num_ctx, top_k, and thinking support.",
  openai: "Strict OpenAI-compatible /v1/chat/completions endpoint.",
  "openai-extended":
    "Extended OpenAI parameters for LM Studio, OpenRouter, or vLLM.",
};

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

export function formatSizeBytes(bytes?: number | null): string {
  if (!bytes) return "";
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(1)} GB`;
  return `${Math.round(bytes / (1024 * 1024))} MB`;
}

export function formatModelMeta(model?: AiModelInfo | null): string {
  if (!model) return "";
  return [
    model.parameterSize,
    model.quantization,
    formatSizeBytes(model.sizeBytes),
  ]
    .filter(Boolean)
    .join(" · ");
}

export function isProviderPresetActive(
  providerMode: AiProviderMode,
  baseUrl: string,
  presetMode: AiProviderMode,
  presetBaseUrl: string
): boolean {
  return (
    providerMode === presetMode &&
    baseUrl.replace(/\/+$/, "") === presetBaseUrl.replace(/\/+$/, "")
  );
}

export function resolveAiSubTab(tab?: string): AiSubTab | null {
  if (
    tab === "connection" ||
    tab === "personalization" ||
    tab === "tools" ||
    tab === "parameters"
  ) {
    return tab;
  }
  return null;
}
