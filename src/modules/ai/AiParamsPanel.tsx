import { RotateCcw, Save, X } from "lucide-react";
import { RightSidebarShell } from "../../core/components/RightSidebarShell";
import type { AiGenParams, AiProviderMode, AiSettingsConfig } from "./types";
import { DEFAULT_AI_GEN_PARAMS } from "./types";
import { ParamsPromptSection } from "./params/ParamsPromptSection";
import { ParamsSamplingSection } from "./params/ParamsSamplingSection";

export interface AiParamsPanelProps {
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
  const patchParams = (partial: Partial<AiGenParams>) => {
    onChangeParams({ ...params, ...partial });
  };

  return (
    <RightSidebarShell
      open={open}
      width={292}
      innerClassName="flex flex-col overflow-hidden"
    >
      {/* 46px Header */}
      <div
        className="h-[46px] shrink-0 px-4 border-b flex items-center justify-between select-none"
        style={{ borderColor: "var(--rule)" }}
      >
        <div className="flex items-baseline gap-2">
          <span
            className="aterves-title text-[10.5px]"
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
        <ParamsPromptSection
          systemPrompt={systemPrompt}
          customInstruction={customInstruction}
          userNickname={userNickname}
          userOccupation={userOccupation}
          userAbout={userAbout}
          params={params}
          onChangeSystemPrompt={onChangeSystemPrompt}
          onUpdatePersonalization={onUpdatePersonalization}
          onPatchParams={patchParams}
        />
        <ParamsSamplingSection
          providerMode={providerMode}
          params={params}
          onPatchParams={patchParams}
        />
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
    </RightSidebarShell>
  );
}
