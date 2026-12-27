import { FolderPlus, PackagePlus, Search, X } from "lucide-react";
import { isTauriRuntime } from "../../../ipc";
import type { AtervesModule, ModuleCategory } from "../../../types";
import { SettingSegment } from "../SettingsPrimitives";
import {
  CATEGORY_TABS,
  type ModulesSubTab,
  type PluginFilter,
} from "./moduleHelpers";
import { PluginCard } from "./PluginCard";

interface PluginListSectionProps {
  subTab: Exclude<ModulesSubTab, "catalog" | "storage">;
  bilingual: boolean;
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  filter: PluginFilter;
  onFilterChange: (value: PluginFilter) => void;
  installing: boolean;
  visibleModules: AtervesModule[];
  countByCategory: Record<ModuleCategory, { enabled: number; total: number }>;
  onPickAndInspect: (mode: "folder" | "archive") => void;
  onSelectPlugin: (id: string) => void;
  onTogglePlugin: (mod: AtervesModule, next: boolean) => void;
  onReloadPlugin: (pluginId: string) => void;
  onUninstallPlugin: (mod: AtervesModule) => void;
}

export function PluginListSection({
  subTab,
  bilingual,
  searchQuery,
  onSearchQueryChange,
  filter,
  onFilterChange,
  installing,
  visibleModules,
  countByCategory,
  onPickAndInspect,
  onSelectPlugin,
  onTogglePlugin,
  onReloadPlugin,
  onUninstallPlugin,
}: PluginListSectionProps) {
  const trimmedQuery = searchQuery.trim();
  const isDesktop = isTauriRuntime();

  return (
    <div className="space-y-3">
      {/* Calm Search + Filter + Install Toolbar */}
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
            onKeyDown={(e) => {
              if (e.key === "Escape" && searchQuery) {
                e.stopPropagation();
                onSearchQueryChange("");
              }
            }}
            placeholder="Search all plugins…"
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
              aria-label="Clear plugin search"
              onClick={() => onSearchQueryChange("")}
              className="w-5 h-5 absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ color: "var(--ink-faint)" }}
            >
              <X className="w-3 h-3 stroke-[1.5]" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {subTab !== "external" && (
            <SettingSegment<PluginFilter>
              size="xs"
              value={filter}
              onChange={onFilterChange}
              options={[
                { value: "all", label: "All" },
                { value: "builtin", label: "Optional" },
                { value: "core", label: "Core" },
                { value: "disabled", label: "Off" },
              ]}
            />
          )}

          {isDesktop && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={installing}
                onClick={() => onPickAndInspect("archive")}
                className="h-7 px-2.5 border inline-flex items-center gap-1.5 text-[11px] font-normal hover:bg-[var(--bg-hover)] transition-colors cursor-pointer disabled:opacity-50"
                style={{
                  borderRadius: "var(--ui-radius, 2px)",
                  borderColor: "var(--rule-strong)",
                  backgroundColor: "var(--bg-surface)",
                  color: "var(--ink-primary)",
                }}
                title="Install from .aterves-plugin or .zip"
              >
                <PackagePlus className="w-3 h-3 stroke-[1.4]" />
                <span>Install</span>
              </button>
              <button
                type="button"
                disabled={installing}
                onClick={() => onPickAndInspect("folder")}
                className="h-7 px-2 border inline-flex items-center gap-1 text-[11px] font-light hover:bg-[var(--bg-hover)] transition-colors cursor-pointer disabled:opacity-50"
                style={{
                  borderRadius: "var(--ui-radius, 2px)",
                  borderColor: "var(--rule)",
                  backgroundColor: "var(--bg-surface)",
                  color: "var(--ink-secondary)",
                }}
                title="Install plugin from folder"
              >
                <FolderPlus className="w-3 h-3 stroke-[1.4]" />
                <span>Folder</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Subtle context meta strip */}
      <div className="flex items-center justify-between gap-2 px-0.5 text-[11px] font-light">
        <span style={{ color: "var(--ink-muted)" }}>
          {trimmedQuery ? (
            <>
              Showing{" "}
              <span style={{ color: "var(--ink-primary)" }}>
                {visibleModules.length}
              </span>{" "}
              match{visibleModules.length === 1 ? "" : "es"} across all
              categories
            </>
          ) : subTab === "external" ? (
            <>
              Installed from{" "}
              <code className="font-mono-tech text-[10.5px]">
                .aterves/plugins
              </code>
            </>
          ) : (
            <>
              {countByCategory[subTab].enabled} of{" "}
              {countByCategory[subTab].total} active
              {bilingual && (
                <span
                  className="font-jp-display ml-2 text-[10px]"
                  style={{ color: "var(--ink-faint)" }}
                >
                  {CATEGORY_TABS.find((c) => c.id === subTab)?.jpLabel}
                </span>
              )}
            </>
          )}
        </span>

        <span className="text-[10.5px]" style={{ color: "var(--ink-faint)" }}>
          Click any card for details &amp; data
        </span>
      </div>

      {/* 2-Column Uniform Card Grid */}
      {visibleModules.length === 0 ? (
        <div
          className="py-12 px-6 text-center border space-y-3"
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
            {subTab === "external" && !trimmedQuery
              ? "No external plugins installed"
              : "No matching plugins"}
          </div>
          <p
            className="text-[11.5px] font-light max-w-[380px] mx-auto"
            style={{ color: "var(--ink-muted)" }}
          >
            {subTab === "external" && !trimmedQuery
              ? "Install a .aterves-plugin archive or unpacked plugin folder from .aterves/plugins to extend Aterves."
              : "Try clearing the search query or switching the filter segment."}
          </p>
          {subTab === "external" && !trimmedQuery && isDesktop && (
            <div className="flex items-center justify-center gap-2 pt-1">
              <button
                type="button"
                disabled={installing}
                onClick={() => onPickAndInspect("archive")}
                className="h-8 px-3 border inline-flex items-center gap-1.5 text-[11.5px] font-normal hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{
                  borderRadius: "var(--ui-radius, 2px)",
                  borderColor: "var(--rule-strong)",
                  backgroundColor: "var(--bg-canvas)",
                  color: "var(--ink-primary)",
                }}
              >
                <PackagePlus className="w-3.5 h-3.5 stroke-[1.4]" />
                <span>Install Package</span>
              </button>
              <button
                type="button"
                disabled={installing}
                onClick={() => onPickAndInspect("folder")}
                className="h-8 px-3 border inline-flex items-center gap-1.5 text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{
                  borderRadius: "var(--ui-radius, 2px)",
                  borderColor: "var(--rule)",
                  backgroundColor: "var(--bg-canvas)",
                  color: "var(--ink-secondary)",
                }}
              >
                <FolderPlus className="w-3.5 h-3.5 stroke-[1.4]" />
                <span>Install Folder</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {visibleModules.map((mod) => (
            <PluginCard
              key={mod.id}
              mod={mod}
              bilingual={bilingual}
              onSelect={onSelectPlugin}
              onToggle={onTogglePlugin}
              onReload={onReloadPlugin}
              onUninstall={onUninstallPlugin}
            />
          ))}
        </div>
      )}
    </div>
  );
}
