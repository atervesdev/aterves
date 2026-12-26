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
  ArrowDownToLine,
  Check,
  Copy,
  Database,
  Download,
  FolderPlus,
  Loader2,
  Lock,
  PackagePlus,
  RefreshCw,
  RotateCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import {
  buildAtervesModulesContext,
  getDisabledModuleIds,
  getModulesSnapshot,
  setModuleEnabled,
  subscribeModules,
} from "../../registry";
import {
  clearPluginData,
  exportPluginData,
  exportVaultData,
  fetchPluginRegistry,
  inspectPluginPackage,
  installPluginFromDir,
  installRegistryPlugin,
  listPluginDataUsage,
  reloadExternalPlugin,
  uninstallExternalPlugin,
  type CatalogPluginItemDto,
  type PluginCatalogResponseDto,
  type PluginDataUsageDto,
  type PluginManifestDto,
} from "../../pluginLoader";
import { isTauriRuntime } from "../../ipc";
import { resolvePluginIcon } from "../../pluginIcons";
import type { AtervesModule, ModuleCategory } from "../../types";
import { Button, Modal } from "../../ui";
import { savePreference } from "../../../modules/preferences/api";
import type { RequestedSubTab } from "../SettingsView";
import {
  SettingSection,
  SettingSegment,
  SettingsSubTabs,
  SettingSwitch,
} from "./SettingsPrimitives";

type ModulesSubTab = "catalog" | "workspace" | "editors" | "studio" | "external" | "storage";

interface ModulesPageProps {
  bilingual: boolean;
  requestedSubTab?: RequestedSubTab;
  onPluginDisabled?: (pluginId: string) => void;
}

const CATEGORY_TABS: {
  id: ModuleCategory;
  label: string;
  shortLabel: string;
  jpLabel: string;
}[] = [
  { id: "workspace", label: "Workspace", shortLabel: "Workspace", jpLabel: "基本領域" },
  {
    id: "editors",
    label: "Editors & Media",
    shortLabel: "Editors & Media",
    jpLabel: "編集・変換",
  },
  { id: "studio", label: "Studio Tools", shortLabel: "Studio Tools", jpLabel: "制作道具" },
];

type PluginFilter = "all" | "builtin" | "core" | "disabled";

type VaultExportFormat = "bitwarden_json" | "bitwarden_csv" | "json";
type GenericExportFormat = "json" | "csv";

