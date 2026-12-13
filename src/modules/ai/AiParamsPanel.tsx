import { useState } from "react";
import { ChevronDown, ChevronRight, RotateCcw, Save, User, X } from "lucide-react";
import type { AiGenParams, AiProviderMode, AiSettingsConfig } from "./types";
import { DEFAULT_AI_GEN_PARAMS } from "./types";

interface AiParamsPanelProps {
  open?: boolean;
  providerMode: AiProviderMode;
  systemPrompt: string;
  customInstruction: string;
  userNickname: string;
  userOccupation: string;
  userAbout: string;
  params: AiGenParams;
  onChangeSystemPrompt: (val: string) => void;
  onUpdatePersonalization: (
    patch: Partial<
      Pick<
        AiSettingsConfig,
        "customInstruction" | "userNickname" | "userOccupation" | "userAbout"
      >
    >
  ) => void;
  onChangeParams: (next: AiGenParams) => void;
  onSaveAsDefaults: () => void;
  onClose: () => void;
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

function formatCtx(n: number): string {
  return n >= 1024 ? `${Math.round(n / 1024)}K` : String(n);
}

function ParamSlider({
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
      <input
        type="range"
        value={Math.min(max, Math.max(min, value))}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full h-1 accent-[var(--accent)] cursor-pointer"
      />
    </div>
  );
}

export function AiParamsPanel({
  open = true,
  providerMode,
  systemPrompt,
  customInstruction,
  userNickname,
  userOccupation,
  userAbout,
  params,
  onChangeSystemPrompt,
  onUpdatePersonalization,
  onChangeParams,
  onSaveAsDefaults,
  onClose,
}: AiParamsPanelProps) {
  const isStrictOpenAi = providerMode === "openai";
  const isOllama = providerMode === "ollama";
  const [profileOpen, setProfileOpen] = useState(false);

  const hasPersonalization = Boolean(
    customInstruction.trim() ||
      userNickname.trim() ||
      userOccupation.trim() ||
      userAbout.trim()
  );

  const patch = (partial: Partial<AiGenParams>) => {
    onChangeParams({ ...params, ...partial });
  };

  return (
    <aside
      aria-hidden={!open}
      inert={!open || undefined}
      className="atelier-sidebar-shell shrink-0 overflow-hidden"
      style={{
        width: open ? 292 : 0,
      }}
    >
      <div
        className={`w-[292px] h-full border-l flex flex-col overflow-hidden ${
          open
            ? "atelier-sidebar-layer-enter opacity-100 translate-x-0 pointer-events-auto"
            : "atelier-sidebar-layer opacity-0 translate-x-4 pointer-events-none"
        }`}
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--rule)",
        }}
      >
      {/* 46px Header */}
      <div
        className="h-[46px] shrink-0 px-4 border-b flex items-center justify-between select-none"
        style={{ borderColor: "var(--rule)" }}
      >
        <div className="flex items-baseline gap-2">
          <span
            className="atelier-title text-[10.5px]"
            style={{ color: "var(--ink-primary)" }}
          >
            PARAMETERS
          </span>
          <span
            className="font-mono-tech text-[9px] uppercase"
            style={{ color: "var(--accent)" }}
          >
            {providerMode}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="w-6 h-6 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer"
          style={{ color: "var(--ink-muted)" }}
          title="Close Parameters"
        >
          <X className="w-3.5 h-3.5 stroke-[1.3]" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {/* System Prompt */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span
              className="font-mono-tech text-[9.5px] uppercase tracking-[0.14em]"
              style={{ color: "var(--ink-muted)" }}
            >
              SYSTEM PROMPT
            </span>
            <span
              className="font-mono-tech text-[9px]"
              style={{ color: "var(--ink-faint)" }}
            >
              {systemPrompt.length} CH
            </span>
          </div>
          <textarea
            value={systemPrompt}
            onChange={(e) => onChangeSystemPrompt(e.target.value)}
            rows={4}
            placeholder="Instructions for how the assistant should behave..."
            className="w-full p-2.5 rounded-[2px] border text-[11.5px] font-light leading-relaxed outline-none resize-y select-text placeholder:text-[var(--ink-faint)]"
            style={{
              borderColor: "var(--rule-strong)",
              backgroundColor: "var(--bg-elevated)",
              color: "var(--ink-primary)",
            }}
          />
        </div>

        {/* Personalization (Custom Instruction & User Profile) */}
        <div
          className="pt-4 border-t space-y-2.5"
          style={{ borderColor: "var(--rule)" }}
        >
          <button
            type="button"
            onClick={() => setProfileOpen((v) => !v)}
            className="w-full flex items-center justify-between gap-2 text-left cursor-pointer select-none"
          >
            <span className="flex items-center gap-1.5 min-w-0">
              {profileOpen ? (
                <ChevronDown className="w-3 h-3 stroke-[1.35] shrink-0" style={{ color: "var(--ink-muted)" }} />
              ) : (
                <ChevronRight className="w-3 h-3 stroke-[1.35] shrink-0" style={{ color: "var(--ink-muted)" }} />
              )}
              <User className="w-3 h-3 stroke-[1.3] shrink-0" style={{ color: "var(--accent)" }} />
              <span
                className="font-mono-tech text-[9.5px] uppercase tracking-[0.14em] truncate"
                style={{ color: "var(--ink-muted)" }}
              >
                PERSONALIZATION
              </span>
            </span>
            <span
              className="font-mono-tech text-[8.5px] px-1.5 py-[1px] rounded-[2px] shrink-0"
              style={{
                backgroundColor: hasPersonalization ? "var(--accent-soft)" : "var(--bg-elevated)",
                color: hasPersonalization ? "var(--accent)" : "var(--ink-faint)",
              }}
            >
              {hasPersonalization ? "ACTIVE" : "EMPTY"}
            </span>
          </button>

          {profileOpen && (
            <div className="space-y-2.5 pt-1">
              <div className="space-y-1">
                <label
                  className="block text-[10px] font-light"
                  style={{ color: "var(--ink-secondary)" }}
                >
                  Custom Instruction (User → AI)
                </label>
                <textarea
                  value={customInstruction}
                  onChange={(e) =>
                    onUpdatePersonalization({ customInstruction: e.target.value })
                  }
                  rows={3}
                  placeholder="Tone, formatting, language, rules..."
                  className="w-full p-2 rounded-[2px] border text-[11px] font-light leading-relaxed outline-none resize-y select-text placeholder:text-[var(--ink-faint)]"
                  style={{
                    borderColor: "var(--rule-strong)",
                    backgroundColor: "var(--bg-elevated)",
                    color: "var(--ink-primary)",
                  }}
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label
                    className="block text-[10px] font-light"
                    style={{ color: "var(--ink-secondary)" }}
                  >
                    Nickname
                  </label>
                  <input
                    type="text"
                    value={userNickname}
                    onChange={(e) =>
                      onUpdatePersonalization({ userNickname: e.target.value })
                    }
                    placeholder="Your name"
                    className="w-full h-7 px-2 rounded-[2px] border text-[11px] font-light outline-none select-text placeholder:text-[var(--ink-faint)]"
                    style={{
                      borderColor: "var(--rule-strong)",
                      backgroundColor: "var(--bg-elevated)",
                      color: "var(--ink-primary)",
                    }}
                  />
                </div>
                <div className="space-y-1">
                  <label
                    className="block text-[10px] font-light"
                    style={{ color: "var(--ink-secondary)" }}
                  >
                    Occupation
                  </label>
                  <input
                    type="text"
                    value={userOccupation}
                    onChange={(e) =>
                      onUpdatePersonalization({ userOccupation: e.target.value })
                    }
                    placeholder="Your role"
                    className="w-full h-7 px-2 rounded-[2px] border text-[11px] font-light outline-none select-text placeholder:text-[var(--ink-faint)]"
                    style={{
                      borderColor: "var(--rule-strong)",
                      backgroundColor: "var(--bg-elevated)",
                      color: "var(--ink-primary)",
                    }}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label
                  className="block text-[10px] font-light"
                  style={{ color: "var(--ink-secondary)" }}
                >
                  More about you
                </label>
                <textarea
                  value={userAbout}
                  onChange={(e) =>
                    onUpdatePersonalization({ userAbout: e.target.value })
                  }
                  rows={3}
                  placeholder="Projects, tech stack, preferences, context..."
                  className="w-full p-2 rounded-[2px] border text-[11px] font-light leading-relaxed outline-none resize-y select-text placeholder:text-[var(--ink-faint)]"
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

        {/* Qwen 3.5 Mode Presets */}
        <div
          className="pt-4 border-t space-y-2"
          style={{ borderColor: "var(--rule)" }}
        >
          <div className="flex items-center justify-between">
            <span
              className="font-mono-tech text-[9.5px] uppercase tracking-[0.14em]"
              style={{ color: "var(--ink-muted)" }}
            >
              QWEN 3.5 PRESETS
            </span>
            <span
              className="font-mono-tech text-[9px]"
              style={{ color: "var(--ink-faint)" }}
            >
              OFFICIAL
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {QWEN35_PRESETS.map((preset) => {
              const active = isPresetActive(params, preset);
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => patch(preset.patch)}
                  className="px-2 py-1.5 rounded-[2px] border text-left cursor-pointer transition-colors"
                  style={{
                    backgroundColor: active
                      ? "var(--accent-soft)"
                      : "var(--bg-elevated)",
                    borderColor: active ? "var(--accent)" : "var(--rule-strong)",
                  }}
                >
                  <div
                    className="text-[10.5px] font-normal leading-tight truncate"
                    style={{
                      color: active ? "var(--accent)" : "var(--ink-primary)",
                    }}
                  >
                    {preset.label}
                  </div>
                  <div
                    className="font-mono-tech text-[8.5px] mt-0.5 truncate"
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

        {/* Thinking / Reasoning Toggle */}
        <div
          className="pt-4 border-t flex items-center justify-between gap-2"
          style={{ borderColor: "var(--rule)" }}
        >
          <div>
            <div
              className="text-[11.5px] font-normal"
              style={{ color: "var(--ink-primary)" }}
            >
              Thinking / Reasoning
            </div>
            <div
              className="text-[10px] font-light"
              style={{ color: "var(--ink-muted)" }}
            >
              Toggle reasoning trace (Qwen 3.5, DeepSeek)
            </div>
          </div>
          <button
            type="button"
            onClick={() => patch({ think: !params.think })}
            className="h-6 px-2.5 rounded-[2px] border font-mono-tech text-[9.5px] tracking-[0.1em] cursor-pointer transition-colors shrink-0"
            style={{
              backgroundColor: params.think ? "var(--accent)" : "var(--bg-elevated)",
              borderColor: params.think ? "var(--accent)" : "var(--rule-strong)",
              color: params.think ? "var(--accent-ink)" : "var(--ink-muted)",
            }}
          >
            {params.think ? "ON" : "OFF"}
          </button>
        </div>

        {/* Context & Output Length */}
        <div
          className="pt-4 border-t space-y-3"
          style={{ borderColor: "var(--rule)" }}
        >
          <div
            className="font-mono-tech text-[9.5px] uppercase tracking-[0.14em]"
            style={{ color: "var(--ink-muted)" }}
          >
            CONTEXT &amp; TOKENS
          </div>

          <div className={isOllama ? "space-y-1.5" : "space-y-1.5 opacity-50"}>
            <div className="flex items-center justify-between">
              <span
                className="text-[10.5px] font-light"
                style={{ color: "var(--ink-secondary)" }}
              >
                Context Window (num_ctx)
              </span>
              <input
                type="number"
                value={params.numCtx}
                min={512}
                max={262144}
                step={512}
                disabled={!isOllama}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (!Number.isNaN(v)) patch({ numCtx: v });
                }}
                className="w-[74px] h-6 px-1.5 text-right rounded-[2px] border font-mono-tech text-[10.5px] outline-none"
                style={{
                  borderColor: "var(--rule-strong)",
                  backgroundColor: "var(--bg-elevated)",
                  color: "var(--ink-primary)",
                }}
              />
            </div>
            <div className="grid grid-cols-6 gap-1">
              {CTX_PRESETS.map((n) => {
                const active = params.numCtx === n;
                return (
                  <button
                    key={n}
                    type="button"
                    disabled={!isOllama}
                    onClick={() => patch({ numCtx: n })}
                    className="h-6 rounded-[2px] border font-mono-tech text-[9px] cursor-pointer disabled:cursor-not-allowed transition-colors"
                    style={{
                      backgroundColor: active ? "var(--ink-primary)" : "var(--bg-elevated)",
                      borderColor: active ? "var(--ink-primary)" : "var(--rule-strong)",
                      color: active ? "var(--bg-canvas)" : "var(--ink-muted)",
                    }}
                  >
                    {formatCtx(n)}
                  </button>
                );
              })}
            </div>
            {!isOllama && (
              <div
                className="text-[9.5px] font-light"
                style={{ color: "var(--ink-faint)" }}
              >
                Context size is controlled by server in {providerMode} mode.
              </div>
            )}
          </div>

          <ParamSlider
            label="Max Output Tokens"
            hint="0 = model default / unlimited"
            value={params.maxTokens}
            min={0}
            max={32768}
            step={256}
            onChange={(v) => patch({ maxTokens: Math.max(0, Math.round(v)) })}
          />
        </div>

        {/* Sampling */}
        <div
          className="pt-4 border-t space-y-3.5"
          style={{ borderColor: "var(--rule)" }}
        >
          <div
            className="font-mono-tech text-[9.5px] uppercase tracking-[0.14em]"
            style={{ color: "var(--ink-muted)" }}
          >
            SAMPLING
          </div>

          <ParamSlider
            label="Temperature"
            hint="Higher = more creative, lower = more deterministic"
            value={params.temperature}
            min={0}
            max={2}
            step={0.05}
            onChange={(v) => patch({ temperature: v })}
          />

          <ParamSlider
            label="Top P (Nucleus)"
            value={params.topP}
            min={0}
            max={1}
            step={0.05}
            onChange={(v) => patch({ topP: v })}
          />

          <ParamSlider
            label="Top K"
            hint="Ollama & OpenAI-extended servers only (0 = off)"
            value={params.topK}
            min={0}
            max={100}
            step={1}
            disabled={isStrictOpenAi}
            onChange={(v) => patch({ topK: Math.max(0, Math.round(v)) })}
          />

          <ParamSlider
            label="Min P"
            hint="Ollama & OpenAI-extended servers only (0 = off)"
            value={params.minP}
            min={0}
            max={1}
            step={0.02}
            disabled={isStrictOpenAi}
            onChange={(v) => patch({ minP: v })}
          />
        </div>

        {/* Penalties & Advanced */}
        <div
          className="pt-4 border-t space-y-3.5"
          style={{ borderColor: "var(--rule)" }}
        >
          <div
            className="font-mono-tech text-[9.5px] uppercase tracking-[0.14em]"
            style={{ color: "var(--ink-muted)" }}
          >
            PENALTIES &amp; ADVANCED
          </div>

          <ParamSlider
            label="Repeat Penalty"
            hint="Ollama & OpenAI-extended servers only"
            value={params.repeatPenalty}
            min={0.5}
            max={2}
            step={0.05}
            disabled={isStrictOpenAi}
            onChange={(v) => patch({ repeatPenalty: v })}
          />

          <ParamSlider
            label="Presence Penalty"
            value={params.presencePenalty}
            min={-2}
            max={2}
            step={0.1}
            onChange={(v) => patch({ presencePenalty: v })}
          />

          <ParamSlider
            label="Frequency Penalty"
            value={params.frequencyPenalty}
            min={-2}
            max={2}
            step={0.1}
            onChange={(v) => patch({ frequencyPenalty: v })}
          />

          {/* Seed + Keep Alive */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label
                className="block text-[10px] font-light mb-1"
                style={{ color: "var(--ink-muted)" }}
              >
                Seed (optional)
              </label>
              <input
                type="number"
                value={params.seed ?? ""}
                placeholder="random"
                onChange={(e) => {
                  const raw = e.target.value.trim();
                  patch({ seed: raw === "" ? null : Math.round(Number(raw)) });
                }}
                className="w-full h-7 px-2 rounded-[2px] border font-mono-tech text-[10.5px] outline-none placeholder:text-[var(--ink-faint)]"
                style={{
                  borderColor: "var(--rule-strong)",
                  backgroundColor: "var(--bg-elevated)",
                  color: "var(--ink-primary)",
                }}
              />
            </div>

            <div className={isOllama ? "" : "opacity-45"}>
              <label
                className="block text-[10px] font-light mb-1"
                style={{ color: "var(--ink-muted)" }}
              >
                Keep Alive
              </label>
              <input
                type="text"
                disabled={!isOllama}
                value={params.keepAlive}
                placeholder="5m"
                onChange={(e) => patch({ keepAlive: e.target.value })}
                className="w-full h-7 px-2 rounded-[2px] border font-mono-tech text-[10.5px] outline-none placeholder:text-[var(--ink-faint)]"
                style={{
                  borderColor: "var(--rule-strong)",
                  backgroundColor: "var(--bg-elevated)",
                  color: "var(--ink-primary)",
                }}
              />
            </div>
          </div>

          <div>
            <label
              className="block text-[10px] font-light mb-1"
              style={{ color: "var(--ink-muted)" }}
            >
              Stop Sequences (comma-separated)
            </label>
            <input
              type="text"
              value={params.stop.join(", ")}
              placeholder="e.g. END, ###"
              onChange={(e) => {
                const parts = e.target.value
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean);
                patch({ stop: parts });
              }}
              className="w-full h-7 px-2 rounded-[2px] border font-mono-tech text-[10.5px] outline-none placeholder:text-[var(--ink-faint)]"
              style={{
                borderColor: "var(--rule-strong)",
                backgroundColor: "var(--bg-elevated)",
                color: "var(--ink-primary)",
              }}
            />
          </div>
        </div>
      </div>

      {/* Footer Actions */}
      <div
        className="p-3 border-t flex items-center gap-2 shrink-0 select-none"
        style={{ borderColor: "var(--rule)" }}
      >
        <button
          type="button"
          onClick={() => onChangeParams({ ...DEFAULT_AI_GEN_PARAMS })}
          className="h-7 px-2.5 rounded-[2px] border flex items-center gap-1.5 text-[10.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
          style={{
            borderColor: "var(--rule-strong)",
            color: "var(--ink-secondary)",
          }}
        >
          <RotateCcw className="w-3 h-3 stroke-[1.3]" />
          <span>Reset</span>
        </button>

        <button
          type="button"
          onClick={onSaveAsDefaults}
          className="flex-1 h-7 px-2.5 rounded-[2px] border flex items-center justify-center gap-1.5 text-[10.5px] font-normal hover:opacity-90 cursor-pointer"
          style={{
            backgroundColor: "var(--ink-primary)",
            borderColor: "var(--ink-primary)",
            color: "var(--bg-canvas)",
          }}
        >
          <Save className="w-3 h-3 stroke-[1.35]" />
          <span>Save Defaults</span>
        </button>
      </div>
      </div>
    </aside>
  );
}
