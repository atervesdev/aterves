import { RotateCw, Trash2 } from "lucide-react";
import { resolvePluginIcon } from "../../../pluginIcons";
import type { AtervesModule } from "../../../types";
import { SettingSwitch } from "../SettingsPrimitives";

interface PluginCardProps {
  mod: AtervesModule;
  bilingual: boolean;
  onSelect: (id: string) => void;
  onToggle: (mod: AtervesModule, next: boolean) => void;
  onReload: (pluginId: string) => void;
  onUninstall: (mod: AtervesModule) => void;
}

export function PluginCard({
  mod,
  bilingual,
  onSelect,
  onToggle,
  onReload,
  onUninstall,
}: PluginCardProps) {
  const Icon = resolvePluginIcon(mod.tab?.icon ?? mod.sidebar?.icon);
  const activeStyle = mod.enabled || mod.core;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelect(mod.id)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect(mod.id);
        }
      }}
      className="group px-3 py-2.5 min-h-[60px] border flex flex-col justify-between gap-1.5 text-left transition-colors cursor-pointer hover:bg-[var(--bg-hover)] hover:border-[var(--rule-strong)]"
      style={{
        borderRadius: "var(--ui-card-radius, 2px)",
        borderColor: "var(--rule)",
        backgroundColor: "var(--bg-surface)",
        opacity: activeStyle ? 1 : 0.72,
      }}
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <span
            className="w-6 h-6 mt-0.5 border flex items-center justify-center shrink-0"
            style={{
              borderRadius: "var(--ui-radius, 2px)",
              borderColor: "var(--rule)",
              backgroundColor: activeStyle ? "var(--bg-canvas)" : "transparent",
              color: activeStyle ? "var(--accent)" : "var(--ink-faint)",
            }}
          >
            <Icon className="w-3.5 h-3.5 stroke-[1.4]" />
          </span>

          <div className="min-w-0 flex-1">
            <div
              className="text-[12.5px] font-normal leading-snug break-words"
              style={{ color: "var(--ink-primary)" }}
            >
              {mod.name}
            </div>
            <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
              {bilingual && mod.jpName && (
                <span
                  className="font-jp-display text-[9.5px] font-extralight"
                  style={{ color: "var(--ink-faint)" }}
                >
                  {mod.jpName}
                </span>
              )}
              {mod.version && (
                <span
                  className="font-mono-tech text-[9.5px]"
                  style={{ color: "var(--ink-faint)" }}
                >
                  v{mod.version}
                </span>
              )}
            </div>
          </div>
        </div>

        <div
          className="flex items-center gap-1.5 shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          {mod.core ? (
            <span
              className="font-mono-tech text-[9.5px] px-1.5 py-[1px] border"
              style={{
                borderRadius: "var(--ui-radius, 2px)",
                borderColor: "var(--rule)",
                color: "var(--ink-faint)",
              }}
            >
              CORE
            </span>
          ) : (
            <SettingSwitch
              checked={mod.enabled}
              onChange={(next) => onToggle(mod, next)}
              ariaLabel={`Toggle ${mod.name}`}
            />
          )}
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 pl-[34px]">
        <p
          className="text-[11px] font-light leading-snug line-clamp-1 min-w-0 flex-1"
          style={{ color: "var(--ink-muted)" }}
        >
          {mod.docs?.summary || "Click to inspect details and storage."}
        </p>

        {mod.isExternal && (
          <div
            className="flex items-center gap-0.5 shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              title="Reload plugin"
              onClick={() => onReload(mod.id)}
              className="w-6 h-6 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-elevated)] cursor-pointer"
              style={{ color: "var(--ink-faint)" }}
            >
              <RotateCw className="w-3 h-3 stroke-[1.4]" />
            </button>
            <button
              type="button"
              title="Uninstall plugin"
              onClick={() => onUninstall(mod)}
              className="w-6 h-6 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-elevated)] cursor-pointer"
              style={{ color: "var(--ink-faint)" }}
            >
              <Trash2 className="w-3 h-3 stroke-[1.4]" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
