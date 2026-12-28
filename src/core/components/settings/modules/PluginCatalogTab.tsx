import { useState } from "react";
import {
  ArrowDownToLine,
  Check,
  ChevronDown,
  ChevronRight,
  Loader2,
  RefreshCw,
  RotateCw,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { isTauriRuntime } from "../../../ipc";
import { resolvePluginIcon } from "../../../pluginIcons";
import type {
  CatalogPluginItemDto,
  PluginCatalogResponseDto,
} from "../../../pluginLoader";
import type { AtervesModule } from "../../../types";
import { filterCatalogPlugins, formatBytesShort } from "./moduleHelpers";

interface PluginCatalogTabProps {
  bilingual: boolean;
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  catalog: PluginCatalogResponseDto | null;
  catalogLoading: boolean;
  catalogError: string | null;
  catalogBusyIds: Record<string, boolean>;
  catalogUpdatingAll: boolean;
  moduleById: Map<string, AtervesModule>;
  onRefresh: () => void;
  onUpdateAll: () => void;
  onRequestInstall: (item: CatalogPluginItemDto) => void;
  onSelectPlugin: (id: string) => void;
  onUninstallPlugin: (mod: AtervesModule) => void;
}

export function PluginCatalogTab({
  bilingual,
  searchQuery,
  onSearchQueryChange,
  catalog,
  catalogLoading,
  catalogError,
  catalogBusyIds,
  catalogUpdatingAll,
  moduleById,
  onRefresh,
  onUpdateAll,
  onRequestInstall,
  onSelectPlugin,
  onUninstallPlugin,
}: PluginCatalogTabProps) {
  const [expandedChangelogIds, setExpandedChangelogIds] = useState<
    Record<string, boolean>
  >({});
  const toggleChangelog = (id: string) => {
    setExpandedChangelogIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };
  const filtered = filterCatalogPlugins(catalog?.plugins ?? [], searchQuery);

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="relative flex-1 min-w-[200px] max-w-[320px]">
          <Search
            className="w-3.5 h-3.5 stroke-[1.35] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
            style={{ color: "var(--ink-faint)" }}
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            placeholder="Search official plugins…"
            className="w-full h-8 pl-8 pr-7 border text-[12px] font-light outline-none placeholder:text-[var(--ink-faint)]"
            style={{
              borderRadius: "var(--ui-radius, 2px)",
              borderColor: "var(--rule)",
              backgroundColor: "var(--bg-surface)",
              color: "var(--ink-primary)",
            }}
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="Clear catalog search"
              onClick={() => onSearchQueryChange("")}
              className="w-5 h-5 absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ color: "var(--ink-faint)" }}
            >
              <X className="w-3 h-3 stroke-[1.5]" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {catalog && catalog.updateCount > 0 && (
            <button
              type="button"
              disabled={catalogUpdatingAll}
              onClick={onUpdateAll}
              className="h-8 px-3 border inline-flex items-center gap-1.5 font-mono-tech text-[10.5px] uppercase tracking-[0.06em] transition-opacity hover:opacity-90 cursor-pointer disabled:opacity-50"
              style={{
                borderRadius: "var(--ui-radius, 2px)",
                backgroundColor: "var(--accent)",
                borderColor: "var(--accent)",
                color: "var(--accent-ink)",
              }}
            >
              {catalogUpdatingAll ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <RotateCw className="w-3 h-3 stroke-[1.6]" />
              )}
              <span>Update All ({catalog.updateCount})</span>
            </button>
          )}
          <button
            type="button"
            disabled={catalogLoading}
            onClick={onRefresh}
            className="h-8 px-2.5 border inline-flex items-center gap-1.5 font-mono-tech text-[10.5px] uppercase tracking-[0.06em] hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-50"
            style={{
              borderRadius: "var(--ui-radius, 2px)",
              borderColor: "var(--rule-strong)",
              color: "var(--ink-primary)",
            }}
          >
            {catalogLoading ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <RefreshCw className="w-3 h-3 stroke-[1.4]" />
            )}
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {!isTauriRuntime() ? (
        <div
          className="py-10 px-4 text-center border text-[12px] font-light"
          style={{
            borderRadius: "var(--ui-card-radius, 2px)",
            borderColor: "var(--rule)",
            backgroundColor: "var(--bg-surface)",
            color: "var(--ink-muted)",
          }}
        >
          The signed official plugin catalog is available in the Aterves desktop
          app.
        </div>
      ) : catalog && !catalog.signingConfigured ? (
        <div
          className="py-10 px-6 text-center border space-y-2"
          style={{
            borderRadius: "var(--ui-card-radius, 2px)",
            borderColor: "var(--rule)",
            backgroundColor: "var(--bg-surface)",
          }}
        >
          <div
            className="text-[12.5px] font-normal"
            style={{ color: "var(--ink-primary)" }}
          >
            Plugin registry signing key is not configured yet
          </div>
          <p
            className="text-[11.5px] font-light max-w-[460px] mx-auto"
            style={{ color: "var(--ink-muted)" }}
          >
            Run <code className="font-mono-tech">bun run registry:keygen</code>{" "}
            inside <code className="font-mono-tech">plugins/</code> to embed{" "}
            <code className="font-mono-tech">
              src-tauri/plugins-public.key
            </code>
            , or install local packages from the Installed tab.
          </p>
        </div>
      ) : catalogError ? (
        <div
          className="py-8 px-5 text-center border space-y-2"
          style={{
            borderRadius: "var(--ui-card-radius, 2px)",
            borderColor: "var(--rule)",
            backgroundColor: "var(--bg-surface)",
          }}
        >
          <div
            className="text-[12.5px] font-normal"
            style={{ color: "var(--ink-primary)" }}
          >
            Could not load official plugin catalog
          </div>
          <p
            className="text-[11px] font-mono-tech max-w-[520px] mx-auto break-words"
            style={{ color: "var(--ink-muted)" }}
          >
            {catalogError}
          </p>
        </div>
      ) : catalogLoading && !catalog ? (
        <div
          className="py-10 text-center border text-[12px] font-light flex items-center justify-center gap-2"
          style={{
            borderRadius: "var(--ui-card-radius, 2px)",
            borderColor: "var(--rule)",
            backgroundColor: "var(--bg-surface)",
            color: "var(--ink-muted)",
          }}
        >
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          <span>Fetching verified catalog from atervesdev/plugins…</span>
        </div>
      ) : filtered.length === 0 ? (
        <div
          className="py-10 text-center border text-[12px] font-light"
          style={{
            borderRadius: "var(--ui-card-radius, 2px)",
            borderColor: "var(--rule)",
            backgroundColor: "var(--bg-surface)",
            color: "var(--ink-muted)",
          }}
        >
          No catalog plugins match your search.
        </div>
      ) : (
        <div className="space-y-2">
          <div
            className="flex items-center justify-between text-[10.5px] font-mono-tech px-0.5"
            style={{ color: "var(--ink-faint)" }}
          >
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck
                className="w-3 h-3 stroke-[1.5]"
                style={{ color: "var(--accent)" }}
              />
              <span>
                Ed25519-verified official plugins · hot-installs with zero
                restart
              </span>
            </span>
            <span>
              {filtered.length} plugin{filtered.length === 1 ? "" : "s"}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {filtered.map((item) => {
              const Icon = resolvePluginIcon(item.icon ?? undefined);
              const busy = Boolean(catalogBusyIds[item.id]) || catalogUpdatingAll;
              const installedMod = moduleById.get(item.id) ?? null;
              const isManageable =
                Boolean(installedMod) &&
                (item.status === "installed" ||
                  item.status === "update_available");
              return (
                <div
                  key={item.id}
                  role={isManageable ? "button" : undefined}
                  tabIndex={isManageable ? 0 : undefined}
                  onClick={
                    isManageable ? () => onSelectPlugin(item.id) : undefined
                  }
                  onKeyDown={
                    isManageable
                      ? (e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            onSelectPlugin(item.id);
                          }
                        }
                      : undefined
                  }
                  className={`p-3 border flex flex-col justify-between gap-2 transition-colors ${
                    isManageable
                      ? "cursor-pointer hover:bg-[var(--bg-hover)] hover:border-[var(--rule-strong)]"
                      : ""
                  }`}
                  style={{
                    borderRadius: "var(--ui-card-radius, 2px)",
                    borderColor:
                      item.status === "update_available"
                        ? "var(--accent)"
                        : "var(--rule)",
                    backgroundColor: "var(--bg-surface)",
                  }}
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <span
                        className="w-6 h-6 mt-0.5 border flex items-center justify-center shrink-0"
                        style={{
                          borderRadius: "var(--ui-radius, 2px)",
                          borderColor: "var(--rule)",
                          backgroundColor: "var(--bg-canvas)",
                          color: "var(--accent)",
                        }}
                      >
                        <Icon className="w-3.5 h-3.5 stroke-[1.4]" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div
                          className="text-[12.5px] font-normal leading-snug break-words flex items-center gap-1.5 flex-wrap"
                          style={{ color: "var(--ink-primary)" }}
                        >
                          <span>{item.name}</span>
                          {item.isNew && item.status === "not_installed" && (
                            <span
                              className="px-1 py-[1px] border font-mono-tech text-[8.5px] uppercase tracking-[0.06em]"
                              style={{
                                borderRadius: "var(--ui-radius, 2px)",
                                borderColor: "var(--accent)",
                                color: "var(--accent)",
                              }}
                            >
                              New
                            </span>
                          )}
                        </div>
                        <div
                          className="font-mono-tech text-[9.5px] mt-0.5 flex items-center gap-1.5 flex-wrap"
                          style={{ color: "var(--ink-faint)" }}
                        >
                          {bilingual && item.jpName && (
                            <span className="font-jp-display font-extralight">
                              {item.jpName}
                            </span>
                          )}
                          <span>v{item.version}</span>
                          <span>·</span>
                          <span>{formatBytesShort(item.size)}</span>
                        </div>
                      </div>
                    </div>

                    <div
                      className="flex items-center gap-1 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {item.status === "installed" ? (
                        <>
                          <button
                            type="button"
                            onClick={() => onSelectPlugin(item.id)}
                            className="h-6 px-2 border inline-flex items-center gap-1 font-mono-tech text-[9.5px] uppercase hover:bg-[var(--bg-hover)] cursor-pointer"
                            style={{
                              borderRadius: "var(--ui-radius, 2px)",
                              borderColor: "var(--rule)",
                              color: "var(--ink-muted)",
                            }}
                            title="Manage plugin"
                          >
                            <Check
                              className="w-3 h-3 stroke-[1.6]"
                              style={{ color: "var(--accent)" }}
                            />
                            <span>Installed</span>
                          </button>
                          {installedMod?.isExternal && (
                            <button
                              type="button"
                              title="Uninstall plugin"
                              onClick={() => onUninstallPlugin(installedMod)}
                              className="h-6 w-6 border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                              style={{
                                borderRadius: "var(--ui-radius, 2px)",
                                borderColor: "var(--rule)",
                                color: "var(--ink-faint)",
                              }}
                            >
                              <Trash2 className="w-3 h-3 stroke-[1.4]" />
                            </button>
                          )}
                        </>
                      ) : item.status === "incompatible" ? (
                        <span
                          className="h-6 px-2 border inline-flex items-center font-mono-tech text-[9px] uppercase"
                          style={{
                            borderRadius: "var(--ui-radius, 2px)",
                            borderColor: "var(--rule)",
                            color: "var(--ink-faint)",
                          }}
                          title={item.incompatibleReason ?? undefined}
                        >
                          v{item.minAppVersion}+
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onRequestInstall(item)}
                          className="h-6 px-2.5 border inline-flex items-center gap-1 font-mono-tech text-[9.5px] uppercase tracking-[0.06em] transition-opacity hover:opacity-90 cursor-pointer disabled:opacity-50"
                          style={
                            item.status === "update_available"
                              ? {
                                  borderRadius: "var(--ui-radius, 2px)",
                                  backgroundColor: "var(--accent)",
                                  borderColor: "var(--accent)",
                                  color: "var(--accent-ink)",
                                }
                              : {
                                  borderRadius: "var(--ui-radius, 2px)",
                                  backgroundColor: "var(--bg-canvas)",
                                  borderColor: "var(--rule-strong)",
                                  color: "var(--ink-primary)",
                                }
                          }
                          title={
                            item.status === "update_available"
                              ? `Update from v${item.installedVersion} to v${item.version}`
                              : `Install ${item.name} v${item.version}`
                          }
                        >
                          {busy ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : item.status === "update_available" ? (
                            <RotateCw className="w-3 h-3 stroke-[1.6]" />
                          ) : (
                            <ArrowDownToLine className="w-3 h-3 stroke-[1.5]" />
                          )}
                          <span>
                            {item.status === "update_available"
                              ? "Update"
                              : "Install"}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>

                  <p
                    className="text-[11.5px] font-light leading-relaxed line-clamp-2 pl-[34px]"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    {item.description}
                  </p>
                  {item.changelog && item.changelog.length > 0 && (
                    <div
                      className="pl-[34px] space-y-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => toggleChangelog(item.id)}
                        className="inline-flex items-center gap-1 font-mono-tech text-[9.5px] hover:underline cursor-pointer"
                        style={{ color: "var(--ink-secondary)" }}
                      >
                        {expandedChangelogIds[item.id] ? (
                          <ChevronDown className="w-3 h-3" />
                        ) : (
                          <ChevronRight className="w-3 h-3" />
                        )}
                        <span>
                          {item.status === "update_available"
                            ? "What's changed"
                            : "Changelog"}
                        </span>
                      </button>
                      {expandedChangelogIds[item.id] && (
                        <div
                          className="p-2 border space-y-1.5 text-[10.5px] font-mono-tech"
                          style={{
                            borderRadius: "var(--ui-radius, 2px)",
                            borderColor: "var(--rule)",
                            backgroundColor: "var(--bg-canvas)",
                            color: "var(--ink-secondary)",
                          }}
                        >
                          {item.changelog.slice(0, 2).map((entry) => (
                            <div key={entry.version} className="space-y-0.5">
                              <div
                                className="flex items-center justify-between text-[9.5px]"
                                style={{ color: "var(--ink-primary)" }}
                              >
                                <span>v{entry.version}</span>
                                {entry.date && (
                                  <span style={{ color: "var(--ink-faint)" }}>
                                    {entry.date}
                                  </span>
                                )}
                              </div>
                              {entry.added.map((line, idx) => (
                                <div key={`a-${idx}`}>+ {line}</div>
                              ))}
                              {entry.changed.map((line, idx) => (
                                <div key={`c-${idx}`}>~ {line}</div>
                              ))}
                              {entry.fixed.map((line, idx) => (
                                <div key={`f-${idx}`}>- {line}</div>
                              ))}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
