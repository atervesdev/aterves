import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Eye, EyeOff, RefreshCw } from "lucide-react";
import {
  AI_PROVIDER_PRESETS,
  type AiModelInfo,
  type AiProviderMode,
  type AiSettingsConfig,
} from "../../../../modules/ai/types";
import {
  SettingRow,
  SettingSection,
  SettingSegment,
  StatusDot,
} from "../SettingsPrimitives";
import {
  formatModelMeta,
  isProviderPresetActive,
  PROTOCOL_DESC,
  type AiConnectionStatus,
} from "./aiHelpers";

interface AiConnectionSectionProps {
  aiSettings: AiSettingsConfig;
  onUpdateAiSettings: (patch: Partial<AiSettingsConfig>) => void;
  models: AiModelInfo[];
  status: AiConnectionStatus | null;
  testing: boolean;
  onTestAndFetch: () => void;
}

export function AiConnectionSection({
  aiSettings,
  onUpdateAiSettings,
  models,
  status,
  testing,
  onTestAndFetch,
}: AiConnectionSectionProps) {
  const [showKey, setShowKey] = useState(false);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const modelMenuRef = useRef<HTMLDivElement>(null);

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

  const activeModelInfo = models.find((m) => m.id === aiSettings.defaultModel);
  const activeModelMeta = formatModelMeta(activeModelInfo);

  return (
    <div className="space-y-6">
      {/* Compact Provider Preset Chips */}
      <SettingSection
        title="Provider Preset"
        description="Select a preset to fill the protocol and endpoint URL automatically."
        padded
      >
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {AI_PROVIDER_PRESETS.map((preset) => {
            const active = isProviderPresetActive(
              aiSettings.providerMode,
              aiSettings.baseUrl,
              preset.providerMode,
              preset.baseUrl
            );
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
                      color: active ? "var(--accent)" : "var(--ink-primary)",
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
              onClick={onTestAndFetch}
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
              onChange={(e) => onUpdateAiSettings({ baseUrl: e.target.value })}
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
                onChange={(e) => onUpdateAiSettings({ apiKey: e.target.value })}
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
            <div className="relative w-[320px] max-w-full" ref={modelMenuRef}>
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
                        const meta = formatModelMeta(m);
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
                      No models fetched yet — click Test &amp; Refresh or enter
                      a model ID below.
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
  );
}
