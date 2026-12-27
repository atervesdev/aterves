import { ATERVES_AI_TOOLS } from "../../../../modules/ai/tools";
import type { AiSettingsConfig } from "../../../../modules/ai/types";
import {
  SettingRow,
  SettingSection,
  SettingSwitch,
} from "../SettingsPrimitives";

interface AiToolsSectionProps {
  aiSettings: AiSettingsConfig;
  onUpdateAiSettings: (patch: Partial<AiSettingsConfig>) => void;
}

export function AiToolsSection({
  aiSettings,
  onUpdateAiSettings,
}: AiToolsSectionProps) {
  const allToolNames = ATERVES_AI_TOOLS.map((t) => t.function.name);

  return (
    <SettingSection
      title="AI Tool Access"
      description="Enabled tools are sent with AI requests when the chat Tools switch is turned on."
      action={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onUpdateAiSettings({ enabledTools: allToolNames })}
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
                      : aiSettings.enabledTools.filter((item) => item !== name),
                  })
                }
                ariaLabel={`Toggle tool ${name}`}
              />
            }
          />
        );
      })}
    </SettingSection>
  );
}
