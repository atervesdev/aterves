import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import {
  open as openDialog,
  save as saveDialog,
} from "@tauri-apps/plugin-dialog";
import {
  buildAtervesModulesContext,
  getDisabledModuleIds,
  getModulesSnapshot,
  setModuleEnabled,
  subscribeModules,
} from "../../../registry";
import {
  clearPluginData,
  exportPluginData,
  exportVaultData,
  inspectPluginPackage,
  installPluginFromDir,
  listPluginDataUsage,
  reloadExternalPlugin,
  uninstallExternalPlugin,
  type CatalogPluginItemDto,
  type PluginDataUsageDto,
} from "../../../pluginLoader";
import { isTauriRuntime } from "../../../ipc";
import type { AtervesModule } from "../../../types";
import { savePreference } from "../../../../modules/preferences/api";
import type { RequestedSubTab } from "../../SettingsView";
import {
  buildCatalogManifest,
  buildExportDefaultFilename,
  countModulesByCategory,
  filterVisibleModules,
  formatBytesShort,
  hasStoredData,
  resolveModulesSubTab,
  type ModulesSubTab,
  type PendingClear,
  type PendingExport,
  type PendingInstall,
  type PendingUninstall,
  type PluginFilter,
} from "./moduleHelpers";
import { usePluginCatalog } from "./usePluginCatalog";

interface UseModulesPageStateOptions {
  requestedSubTab?: RequestedSubTab;
  onPluginDisabled?: (pluginId: string) => void;
}