function formatBytesShort(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const PERMISSION_DESCRIPTIONS: Record<string, string> = {
  "fs:workspace-read": "Read files and folders inside your active workspace",
  "fs:workspace-write": "Create and modify files inside your active workspace",
  "fs:workspace-scan": "Scan workspace directories to analyze sizes and duplicates",
  "storage:kv": "Store plugin settings and key-value data locally",
  "storage:sqlite": "Store structured data in an isolated local SQLite database",
  "storage:files": "Read and write files inside this plugin's private data folder",
  "dialogs:file-io": "Open native file dialogs to import or export files you pick",
  "net:fetch": "Fetch public web pages and APIs over HTTP/HTTPS",
  "shell:open-external": "Open http/https links in your default browser",
  "shell:terminal": "Open an OS terminal window to run allowed commands",
  "workspace:manage": "Register new workspace folders inside your Aterves root",
  "jobs:progress": "Report background task progress in the status bar",
  "process:pkg-managers": "Detect and run Bun, pnpm, Yarn, or npm commands",
  "process:git": "Run Git commands in your workspace folders",
  "process:ffmpeg": "Run FFmpeg and ffprobe to inspect or convert media",
  "process:waifu2x": "Run waifu2x-ncnn-vulkan to upscale and denoise images",
  "process:yt-dlp": "Run yt-dlp to download media you request",
};

function describePermission(perm: string): string {
  return PERMISSION_DESCRIPTIONS[perm] ?? "Access this plugin capability";
}

function getModuleCapabilities(mod: AtervesModule): string[] {
  const capabilities: string[] = [];
  if (mod.sidebar) capabilities.push("Sidebar");
  if (mod.statusBarItems?.length) capabilities.push("Status Bar");
  if (mod.titleBarActions?.length) capabilities.push("Title Bar");
  if (mod.contextActions?.length) {
    capabilities.push(`Right-click (${mod.contextActions.length})`);
  }
  if (mod.renderEditor) capabilities.push("Editor");
  if (mod.renderModal) capabilities.push("Modal");
  if (mod.onKeyDown) capabilities.push("Shortcut");
  return capabilities;
}

function hasStoredData(usage?: PluginDataUsageDto): boolean {
  if (!usage) return false;
  return (
    usage.sizeBytes > 0 ||
    usage.hasDb ||
    usage.hasStateJson ||
    usage.hasFiles ||
    usage.kvEntries > 0
  );
}

export function ModulesPage({
  bilingual,
  requestedSubTab,
  onPluginDisabled,
}: ModulesPageProps) {
  const modules = useSyncExternalStore(subscribeModules, getModulesSnapshot);
  const [subTab, setSubTab] = useState<ModulesSubTab>("workspace");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [copiedContext, setCopiedContext] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [filter, setFilter] = useState<PluginFilter>("all");
  const [installError, setInstallError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [installing, setInstalling] = useState(false);
  const [pendingInstall, setPendingInstall] = useState<
    | { kind: "local"; sourcePath: string; manifest: PluginManifestDto }
    | { kind: "catalog"; item: CatalogPluginItemDto; manifest: PluginManifestDto }
    | null
  >(null);

  const [dataUsage, setDataUsage] = useState<PluginDataUsageDto[]>([]);
  const [pendingUninstall, setPendingUninstall] = useState<{
    id: string;
    name: string;
    purgeData: boolean;
  } | null>(null);
  const [uninstalling, setUninstalling] = useState(false);

  const [pendingClear, setPendingClear] = useState<{
    id: string;
    name: string;
    confirmation: string;
  } | null>(null);
  const [clearing, setClearing] = useState(false);

  const [pendingExport, setPendingExport] = useState<{
    id: string;
    name: string;
    isVault: boolean;
    vaultFormat: VaultExportFormat;
    genericFormat: GenericExportFormat;
    masterPassword: string;
  } | null>(null);
  const [exporting, setExporting] = useState(false);

  const [catalog, setCatalog] = useState<PluginCatalogResponseDto | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [catalogBusyIds, setCatalogBusyIds] = useState<Record<string, boolean>>({});
  const [catalogUpdatingAll, setCatalogUpdatingAll] = useState(false);

  const refreshCatalog = useCallback(async (force = false) => {
    if (!isTauriRuntime()) return;
    setCatalogLoading(true);
    setCatalogError(null);
    try {
      const res = await fetchPluginRegistry(force);
      setCatalog(res);
    } catch (err) {
      setCatalogError(err instanceof Error ? err.message : String(err));
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isTauriRuntime()) {
      void refreshCatalog(false);
    }
  }, [refreshCatalog]);

  const requestInstallCatalogPlugin = (item: CatalogPluginItemDto) => {
    setInstallError(null);
    setStatusNotice(null);
    setPendingInstall({
      kind: "catalog",
      item,
      manifest: {
        id: item.id,
        name: item.name,
        jpName: item.jpName,
        version: item.version,
        apiVersion: item.apiVersion,
        minAppVersion: item.minAppVersion,
        author: item.author,
        license: item.license,
        homepage: item.homepage,
        description: item.description,
        entry: "index.js",
        icon: item.icon,
        category: item.category,
        permissions: item.permissions,
      },
    });
  };

  const handleInstallCatalogPlugin = async (item: CatalogPluginItemDto) => {
    setInstallError(null);
    setStatusNotice(null);
    setCatalogBusyIds((prev) => ({ ...prev, [item.id]: true }));
    try {
      const dto = await installRegistryPlugin(item.id);
      const verb = item.status === "update_available" ? "Updated" : "Installed";
      setStatusNotice(
        `${verb} "${dto.manifest.name}" (v${dto.manifest.version}) — active immediately, no restart needed.`
      );
      await Promise.all([refreshCatalog(false), refreshDataUsage()]);
    } catch (err) {
      setInstallError(err instanceof Error ? err.message : String(err));
    } finally {
      setCatalogBusyIds((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
    }
  };

  const handleUpdateAllCatalogPlugins = async () => {
    const updatable = (catalog?.plugins ?? []).filter(
      (p) => p.status === "update_available"
    );
    if (updatable.length === 0) return;
    setCatalogUpdatingAll(true);
    setInstallError(null);
    setStatusNotice(null);
    let okCount = 0;
    const errors: string[] = [];
    for (const item of updatable) {
      try {
        await installRegistryPlugin(item.id);
        okCount += 1;
      } catch (err) {
        errors.push(`${item.name}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    await Promise.all([refreshCatalog(false), refreshDataUsage()]);
    setCatalogUpdatingAll(false);
    if (okCount > 0) {
      setStatusNotice(
        `Updated ${okCount} plugin${okCount === 1 ? "" : "s"} with zero restart.`
      );
    }
    if (errors.length > 0) {
      setInstallError(errors.join(" · "));
    }
  };

  useEffect(() => {
    const next = requestedSubTab?.tab;
    if (!next) return;
    if (next === "catalog") {
      setSubTab("catalog");
    } else if (next === "plugins" || next === "workspace") {
      setSubTab("workspace");
    } else if (
      next === "editors" ||
      next === "studio" ||
      next === "external" ||
      next === "storage"
    ) {
      setSubTab(next);
    }
  }, [requestedSubTab]);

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

  const usageById = useMemo(() => {
    const map = new Map<string, PluginDataUsageDto>();
    for (const item of dataUsage) {
      map.set(item.id, item);
    }
    return map;
  }, [dataUsage]);

  const moduleById = useMemo(() => {
    const map = new Map<string, AtervesModule>();
    for (const mod of modules) {
      map.set(mod.id, mod);
    }
    return map;
  }, [modules]);

  const orphanedUsage = useMemo(() => {
    return dataUsage.filter((u) => !moduleById.has(u.id));
  }, [dataUsage, moduleById]);

  const installedDataUsage = useMemo(() => {
    return dataUsage
      .filter((u) => moduleById.has(u.id) && hasStoredData(u))
      .sort((a, b) => b.sizeBytes - a.sizeBytes);
  }, [dataUsage, moduleById]);

  const totalStorageBytes = useMemo(() => {
    return dataUsage.reduce((sum, u) => sum + u.sizeBytes, 0);
  }, [dataUsage]);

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
        await handleInstallCatalogPlugin(pendingInstall.item);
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
    const isCsv = pendingExport.isVault
      ? pendingExport.vaultFormat === "bitwarden_csv"
      : pendingExport.genericFormat === "csv";
    const ext = isCsv ? "csv" : "json";
    const suffix = pendingExport.isVault
      ? pendingExport.vaultFormat.replace("_", "-")
      : pendingExport.id;
    const defaultName = pendingExport.isVault
      ? `aterves-vault-${suffix}-${stamp}.${ext}`
      : `aterves-${pendingExport.id}-${stamp}.${ext}`;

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

  const aiContextPreview = buildAtervesModulesContext();
  const externalModules = useMemo(
    () => modules.filter((m) => m.isExternal),
    [modules]
  );

  const countByCategory = useMemo(() => {
    const counts: Record<ModuleCategory, { enabled: number; total: number }> = {
      workspace: { enabled: 0, total: 0 },
      editors: { enabled: 0, total: 0 },
      studio: { enabled: 0, total: 0 },
    };
    for (const m of modules) {
      if (m.isExternal) continue;
      const cat = m.category ?? "workspace";
      counts[cat].total += 1;
      if (m.enabled) counts[cat].enabled += 1;
    }
    return counts;
  }, [modules]);

  const trimmedQuery = searchQuery.trim().toLowerCase();

  const visibleModules = useMemo(() => {
    return modules.filter((m) => {
      if (trimmedQuery) {
        const matchesQuery =
          m.name.toLowerCase().includes(trimmedQuery) ||
          m.id.toLowerCase().includes(trimmedQuery) ||
          (m.jpName && m.jpName.toLowerCase().includes(trimmedQuery)) ||
          (m.docs?.summary && m.docs.summary.toLowerCase().includes(trimmedQuery));
        if (!matchesQuery) return false;
      } else {
        if (subTab === "external") {
          if (!m.isExternal) return false;
        } else if (subTab !== "storage") {
          if (m.isExternal || (m.category ?? "workspace") !== subTab) {
            return false;
          }
        }
      }

      if (subTab !== "external") {
        if (filter === "builtin" && (m.core || m.isExternal)) return false;
        if (filter === "core" && !m.core) return false;
        if (filter === "disabled" && m.enabled) return false;
      }
      return true;
    });
  }, [modules, trimmedQuery, subTab, filter]);

  const handleCopyContext = () => {
    void navigator.clipboard?.writeText(aiContextPreview);
    setCopiedContext(true);
    window.setTimeout(() => setCopiedContext(false), 1500);
  };

  const toggleModule = (mod: AtervesModule, next: boolean) => {
    setModuleEnabled(mod.id, next);
    void savePreference(
      "disabledPlugins",
      JSON.stringify(getDisabledModuleIds())
    );
    if (!next) onPluginDisabled?.(mod.id);
  };

  const selectedMod = selectedId ? moduleById.get(selectedId) ?? null : null;

  const renderStorageBadges = (usage: PluginDataUsageDto) => (
    <>
      {usage.hasDb && (
        <span
          className="font-mono-tech text-[9px] px-1 py-[0.5px] border"
          style={{
            borderRadius: "var(--ui-radius, 2px)",
            borderColor: "var(--rule)",
            color: "var(--ink-faint)",
          }}
        >
          SQLite
        </span>
      )}
      {usage.hasStateJson && (
        <span
          className="font-mono-tech text-[9px] px-1 py-[0.5px] border"
          style={{
            borderRadius: "var(--ui-radius, 2px)",
            borderColor: "var(--rule)",
            color: "var(--ink-faint)",
          }}
        >
          JSON
        </span>
      )}
      {usage.hasFiles && (
        <span
          className="font-mono-tech text-[9px] px-1 py-[0.5px] border"
          style={{
            borderRadius: "var(--ui-radius, 2px)",
            borderColor: "var(--rule)",
            color: "var(--ink-faint)",
          }}
        >
          Files
        </span>
      )}
      {usage.kvEntries > 0 && (
        <span
          className="font-mono-tech text-[9px] px-1 py-[0.5px] border"
          style={{
            borderRadius: "var(--ui-radius, 2px)",
            borderColor: "var(--rule)",
            color: "var(--ink-faint)",
          }}
        >
          KV ({usage.kvEntries})
        </span>
      )}
    </>
  );

  const renderPluginCard = (mod: AtervesModule) => {
    const Icon = resolvePluginIcon(mod.tab?.icon ?? mod.sidebar?.icon);
    const activeStyle = mod.enabled || mod.core;

    return (
      <div
        key={mod.id}
        role="button"
        tabIndex={0}
        onClick={() => setSelectedId(mod.id)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setSelectedId(mod.id);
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
                backgroundColor: activeStyle
                  ? "var(--bg-canvas)"
                  : "transparent",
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
                onChange={(next) => toggleModule(mod, next)}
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
                onClick={() => void handleReloadPlugin(mod.id)}
                className="w-6 h-6 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-elevated)] cursor-pointer"
                style={{ color: "var(--ink-faint)" }}
              >
                <RotateCw className="w-3 h-3 stroke-[1.4]" />
              </button>
              <button
                type="button"
                title="Uninstall plugin"
                onClick={() => openUninstallModal(mod)}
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
  };

  return (
    <div>
      <SettingsSubTabs<ModulesSubTab>
        activeTab={subTab}
        onChange={setSubTab}
        className="mb-3.5"
        tabs={[
          {
            id: "catalog",
            label: "Catalog",
            count:
              catalog && catalog.updateCount > 0
                ? `${catalog.updateCount}↑`
                : catalog?.plugins.length
                ? catalog.plugins.length
                : undefined,
          },
          ...CATEGORY_TABS.map((cat) => ({
            id: cat.id,
            label: cat.shortLabel,
            count: countByCategory[cat.id].total,
          })),
          {
            id: "external",
            label: "Installed",
            count: externalModules.length > 0 ? externalModules.length : undefined,
          },
          {
            id: "storage",
            label: "Storage & Context",
            count: orphanedUsage.length > 0 ? orphanedUsage.length : undefined,
          },
        ]}
      />

      {installError && (
        <div
          className="mb-4 px-3.5 py-2 border text-[11.5px] font-light flex items-center justify-between gap-2"
          style={{
            borderRadius: "var(--ui-radius, 2px)",
            borderColor: "var(--danger, #e5484d)",
            color: "var(--danger, #e5484d)",
            backgroundColor: "var(--bg-surface)",
          }}
        >
          <span>{installError}</span>
          <button
            type="button"
            onClick={() => setInstallError(null)}
            className="text-[10.5px] shrink-0 cursor-pointer opacity-75 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {statusNotice && (
        <div
          className="mb-4 px-3.5 py-2 border text-[11.5px] font-light flex items-center justify-between gap-2"
          style={{
            borderRadius: "var(--ui-radius, 2px)",
            borderColor: "var(--accent)",
            backgroundColor: "var(--bg-surface)",
            color: "var(--ink-primary)",
          }}
        >
          <span className="truncate select-text">{statusNotice}</span>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            className="text-[10.5px] shrink-0 cursor-pointer"
            style={{ color: "var(--ink-faint)" }}
          >
            Dismiss
          </button>
        </div>
      )}

      {subTab === "catalog" && (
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
                onChange={(e) => setSearchQuery(e.target.value)}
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
                  onClick={() => setSearchQuery("")}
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
                  onClick={() => void handleUpdateAllCatalogPlugins()}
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
                onClick={() => void refreshCatalog(true)}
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
              The signed official plugin catalog is available in the Aterves desktop app.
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
              <div className="text-[12.5px] font-normal" style={{ color: "var(--ink-primary)" }}>
                Plugin registry signing key is not configured yet
              </div>
              <p className="text-[11.5px] font-light max-w-[460px] mx-auto" style={{ color: "var(--ink-muted)" }}>
                Run <code className="font-mono-tech">bun run registry:keygen</code> inside <code className="font-mono-tech">plugins/</code> to embed <code className="font-mono-tech">src-tauri/plugins-public.key</code>, or install local packages from the Installed tab.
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
              <div className="text-[12.5px] font-normal" style={{ color: "var(--ink-primary)" }}>
                Could not load official plugin catalog
              </div>
              <p className="text-[11px] font-mono-tech max-w-[520px] mx-auto break-words" style={{ color: "var(--ink-muted)" }}>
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
          ) : (
            (() => {
              const filtered = (catalog?.plugins ?? []).filter((p) => {
                if (!trimmedQuery) return true;
                return (
                  p.name.toLowerCase().includes(trimmedQuery) ||
                  p.id.toLowerCase().includes(trimmedQuery) ||
                  p.description.toLowerCase().includes(trimmedQuery) ||
                  p.jpName.toLowerCase().includes(trimmedQuery)
                );
              });
              if (filtered.length === 0) {
                return (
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
                );
              }
              return (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[10.5px] font-mono-tech px-0.5" style={{ color: "var(--ink-faint)" }}>
                    <span className="inline-flex items-center gap-1.5">
                      <ShieldCheck className="w-3 h-3 stroke-[1.5]" style={{ color: "var(--accent)" }} />
                      <span>Ed25519-verified official plugins · hot-installs with zero restart</span>
                    </span>
                    <span>{filtered.length} plugin{filtered.length === 1 ? "" : "s"}</span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {filtered.map((item) => {
                      const Icon = resolvePluginIcon(item.icon ?? undefined);
                      const busy = Boolean(catalogBusyIds[item.id]) || catalogUpdatingAll;
                      const installedMod = moduleById.get(item.id) ?? null;
                      const isManageable =
                        Boolean(installedMod) &&
                        (item.status === "installed" || item.status === "update_available");
                      return (
                        <div
                          key={item.id}
                          role={isManageable ? "button" : undefined}
                          tabIndex={isManageable ? 0 : undefined}
                          onClick={isManageable ? () => setSelectedId(item.id) : undefined}
                          onKeyDown={
                            isManageable
                              ? (e) => {
                                  if (e.key === "Enter" || e.key === " ") {
                                    e.preventDefault();
                                    setSelectedId(item.id);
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
                                  className="text-[12.5px] font-normal leading-snug break-words"
                                  style={{ color: "var(--ink-primary)" }}
                                >
                                  {item.name}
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
                                    onClick={() => setSelectedId(item.id)}
                                    className="h-6 px-2 border inline-flex items-center gap-1 font-mono-tech text-[9.5px] uppercase hover:bg-[var(--bg-hover)] cursor-pointer"
                                    style={{
                                      borderRadius: "var(--ui-radius, 2px)",
                                      borderColor: "var(--rule)",
                                      color: "var(--ink-muted)",
                                    }}
                                    title="Manage plugin"
                                  >
                                    <Check className="w-3 h-3 stroke-[1.6]" style={{ color: "var(--accent)" }} />
                                    <span>Installed</span>
                                  </button>
                                  {installedMod?.isExternal && (
                                    <button
                                      type="button"
                                      title="Uninstall plugin"
                                      onClick={() => openUninstallModal(installedMod)}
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
                                  onClick={() => requestInstallCatalogPlugin(item)}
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
                                    {item.status === "update_available" ? "Update" : "Install"}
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
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()
          )}
        </div>
      )}

      {subTab !== "storage" && subTab !== "catalog" && (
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
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape" && searchQuery) {
                    e.stopPropagation();
                    setSearchQuery("");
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
                  onClick={() => setSearchQuery("")}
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
                  onChange={setFilter}
                  options={[
                    { value: "all", label: "All" },
                    { value: "builtin", label: "Optional" },
                    { value: "core", label: "Core" },
                    { value: "disabled", label: "Off" },
                  ]}
                />
              )}

              {isTauriRuntime() && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={installing}
                    onClick={() => void pickAndInspectPlugin("archive")}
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
                    onClick={() => void pickAndInspectPlugin("folder")}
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

            <span
              className="text-[10.5px]"
              style={{ color: "var(--ink-faint)" }}
            >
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
              {subTab === "external" && !trimmedQuery && isTauriRuntime() && (
                <div className="flex items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={installing}
                    onClick={() => void pickAndInspectPlugin("archive")}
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
                    onClick={() => void pickAndInspectPlugin("folder")}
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
              {visibleModules.map(renderPluginCard)}
            </div>
          )}
        </div>
      )}

      {subTab === "storage" && (
        <div className="space-y-5">
          {/* Unified Plugin Storage Overview */}
          <SettingSection
            title="Plugin Data & Storage"
            description={
              isTauriRuntime()
                ? "Inspect, export, or remove isolated SQLite databases, files, and KV entries saved by plugins."
                : "Local storage inspection is available in the desktop app."
            }
            action={
              isTauriRuntime() && totalStorageBytes > 0 ? (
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
                {isTauriRuntime()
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
                          {renderStorageBadges(item)}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openExportModal(item.id, item.id)}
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
                        onClick={() => openClearDataModal(item.id, item.id)}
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
                            {renderStorageBadges(item)}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openExportModal(mod.id, mod.name)}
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
                            onClick={() => openClearDataModal(mod.id, mod.name)}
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

          {/* AI Context Manifest */}
          <SettingSection
            title="AI Plugins Context Manifest"
            description={`Compact module summary injected when AI module context is enabled (~${Math.ceil(
              aiContextPreview.length / 4
            )} tokens).`}
            action={
              <button
                type="button"
                onClick={handleCopyContext}
                className="h-7 px-2.5 border flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{
                  borderRadius: "var(--ui-radius, 2px)",
                  borderColor: "var(--rule-strong)",
                  backgroundColor: "var(--bg-surface)",
                  color: copiedContext ? "var(--accent)" : "var(--ink-secondary)",
                }}
              >
                {copiedContext ? (
                  <Check className="w-3 h-3 stroke-[1.6]" />
                ) : (
                  <Copy className="w-3 h-3 stroke-[1.35]" />
                )}
                <span>{copiedContext ? "Copied" : "Copy"}</span>
              </button>
            }
            padded
          >
            <pre
              className="m-0 max-h-[300px] overflow-y-auto p-3 border font-mono-tech text-[10.5px] leading-relaxed whitespace-pre-wrap break-words select-text"
              style={{
                borderRadius: "var(--ui-radius, 2px)",
                borderColor: "var(--rule)",
                backgroundColor: "var(--bg-canvas)",
                color: "var(--ink-secondary)",
              }}
            >
              {aiContextPreview}
            </pre>
          </SettingSection>
        </div>
      )}

      {/* Plugin Details Modal */}
      {selectedMod &&
        (() => {
          const Icon = resolvePluginIcon(
            selectedMod.tab?.icon ?? selectedMod.sidebar?.icon
          );
          const capabilities = getModuleCapabilities(selectedMod);
          const usage = usageById.get(selectedMod.id);

          return (
            <Modal
              title={selectedMod.name}
              subtitle={
                [
                  selectedMod.version ? `v${selectedMod.version}` : null,
                  selectedMod.core
                    ? "Core"
                    : selectedMod.isExternal
                    ? "External"
                    : "Optional",
                  bilingual && selectedMod.jpName ? selectedMod.jpName : null,
                ]
                  .filter(Boolean)
                  .join(" · ")
              }
              icon={
                <Icon
                  className="w-4 h-4 stroke-[1.4]"
                  style={{
                    color:
                      selectedMod.enabled || selectedMod.core
                        ? "var(--accent)"
                        : "var(--ink-faint)",
                  }}
                />
              }
              size="lg"
              onClose={() => setSelectedId(null)}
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
                      {selectedMod.core
                        ? "Core plugin (always enabled)"
                        : selectedMod.enabled
                        ? "Enabled"
                        : "Disabled"}
                    </div>
                    <div
                      className="font-mono-tech text-[10px]"
                      style={{ color: "var(--ink-faint)" }}
                    >
                      {selectedMod.id}
                    </div>
                  </div>

                  {!selectedMod.core && (
                    <SettingSwitch
                      checked={selectedMod.enabled}
                      onChange={(next) => toggleModule(selectedMod, next)}
                      ariaLabel={`Toggle ${selectedMod.name}`}
                    />
                  )}
                </div>

                {/* Summary */}
                {selectedMod.docs?.summary && (
                  <p
                    className="text-[12px] font-light leading-relaxed"
                    style={{ color: "var(--ink-secondary)" }}
                  >
                    {selectedMod.docs.summary}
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
                {selectedMod.docs && selectedMod.docs.capabilities.length > 0 && (
                  <div className="space-y-1.5">
                    <div
                      className="text-[10.5px] uppercase tracking-[0.1em]"
                      style={{ color: "var(--ink-faint)" }}
                    >
                      Capabilities
                    </div>
                    <ul className="space-y-1 pl-4 list-disc">
                      {selectedMod.docs.capabilities.map((cap, idx) => (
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
                {selectedMod.docs?.shortcuts &&
                  selectedMod.docs.shortcuts.length > 0 && (
                    <div className="space-y-1.5">
                      <div
                        className="text-[10.5px] uppercase tracking-[0.1em]"
                        style={{ color: "var(--ink-faint)" }}
                      >
                        Shortcuts
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {selectedMod.docs.shortcuts.map((sc) => (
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
                {!selectedMod.core && usage && (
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
                          {renderStorageBadges(usage)}
                        </div>
                        {selectedMod.enabled && !selectedMod.isExternal && (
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
                        onClick={() =>
                          openExportModal(selectedMod.id, selectedMod.name)
                        }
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
                      {!selectedMod.isExternal && !selectedMod.enabled && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedId(null);
                            openClearDataModal(
                              selectedMod.id,
                              selectedMod.name
                            );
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
                {selectedMod.docs?.aiContext && (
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
                      {selectedMod.docs.aiContext}
                    </div>
                  </div>
                )}

                {/* External Actions Footer */}
                {selectedMod.isExternal && (
                  <div
                    className="pt-3 border-t flex items-center justify-between gap-2"
                    style={{ borderColor: "var(--rule)" }}
                  >
                    <button
                      type="button"
                      onClick={() => void handleReloadPlugin(selectedMod.id)}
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
                      onClick={() => openUninstallModal(selectedMod)}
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
        })()}

      {/* Uninstall Modal */}
      {pendingUninstall &&
        (() => {
          const usage = usageById.get(pendingUninstall.id);
          return (
            <Modal
              title="Uninstall Plugin"
              size="sm"
              onClose={() => !uninstalling && setPendingUninstall(null)}
            >
              <div className="p-5 space-y-4">
                <div className="space-y-1">
                  <div
                    className="text-[13.5px] font-medium"
                    style={{ color: "var(--ink-primary)" }}
                  >
                    Uninstall {pendingUninstall.name}?
                  </div>
                  <div
                    className="font-mono-tech text-[10.5px]"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    {pendingUninstall.id}
                  </div>
                  <p
                    className="text-[12px] font-light pt-1 leading-relaxed"
                    style={{ color: "var(--ink-secondary)" }}
                  >
                    This removes the plugin code from{" "}
                    <code className="font-mono-tech text-[11px]">
                      .aterves/plugins/
                    </code>
                    . Your saved plugin data is kept by default so reinstalling
                    or troubleshooting won&apos;t lose it.
                  </p>
                </div>

                {usage && (
                  <div
                    className="p-3 border rounded-[2px] space-y-2.5"
                    style={{
                      borderColor: "var(--rule)",
                      backgroundColor: "var(--bg-elevated)",
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="font-mono-tech text-[10px] uppercase tracking-[0.12em]"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        Stored data: {formatBytesShort(usage.sizeBytes)}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const { id, name } = pendingUninstall;
                          setPendingUninstall(null);
                          openExportModal(id, name);
                        }}
                        className="font-mono-tech text-[9.5px] underline cursor-pointer"
                        style={{ color: "var(--accent)" }}
                      >
                        Export data first…
                      </button>
                    </div>
                    <label className="flex items-start gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={pendingUninstall.purgeData}
                        onChange={(e) =>
                          setPendingUninstall({
                            ...pendingUninstall,
                            purgeData: e.target.checked,
                          })
                        }
                        className="mt-0.5 accent-[var(--accent)]"
                      />
                      <span
                        className="text-[11.5px] font-light"
                        style={{ color: "var(--ink-secondary)" }}
                      >
                        Also permanently delete saved plugin data (SQLite DB,
                        files, and KV storage)
                      </span>
                    </label>
                  </div>
                )}

                <div className="flex items-center justify-end gap-2">
                  <Button
                    variant="ghost"
                    disabled={uninstalling}
                    onClick={() => setPendingUninstall(null)}
                  >
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    disabled={uninstalling}
                    onClick={() => void confirmUninstallPlugin()}
                  >
                    {uninstalling
                      ? "Uninstalling..."
                      : pendingUninstall.purgeData
                      ? "Uninstall & Delete Data"
                      : "Uninstall"}
                  </Button>
                </div>
              </div>
            </Modal>
          );
        })()}

      {/* Clear Data Modal */}
      {pendingClear &&
        (() => {
          const usage = usageById.get(pendingClear.id);
          const isVault = pendingClear.id === "vault";
          const canConfirm =
            !isVault || pendingClear.confirmation.trim() === "WIPE VAULT";
          return (
            <Modal
              title={isVault ? "Wipe Vault Data" : "Clear Plugin Data"}
              size="sm"
              onClose={() => !clearing && setPendingClear(null)}
            >
              <div className="p-5 space-y-4">
                <div className="space-y-1.5">
                  <div
                    className="text-[13.5px] font-medium"
                    style={{ color: "var(--ink-primary)" }}
                  >
                    Permanently delete data for {pendingClear.name}?
                  </div>
                  {usage && (
                    <div
                      className="font-mono-tech text-[10.5px]"
                      style={{ color: "var(--ink-faint)" }}
                    >
                      {pendingClear.id} · {formatBytesShort(usage.sizeBytes)}
                    </div>
                  )}
                  <p
                    className="text-[12px] font-light pt-1 leading-relaxed"
                    style={{ color: "var(--ink-secondary)" }}
                  >
                    {isVault
                      ? "This permanently deletes all encrypted Vault secrets, recovery keys, folders, history, and encrypted files. This cannot be undone."
                      : "This permanently deletes this plugin's isolated database, state file, and saved KV entries. This cannot be undone."}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const { id, name } = pendingClear;
                      setPendingClear(null);
                      openExportModal(id, name);
                    }}
                    className="inline-flex items-center gap-1.5 font-mono-tech text-[10px] underline cursor-pointer"
                    style={{ color: "var(--accent)" }}
                  >
                    <Download className="w-3 h-3 stroke-[1.4]" />
                    <span>Export backup before clearing…</span>
                  </button>
                </div>

                {isVault && (
                  <div className="space-y-1.5">
                    <label
                      className="block font-mono-tech text-[9.5px] uppercase tracking-[0.14em]"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      Type WIPE VAULT to confirm
                    </label>
                    <input
                      type="text"
                      value={pendingClear.confirmation}
                      onChange={(e) =>
                        setPendingClear({
                          ...pendingClear,
                          confirmation: e.target.value,
                        })
                      }
                      placeholder="WIPE VAULT"
                      className="w-full h-8 px-2.5 rounded-[2px] border font-mono-tech text-[12px] outline-none"
                      style={{
                        borderColor: "var(--rule-strong)",
                        backgroundColor: "var(--bg-elevated)",
                        color: "var(--ink-primary)",
                      }}
                    />
                  </div>
                )}

                <div className="flex items-center justify-end gap-2">
                  <Button
                    variant="ghost"
                    disabled={clearing}
                    onClick={() => setPendingClear(null)}
                  >
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    disabled={clearing || !canConfirm}
                    onClick={() => void confirmClearPluginData()}
                  >
                    {clearing ? "Clearing..." : "Delete Data"}
                  </Button>
                </div>
              </div>
            </Modal>
          );
        })()}

      {/* Export Modal */}
      {pendingExport && (
        <Modal
          title={`Export ${pendingExport.name} Data`}
          size="sm"
          onClose={() => !exporting && setPendingExport(null)}
        >
          <div className="p-5 space-y-4">
            <div className="space-y-1">
              <div
                className="font-mono-tech text-[10px] uppercase tracking-[0.14em]"
                style={{ color: "var(--ink-faint)" }}
              >
                EXPORT FORMAT
              </div>

              {pendingExport.isVault ? (
                <div className="space-y-2 pt-1">
                  {(
                    [
                      {
                        id: "bitwarden_json",
                        label: "Bitwarden JSON (.json)",
                        desc: "Standard format importable by Bitwarden, 1Password, KeePassXC, Proton Pass",
                      },
                      {
                        id: "bitwarden_csv",
                        label: "Bitwarden CSV (.csv)",
                        desc: "Universal password manager & spreadsheet CSV",
                      },
                      {
                        id: "json",
                        label: "Aterves Vault JSON (.json)",
                        desc: "Full lossless decrypted backup with all Vault item fields & tags",
                      },
                    ] as const
                  ).map((opt) => (
                    <label
                      key={opt.id}
                      className="flex items-start gap-2.5 p-2.5 rounded-[2px] border cursor-pointer"
                      style={{
                        borderColor:
                          pendingExport.vaultFormat === opt.id
                            ? "var(--accent)"
                            : "var(--rule)",
                        backgroundColor: "var(--bg-elevated)",
                      }}
                    >
                      <input
                        type="radio"
                        name="vaultExportFmt"
                        checked={pendingExport.vaultFormat === opt.id}
                        onChange={() =>
                          setPendingExport({
                            ...pendingExport,
                            vaultFormat: opt.id,
                          })
                        }
                        className="mt-0.5 accent-[var(--accent)]"
                      />
                      <div>
                        <div
                          className="text-[12px] font-medium"
                          style={{ color: "var(--ink-primary)" }}
                        >
                          {opt.label}
                        </div>
                        <div
                          className="text-[11px] font-light"
                          style={{ color: "var(--ink-muted)" }}
                        >
                          {opt.desc}
                        </div>
                      </div>
                    </label>
                  ))}

                  <div className="pt-2 space-y-1.5">
                    <label
                      className="flex items-center gap-1.5 font-mono-tech text-[9.5px] uppercase tracking-[0.14em]"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      <Lock className="w-3 h-3 stroke-[1.4]" />
                      <span>Vault Master Password (Required)</span>
                    </label>
                    <input
                      type="password"
                      autoFocus
                      value={pendingExport.masterPassword}
                      onChange={(e) =>
                        setPendingExport({
                          ...pendingExport,
                          masterPassword: e.target.value,
                        })
                      }
                      onKeyDown={(e) => {
                        if (
                          e.key === "Enter" &&
                          pendingExport.masterPassword &&
                          !exporting
                        ) {
                          void confirmExportPluginData();
                        }
                      }}
                      placeholder="Enter Master Password to decrypt"
                      className="w-full h-8 px-2.5 rounded-[2px] border text-[12px] outline-none"
                      style={{
                        borderColor: "var(--rule-strong)",
                        backgroundColor: "var(--bg-elevated)",
                        color: "var(--ink-primary)",
                      }}
                    />
                    <p
                      className="text-[10.5px] font-light"
                      style={{ color: "var(--ink-faint)" }}
                    >
                      The exported file is unencrypted — store it safely and
                      delete it once imported.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-2 pt-1">
                  {(
                    [
                      {
                        id: "json",
                        label: "JSON (.json)",
                        desc: "Complete structured backup of all tables, state, and KV entries",
                      },
                      {
                        id: "csv",
                        label: "CSV (.csv)",
                        desc: "Spreadsheet-compatible table export (Excel / Google Sheets)",
                      },
                    ] as const
                  ).map((opt) => (
                    <label
                      key={opt.id}
                      className="flex items-start gap-2.5 p-2.5 rounded-[2px] border cursor-pointer"
                      style={{
                        borderColor:
                          pendingExport.genericFormat === opt.id
                            ? "var(--accent)"
                            : "var(--rule)",
                        backgroundColor: "var(--bg-elevated)",
                      }}
                    >
                      <input
                        type="radio"
                        name="genericExportFmt"
                        checked={pendingExport.genericFormat === opt.id}
                        onChange={() =>
                          setPendingExport({
                            ...pendingExport,
                            genericFormat: opt.id,
                          })
                        }
                        className="mt-0.5 accent-[var(--accent)]"
                      />
                      <div>
                        <div
                          className="text-[12px] font-medium"
                          style={{ color: "var(--ink-primary)" }}
                        >
                          {opt.label}
                        </div>
                        <div
                          className="text-[11px] font-light"
                          style={{ color: "var(--ink-muted)" }}
                        >
                          {opt.desc}
                        </div>
                      </div>
                    </label>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2">
              <Button
                variant="ghost"
                disabled={exporting}
                onClick={() => setPendingExport(null)}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                disabled={
                  exporting ||
                  (pendingExport.isVault && !pendingExport.masterPassword)
                }
                onClick={() => void confirmExportPluginData()}
              >
                {exporting ? "Exporting..." : "Choose File & Export"}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Install Inspection Modal */}
      {pendingInstall && (
        <Modal
          title={
            pendingInstall.kind === "catalog" &&
            pendingInstall.item.status === "update_available"
              ? "Update Plugin"
              : "Install Plugin"
          }
          size="sm"
          onClose={() => !installing && setPendingInstall(null)}
        >
          <div className="p-5 space-y-4">
            <div className="space-y-1">
              <div className="flex items-start justify-between gap-2">
                <span
                  className="text-[14px] font-medium leading-snug"
                  style={{ color: "var(--ink-primary)" }}
                >
                  {pendingInstall.manifest.name}
                </span>
                <span
                  className="font-mono-tech text-[10px] px-1.5 py-[1px] border rounded-[2px] shrink-0"
                  style={{
                    borderColor: "var(--rule)",
                    color: "var(--ink-muted)",
                  }}
                >
                  {pendingInstall.kind === "catalog" &&
                  pendingInstall.item.status === "update_available"
                    ? `v${pendingInstall.item.installedVersion} → v${pendingInstall.manifest.version}`
                    : `v${pendingInstall.manifest.version}`}
                </span>
              </div>
              <div
                className="font-mono-tech text-[10.5px]"
                style={{ color: "var(--ink-faint)" }}
              >
                {pendingInstall.manifest.id}
                {pendingInstall.manifest.author
                  ? ` · by ${pendingInstall.manifest.author}`
                  : ""}
                {pendingInstall.kind === "catalog"
                  ? ` · ${formatBytesShort(pendingInstall.item.size)}`
                  : ""}
              </div>
              {pendingInstall.manifest.description && (
                <p
                  className="text-[12px] font-light pt-1 leading-relaxed"
                  style={{ color: "var(--ink-secondary)" }}
                >
                  {pendingInstall.manifest.description}
                </p>
              )}
            </div>

            <div
              className="p-3 border rounded-[2px] space-y-2.5"
              style={{
                borderColor: "var(--rule)",
                backgroundColor: "var(--bg-elevated)",
              }}
            >
              <div className="flex items-center gap-1.5">
                {pendingInstall.kind === "catalog" ? (
                  <ShieldCheck
                    className="w-3.5 h-3.5"
                    style={{ color: "var(--accent)" }}
                  />
                ) : (
                  <ShieldAlert
                    className="w-3.5 h-3.5"
                    style={{ color: "var(--accent)" }}
                  />
                )}
                <span
                  className="font-mono-tech text-[9.5px] uppercase tracking-[0.14em]"
                  style={{ color: "var(--ink-muted)" }}
                >
                  Requested Permissions
                </span>
              </div>
              {pendingInstall.manifest.permissions.length === 0 ? (
                <p
                  className="text-[11.5px] font-light"
                  style={{ color: "var(--ink-faint)" }}
                >
                  No special filesystem, process, or network permissions requested.
                </p>
              ) : (
                <ul className="space-y-2">
                  {pendingInstall.manifest.permissions.map((perm) => (
                    <li key={perm} className="space-y-0.5">
                      <div
                        className="text-[11.5px] font-light leading-snug"
                        style={{ color: "var(--ink-primary)" }}
                      >
                        {describePermission(perm)}
                      </div>
                      <div
                        className="font-mono-tech text-[9.5px]"
                        style={{ color: "var(--ink-faint)" }}
                      >
                        {perm}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <p
                className="pt-2 border-t text-[10.5px] leading-relaxed"
                style={{
                  borderColor: "var(--rule)",
                  color: "var(--ink-muted)",
                }}
              >
                {pendingInstall.kind === "catalog"
                  ? "Official plugin signed with Ed25519 and verified against the Aterves registry key. Hot-installs with zero restart."
                  : "External plugins run as trusted local code inside Aterves. Only install plugins from authors you trust."}
              </p>
            </div>

            <div className="flex items-center justify-end gap-2">
              <Button
                variant="ghost"
                disabled={installing}
                onClick={() => setPendingInstall(null)}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                disabled={installing}
                onClick={() => void confirmInstallPlugin()}
              >
                {installing
                  ? "Installing..."
                  : pendingInstall.kind === "catalog" &&
                    pendingInstall.item.status === "update_available"
                  ? "Update Plugin"
                  : "Install Plugin"}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
