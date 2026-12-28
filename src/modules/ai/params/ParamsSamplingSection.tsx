import type { AiGenParams, AiProviderMode } from "../types";
import { CTX_PRESETS, formatCtx, ParamSlider } from "./ParamSlider";

interface ParamsSamplingSectionProps {
  providerMode: AiProviderMode;
  params: AiGenParams;
  onPatchParams: (partial: Partial<AiGenParams>) => void;
}

export function ParamsSamplingSection({
  providerMode,
  params,
  onPatchParams,
}: ParamsSamplingSectionProps) {
  const isStrictOpenAi = providerMode === "openai";
  const isOllama = providerMode === "ollama";

  return (
    <>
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
                if (!Number.isNaN(v)) onPatchParams({ numCtx: v });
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
                  onClick={() => onPatchParams({ numCtx: n })}
                  className="h-6 rounded-[2px] border font-mono-tech text-[9px] cursor-pointer disabled:cursor-not-allowed transition-colors"
                  style={{
                    backgroundColor: active
                      ? "var(--ink-primary)"
                      : "var(--bg-elevated)",
                    borderColor: active
                      ? "var(--ink-primary)"
                      : "var(--rule-strong)",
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
          onChange={(v) =>
            onPatchParams({ maxTokens: Math.max(0, Math.round(v)) })
          }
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
          onChange={(v) => onPatchParams({ temperature: v })}
        />

        <ParamSlider
          label="Top P (Nucleus)"
          value={params.topP}
          min={0}
          max={1}
          step={0.05}
          onChange={(v) => onPatchParams({ topP: v })}
        />

        <ParamSlider
          label="Top K"
          hint="Ollama & OpenAI-extended servers only (0 = off)"
          value={params.topK}
          min={0}
          max={100}
          step={1}
          disabled={isStrictOpenAi}
          onChange={(v) => onPatchParams({ topK: Math.max(0, Math.round(v)) })}
        />

        <ParamSlider
          label="Min P"
          hint="Ollama & OpenAI-extended servers only (0 = off)"
          value={params.minP}
          min={0}
          max={1}
          step={0.02}
          disabled={isStrictOpenAi}
          onChange={(v) => onPatchParams({ minP: v })}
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
          onChange={(v) => onPatchParams({ repeatPenalty: v })}
        />

        <ParamSlider
          label="Presence Penalty"
          value={params.presencePenalty}
          min={-2}
          max={2}
          step={0.1}
          onChange={(v) => onPatchParams({ presencePenalty: v })}
        />

        <ParamSlider
          label="Frequency Penalty"
          value={params.frequencyPenalty}
          min={-2}
          max={2}
          step={0.1}
          onChange={(v) => onPatchParams({ frequencyPenalty: v })}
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
                onPatchParams({
                  seed: raw === "" ? null : Math.round(Number(raw)),
                });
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
              onChange={(e) => onPatchParams({ keepAlive: e.target.value })}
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
              onPatchParams({ stop: parts });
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
    </>
  );
}
