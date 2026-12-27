import type { RequestedSubTab } from "../SettingsView";
import { SettingsSubTabs } from "./SettingsPrimitives";
import { AiContextManifestSection } from "./modules/AiContextManifestSection";
import { ClearPluginDataModal } from "./modules/ClearPluginDataModal";
import { ExportPluginDataModal } from "./modules/ExportPluginDataModal";
import { InstallInspectModal } from "./modules/InstallInspectModal";
import { CATEGORY_TABS, type ModulesSubTab } from "./modules/moduleHelpers";
import { PluginCatalogTab } from "./modules/PluginCatalogTab";
import { PluginDetailsModal } from "./modules/PluginDetailsModal";
import { PluginListSection } from "./modules/PluginListSection";
import { PluginStorageOverview } from "./modules/PluginStorageOverview";
import { UninstallPluginModal } from "./modules/UninstallPluginModal";
import { useModulesPageState } from "./modules/useModulesPageState";

interface ModulesPageProps {
  bilingual: boolean;
  requestedSubTab?: RequestedSubTab;
  onPluginDisabled?: (pluginId: string) => void;
}

export function ModulesPage({
  bilingual,
  requestedSubTab,
  onPluginDisabled,
}: ModulesPageProps) {
  const state = useModulesPageState({ requestedSubTab, onPluginDisabled });

  return (
    <div>
      <SettingsSubTabs<ModulesSubTab>
        activeTab={state.subTab}
        onChange={state.setSubTab}
        className="mb-3.5"
        tabs={[
          {
            id: "catalog",
            label: "Catalog",
            count:
              state.catalog && state.catalog.updateCount > 0
                ? `${state.catalog.updateCount}↑`
                : state.catalog?.plugins.length
                ? state.catalog.plugins.length
                : undefined,
          },
          ...CATEGORY_TABS.map((cat) => ({
            id: cat.id,
            label: cat.shortLabel,
            count: state.countByCategory[cat.id].total,
          })),
          {
            id: "external",
            label: "Installed",
            count:
              state.externalModules.length > 0
                ? state.externalModules.length
                : undefined,
          },
          {
            id: "storage",
            label: "Storage & Context",
            count:
              state.orphanedUsage.length > 0
                ? state.orphanedUsage.length
                : undefined,
          },
        ]}
      />

      {state.installError && (
        <div
          className="mb-4 px-3.5 py-2 border text-[11.5px] font-light flex items-center justify-between gap-2"
          style={{
            borderRadius: "var(--ui-radius, 2px)",
            borderColor: "var(--danger, #e5484d)",
            color: "var(--danger, #e5484d)",
            backgroundColor: "var(--bg-surface)",
          }}
        >
          <span>{state.installError}</span>
          <button
            type="button"
            onClick={() => state.setInstallError(null)}
            className="text-[10.5px] shrink-0 cursor-pointer opacity-75 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {state.statusNotice && (
        <div
          className="mb-4 px-3.5 py-2 border text-[11.5px] font-light flex items-center justify-between gap-2"
          style={{
            borderRadius: "var(--ui-radius, 2px)",
            borderColor: "var(--accent)",
            backgroundColor: "var(--bg-surface)",
            color: "var(--ink-primary)",
          }}
        >
          <span className="truncate select-text">{state.statusNotice}</span>
          <button
            type="button"
            onClick={() => state.setStatusNotice(null)}
            className="text-[10.5px] shrink-0 cursor-pointer"
            style={{ color: "var(--ink-faint)" }}
          >
            Dismiss
          </button>
        </div>
      )}

      {state.subTab === "catalog" && (
        <PluginCatalogTab
          bilingual={bilingual}
          searchQuery={state.searchQuery}
          onSearchQueryChange={state.setSearchQuery}
          catalog={state.catalog}
          catalogLoading={state.catalogLoading}
          catalogError={state.catalogError}
          catalogBusyIds={state.catalogBusyIds}
          catalogUpdatingAll={state.catalogUpdatingAll}
          moduleById={state.moduleById}
          onRefresh={() => void state.refreshCatalog(true)}
          onUpdateAll={() => void state.updateAllCatalogPlugins()}
          onRequestInstall={state.requestInstallCatalogPlugin}
          onSelectPlugin={state.setSelectedId}
          onUninstallPlugin={state.openUninstallModal}
        />
      )}

      {state.subTab !== "storage" && state.subTab !== "catalog" && (
        <PluginListSection
          subTab={state.subTab}
          bilingual={bilingual}
          searchQuery={state.searchQuery}
          onSearchQueryChange={state.setSearchQuery}
          filter={state.filter}
          onFilterChange={state.setFilter}
          installing={state.installing}
          visibleModules={state.visibleModules}
          countByCategory={state.countByCategory}
          onPickAndInspect={(mode) => void state.pickAndInspectPlugin(mode)}
          onSelectPlugin={state.setSelectedId}
          onTogglePlugin={state.toggleModule}
          onReloadPlugin={(id) => void state.handleReloadPlugin(id)}
          onUninstallPlugin={state.openUninstallModal}
        />
      )}

      {state.subTab === "storage" && (
        <div className="space-y-5">
          <PluginStorageOverview
            orphanedUsage={state.orphanedUsage}
            installedDataUsage={state.installedDataUsage}
            moduleById={state.moduleById}
            totalStorageBytes={state.totalStorageBytes}
            onExport={state.openExportModal}
            onClear={state.openClearDataModal}
          />
          <AiContextManifestSection aiContextPreview={state.aiContextPreview} />
        </div>
      )}

      {state.selectedMod && (
        <PluginDetailsModal
          mod={state.selectedMod}
          bilingual={bilingual}
          usage={state.usageById.get(state.selectedMod.id)}
          onClose={() => state.setSelectedId(null)}
          onToggle={state.toggleModule}
          onExport={state.openExportModal}
          onClearData={state.openClearDataModal}
          onReload={(id) => void state.handleReloadPlugin(id)}
          onUninstall={state.openUninstallModal}
        />
      )}

      {state.pendingUninstall && (
        <UninstallPluginModal
          pending={state.pendingUninstall}
          usage={state.usageById.get(state.pendingUninstall.id)}
          uninstalling={state.uninstalling}
          onChangePurgeData={(purgeData) =>
            state.setPendingUninstall({ ...state.pendingUninstall!, purgeData })
          }
          onExportFirst={state.openExportModal}
          onConfirm={() => void state.confirmUninstallPlugin()}
          onClose={() => state.setPendingUninstall(null)}
        />
      )}

      {state.pendingClear && (
        <ClearPluginDataModal
          pending={state.pendingClear}
          usage={state.usageById.get(state.pendingClear.id)}
          clearing={state.clearing}
          onChangeConfirmation={(confirmation) =>
            state.setPendingClear({ ...state.pendingClear!, confirmation })
          }
          onExportFirst={state.openExportModal}
          onConfirm={() => void state.confirmClearPluginData()}
          onClose={() => state.setPendingClear(null)}
        />
      )}

      {state.pendingExport && (
        <ExportPluginDataModal
          pending={state.pendingExport}
          exporting={state.exporting}
          onChange={state.setPendingExport}
          onConfirm={() => void state.confirmExportPluginData()}
          onClose={() => state.setPendingExport(null)}
        />
      )}

      {state.pendingInstall && (
        <InstallInspectModal
          pending={state.pendingInstall}
          installing={state.installing}
          onConfirm={() => void state.confirmInstallPlugin()}
          onClose={() => state.setPendingInstall(null)}
        />
      )}
    </div>
  );
}
