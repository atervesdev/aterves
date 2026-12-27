import { Database, Download, Trash2 } from "lucide-react";
import { isTauriRuntime } from "../../../ipc";
import type { PluginDataUsageDto } from "../../../pluginLoader";
import type { AtervesModule } from "../../../types";
import { SettingSection } from "../SettingsPrimitives";
import { formatBytesShort } from "./moduleHelpers";
import { StorageBadges } from "./StorageBadges";

interface PluginStorageOverviewProps {
  orphanedUsage: PluginDataUsageDto[];
  installedDataUsage: PluginDataUsageDto[];
  moduleById: Map<string, AtervesModule>;
  totalStorageBytes: number;
  onExport: (id: string, name: string) => void;
  onClear: (id: string, name: string) => void;
}

export function PluginStorageOverview({
  orphanedUsage,
  installedDataUsage,
  moduleById,
  totalStorageBytes,
  onExport,
  onClear,
}: PluginStorageOverviewProps) {
  const isDesktop = isTauriRuntime();

  return (
    <SettingSection
      title="Plugin Data & Storage"
      description={
        isDesktop
          ? "Inspect, export, or remove isolated SQLite databases, files, and KV entries saved by plugins."
          : "Local storage inspection is available in the desktop app."
      }
      action={
        isDesktop && totalStorageBytes > 0 ? (
          <span
            className="font-mono-tech text-[10.5px]"
            style={{ color: "var(--ink-secondary)" }}
          >
            {formatBytesShort(totalStorageBytes)} total
          </span>
        ) : undefined
      }
    >
      {orphanedUsage.length === 0 && installedDataUsage.length === 0 ? (
        <div
          className="px-4 py-6 text-center text-[12px] font-light"
          style={{ color: "var(--ink-faint)" }}
        >
          {isDesktop
            ? "No plugin storage data recorded yet."
            : "Run inside Aterves desktop to inspect plugin storage usage."}
        </div>
      ) : (
        <>
          {orphanedUsage.map((item) => (
            <div
              key={`orphan-${item.id}`}
              className="px-4 py-2.5 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Database
                  className="w-3.5 h-3.5 stroke-[1.35] shrink-0"
                  style={{ color: "var(--accent)" }}
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className="font-mono-tech text-[11.5px] truncate"
                      style={{ color: "var(--ink-primary)" }}
                    >
                      {item.id}
                    </span>
                    <span
                      className="text-[10px] font-light"
                      style={{ color: "var(--accent)" }}
                    >
                      · Uninstalled
                    </span>
                    <span
                      className="font-mono-tech text-[10px]"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      {formatBytesShort(item.sizeBytes)}
                    </span>
                    <StorageBadges usage={item} />
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onExport(item.id, item.id)}
                  className="h-6 px-2 border flex items-center gap-1 text-[10.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
                  style={{
                    borderRadius: "var(--ui-radius, 2px)",
                    borderColor: "var(--rule-strong)",
                    color: "var(--ink-secondary)",
                  }}
                >
                  <Download className="w-2.5 h-2.5 stroke-[1.4]" />
                  <span>Export</span>
                </button>
                <button
                  type="button"
                  onClick={() => onClear(item.id, item.id)}
                  className="h-6 px-2 border flex items-center gap-1 text-[10.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
                  style={{
                    borderRadius: "var(--ui-radius, 2px)",
                    borderColor: "var(--danger, #c43b3b)",
                    color: "var(--danger, #c43b3b)",
                  }}
                >
                  <Trash2 className="w-2.5 h-2.5 stroke-[1.4]" />
                  <span>Remove</span>
                </button>
              </div>
            </div>
          ))}

          {installedDataUsage.map((item) => {
            const mod = moduleById.get(item.id)!;
            const canClear = !mod.core && !mod.isExternal && !mod.enabled;
            return (
              <div
                key={item.id}
                className="px-4 py-2.5 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Database
                    className="w-3.5 h-3.5 stroke-[1.35] shrink-0"
                    style={{ color: "var(--ink-faint)" }}
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className="text-[12px] font-normal truncate"
                        style={{ color: "var(--ink-primary)" }}
                      >
                        {mod.name}
                      </span>
                      <span
                        className="font-mono-tech text-[10px]"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        {formatBytesShort(item.sizeBytes)}
                      </span>
                      <StorageBadges usage={item} />
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onExport(mod.id, mod.name)}
                    className="h-6 px-2 border flex items-center gap-1 text-[10.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
                    style={{
                      borderRadius: "var(--ui-radius, 2px)",
                      borderColor: "var(--rule-strong)",
                      color: "var(--ink-secondary)",
                    }}
                  >
                    <Download className="w-2.5 h-2.5 stroke-[1.4]" />
                    <span>Export</span>
                  </button>
                  {canClear && (
                    <button
                      type="button"
                      onClick={() => onClear(mod.id, mod.name)}
                      className="h-6 px-2 border flex items-center gap-1 text-[10.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
                      style={{
                        borderRadius: "var(--ui-radius, 2px)",
                        borderColor: "var(--danger, #c43b3b)",
                        color: "var(--danger, #c43b3b)",
                      }}
                    >
                      <Trash2 className="w-2.5 h-2.5 stroke-[1.4]" />
                      <span>Clear</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </>
      )}
    </SettingSection>
  );
}
