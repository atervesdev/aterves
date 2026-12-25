import { useCallback, useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Eye, EyeOff, RefreshCw, RotateCcw, Sparkles, User, Plus, Trash2 } from "lucide-react";
import { fetchAiModels } from "../../../modules/ai/api";
import {
  AI_PROVIDER_PRESETS,
  DEFAULT_AI_GEN_PARAMS,
  DEFAULT_AI_SETTINGS,
  type AiGenParams,
  type AiModelInfo,
  type AiProviderMode,
  type AiSettingsConfig,
} from "../../../modules/ai/types";
import { ATERVES_AI_TOOLS } from "../../../modules/ai/tools";
import { Checkbox, Dropdown, Input } from "../../ui";

interface AiPageProps {
  aiSettings: AiSettingsConfig;
  onUpdateAiSettings: (patch: Partial<AiSettingsConfig>) => void;
}

const CTX_PRESETS = [4096, 8192, 16384, 32768, 65536, 131072];

interface SamplingPreset {
  id: string;
  label: string;
  meta: string;
  patch: Partial<AiGenParams>;
}

const QWEN35_PRESETS: SamplingPreset[] = [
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

function isPresetActive(params: AiGenParams, preset: SamplingPreset): boolean {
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

function formatSizeBytes(bytes?: number | null): string {
  if (!bytes) return "";
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(1)} GB`;
  return `${Math.round(bytes / (1024 * 1024))} MB`;
}

export function AiPage({ aiSettings, onUpdateAiSettings }: AiPageProps) {
  const [presetName, setPresetName] = useState("");
  const [editingPresetId, setEditingPresetId] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const modelMenuRef = useRef<HTMLDivElement>(null);
  const [testing, setTesting] = useState(false);
  const [models, setModels] = useState<AiModelInfo[]>([]);
  const [status, setStatus] = useState<{
    ok: boolean;
    latencyMs: number;
    error?: string | null;
  } | null>(null);

  useEffect(() => {
    if (!modelMenuOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (!modelMenuRef.current?.contains(e.target as Node)) {
        setModelMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setModelMenuOpen(false);
      }
    };
    window.addEventListener("mousedown", onMouseDown);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [modelMenuOpen]);

  const testAndFetch = useCallback(async () => {
    setTesting(true);
    try {
      const res = await fetchAiModels(
        aiSettings.baseUrl,
        aiSettings.apiKey,
        aiSettings.providerMode
      );
      setStatus({ ok: res.ok, latencyMs: res.latencyMs, error: res.error });
      setModels(res.models);
      if (res.ok && res.models.length > 0 && !aiSettings.defaultModel) {
        onUpdateAiSettings({ defaultModel: res.models[0].id });
      }
    } catch (err) {
      setStatus({
        ok: false,
        latencyMs: 0,
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setTesting(false);
    }
  }, [
    aiSettings.baseUrl,
    aiSettings.apiKey,
    aiSettings.providerMode,
    aiSettings.defaultModel,
    onUpdateAiSettings,
  ]);

  useEffect(() => {
    void testAndFetch();
  }, [aiSettings.baseUrl, aiSettings.providerMode]);

  const patchParams = (partial: Partial<AiGenParams>) => {
    onUpdateAiSettings({
      defaultParams: { ...aiSettings.defaultParams, ...partial },
    });
  };

  const p = aiSettings.defaultParams;
  const saveCurrentPreset = () => {
    const name = presetName.trim();
    if (!name) return;
    const id = editingPresetId || `preset-${Date.now()}`;
    const preset = { id, name, params: { ...p } };
    const next = editingPresetId
      ? aiSettings.parameterPresets.map((item) => item.id === id ? preset : item)
      : [...aiSettings.parameterPresets, preset];
    onUpdateAiSettings({ parameterPresets: next, defaultPresetId: id });
    setPresetName("");
    setEditingPresetId("");
  };

  return (
    <div className="space-y-6">
      {/* Provider Presets */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <span
            className="font-mono-tech text-[10px] uppercase tracking-[0.16em]"
            style={{ color: "var(--ink-muted)" }}
          >
            PROVIDER PRESET
          </span>
          <span
            className="font-mono-tech text-[9.5px]"
            style={{ color: "var(--ink-faint)" }}
          >
            OPENAI-COMPATIBLE + OLLAMA
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {AI_PROVIDER_PRESETS.map((preset) => {
            const active =
              aiSettings.providerMode === preset.providerMode &&
              aiSettings.baseUrl.replace(/\/+$/, "") ===
                preset.baseUrl.replace(/\/+$/, "");
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() =>
                  onUpdateAiSettings({
                    providerMode: preset.providerMode,
                    baseUrl: preset.baseUrl,
                  })
                }
                className="p-2.5 rounded-[2px] border text-left hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                style={{
                  borderColor: active ? "var(--accent)" : "var(--rule-strong)",
                  backgroundColor: active ? "var(--accent-soft)" : "var(--bg-surface)",
                }}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span
                    className="text-[11.5px] font-normal truncate"
                    style={{
                      color: active ? "var(--accent)" : "var(--ink-primary)",
                    }}
                  >
                    {preset.label}
                  </span>
                  <span
                    className="font-jp-display text-[9px] shrink-0"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    {preset.jpLabel}
                  </span>
                </div>
                <div
                  className="text-[10px] font-light mt-1 line-clamp-2"
                  style={{ color: "var(--ink-muted)" }}
                >
                  {preset.note}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Endpoint & Credentials */}
      <section
        className="p-4 border rounded-[2px] space-y-4"
        style={{
          borderColor: "var(--rule)",
          backgroundColor: "var(--bg-surface)",
        }}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Sparkles
              className="w-3.5 h-3.5 stroke-[1.35]"
              style={{ color: "var(--accent)" }}
            />
            <span
              className="font-mono-tech text-[11px] uppercase tracking-[0.14em]"
              style={{ color: "var(--ink-primary)" }}
            >
              ENDPOINT &amp; PROTOCOL
            </span>
          </div>

          <div className="flex items-center gap-2">
            {status && (
              <span
                className="font-mono-tech text-[9.5px] px-1.5 py-[1px] rounded-[2px]"
                style={{
                  backgroundColor: status.ok
                    ? "var(--bg-active)"
                    : "var(--accent-soft)",
                  color: status.ok ? "var(--ink-secondary)" : "var(--accent)",
                }}
              >
                {status.ok
                  ? `CONNECTED · ${models.length} MODELS · ${status.latencyMs}ms`
                  : "UNREACHABLE"}
              </span>
            )}
            <button
              type="button"
              onClick={() => void testAndFetch()}
              disabled={testing}
              className="h-7 px-2.5 rounded-[2px] border flex items-center gap-1.5 text-[10.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-40"
              style={{
                borderColor: "var(--rule-strong)",
                color: "var(--ink-secondary)",
              }}
            >
              <RefreshCw
                className={`w-3 h-3 stroke-[1.35] ${testing ? "animate-spin" : ""}`}
              />
              <span>Test &amp; Refresh</span>
            </button>
          </div>
        </div>

        {/* Protocol Mode */}
        <div className="space-y-1.5">
          <label
            className="block text-[10.5px] font-light"
            style={{ color: "var(--ink-muted)" }}
          >
            API Protocol Mode
          </label>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                {
                  id: "ollama",
                  label: "Ollama Native",
                  desc: "Real num_ctx, top_k, think",
                },
                {
                  id: "openai",
                  label: "OpenAI Standard",
                  desc: "Strict /v1/chat/completions",
                },
                {
                  id: "openai-extended",
                  label: "OpenAI Extended",
                  desc: "LM Studio / OpenRouter / vLLM",
                },
              ] as { id: AiProviderMode; label: string; desc: string }[]
            ).map((m) => {
              const active = aiSettings.providerMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onUpdateAiSettings({ providerMode: m.id })}
                  className="px-2.5 py-2 rounded-[2px] border text-left cursor-pointer transition-colors"
                  style={{
                    borderColor: active ? "var(--ink-primary)" : "var(--rule-strong)",
                    backgroundColor: active ? "var(--ink-primary)" : "var(--bg-elevated)",
                    color: active ? "var(--bg-canvas)" : "var(--ink-secondary)",
                  }}
                >
                  <div className="text-[11px] font-normal">{m.label}</div>
                  <div className="text-[9.5px] opacity-75 truncate mt-0.5">
                    {m.desc}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Base URL */}
        <div className="space-y-1">
          <label
            className="block text-[10.5px] font-light"
            style={{ color: "var(--ink-muted)" }}
          >
            Base URL
          </label>
          <input
            type="text"
            value={aiSettings.baseUrl}
            onChange={(e) => onUpdateAiSettings({ baseUrl: e.target.value })}
            placeholder="http://localhost:11434/v1"
            className="w-full h-8 px-2.5 rounded-[2px] border font-mono-tech text-[11.5px] font-light outline-none placeholder:text-[var(--ink-faint)]"
            style={{
              borderColor: "var(--rule-strong)",
              backgroundColor: "var(--bg-elevated)",
              color: "var(--ink-primary)",
            }}
          />
        </div>

        {/* API Key */}
        <div className="space-y-1">
          <label
            className="block text-[10.5px] font-light"
            style={{ color: "var(--ink-muted)" }}
          >
            API Key (optional for local Ollama / LM Studio)
          </label>
          <div className="flex items-center gap-1.5">
            <input
              type={showKey ? "text" : "password"}
              value={aiSettings.apiKey}
              onChange={(e) => onUpdateAiSettings({ apiKey: e.target.value })}
              placeholder="sk-..."
              className="flex-1 h-8 px-2.5 rounded-[2px] border font-mono-tech text-[11.5px] font-light outline-none placeholder:text-[var(--ink-faint)]"
              style={{
                borderColor: "var(--rule-strong)",
                backgroundColor: "var(--bg-elevated)",
                color: "var(--ink-primary)",
              }}
            />
            <button
              type="button"
              onClick={() => setShowKey((v) => !v)}
              className="w-8 h-8 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{
                borderColor: "var(--rule-strong)",
                color: "var(--ink-muted)",
              }}
              title={showKey ? "Hide API Key" : "Show API Key"}
            >
              {showKey ? (
                <EyeOff className="w-3.5 h-3.5 stroke-[1.3]" />
              ) : (
                <Eye className="w-3.5 h-3.5 stroke-[1.3]" />
              )}
            </button>
          </div>
        </div>

        {status && !status.ok && status.error && (
          <div
            className="p-2.5 rounded-[2px] border font-mono-tech text-[10.5px]"
            style={{
              borderColor: "var(--accent)",
              backgroundColor: "var(--accent-soft)",
              color: "var(--accent)",
            }}
          >
            {status.error}
          </div>
        )}

        {/* Default Model Dropdown */}
        <div className="space-y-1.5" ref={modelMenuRef}>
          <div className="flex items-center justify-between">
            <label
              className="block text-[10.5px] font-light"
              style={{ color: "var(--ink-muted)" }}
            >
              Default Model
            </label>
            {models.length > 0 && (
              <span
                className="font-mono-tech text-[9px]"
                style={{ color: "var(--ink-faint)" }}
              >
                {models.length} AVAILABLE
              </span>
            )}
          </div>

          <div className="relative">
            {(() => {
              const activeModelInfo = models.find((m) => m.id === aiSettings.defaultModel);
              const activeMeta = activeModelInfo
                ? [
                    activeModelInfo.parameterSize,
                    activeModelInfo.quantization,
                    formatSizeBytes(activeModelInfo.sizeBytes),
                  ]
                    .filter(Boolean)
                    .join(" · ")
                : "";
              return (
                <button
                  type="button"
                  aria-haspopup="listbox"
                  aria-expanded={modelMenuOpen}
                  onClick={() => setModelMenuOpen((v) => !v)}
                  className="w-full h-8 px-2.5 rounded-[2px] border flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                  style={{
                    borderColor: modelMenuOpen ? "var(--accent)" : "var(--rule-strong)",
                    backgroundColor: "var(--bg-elevated)",
                    color: aiSettings.defaultModel
                      ? "var(--ink-primary)"
                      : "var(--ink-faint)",
                  }}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span className="font-mono-tech text-[11.5px] font-light truncate">
                      {aiSettings.defaultModel || "Select a default model…"}
                    </span>
                    {activeMeta && (
                      <span
                        className="font-mono-tech text-[9.5px] shrink-0"
                        style={{ color: "var(--ink-faint)" }}
                      >
                        {activeMeta}
                      </span>
                    )}
                  </span>
                  <ChevronDown
                    className="w-3.5 h-3.5 stroke-[1.4] shrink-0 transition-transform duration-150"
                    style={{
                      color: "var(--ink-muted)",
                      transform: modelMenuOpen ? "rotate(180deg)" : "rotate(0deg)",
                    }}
                  />
                </button>
              );
            })()}

            {modelMenuOpen && (
              <div
                role="listbox"
                className="aterves-modal absolute left-0 right-0 top-[calc(100%+4px)] z-40 border rounded-[2px] overflow-hidden backdrop-blur-xl"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--rule-strong)",
                  boxShadow: "0 12px 30px rgba(0,0,0,0.22)",
                }}
              >
                {models.length > 0 ? (
                  <div className="max-h-[220px] overflow-y-auto py-1">
                    {models.map((m) => {
                      const selected = aiSettings.defaultModel === m.id;
                      const meta = [
                        m.parameterSize,
                        m.quantization,
                        formatSizeBytes(m.sizeBytes),
                      ]
                        .filter(Boolean)
                        .join(" · ");
                      return (
                        <button
                          key={m.id}
                          type="button"
                          role="option"
                          aria-selected={selected}
                          onClick={() => {
                            onUpdateAiSettings({ defaultModel: m.id });
                            setModelMenuOpen(false);
                          }}
                          className="w-full px-2.5 h-8 flex items-center justify-between gap-3 text-left hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                          style={{
                            backgroundColor: selected ? "var(--bg-active)" : "transparent",
                            color: selected ? "var(--ink-primary)" : "var(--ink-secondary)",
                          }}
                        >
                          <span className="font-mono-tech text-[11px] truncate">
                            {m.id}
                          </span>
                          <span className="flex items-center gap-2 shrink-0">
                            {meta && (
                              <span
                                className="font-mono-tech text-[9.5px]"
                                style={{ color: "var(--ink-faint)" }}
                              >
                                {meta}
                              </span>
                            )}
                            {selected && (
                              <Check
                                className="w-3 h-3 stroke-[1.6]"
                                style={{ color: "var(--accent)" }}
                              />
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div
                    className="px-3 py-2.5 font-mono-tech text-[10px]"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    No models fetched yet — click Test &amp; Refresh or enter a model ID below.
                  </div>
                )}

                <div
                  className="p-2 border-t flex items-center gap-1.5"
                  style={{
                    borderColor: "var(--rule)",
                    backgroundColor: "var(--bg-surface)",
                  }}
                >
                  <input
                    type="text"
                    value={aiSettings.defaultModel}
                    onChange={(e) =>
                      onUpdateAiSettings({ defaultModel: e.target.value })
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Enter") setModelMenuOpen(false);
                    }}
                    placeholder="Custom model ID (e.g. qwen3.5:9b)"
                    className="flex-1 h-7 px-2 rounded-[2px] border font-mono-tech text-[10.5px] font-light outline-none placeholder:text-[var(--ink-faint)]"
                    style={{
                      borderColor: "var(--rule-strong)",
                      backgroundColor: "var(--bg-elevated)",
                      color: "var(--ink-primary)",
                    }}
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Personalization & Instructions */}
      <section
        className="p-4 border rounded-[2px] space-y-4"
        style={{
          borderColor: "var(--rule)",
          backgroundColor: "var(--bg-surface)",
        }}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <User
              className="w-3.5 h-3.5 stroke-[1.35]"
              style={{ color: "var(--accent)" }}
            />
            <span
              className="font-mono-tech text-[11px] uppercase tracking-[0.14em]"
              style={{ color: "var(--ink-primary)" }}
            >
              PERSONALIZATION &amp; INSTRUCTIONS
            </span>
          </div>
          <button
            type="button"
            onClick={() =>
              onUpdateAiSettings({
                defaultSystemPrompt: DEFAULT_AI_SETTINGS.defaultSystemPrompt,
                customInstruction: "",
                userNickname: "",
                userOccupation: "",
                userAbout: "",
                includeAtervesContext: false,
              })
            }
            className="h-6 px-2 rounded-[2px] border flex items-center gap-1 font-mono-tech text-[9.5px] hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{
              borderColor: "var(--rule-strong)",
              color: "var(--ink-muted)",
            }}
          >
            <RotateCcw className="w-2.5 h-2.5 stroke-[1.35]" />
            <span>RESET</span>
          </button>
        </div>

        {/* System Prompt */}
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <label
              className="block text-[10.5px] font-light"
              style={{ color: "var(--ink-muted)" }}
            >
              System Prompt
            </label>
            <span
              className="font-mono-tech text-[9px]"
              style={{ color: "var(--ink-faint)" }}
            >
              BASE ROLE
            </span>
          </div>
          <textarea
            value={aiSettings.defaultSystemPrompt}
            onChange={(e) =>
              onUpdateAiSettings({ defaultSystemPrompt: e.target.value })
            }
            rows={3}
            placeholder="Core assistant role and baseline behavior..."
            className="w-full p-2.5 rounded-[2px] border text-[11.5px] font-light leading-relaxed outline-none resize-y select-text placeholder:text-[var(--ink-faint)]"
            style={{
              borderColor: "var(--rule-strong)",
              backgroundColor: "var(--bg-elevated)",
              color: "var(--ink-primary)",
            }}
          />
        </div>

        {/* Custom Instruction (User to AI) */}
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <label
              className="block text-[10.5px] font-light"
              style={{ color: "var(--ink-muted)" }}
            >
              Custom Instruction
            </label>
            <span
              className="font-mono-tech text-[9px]"
              style={{ color: "var(--ink-faint)" }}
            >
              HOW AI SHOULD RESPOND
            </span>
          </div>
          <textarea
            value={aiSettings.customInstruction}
            onChange={(e) =>
              onUpdateAiSettings({ customInstruction: e.target.value })
            }
            rows={3}
            placeholder="Tone, response style, formatting preferences, language rules..."
            className="w-full p-2.5 rounded-[2px] border text-[11.5px] font-light leading-relaxed outline-none resize-y select-text placeholder:text-[var(--ink-faint)]"
            style={{
              borderColor: "var(--rule-strong)",
              backgroundColor: "var(--bg-elevated)",
              color: "var(--ink-primary)",
            }}
          />
        </div>

        {/* Nickname & Occupation */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t" style={{ borderColor: "var(--rule)" }}>
          <div className="space-y-1 pt-2">
            <label
              className="block text-[10.5px] font-light"
              style={{ color: "var(--ink-muted)" }}
            >
              Nickname
            </label>
            <input
              type="text"
              value={aiSettings.userNickname}
              onChange={(e) =>
                onUpdateAiSettings({ userNickname: e.target.value })
              }
              placeholder="What should the AI call you?"
              className="w-full h-8 px-2.5 rounded-[2px] border text-[11.5px] font-light outline-none select-text placeholder:text-[var(--ink-faint)]"
              style={{
                borderColor: "var(--rule-strong)",
                backgroundColor: "var(--bg-elevated)",
                color: "var(--ink-primary)",
              }}
            />
          </div>

          <div className="space-y-1 pt-2">
            <label
              className="block text-[10.5px] font-light"
              style={{ color: "var(--ink-muted)" }}
            >
              Occupation
            </label>
            <input
              type="text"
              value={aiSettings.userOccupation}
              onChange={(e) =>
                onUpdateAiSettings({ userOccupation: e.target.value })
              }
              placeholder="e.g. Developer, Designer, Student..."
              className="w-full h-8 px-2.5 rounded-[2px] border text-[11.5px] font-light outline-none select-text placeholder:text-[var(--ink-faint)]"
              style={{
                borderColor: "var(--rule-strong)",
                backgroundColor: "var(--bg-elevated)",
                color: "var(--ink-primary)",
              }}
            />
          </div>
        </div>

        {/* More About You */}
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <label
              className="block text-[10.5px] font-light"
              style={{ color: "var(--ink-muted)" }}
            >
              More about you
            </label>
            <span
              className="font-mono-tech text-[9px]"
              style={{ color: "var(--ink-faint)" }}
            >
              USER CONTEXT
            </span>
          </div>
          <textarea
            value={aiSettings.userAbout}
            onChange={(e) =>
              onUpdateAiSettings({ userAbout: e.target.value })
            }
            rows={3}
            placeholder="Interests, current projects, preferred tech stack, hardware, or anything else the AI should keep in mind..."
            className="w-full p-2.5 rounded-[2px] border text-[11.5px] font-light leading-relaxed outline-none resize-y select-text placeholder:text-[var(--ink-faint)]"
            style={{
              borderColor: "var(--rule-strong)",
              backgroundColor: "var(--bg-elevated)",
              color: "var(--ink-primary)",
            }}
          />
        </div>

        {/* Include Aterves Modules Context Toggle */}
        <div
          className="flex items-center justify-between gap-4 pt-3 border-t"
          style={{ borderColor: "var(--rule)" }}
        >
          <div>
            <div className="text-[11.5px] font-normal" style={{ color: "var(--ink-primary)" }}>
              Include Aterves Modules Context
            </div>
            <div className="text-[10px] font-light" style={{ color: "var(--ink-muted)" }}>
              Share a compact summary of active Aterves modules (PLG.01–PLG.13) with the AI
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              onUpdateAiSettings({
                includeAtervesContext: !aiSettings.includeAtervesContext,
              })
            }
            className="h-7 px-3 rounded-[2px] border font-mono-tech text-[10px] tracking-[0.1em] cursor-pointer shrink-0"
            style={{
              backgroundColor: aiSettings.includeAtervesContext
                ? "var(--accent)"
                : "var(--bg-elevated)",
              borderColor: aiSettings.includeAtervesContext
                ? "var(--accent)"
                : "var(--rule-strong)",
              color: aiSettings.includeAtervesContext
                ? "var(--accent-ink)"
                : "var(--ink-muted)",
            }}
          >
            {aiSettings.includeAtervesContext ? "ON" : "OFF"}
          </button>
        </div>

        {/* Background Auto-Tag Code Files Toggle */}
        <div
          className="flex items-center justify-between gap-4 pt-3 border-t"
          style={{ borderColor: "var(--rule)" }}
        >
          <div>
            <div className="text-[11.5px] font-normal" style={{ color: "var(--ink-primary)" }}>
              Include Code Files in Auto-Tagging
            </div>
            <div className="text-[10px] font-light" style={{ color: "var(--ink-muted)" }}>
              Off by default so background tagging focuses on documents &amp; images (enable per workspace in Settings → Workspaces)
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              onUpdateAiSettings({
                autoTagIncludeCode: !aiSettings.autoTagIncludeCode,
              })
            }
            className="h-7 px-3 rounded-[2px] border font-mono-tech text-[10px] tracking-[0.1em] cursor-pointer shrink-0"
            style={{
              backgroundColor: aiSettings.autoTagIncludeCode
                ? "var(--accent)"
                : "var(--bg-elevated)",
              borderColor: aiSettings.autoTagIncludeCode
                ? "var(--accent)"
                : "var(--rule-strong)",
              color: aiSettings.autoTagIncludeCode
                ? "var(--accent-ink)"
                : "var(--ink-muted)",
            }}
          >
            {aiSettings.autoTagIncludeCode ? "ON" : "OFF"}
          </button>
        </div>
      </section>

      <section className="p-4 border rounded-[2px] space-y-3" style={{ borderColor: "var(--rule)", backgroundColor: "var(--bg-surface)" }}>
        <div className="font-mono-tech text-[11px] uppercase tracking-[0.14em]">AI TOOL ACCESS</div>
        <p className="text-xs" style={{ color: "var(--ink-muted)" }}>Enabled tools are sent with AI requests when the chat Tools switch is on.</p>
        {ATERVES_AI_TOOLS.map((tool) => {
          const name = tool.function.name;
          const enabled = aiSettings.enabledTools.includes(name);
          return (
            <label
              key={name}
              className="flex items-center justify-between gap-3 py-2 border-t cursor-pointer"
              style={{ borderColor: "var(--rule)" }}
            >
              <span>
                <span className="block text-xs">{name}</span>
                <span className="text-[10px]" style={{ color: "var(--ink-muted)" }}>
                  {tool.function.description}
                </span>
              </span>
              <Checkbox
                checked={enabled}
                onChange={(e) =>
                  onUpdateAiSettings({
                    enabledTools: e.target.checked
                      ? [...aiSettings.enabledTools, name]
                      : aiSettings.enabledTools.filter((item) => item !== name),
                  })
                }
              />
            </label>
          );
        })}
      </section>

      {/* Default Generation Parameters */}
      <section
        className="p-4 border rounded-[2px] space-y-4"
        style={{
          borderColor: "var(--rule)",
          backgroundColor: "var(--bg-surface)",
        }}
      >
        <div className="flex items-center justify-between">
          <span
            className="font-mono-tech text-[11px] uppercase tracking-[0.14em]"
            style={{ color: "var(--ink-primary)" }}
          >
            PARAMETER PRESETS
          </span>
          <button
            type="button"
            onClick={() =>
              onUpdateAiSettings({
                defaultParams: { ...DEFAULT_AI_GEN_PARAMS },
              })
            }
            className="h-6 px-2 rounded-[2px] border flex items-center gap-1 font-mono-tech text-[9.5px] hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{
              borderColor: "var(--rule-strong)",
              color: "var(--ink-muted)",
            }}
          >
            <RotateCcw className="w-2.5 h-2.5 stroke-[1.35]" />
            <span>RESET</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Dropdown
            variant="field"
            size="sm"
            fullWidth={false}
            value=""
            placeholder="Choose saved preset"
            options={aiSettings.parameterPresets.map((preset) => ({
              value: preset.id,
              label: `${preset.name}${preset.id === aiSettings.defaultPresetId ? " (default)" : ""}`,
            }))}
            onChange={(val) => {
              const preset = aiSettings.parameterPresets.find((item) => item.id === val);
              if (preset) onUpdateAiSettings({ defaultParams: preset.params, defaultPresetId: preset.id });
            }}
          />
          <Input
            size="sm"
            className="w-40"
            placeholder="Preset name"
            value={presetName}
            onChange={(e) => setPresetName(e.target.value)}
          />
          <button type="button" onClick={saveCurrentPreset} disabled={!presetName.trim()} className="h-8 px-2 border rounded-[2px] text-xs disabled:opacity-40"><Plus className="inline w-3 h-3 mr-1"/>{editingPresetId ? "Update preset" : "Save current"}</button>
          {aiSettings.parameterPresets.map((preset) => <span key={preset.id} className="inline-flex items-center gap-1 text-xs border rounded px-1.5 py-1">{preset.name}<button title="Set as default" onClick={() => onUpdateAiSettings({ defaultPresetId: preset.id, defaultParams: preset.params })}>★</button><button title="Edit preset" onClick={() => { setPresetName(preset.name); setEditingPresetId(preset.id); onUpdateAiSettings({ defaultParams: preset.params, defaultPresetId: preset.id }); }}>✎</button><button title="Delete preset" onClick={() => onUpdateAiSettings({ parameterPresets: aiSettings.parameterPresets.filter((item) => item.id !== preset.id), defaultPresetId: aiSettings.defaultPresetId === preset.id ? "" : aiSettings.defaultPresetId })}><Trash2 className="w-3 h-3"/></button></span>)}
        </div>

        {/* Built-in sampling presets */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span
              className="text-[10.5px] font-light"
              style={{ color: "var(--ink-muted)" }}
            >
              Qwen 3.5 Sampling Presets
            </span>
            <span
              className="font-mono-tech text-[9px]"
              style={{ color: "var(--ink-faint)" }}
            >
              OFFICIAL MODEL CARDS
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {QWEN35_PRESETS.map((preset) => {
              const active = isPresetActive(p, preset);
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => patchParams(preset.patch)}
                  className="px-2.5 py-2 rounded-[2px] border text-left cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                  style={{
                    backgroundColor: active
                      ? "var(--accent-soft)"
                      : "var(--bg-elevated)",
                    borderColor: active ? "var(--accent)" : "var(--rule-strong)",
                  }}
                >
                  <div
                    className="text-[11px] font-normal leading-tight truncate"
                    style={{
                      color: active ? "var(--accent)" : "var(--ink-primary)",
                    }}
                  >
                    {preset.label}
                  </div>
                  <div
                    className="font-mono-tech text-[9px] mt-0.5 truncate"
                    style={{
                      color: active ? "var(--accent)" : "var(--ink-faint)",
                    }}
                  >
                    {preset.meta}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Grid of Numeric Defaults */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <label
              className="block text-[10px] font-light mb-1"
              style={{ color: "var(--ink-muted)" }}
            >
              Temperature
            </label>
            <input
              type="number"
              step={0.05}
              min={0}
              max={2}
              value={p.temperature}
              onChange={(e) => patchParams({ temperature: Number(e.target.value) })}
              className="w-full h-7 px-2 rounded-[2px] border font-mono-tech text-[11px] outline-none"
              style={{
                borderColor: "var(--rule-strong)",
                backgroundColor: "var(--bg-elevated)",
                color: "var(--ink-primary)",
              }}
            />
          </div>

          <div>
            <label
              className="block text-[10px] font-light mb-1"
              style={{ color: "var(--ink-muted)" }}
            >
              Top P
            </label>
            <input
              type="number"
              step={0.05}
              min={0}
              max={1}
              value={p.topP}
              onChange={(e) => patchParams({ topP: Number(e.target.value) })}
              className="w-full h-7 px-2 rounded-[2px] border font-mono-tech text-[11px] outline-none"
              style={{
                borderColor: "var(--rule-strong)",
                backgroundColor: "var(--bg-elevated)",
                color: "var(--ink-primary)",
              }}
            />
          </div>

          <div>
            <label
              className="block text-[10px] font-light mb-1"
              style={{ color: "var(--ink-muted)" }}
            >
              Top K
            </label>
            <input
              type="number"
              step={1}
              min={0}
              max={100}
              value={p.topK}
              onChange={(e) => patchParams({ topK: Math.max(0, Math.round(Number(e.target.value))) })}
              className="w-full h-7 px-2 rounded-[2px] border font-mono-tech text-[11px] outline-none"
              style={{
                borderColor: "var(--rule-strong)",
                backgroundColor: "var(--bg-elevated)",
                color: "var(--ink-primary)",
              }}
            />
          </div>

          <div>
            <label
              className="block text-[10px] font-light mb-1"
              style={{ color: "var(--ink-muted)" }}
            >
              Min P
            </label>
            <input
              type="number"
              step={0.02}
              min={0}
              max={1}
              value={p.minP}
              onChange={(e) => patchParams({ minP: Number(e.target.value) })}
              className="w-full h-7 px-2 rounded-[2px] border font-mono-tech text-[11px] outline-none"
              style={{
                borderColor: "var(--rule-strong)",
                backgroundColor: "var(--bg-elevated)",
                color: "var(--ink-primary)",
              }}
            />
          </div>

          <div>
            <label
              className="block text-[10px] font-light mb-1"
              style={{ color: "var(--ink-muted)" }}
            >
              Max Tokens (0 = auto)
            </label>
            <input
              type="number"
              step={256}
              min={0}
              max={32768}
              value={p.maxTokens}
              onChange={(e) =>
                patchParams({ maxTokens: Math.max(0, Math.round(Number(e.target.value))) })
              }
              className="w-full h-7 px-2 rounded-[2px] border font-mono-tech text-[11px] outline-none"
              style={{
                borderColor: "var(--rule-strong)",
                backgroundColor: "var(--bg-elevated)",
                color: "var(--ink-primary)",
              }}
            />
          </div>

          <div>
            <label
              className="block text-[10px] font-light mb-1"
              style={{ color: "var(--ink-muted)" }}
            >
              Repeat Penalty
            </label>
            <input
              type="number"
              step={0.05}
              min={0.5}
              max={2}
              value={p.repeatPenalty}
              onChange={(e) => patchParams({ repeatPenalty: Number(e.target.value) })}
              className="w-full h-7 px-2 rounded-[2px] border font-mono-tech text-[11px] outline-none"
              style={{
                borderColor: "var(--rule-strong)",
                backgroundColor: "var(--bg-elevated)",
                color: "var(--ink-primary)",
              }}
            />
          </div>

          <div>
            <label
              className="block text-[10px] font-light mb-1"
              style={{ color: "var(--ink-muted)" }}
            >
              Presence Penalty
            </label>
            <input
              type="number"
              step={0.1}
              min={-2}
              max={2}
              value={p.presencePenalty}
              onChange={(e) => patchParams({ presencePenalty: Number(e.target.value) })}
              className="w-full h-7 px-2 rounded-[2px] border font-mono-tech text-[11px] outline-none"
              style={{
                borderColor: "var(--rule-strong)",
                backgroundColor: "var(--bg-elevated)",
                color: "var(--ink-primary)",
              }}
            />
          </div>

          <div>
            <label
              className="block text-[10px] font-light mb-1"
              style={{ color: "var(--ink-muted)" }}
            >
              Frequency Penalty
            </label>
            <input
              type="number"
              step={0.1}
              min={-2}
              max={2}
              value={p.frequencyPenalty}
              onChange={(e) => patchParams({ frequencyPenalty: Number(e.target.value) })}
              className="w-full h-7 px-2 rounded-[2px] border font-mono-tech text-[11px] outline-none"
              style={{
                borderColor: "var(--rule-strong)",
                backgroundColor: "var(--bg-elevated)",
                color: "var(--ink-primary)",
              }}
            />
          </div>
        </div>

        {/* Context Length (num_ctx) */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label
              className="text-[10.5px] font-light"
              style={{ color: "var(--ink-muted)" }}
            >
              Context Window (Ollama num_ctx)
            </label>
            <span
              className="font-mono-tech text-[10.5px]"
              style={{ color: "var(--ink-primary)" }}
            >
              {p.numCtx.toLocaleString()} tokens
            </span>
          </div>
          <div className="grid grid-cols-6 gap-1.5">
            {CTX_PRESETS.map((n) => {
              const active = p.numCtx === n;
              return (
                <button
                  key={n}
                  type="button"
                  onClick={() => patchParams({ numCtx: n })}
                  className="h-7 rounded-[2px] border font-mono-tech text-[10px] cursor-pointer transition-colors"
                  style={{
                    backgroundColor: active ? "var(--ink-primary)" : "var(--bg-elevated)",
                    borderColor: active ? "var(--ink-primary)" : "var(--rule-strong)",
                    color: active ? "var(--bg-canvas)" : "var(--ink-muted)",
                  }}
                >
                  {Math.round(n / 1024)}K
                </button>
              );
            })}
          </div>
        </div>

        {/* Thinking + Keep Alive */}
        <div className="flex items-center justify-between gap-4 pt-2 border-t" style={{ borderColor: "var(--rule)" }}>
          <div>
            <div className="text-[11.5px] font-normal" style={{ color: "var(--ink-primary)" }}>
              Enable Thinking by Default
            </div>
            <div className="text-[10px] font-light" style={{ color: "var(--ink-muted)" }}>
              Shows collapsible reasoning trace on thinking models like Qwen 3.5
            </div>
          </div>
          <button
            type="button"
            onClick={() => patchParams({ think: !p.think })}
            className="h-7 px-3 rounded-[2px] border font-mono-tech text-[10px] tracking-[0.1em] cursor-pointer"
            style={{
              backgroundColor: p.think ? "var(--accent)" : "var(--bg-elevated)",
              borderColor: p.think ? "var(--accent)" : "var(--rule-strong)",
              color: p.think ? "var(--accent-ink)" : "var(--ink-muted)",
            }}
          >
            {p.think ? "ON" : "OFF"}
          </button>
        </div>
      </section>
    </div>
  );
}
