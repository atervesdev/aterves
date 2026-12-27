import { useState } from "react";
import { Pencil, Plus, RotateCcw, Star, Trash2 } from "lucide-react";
import {
  DEFAULT_AI_GEN_PARAMS,
  type AiGenParams,
  type AiSettingsConfig,
} from "../../../../modules/ai/types";
import { Dropdown, Input } from "../../../ui";
import {
  SettingRow,
  SettingSection,
  SettingSegment,
  SettingSwitch,
} from "../SettingsPrimitives";
import { CTX_PRESETS, isPresetActive, QWEN35_PRESETS } from "./aiHelpers";

interface AiParametersSectionProps {
  aiSettings: AiSettingsConfig;
  onUpdateAiSettings: (patch: Partial<AiSettingsConfig>) => void;
}

export function AiParametersSection({
  aiSettings,
  onUpdateAiSettings,
}: AiParametersSectionProps) {
  const [presetName, setPresetName] = useState("");
  const [editingPresetId, setEditingPresetId] = useState("");

  const p = aiSettings.defaultParams;

  const patchParams = (partial: Partial<AiGenParams>) => {
    onUpdateAiSettings({
      defaultParams: { ...aiSettings.defaultParams, ...partial },
    });
  };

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

  const numericFields = [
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
      onChange: (n: number) => patchParams({ topK: Math.max(0, Math.round(n)) }),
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
      onChange: (n: number) => patchParams({ presencePenalty: n }),
    },
    {
      label: "Frequency Penalty",
      val: p.frequencyPenalty,
      step: 0.1,
      min: -2,
      max: 2,
      onChange: (n: number) => patchParams({ frequencyPenalty: n }),
    },
  ] as const;

  return (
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
                  preset.id === aiSettings.defaultPresetId ? " (default)" : ""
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
                const isDefault = preset.id === aiSettings.defaultPresetId;
                return (
                  <span
                    key={preset.id}
                    className="inline-flex items-center gap-1.5 h-7 pl-2.5 pr-1.5 border text-[11px]"
                    style={{
                      borderRadius: "var(--ui-radius, 2px)",
                      borderColor: isDefault ? "var(--accent)" : "var(--rule)",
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
                        color: isDefault ? "var(--accent)" : "var(--ink-faint)",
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
                          parameterPresets: aiSettings.parameterPresets.filter(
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
                      color: active ? "var(--accent)" : "var(--ink-primary)",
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
          {numericFields.map((field) => (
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
  );
}
