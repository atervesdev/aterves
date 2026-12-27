import { Database, Download, RotateCw, Trash2 } from "lucide-react";
import { resolvePluginIcon } from "../../../pluginIcons";
import type { PluginDataUsageDto } from "../../../pluginLoader";
import type { AtervesModule } from "../../../types";
import { Modal } from "../../../ui";
import { SettingSwitch } from "../SettingsPrimitives";
import { formatBytesShort, getModuleCapabilities } from "./moduleHelpers";
import { StorageBadges } from "./StorageBadges";

interface PluginDetailsModalProps {
  mod: AtervesModule;
  bilingual: boolean;
  usage?: PluginDataUsageDto;
  onClose: () => void;
  onToggle: (mod: AtervesModule, next: boolean) => void;
  onExport: (id: string, name: string) => void;
  onClearData: (id: string, name: string) => void;
  onReload: (pluginId: string) => void;
  onUninstall: (mod: AtervesModule) => void;
}

export function PluginDetailsModal({
  mod,
  bilingual,
  usage,
  onClose,
  onToggle,
  onExport,
  onClearData,
  onReload,
  onUninstall,
}: PluginDetailsModalProps) {
  const Icon = resolvePluginIcon(mod.tab?.icon ?? mod.sidebar?.icon);
  const capabilities = getModuleCapabilities(mod);

  return (
    <Modal
      title={mod.name}
      subtitle={[
        mod.version ? `v${mod.version}` : null,
        mod.core ? "Core" : mod.isExternal ? "External" : "Optional",
        bilingual && mod.jpName ? mod.jpName : null,
      ]
        .filter(Boolean)
        .join(" · ")}
      icon={
        <Icon
          className="w-4 h-4 stroke-[1.4]"
          style={{
            color: mod.enabled || mod.core ? "var(--accent)" : "var(--ink-faint)",
          }}
        />
      }
      size="lg"
      onClose={onClose}
    >
      <div className="p-5 space-y-4">
        {/* Status & Toggle Bar */}
        <div
          className="px-3.5 py-2.5 border flex items-center justify-between gap-3"
          style={{
            borderRadius: "var(--ui-radius, 2px)",
            borderColor: "var(--rule)",
            backgroundColor: "var(--bg-elevated)",
          }}
        >
          <div>
            <div
              className="text-[12px] font-normal"
              style={{ color: "var(--ink-primary)" }}
            >
              {mod.core
                ? "Core plugin (always enabled)"
                : mod.enabled
                ? "Enabled"
                : "Disabled"}
            </div>
            <div
              className="font-mono-tech text-[10px]"
              style={{ color: "var(--ink-faint)" }}
            >
              {mod.id}
            </div>
          </div>

          {!mod.core && (
            <SettingSwitch
              checked={mod.enabled}
              onChange={(next) => onToggle(mod, next)}
              ariaLabel={`Toggle ${mod.name}`}
            />
          )}
        </div>

        {/* Summary */}
        {mod.docs?.summary && (
          <p
            className="text-[12px] font-light leading-relaxed"
            style={{ color: "var(--ink-secondary)" }}
          >
            {mod.docs.summary}
          </p>
        )}

        {/* Surfaces */}
        {capabilities.length > 0 && (
          <div className="space-y-1.5">
            <div
              className="text-[10.5px] uppercase tracking-[0.1em]"
              style={{ color: "var(--ink-faint)" }}
            >
              Surfaces
            </div>
            <div className="flex flex-wrap gap-1.5">
              {capabilities.map((cap) => (
                <span
                  key={cap}
                  className="font-mono-tech text-[10px] px-2 py-0.5 border"
                  style={{
                    borderRadius: "var(--ui-radius, 2px)",
                    borderColor: "var(--rule)",
                    backgroundColor: "var(--bg-surface)",
                    color: "var(--ink-secondary)",
                  }}
                >
                  {cap}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Capabilities */}
        {mod.docs && mod.docs.capabilities.length > 0 && (
          <div className="space-y-1.5">
            <div
              className="text-[10.5px] uppercase tracking-[0.1em]"
              style={{ color: "var(--ink-faint)" }}
            >
              Capabilities
            </div>
            <ul className="space-y-1 pl-4 list-disc">
              {mod.docs.capabilities.map((cap, idx) => (
                <li
                  key={idx}
                  className="text-[11.5px] font-light leading-relaxed"
                  style={{ color: "var(--ink-secondary)" }}
                >
                  {cap}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Shortcuts */}
        {mod.docs?.shortcuts && mod.docs.shortcuts.length > 0 && (
          <div className="space-y-1.5">
            <div
              className="text-[10.5px] uppercase tracking-[0.1em]"
              style={{ color: "var(--ink-faint)" }}
            >
              Shortcuts
            </div>
            <div className="flex flex-wrap gap-1.5">
              {mod.docs.shortcuts.map((sc) => (
                <kbd
                  key={sc}
                  className="font-mono-tech text-[10px] px-2 py-0.5 border"
                  style={{
                    borderRadius: "var(--ui-radius, 2px)",
                    borderColor: "var(--rule-strong)",
                    backgroundColor: "var(--bg-canvas)",
                    color: "var(--ink-primary)",
                    boxShadow: "0 1px 0 var(--rule-strong)",
                  }}
                >
                  {sc}
                </kbd>
              ))}
            </div>
          </div>
        )}

        {/* Local Data */}
        {!mod.core && usage && (
          <div
            className="p-3 border flex items-center justify-between gap-3 flex-wrap"
            style={{
              borderRadius: "var(--ui-radius, 2px)",
              borderColor: "var(--rule)",
              backgroundColor: "var(--bg-surface)",
            }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <Database
                className="w-3.5 h-3.5 stroke-[1.35] shrink-0"
                style={{ color: "var(--ink-muted)" }}
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span
                    className="text-[11.5px] font-normal"
                    style={{ color: "var(--ink-primary)" }}
                  >
                    Local data · {formatBytesShort(usage.sizeBytes)}
                  </span>
                  <StorageBadges usage={usage} />
                </div>
                {mod.enabled && !mod.isExternal && (
                  <div
                    className="text-[10.5px] font-light mt-0.5"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    Disable this plugin first to clear its stored data.
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => onExport(mod.id, mod.name)}
                className="h-7 px-2.5 border flex items-center gap-1 text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{
                  borderRadius: "var(--ui-radius, 2px)",
                  borderColor: "var(--rule-strong)",
                  color: "var(--ink-secondary)",
                }}
              >
                <Download className="w-3 h-3 stroke-[1.4]" />
                <span>Export</span>
              </button>
              {!mod.isExternal && !mod.enabled && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onClearData(mod.id, mod.name);
                  }}
                  className="h-7 px-2.5 border flex items-center gap-1 text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
                  style={{
                    borderRadius: "var(--ui-radius, 2px)",
                    borderColor: "var(--danger, #c43b3b)",
                    color: "var(--danger, #c43b3b)",
                  }}
                >
                  <Trash2 className="w-3 h-3 stroke-[1.4]" />
                  <span>Clear</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* AI Context Snippet */}
        {mod.docs?.aiContext && (
          <div className="space-y-1.5">
            <div
              className="text-[10.5px] uppercase tracking-[0.1em]"
              style={{ color: "var(--ink-faint)" }}
            >
              AI Context Snippet
            </div>
            <div
              className="p-2.5 border font-mono-tech text-[10.5px] leading-relaxed select-text"
              style={{
                borderRadius: "var(--ui-radius, 2px)",
                borderColor: "var(--rule)",
                backgroundColor: "var(--bg-canvas)",
                color: "var(--ink-muted)",
              }}
            >
              {mod.docs.aiContext}
            </div>
          </div>
        )}

        {/* External Actions Footer */}
        {mod.isExternal && (
          <div
            className="pt-3 border-t flex items-center justify-between gap-2"
            style={{ borderColor: "var(--rule)" }}
          >
            <button
              type="button"
              onClick={() => onReload(mod.id)}
              className="h-8 px-3 border flex items-center gap-1.5 text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{
                borderRadius: "var(--ui-radius, 2px)",
                borderColor: "var(--rule-strong)",
                color: "var(--ink-secondary)",
              }}
            >
              <RotateCw className="w-3.5 h-3.5 stroke-[1.4]" />
              <span>Reload</span>
            </button>
            <button
              type="button"
              onClick={() => onUninstall(mod)}
              className="h-8 px-3 border flex items-center gap-1.5 text-[11.5px] font-normal hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{
                borderRadius: "var(--ui-radius, 2px)",
                borderColor: "var(--danger, #c43b3b)",
                color: "var(--danger, #c43b3b)",
              }}
            >
              <Trash2 className="w-3.5 h-3.5 stroke-[1.4]" />
              <span>Uninstall</span>
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
}
