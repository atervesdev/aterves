import { RotateCcw } from "lucide-react";
import {
  DEFAULT_AI_SETTINGS,
  type AiSettingsConfig,
} from "../../../../modules/ai/types";
import {
  SettingRow,
  SettingSection,
  SettingSwitch,
} from "../SettingsPrimitives";

interface AiPersonalizationSectionProps {
  aiSettings: AiSettingsConfig;
  onUpdateAiSettings: (patch: Partial<AiSettingsConfig>) => void;
}

export function AiPersonalizationSection({
  aiSettings,
  onUpdateAiSettings,
}: AiPersonalizationSectionProps) {
  return (
    <div className="space-y-6">
      <SettingSection
        title="Instructions"
        action={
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
  );
}
