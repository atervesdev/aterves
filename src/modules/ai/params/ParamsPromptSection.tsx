import { useState } from "react";
import { ChevronDown, ChevronRight, User } from "lucide-react";
import type { AiGenParams, AiSettingsConfig } from "../types";
import { isPresetActive, QWEN35_PRESETS } from "./ParamSlider";

interface ParamsPromptSectionProps {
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
  onPatchParams: (partial: Partial<AiGenParams>) => void;
}

export function ParamsPromptSection({
  systemPrompt,
  customInstruction,
  userNickname,
  userOccupation,
  userAbout,
  params,
  onChangeSystemPrompt,
  onUpdatePersonalization,
  onPatchParams,
}: ParamsPromptSectionProps) {
  const [profileOpen, setProfileOpen] = useState(false);

  const hasPersonalization = Boolean(
    customInstruction.trim() ||
      userNickname.trim() ||
      userOccupation.trim() ||
      userAbout.trim()
  );

  return (
    <>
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
              <ChevronDown
                className="w-3 h-3 stroke-[1.35] shrink-0"
                style={{ color: "var(--ink-muted)" }}
              />
            ) : (
              <ChevronRight
                className="w-3 h-3 stroke-[1.35] shrink-0"
                style={{ color: "var(--ink-muted)" }}
              />
            )}
            <User
              className="w-3 h-3 stroke-[1.3] shrink-0"
              style={{ color: "var(--accent)" }}
            />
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
              backgroundColor: hasPersonalization
                ? "var(--accent-soft)"
                : "var(--bg-elevated)",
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
                onClick={() => onPatchParams(preset.patch)}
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
          onClick={() => onPatchParams({ think: !params.think })}
          className="h-6 px-2.5 rounded-[2px] border font-mono-tech text-[9.5px] tracking-[0.1em] cursor-pointer transition-colors shrink-0"
          style={{
            backgroundColor: params.think
              ? "var(--accent)"
              : "var(--bg-elevated)",
            borderColor: params.think ? "var(--accent)" : "var(--rule-strong)",
            color: params.think ? "var(--accent-ink)" : "var(--ink-muted)",
          }}
        >
          {params.think ? "ON" : "OFF"}
        </button>
      </div>
    </>
  );
}
