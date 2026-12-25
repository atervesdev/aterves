import { useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Star,
  Trash2,
} from "lucide-react";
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
import { Dropdown, Input } from "../../ui";
import type { RequestedSubTab } from "../SettingsView";
import {
  SettingRow,
  SettingSection,
  SettingSegment,
  SettingsSubTabs,
  SettingSwitch,
  StatusDot,
} from "./SettingsPrimitives";

type AiSubTab = "connection" | "personalization" | "tools" | "parameters";

interface AiPageProps {
  requestedSubTab?: RequestedSubTab;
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

const PROTOCOL_DESC: Record<AiProviderMode, string> = {
  ollama: "Native Ollama API with full num_ctx, top_k, and thinking support.",
  openai: "Strict OpenAI-compatible /v1/chat/completions endpoint.",
  "openai-extended": "Extended OpenAI parameters for LM Studio, OpenRouter, or vLLM.",
};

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

export function AiPage({
  requestedSubTab,
  aiSettings,
  onUpdateAiSettings,
}: AiPageProps) {
  const [subTab, setSubTab] = useState<AiSubTab>("connection");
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
    if (
      requestedSubTab?.tab === "connection" ||
      requestedSubTab?.tab === "personalization" ||
      requestedSubTab?.tab === "tools" ||
      requestedSubTab?.tab === "parameters"
    ) {
      setSubTab(requestedSubTab.tab);
    }
  }, [requestedSubTab]);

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
      ? aiSettings.parameterPresets.map((item) =>
          item.id === id ? preset : item
        )
      : [...aiSettings.parameterPresets, preset];
    onUpdateAiSettings({ parameterPresets: next, defaultPresetId: id });
    setPresetName("");
    setEditingPresetId("");
  };

  const activeModelInfo = models.find((m) => m.id === aiSettings.defaultModel);
  const activeModelMeta = activeModelInfo
    ? [
        activeModelInfo.parameterSize,
        activeModelInfo.quantization,
        formatSizeBytes(activeModelInfo.sizeBytes),
      ]
        .filter(Boolean)
        .join(" · ")
    : "";

  const allToolNames = ATERVES_AI_TOOLS.map((t) => t.function.name);

  return (
    <div>
      <SettingsSubTabs<AiSubTab>
        activeTab={subTab}
        onChange={setSubTab}
        tabs={[
          { id: "connection", label: "Connection" },
          { id: "personalization", label: "Personalization" },
          {
            id: "tools",
            label: "Tools",
            count: `${aiSettings.enabledTools.length}/${ATERVES_AI_TOOLS.length}`,
          },
          { id: "parameters", label: "Parameters" },
        ]}
      />

      {subTab === "connection" && (
        <div className="space-y-6">
          {/* Compact Provider Preset Chips */}
          <SettingSection
            title="Provider Preset"
            description="Select a preset to fill the protocol and endpoint URL automatically."
            padded
          >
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
                    title={preset.note}
                    onClick={() =>
                      onUpdateAiSettings({
                        providerMode: preset.providerMode,
                        baseUrl: preset.baseUrl,
                      })
                    }
                    className="px-3 py-2 border text-left hover:bg-[var(--bg-hover)] cursor-pointer transition-colors flex items-center justify-between gap-2"
                    style={{
                      borderRadius: "var(--ui-radius, 2px)",
                      borderColor: active ? "var(--accent)" : "var(--rule)",
                      backgroundColor: active
                        ? "var(--accent-soft)"
                        : "var(--bg-canvas)",
                    }}
                  >
                    <div className="min-w-0">
                      <div
                        className="text-[12px] truncate"
                        style={{
                          color: active
                            ? "var(--accent)"
                            : "var(--ink-primary)",
                          fontWeight: active ? 450 : 350,
                        }}
                      >
                        {preset.label}
                      </div>
                      <div
                        className="text-[10px] font-light truncate"
                        style={{ color: "var(--ink-faint)" }}
                      >
                        {preset.note}
                      </div>
                    </div>
                    {active && (
                      <Check
                        className="w-3.5 h-3.5 stroke-[2] shrink-0"
                        style={{ color: "var(--accent)" }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </SettingSection>

          {/* Endpoint, Protocol & Model */}
          <SettingSection
            title="Endpoint & Model"
            action={
              <div className="flex items-center gap-3">
                {status && (
                  <StatusDot
                    tone={status.ok ? "ok" : "warn"}
                    label={
                      status.ok
                        ? `Connected · ${models.length} models · ${status.latencyMs}ms`
                        : "Unreachable"
                    }
                  />
                )}
                <button
                  type="button"
                  onClick={() => void testAndFetch()}
                  disabled={testing}
                  className="h-7 px-2.5 border flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-40"
                  style={{
                    borderRadius: "var(--ui-radius, 2px)",
                    borderColor: "var(--rule-strong)",
                    backgroundColor: "var(--bg-surface)",
                    color: "var(--ink-secondary)",
                  }}
                >
                  <RefreshCw
                    className={`w-3 h-3 stroke-[1.35] ${
                      testing ? "animate-spin" : ""
                    }`}
                  />
                  <span>Test &amp; Refresh</span>
                </button>
              </div>
            }
          >
            <SettingRow
              label="API protocol"
              description={PROTOCOL_DESC[aiSettings.providerMode]}
              control={
                <SettingSegment<AiProviderMode>
                  size="xs"
                  value={aiSettings.providerMode}
                  onChange={(mode) => onUpdateAiSettings({ providerMode: mode })}
                  options={[
                    { value: "ollama", label: "Ollama" },
                    { value: "openai", label: "OpenAI" },
                    { value: "openai-extended", label: "Extended" },
                  ]}
                />
              }
            />

            <SettingRow
              label="Base URL"
              description="Local server or cloud OpenAI-compatible endpoint."
              control={
                <input
                  type="text"
                  value={aiSettings.baseUrl}
                  onChange={(e) =>
                    onUpdateAiSettings({ baseUrl: e.target.value })
                  }
                  placeholder="http://localhost:11434/v1"
                  className="w-[320px] max-w-full h-8 px-2.5 border font-mono-tech text-[11.5px] font-light outline-none placeholder:text-[var(--ink-faint)]"
                  style={{
                    borderRadius: "var(--ui-radius, 2px)",
                    borderColor: "var(--rule-strong)",
                    backgroundColor: "var(--bg-elevated)",
                    color: "var(--ink-primary)",
                  }}
                />
              }
            />

            <SettingRow
              label="API key"
              description="Optional for local Ollama or LM Studio servers."
              control={
                <div className="w-[320px] max-w-full flex items-center gap-1.5">
                  <input
                    type={showKey ? "text" : "password"}
                    value={aiSettings.apiKey}
                    onChange={(e) =>
                      onUpdateAiSettings({ apiKey: e.target.value })
                    }
                    placeholder="sk-..."
                    className="flex-1 min-w-0 h-8 px-2.5 border font-mono-tech text-[11.5px] font-light outline-none placeholder:text-[var(--ink-faint)]"
                    style={{
                      borderRadius: "var(--ui-radius, 2px)",
                      borderColor: "var(--rule-strong)",
                      backgroundColor: "var(--bg-elevated)",
                      color: "var(--ink-primary)",
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((v) => !v)}
                    className="w-8 h-8 border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                    style={{
                      borderRadius: "var(--ui-radius, 2px)",
                      borderColor: "var(--rule-strong)",
                      backgroundColor: "var(--bg-canvas)",
                      color: "var(--ink-muted)",
                    }}
                    title={showKey ? "Hide API Key" : "Show API Key"}
                  >
                    {showKey ? (
                      <EyeOff className="w-3.5 h-3.5 stroke-[1.35]" />
                    ) : (
                      <Eye className="w-3.5 h-3.5 stroke-[1.35]" />
                    )}
                  </button>
                </div>
              }
            />

            {status && !status.ok && status.error && (
              <div className="px-4 py-2.5">
                <div
                  className="p-2.5 border font-mono-tech text-[10.5px]"
                  style={{
                    borderRadius: "var(--ui-radius, 2px)",
                    borderColor: "var(--accent)",
                    backgroundColor: "var(--accent-soft)",
                    color: "var(--accent)",
                  }}
                >
                  {status.error}
                </div>
              </div>
            )}

            <SettingRow
              label="Default model"
              description={
                models.length > 0
                  ? `${models.length} models discovered from endpoint.`
                  : "Pick from discovered models or enter a custom model ID."
              }
              control={
                <div
                  className="relative w-[320px] max-w-full"
                  ref={modelMenuRef}
                >
                  <button
                    type="button"
                    aria-haspopup="listbox"
                    aria-expanded={modelMenuOpen}
                    onClick={() => setModelMenuOpen((v) => !v)}
                    className="w-full h-8 px-2.5 border flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                    style={{
                      borderRadius: "var(--ui-radius, 2px)",
                      borderColor: modelMenuOpen
                        ? "var(--accent)"
                        : "var(--rule-strong)",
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
                      {activeModelMeta && (
                        <span
                          className="font-mono-tech text-[9.5px] shrink-0"
                          style={{ color: "var(--ink-faint)" }}
                        >
                          {activeModelMeta}
                        </span>
                      )}
                    </span>
                    <ChevronDown
                      className="w-3.5 h-3.5 stroke-[1.4] shrink-0 transition-transform duration-150"
                      style={{
                        color: "var(--ink-muted)",
                        transform: modelMenuOpen
                          ? "rotate(180deg)"
                          : "rotate(0deg)",
                      }}
                    />
                  </button>

                  {modelMenuOpen && (
                    <div
                      role="listbox"
                      className="aterves-modal absolute left-0 right-0 top-[calc(100%+4px)] z-40 border overflow-hidden backdrop-blur-xl"
                      style={{
                        borderRadius: "var(--ui-radius, 2px)",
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
                                  backgroundColor: selected
                                    ? "var(--bg-active)"
                                    : "transparent",
                                  color: selected
                                    ? "var(--ink-primary)"
                                    : "var(--ink-secondary)",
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
                          No models fetched yet — click Test &amp; Refresh or
                          enter a model ID below.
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
                          className="flex-1 h-7 px-2 border font-mono-tech text-[10.5px] font-light outline-none placeholder:text-[var(--ink-faint)]"
                          style={{
                            borderRadius: "var(--ui-radius, 2px)",
                            borderColor: "var(--rule-strong)",
                            backgroundColor: "var(--bg-elevated)",
                            color: "var(--ink-primary)",
                          }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              }
            />
          </SettingSection>
        </div>
      )}

      {subTab === "personalization" && (
        <div className="space-y-6">
          <SettingSection
            title="Instructions"
            action={
              <button
                type="button"
                onClick={() =>
                  onUpdateAiSettings({
                    defaultSystemPrompt:
                      DEFAULT_AI_SETTINGS.defaultSystemPrompt,
                    customInstruction: "",
                    userNickname: "",
                    userOccupation: "",
                    userAbout: "",
                    includeAtervesContext: false,
                  })
                }
                className="h-7 px-2.5 border flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{
                  borderRadius: "var(--ui-radius, 2px)",
                  borderColor: "var(--rule-strong)",
                  backgroundColor: "var(--bg-surface)",
                  color: "var(--ink-muted)",
                }}
              >
                <RotateCcw className="w-3 h-3 stroke-[1.35]" />
                <span>Reset all</span>
              </button>
            }
          >
            <SettingRow
              vertical
              label="System prompt"
              description="Core assistant role and baseline behavior."
            >
              <textarea
                value={aiSettings.defaultSystemPrompt}
                onChange={(e) =>
                  onUpdateAiSettings({ defaultSystemPrompt: e.target.value })
                }
                rows={3}
                placeholder="Core assistant role and baseline behavior…"
                className="w-full p-2.5 border text-[12px] font-light leading-relaxed outline-none resize-y select-text placeholder:text-[var(--ink-faint)]"
                style={{
                  borderRadius: "var(--ui-radius, 2px)",
                  borderColor: "var(--rule-strong)",
                  backgroundColor: "var(--bg-elevated)",
                  color: "var(--ink-primary)",
                }}
              />
            </SettingRow>

            <SettingRow
              vertical
              label="Custom instruction"
              description="Tone, response style, formatting preferences, or language rules."
            >
              <textarea
                value={aiSettings.customInstruction}
                onChange={(e) =>
                  onUpdateAiSettings({ customInstruction: e.target.value })
                }
                rows={3}
                placeholder="Tone, response style, formatting preferences…"
                className="w-full p-2.5 border text-[12px] font-light leading-relaxed outline-none resize-y select-text placeholder:text-[var(--ink-faint)]"
                style={{
                  borderRadius: "var(--ui-radius, 2px)",
                  borderColor: "var(--rule-strong)",
                  backgroundColor: "var(--bg-elevated)",
                  color: "var(--ink-primary)",
                }}
              />
            </SettingRow>
          </SettingSection>

          <SettingSection title="Your Profile" padded>
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label
                    className="block text-[11px] font-normal"
                    style={{ color: "var(--ink-secondary)" }}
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
                    className="w-full h-8 px-2.5 border text-[12px] font-light outline-none select-text placeholder:text-[var(--ink-faint)]"
                    style={{
                      borderRadius: "var(--ui-radius, 2px)",
                      borderColor: "var(--rule-strong)",
                      backgroundColor: "var(--bg-elevated)",
                      color: "var(--ink-primary)",
                    }}
                  />
                </div>

                <div className="space-y-1">
                  <label
                    className="block text-[11px] font-normal"
                    style={{ color: "var(--ink-secondary)" }}
                  >
                    Occupation
                  </label>
                  <input
                    type="text"
                    value={aiSettings.userOccupation}
                    onChange={(e) =>
                      onUpdateAiSettings({ userOccupation: e.target.value })
                    }
                    placeholder="e.g. Developer, Designer, Student…"
                    className="w-full h-8 px-2.5 border text-[12px] font-light outline-none select-text placeholder:text-[var(--ink-faint)]"
                    style={{
                      borderRadius: "var(--ui-radius, 2px)",
                      borderColor: "var(--rule-strong)",
                      backgroundColor: "var(--bg-elevated)",
                      color: "var(--ink-primary)",
                    }}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label
                  className="block text-[11px] font-normal"
                  style={{ color: "var(--ink-secondary)" }}
                >
                  More about you
                </label>
                <textarea
                  value={aiSettings.userAbout}
                  onChange={(e) =>
                    onUpdateAiSettings({ userAbout: e.target.value })
                  }
                  rows={2}
                  placeholder="Interests, current projects, preferred tech stack, or context to keep in mind…"
                  className="w-full p-2.5 border text-[12px] font-light leading-relaxed outline-none resize-y select-text placeholder:text-[var(--ink-faint)]"
                  style={{
                    borderRadius: "var(--ui-radius, 2px)",
                    borderColor: "var(--rule-strong)",
                    backgroundColor: "var(--bg-elevated)",
                    color: "var(--ink-primary)",
                  }}
                />
              </div>
            </div>
          </SettingSection>

          <SettingSection title="Context & Automation">
            <SettingRow
              label="Include Aterves modules context"
              description="Share a compact summary of active Aterves modules with the AI."
              control={
                <SettingSwitch
                  checked={aiSettings.includeAtervesContext}
                  onChange={(next) =>
                    onUpdateAiSettings({ includeAtervesContext: next })
                  }
                  ariaLabel="Include Aterves modules context"
                />
              }
            />

            <SettingRow
              label="Include code files in auto-tagging"
              description="Off by default so background tagging focuses on documents & images."
              control={
                <SettingSwitch
                  checked={aiSettings.autoTagIncludeCode}
                  onChange={(next) =>
                    onUpdateAiSettings({ autoTagIncludeCode: next })
                  }
                  ariaLabel="Include code files in auto-tagging"
                />
              }
            />
          </SettingSection>
        </div>
      )}

      {subTab === "tools" && (
        <SettingSection
          title="AI Tool Access"
          description="Enabled tools are sent with AI requests when the chat Tools switch is turned on."
          action={
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  onUpdateAiSettings({ enabledTools: allToolNames })
                }
                disabled={aiSettings.enabledTools.length === allToolNames.length}
                className="text-[11px] font-light hover:underline cursor-pointer disabled:opacity-35"
                style={{ color: "var(--ink-secondary)" }}
              >
                Enable all
              </button>
              <span style={{ color: "var(--rule-strong)" }}>·</span>
              <button
                type="button"
                onClick={() => onUpdateAiSettings({ enabledTools: [] })}
                disabled={aiSettings.enabledTools.length === 0}
                className="text-[11px] font-light hover:underline cursor-pointer disabled:opacity-35"
                style={{ color: "var(--ink-muted)" }}
              >
                Disable all
              </button>
            </div>
          }
        >
          {ATERVES_AI_TOOLS.map((tool) => {
            const name = tool.function.name;
            const enabled = aiSettings.enabledTools.includes(name);
            return (
              <SettingRow
                key={name}
                label={<span className="font-mono-tech text-[12px]">{name}</span>}
                description={tool.function.description}
                control={
                  <SettingSwitch
                    checked={enabled}
                    onChange={(next) =>
                      onUpdateAiSettings({
                        enabledTools: next
                          ? [...aiSettings.enabledTools, name]
                          : aiSettings.enabledTools.filter(
                              (item) => item !== name
                            ),
                      })
                    }
                    ariaLabel={`Toggle tool ${name}`}
                  />
                }
              />
            );
          })}
        </SettingSection>
      )}

      {subTab === "parameters" && (
        <div className="space-y-6">
          {/* Saved & Model Card Presets */}
          <SettingSection title="Presets">
            <SettingRow
              vertical
              label="Saved parameter presets"
              description="Save and switch between custom sampling profiles."
            >
              <div className="flex flex-wrap items-center gap-2">
                <Dropdown
                  variant="field"
                  size="sm"
                  fullWidth={false}
                  value=""
                  placeholder="Apply saved preset…"
                  options={aiSettings.parameterPresets.map((preset) => ({
                    value: preset.id,
                    label: `${preset.name}${
                      preset.id === aiSettings.defaultPresetId
                        ? " (default)"
                        : ""
                    }`,
                  }))}
                  onChange={(val) => {
                    const preset = aiSettings.parameterPresets.find(
                      (item) => item.id === val
                    );
                    if (preset) {
                      onUpdateAiSettings({
                        defaultParams: preset.params,
                        defaultPresetId: preset.id,
                      });
                    }
                  }}
                />
                <Input
                  size="sm"
                  className="w-44"
                  placeholder="New preset name…"
                  value={presetName}
                  onChange={(e) => setPresetName(e.target.value)}
                />
                <button
                  type="button"
                  onClick={saveCurrentPreset}
                  disabled={!presetName.trim()}
                  className="h-7 px-2.5 border flex items-center gap-1 text-[11px] font-normal hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-40"
                  style={{
                    borderRadius: "var(--ui-radius, 2px)",
                    borderColor: "var(--rule-strong)",
                    backgroundColor: "var(--bg-canvas)",
                    color: "var(--ink-primary)",
                  }}
                >
                  <Plus className="w-3 h-3 stroke-[1.5]" />
                  <span>{editingPresetId ? "Update" : "Save current"}</span>
                </button>
                {editingPresetId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingPresetId("");
                      setPresetName("");
                    }}
                    className="h-7 px-2 text-[11px] font-light hover:underline cursor-pointer"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    Cancel
                  </button>
                )}
              </div>

              {aiSettings.parameterPresets.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  {aiSettings.parameterPresets.map((preset) => {
                    const isDefault =
                      preset.id === aiSettings.defaultPresetId;
                    return (
                      <span
                        key={preset.id}
                        className="inline-flex items-center gap-1.5 h-7 pl-2.5 pr-1.5 border text-[11px]"
                        style={{
                          borderRadius: "var(--ui-radius, 2px)",
                          borderColor: isDefault
                            ? "var(--accent)"
                            : "var(--rule)",
                          backgroundColor: isDefault
                            ? "var(--accent-soft)"
                            : "var(--bg-canvas)",
                          color: "var(--ink-primary)",
                        }}
                      >
                        <span className="font-light">{preset.name}</span>
                        <button
                          type="button"
                          title="Set as default"
                          onClick={() =>
                            onUpdateAiSettings({
                              defaultPresetId: preset.id,
                              defaultParams: preset.params,
                            })
                          }
                          className="p-0.5 rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer"
                          style={{
                            color: isDefault
                              ? "var(--accent)"
                              : "var(--ink-faint)",
                          }}
                        >
                          <Star
                            className="w-3 h-3 stroke-[1.4]"
                            fill={isDefault ? "currentColor" : "none"}
                          />
                        </button>
                        <button
                          type="button"
                          title="Edit preset"
                          onClick={() => {
                            setPresetName(preset.name);
                            setEditingPresetId(preset.id);
                            onUpdateAiSettings({
                              defaultParams: preset.params,
                              defaultPresetId: preset.id,
                            });
                          }}
                          className="p-0.5 rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer"
                          style={{ color: "var(--ink-faint)" }}
                        >
                          <Pencil className="w-3 h-3 stroke-[1.4]" />
                        </button>
                        <button
                          type="button"
                          title="Delete preset"
                          onClick={() =>
                            onUpdateAiSettings({
                              parameterPresets:
                                aiSettings.parameterPresets.filter(
                                  (item) => item.id !== preset.id
                                ),
                              defaultPresetId:
                                aiSettings.defaultPresetId === preset.id
                                  ? ""
                                  : aiSettings.defaultPresetId,
                            })
                          }
                          className="p-0.5 rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer"
                          style={{ color: "var(--ink-faint)" }}
                        >
                          <Trash2 className="w-3 h-3 stroke-[1.4]" />
                        </button>
                      </span>
                    );
                  })}
                </div>
              )}
            </SettingRow>

            <SettingRow
              vertical
              label="Qwen 3.5 quick presets"
              description="Recommended sampling settings from official Qwen 3.5 model cards."
            >
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {QWEN35_PRESETS.map((preset) => {
                  const active = isPresetActive(p, preset);
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => patchParams(preset.patch)}
                      className="px-2.5 py-2 border text-left cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                      style={{
                        borderRadius: "var(--ui-radius, 2px)",
                        backgroundColor: active
                          ? "var(--accent-soft)"
                          : "var(--bg-canvas)",
                        borderColor: active ? "var(--accent)" : "var(--rule)",
                      }}
                    >
                      <div
                        className="text-[11.5px] leading-tight truncate"
                        style={{
                          color: active
                            ? "var(--accent)"
                            : "var(--ink-primary)",
                          fontWeight: active ? 450 : 350,
                        }}
                      >
                        {preset.label}
                      </div>
                      <div
                        className="font-mono-tech text-[9.5px] mt-0.5 truncate"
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
            </SettingRow>
          </SettingSection>

          {/* Sampling Defaults & Context Window */}
          <SettingSection
            title="Sampling & Context"
            action={
              <button
                type="button"
                onClick={() =>
                  onUpdateAiSettings({
                    defaultParams: { ...DEFAULT_AI_GEN_PARAMS },
                  })
                }
                className="h-7 px-2.5 border flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{
                  borderRadius: "var(--ui-radius, 2px)",
                  borderColor: "var(--rule-strong)",
                  backgroundColor: "var(--bg-surface)",
                  color: "var(--ink-muted)",
                }}
              >
                <RotateCcw className="w-3 h-3 stroke-[1.35]" />
                <span>Reset defaults</span>
              </button>
            }
          >
            <div className="p-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
              {(
                [
                  {
                    label: "Temperature",
                    val: p.temperature,
                    step: 0.05,
                    min: 0,
                    max: 2,
                    onChange: (n: number) => patchParams({ temperature: n }),
                  },
                  {
                    label: "Top P",
                    val: p.topP,
                    step: 0.05,
                    min: 0,
                    max: 1,
                    onChange: (n: number) => patchParams({ topP: n }),
                  },
                  {
                    label: "Top K",
                    val: p.topK,
                    step: 1,
                    min: 0,
                    max: 100,
                    onChange: (n: number) =>
                      patchParams({ topK: Math.max(0, Math.round(n)) }),
                  },
                  {
                    label: "Min P",
                    val: p.minP,
                    step: 0.02,
                    min: 0,
                    max: 1,
                    onChange: (n: number) => patchParams({ minP: n }),
                  },
                  {
                    label: "Max Tokens (0 = auto)",
                    val: p.maxTokens,
                    step: 256,
                    min: 0,
                    max: 32768,
                    onChange: (n: number) =>
                      patchParams({ maxTokens: Math.max(0, Math.round(n)) }),
                  },
                  {
                    label: "Repeat Penalty",
                    val: p.repeatPenalty,
                    step: 0.05,
                    min: 0.5,
                    max: 2,
                    onChange: (n: number) => patchParams({ repeatPenalty: n }),
                  },
                  {
                    label: "Presence Penalty",
                    val: p.presencePenalty,
                    step: 0.1,
                    min: -2,
                    max: 2,
                    onChange: (n: number) =>
                      patchParams({ presencePenalty: n }),
                  },
                  {
                    label: "Frequency Penalty",
                    val: p.frequencyPenalty,
                    step: 0.1,
                    min: -2,
                    max: 2,
                    onChange: (n: number) =>
                      patchParams({ frequencyPenalty: n }),
                  },
                ] as const
              ).map((field) => (
                <div key={field.label}>
                  <label
                    className="block text-[10.5px] font-light mb-1"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    {field.label}
                  </label>
                  <input
                    type="number"
                    step={field.step}
                    min={field.min}
                    max={field.max}
                    value={field.val}
                    onChange={(e) => field.onChange(Number(e.target.value))}
                    className="w-full h-8 px-2.5 border font-mono-tech text-[11.5px] outline-none"
                    style={{
                      borderRadius: "var(--ui-radius, 2px)",
                      borderColor: "var(--rule-strong)",
                      backgroundColor: "var(--bg-elevated)",
                      color: "var(--ink-primary)",
                    }}
                  />
                </div>
              ))}
            </div>

            <SettingRow
              label="Context window (Ollama num_ctx)"
              description={`${p.numCtx.toLocaleString()} tokens allocated per session.`}
              control={
                <SettingSegment<number>
                  size="xs"
                  mono
                  value={p.numCtx}
                  onChange={(n) => patchParams({ numCtx: n })}
                  options={CTX_PRESETS.map((n) => ({
                    value: n,
                    label: `${Math.round(n / 1024)}K`,
                  }))}
                />
              }
            />

            <SettingRow
              label="Enable thinking by default"
              description="Shows a collapsible reasoning trace on thinking models like Qwen 3.5."
              control={
                <SettingSwitch
                  checked={p.think}
                  onChange={(next) => patchParams({ think: next })}
                  ariaLabel="Enable thinking by default"
                />
              }
            />
          </SettingSection>
        </div>
      )}
    </div>
  );
}