export function useModulesPageState({
  requestedSubTab,
  onPluginDisabled,
}: UseModulesPageStateOptions) {
  const modules = useSyncExternalStore(subscribeModules, getModulesSnapshot);
  const [subTab, setSubTab] = useState<ModulesSubTab>("workspace");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [filter, setFilter] = useState<PluginFilter>("all");
  const [installError, setInstallError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [installing, setInstalling] = useState(false);
  const [pendingInstall, setPendingInstall] = useState<PendingInstall | null>(
    null
  );
  const [dataUsage, setDataUsage] = useState<PluginDataUsageDto[]>([]);
  const [pendingUninstall, setPendingUninstall] =
    useState<PendingUninstall | null>(null);
  const [uninstalling, setUninstalling] = useState(false);
  const [pendingClear, setPendingClear] = useState<PendingClear | null>(null);
  const [clearing, setClearing] = useState(false);
  const [pendingExport, setPendingExport] = useState<PendingExport | null>(
    null
  );
  const [exporting, setExporting] = useState(false);

  const refreshDataUsage = useCallback(async () => {
    if (!isTauriRuntime()) return;
    try {
      const list = await listPluginDataUsage();
      setDataUsage(list);
    } catch {
      // Ignore storage inspection error
    }
  }, []);

  useEffect(() => {
    void refreshDataUsage();
  }, [refreshDataUsage]);

  useEffect(() => {
    const resolved = resolveModulesSubTab(requestedSubTab?.tab);
    if (resolved) setSubTab(resolved);
  }, [requestedSubTab]);

  const catalogState = usePluginCatalog({
    onError: setInstallError,
    onNotice: setStatusNotice,
    onDataUsageChanged: refreshDataUsage,
  });

  const usageById = useMemo(() => {
    const map = new Map<string, PluginDataUsageDto>();
    for (const item of dataUsage) map.set(item.id, item);
    return map;
  }, [dataUsage]);

  const moduleById = useMemo(() => {
    const map = new Map<string, AtervesModule>();
    for (const mod of modules) map.set(mod.id, mod);
    return map;
  }, [modules]);

  const orphanedUsage = useMemo(
    () => dataUsage.filter((u) => !moduleById.has(u.id)),
    [dataUsage, moduleById]
  );

  const installedDataUsage = useMemo(
    () =>
      dataUsage
        .filter((u) => moduleById.has(u.id) && hasStoredData(u))
        .sort((a, b) => b.sizeBytes - a.sizeBytes),
    [dataUsage, moduleById]
  );

  const totalStorageBytes = useMemo(
    () => dataUsage.reduce((sum, u) => sum + u.sizeBytes, 0),
    [dataUsage]
  );

  const externalModules = useMemo(
    () => modules.filter((m) => m.isExternal),
    [modules]
  );

  const countByCategory = useMemo(
    () => countModulesByCategory(modules),
    [modules]
  );

  const visibleModules = useMemo(
    () => filterVisibleModules(modules, subTab, searchQuery, filter),
    [modules, subTab, searchQuery, filter]
  );

  const requestInstallCatalogPlugin = (item: CatalogPluginItemDto) => {
    setInstallError(null);
    setStatusNotice(null);
    setPendingInstall({
      kind: "catalog",
      item,
      manifest: buildCatalogManifest(item),
    });
  };

  const pickAndInspectPlugin = async (mode: "folder" | "archive") => {
    if (!isTauriRuntime()) return;
    setInstallError(null);
    try {
      const selected =
        mode === "folder"
          ? await openDialog({
              directory: true,
              multiple: false,
              title: "Select Aterves Plugin Folder (with manifest.json)",
            })
          : await openDialog({
              directory: false,
              multiple: false,
              title: "Select .aterves-plugin or .zip Package",
              filters: [
                {
                  name: "Aterves Plugin",
                  extensions: ["aterves-plugin", "zip"],
                },
              ],
            });
      if (!selected || typeof selected !== "string") return;
      const manifest = await inspectPluginPackage(selected);
      setPendingInstall({ kind: "local", sourcePath: selected, manifest });
    } catch (err) {
      setInstallError(err instanceof Error ? err.message : String(err));
    }
  };

  const confirmInstallPlugin = async () => {
    if (!pendingInstall) return;
    setInstallError(null);
    setStatusNotice(null);
    setInstalling(true);
    try {
      if (pendingInstall.kind === "catalog") {
        await catalogState.installCatalogPlugin(pendingInstall.item);
        setPendingInstall(null);
      } else {
        await installPluginFromDir(pendingInstall.sourcePath);
        setPendingInstall(null);
        setSubTab("external");
        await refreshDataUsage();
      }
    } catch (err) {
      setInstallError(err instanceof Error ? err.message : String(err));
    } finally {
      setInstalling(false);
    }
  };

  const handleReloadPlugin = async (pluginId: string) => {
    setInstallError(null);
    try {
      await reloadExternalPlugin(pluginId);
    } catch (err) {
      setInstallError(err instanceof Error ? err.message : String(err));
    }
  };

  const openUninstallModal = (mod: AtervesModule) => {
    setInstallError(null);
    setStatusNotice(null);
    setSelectedId(null);
    setPendingUninstall({ id: mod.id, name: mod.name, purgeData: false });
  };

  const confirmUninstallPlugin = async () => {
    if (!pendingUninstall) return;
    setInstallError(null);
    setStatusNotice(null);
    setUninstalling(true);
    try {
      onPluginDisabled?.(pendingUninstall.id);
      await uninstallExternalPlugin(
        pendingUninstall.id,
        pendingUninstall.purgeData
      );
      const keptMsg = pendingUninstall.purgeData
        ? `Uninstalled "${pendingUninstall.name}" and removed its saved data.`
        : `Uninstalled "${pendingUninstall.name}". Saved plugin data was preserved.`;
      setPendingUninstall(null);
      setStatusNotice(keptMsg);
      await refreshDataUsage();
    } catch (err) {
      setInstallError(err instanceof Error ? err.message : String(err));
    } finally {
      setUninstalling(false);
    }
  };

  const openClearDataModal = (id: string, name: string) => {
    setInstallError(null);
    setStatusNotice(null);
    setPendingClear({ id, name, confirmation: "" });
  };

  const confirmClearPluginData = async () => {
    if (!pendingClear) return;
    setInstallError(null);
    setStatusNotice(null);
    setClearing(true);
    try {
      await clearPluginData(
        pendingClear.id,
        pendingClear.id === "vault" ? pendingClear.confirmation : undefined
      );
      const msg = `Cleared saved data for "${pendingClear.name}".`;
      setPendingClear(null);
      setStatusNotice(msg);
      await refreshDataUsage();
    } catch (err) {
      setInstallError(err instanceof Error ? err.message : String(err));
    } finally {
      setClearing(false);
    }
  };

  const openExportModal = (id: string, name: string) => {
    setInstallError(null);
    setStatusNotice(null);
    setPendingExport({
      id,
      name,
      isVault: id === "vault",
      vaultFormat: "bitwarden_json",
      genericFormat: "json",
      masterPassword: "",
    });
  };

  const confirmExportPluginData = async () => {
    if (!pendingExport || !isTauriRuntime()) return;
    setInstallError(null);
    setStatusNotice(null);

    if (pendingExport.isVault && !pendingExport.masterPassword) {
      setInstallError(
        "Enter your Vault Master Password to decrypt and export."
      );
      return;
    }

    const stamp = new Date().toISOString().slice(0, 10);
    const { defaultName, isCsv } = buildExportDefaultFilename(
      pendingExport,
      stamp
    );

    const destPath = await saveDialog({
      title: `Export ${pendingExport.name} Data`,
      defaultPath: defaultName,
      filters: [
        isCsv
          ? { name: "CSV Spreadsheet", extensions: ["csv"] }
          : { name: "JSON File", extensions: ["json"] },
      ],
    });
    if (!destPath || typeof destPath !== "string") return;

    setExporting(true);
    try {
      const res = pendingExport.isVault
        ? await exportVaultData(
            pendingExport.masterPassword,
            pendingExport.vaultFormat,
            destPath
          )
        : await exportPluginData(
            pendingExport.id,
            pendingExport.genericFormat,
            destPath
          );
      setPendingExport(null);
      setStatusNotice(
        `Exported ${res.recordCount} record(s) (${formatBytesShort(
          res.sizeBytes
        )}) to ${res.path}`
      );
    } catch (err) {
      setInstallError(err instanceof Error ? err.message : String(err));
    } finally {
      setExporting(false);
    }
  };

  const toggleModule = (mod: AtervesModule, next: boolean) => {
    setModuleEnabled(mod.id, next);
    void savePreference(
      "disabledPlugins",
      JSON.stringify(getDisabledModuleIds())
    );
    if (!next) onPluginDisabled?.(mod.id);
  };

  const aiContextPreview = buildAtervesModulesContext();
  const selectedMod = selectedId ? moduleById.get(selectedId) ?? null : null;

  return {
    subTab,
    setSubTab,
    selectedId,
    setSelectedId,
    selectedMod,
    searchQuery,
    setSearchQuery,
    filter,
    setFilter,
    installError,
    setInstallError,
    statusNotice,
    setStatusNotice,
    installing,
    pendingInstall,
    setPendingInstall,
    usageById,
    moduleById,
    orphanedUsage,
    installedDataUsage,
    totalStorageBytes,
    externalModules,
    countByCategory,
    visibleModules,
    aiContextPreview,
    pendingUninstall,
    setPendingUninstall,
    uninstalling,
    pendingClear,
    setPendingClear,
    clearing,
    pendingExport,
    setPendingExport,
    exporting,
    ...catalogState,
    requestInstallCatalogPlugin,
    pickAndInspectPlugin,
    confirmInstallPlugin,
    handleReloadPlugin,
    openUninstallModal,
    confirmUninstallPlugin,
    openClearDataModal,
    confirmClearPluginData,
    openExportModal,
    confirmExportPluginData,
    toggleModule,
  };
}
