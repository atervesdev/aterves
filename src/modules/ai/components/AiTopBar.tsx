import {
  Brain,
  Check,
  Download,
  PanelLeft,
  RefreshCw,
  Settings2,
  Wrench,
} from "lucide-react";
import { Dropdown } from "../../../core/ui";
import type {
  AiGenParams,
  AiModelCapabilities,
  AiModelInfo,
} from "../types";

export interface AiTopBarProps {
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  chatModel: string;
  modelChoices: AiModelInfo[];
  loadingModels: boolean;
  streaming: boolean;
  params: AiGenParams;
  toolsEnabled: boolean;
  enabledTools: string[];
  modelCaps: AiModelCapabilities | null;
  canExport: boolean;
  exported: boolean;
  onModelChange: (nextModel: string) => void;
  onRefreshModels: () => void;
  onToggleThink: () => void;
  onToggleTools: () => void;
  onExportChat: () => void;
  onOpenAiSettings: () => void;
}

export function AiTopBar({
  sidebarOpen,
  onToggleSidebar,
  chatModel,
  modelChoices,
  loadingModels,
  streaming,
  params,
  toolsEnabled,
  enabledTools,
  modelCaps,
  canExport,
  exported,
  onModelChange,
  onRefreshModels,
  onToggleThink,
  onToggleTools,
  onExportChat,
  onOpenAiSettings,
}: AiTopBarProps) {
  const toolsActive = toolsEnabled && enabledTools.length > 0;

  return (
    <div
      className="h-[52px] shrink-0 px-4 border-b flex items-center justify-between gap-3 select-none"
      style={{
        borderColor: "var(--chat-border)",
        backgroundColor: "var(--bg-canvas)",
      }}
    >
      {/* Left: Sidebar Toggle + Model Picker + Refresh + Thinking */}
      <div className="flex items-center gap-2 min-w-0">
        <button
          type="button"
          onClick={onToggleSidebar}
          className="w-8 h-8 rounded-lg border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer transition-colors shrink-0"
          style={{
            borderColor: "var(--chat-border)",
            color: "var(--chat-ink-secondary)",
          }}
          title={sidebarOpen ? "Hide chat list" : "Show chat list"}
        >
          <PanelLeft className="w-4 h-4 stroke-[1.7]" />
        </button>

        <div className="flex items-center gap-1.5 min-w-0">
          <Dropdown
            variant="field"
            fullWidth={false}
            size="md"
            value={chatModel}
            disabled={streaming}
            title="Active Model"
            ariaLabel="Active Model"
            className="max-w-[270px]"
            triggerClassName="rounded-lg text-[12.5px] font-medium"
            options={modelChoices.map((m) => ({
              value: m.id,
              label: m.id,
              hint: m.parameterSize || undefined,
            }))}
            onChange={onModelChange}
          />

          <button
            type="button"
            onClick={onRefreshModels}
            disabled={loadingModels}
            className="w-8 h-8 rounded-lg border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-40 transition-colors shrink-0"
            style={{
              borderColor: "var(--chat-border)",
              color: "var(--chat-ink-secondary)",
            }}
            title="Refresh available models"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 stroke-[1.7] ${loadingModels ? "animate-spin" : ""}`}
            />
          </button>
        </div>

        {/* Quick Thinking Toggle */}
        <button
          type="button"
          onClick={onToggleThink}
          disabled={streaming}
          className="h-8 px-3 rounded-lg border flex items-center gap-1.5 text-[12px] font-medium cursor-pointer transition-colors disabled:opacity-40 shrink-0"
          style={{
            borderColor: params.think ? "var(--accent)" : "var(--chat-border)",
            backgroundColor: params.think ? "var(--accent-soft)" : "transparent",
            color: params.think ? "var(--accent)" : "var(--chat-ink-secondary)",
          }}
          title="Toggle model thinking / reasoning trace"
        >
          <Brain className="w-3.5 h-3.5 stroke-[1.75]" />
          <span>Thinking</span>
          <span
            className="w-1.5 h-1.5 rounded-full"
            style={{
              backgroundColor: params.think
                ? "var(--accent)"
                : "var(--chat-border-strong)",
            }}
          />
        </button>
      </div>

      {/* Right: Tools Toggle + Export + Settings */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onToggleTools}
          className="h-8 px-3 rounded-lg border flex items-center gap-1.5 text-[12px] font-medium hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
          style={{
            borderColor: toolsActive ? "var(--accent)" : "var(--chat-border)",
            backgroundColor: toolsActive ? "var(--accent-soft)" : "transparent",
            color: toolsActive ? "var(--accent)" : "var(--chat-ink-secondary)",
          }}
          title={
            enabledTools.length === 0
              ? "No tools enabled in Settings → AI Tool Access"
              : toolsEnabled
                ? `Workspace tools ON (${enabledTools.join(", ")}${modelCaps ? ` · vision: ${modelCaps.vision ? "yes" : "no"}` : ""})`
                : "Workspace tools OFF — click to enable file search & auto-tagging"
          }
        >
          <Wrench className="w-3.5 h-3.5 stroke-[1.75]" />
          <span>Tools</span>
        </button>

        {canExport && (
          <button
            type="button"
            onClick={onExportChat}
            className="h-8 px-3 rounded-lg border flex items-center gap-1.5 text-[12px] font-medium hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
            style={{
              borderColor: "var(--chat-border)",
              color: exported ? "var(--accent)" : "var(--chat-ink-secondary)",
            }}
            title="Export chat transcript as Markdown into workspace"
          >
            {exported ? (
              <Check className="w-3.5 h-3.5 stroke-[1.9]" />
            ) : (
              <Download className="w-3.5 h-3.5 stroke-[1.7]" />
            )}
            <span>{exported ? "Exported" : "Export"}</span>
          </button>
        )}

        <button
          type="button"
          onClick={onOpenAiSettings}
          className="h-8 px-3 rounded-lg border flex items-center gap-1.5 text-[12px] font-medium hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
          style={{
            borderColor: "var(--chat-border-strong)",
            color: "var(--chat-ink-secondary)",
          }}
          title="Open AI & Models Settings (Parameters, Prompts & Personalization)"
        >
          <Settings2 className="w-3.5 h-3.5 stroke-[1.7]" />
          <span>Settings</span>
        </button>
      </div>
    </div>
  );
}
