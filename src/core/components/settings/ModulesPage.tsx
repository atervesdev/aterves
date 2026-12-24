import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { Check, ChevronDown, ChevronRight, Copy, Database, Download, FolderPlus, Lock, PackagePlus, RotateCw, Search, ShieldAlert, Sparkles, Trash2 } from "lucide-react";
import {
  buildAtelierModulesContext,
  getDisabledModuleIds,
  getModulesSnapshot,
  setModuleEnabled,
  subscribeModules,
} from "../../registry";
import {
  clearPluginData,
  exportPluginData,
  exportVaultData,
  inspectPluginPackage,
  installPluginFromDir,
  listPluginDataUsage,
  reloadExternalPlugin,
  uninstallExternalPlugin,
  type PluginDataUsageDto,
  type PluginManifestDto,
} from "../../pluginLoader";
import { isTauriRuntime } from "../../ipc";
import { resolvePluginIcon } from "../../pluginIcons";
import type { AtelierModule, ModuleCategory } from "../../types";
import { Button, Modal } from "../../ui";
import { savePreference } from "../../../modules/preferences/api";

interface ModulesPageProps {
  bilingual: boolean;
  onPluginDisabled?: (pluginId: string) => void;
}

const CATEGORY_GROUPS: {
  id: ModuleCategory;
  label: string;
  jpLabel: string;
}[] = [
  { id: "workspace", label: "WORKSPACE", jpLabel: "基本領域" },
  { id: "editors", label: "EDITORS & MEDIA", jpLabel: "編集・変換" },
  { id: "studio", label: "STUDIO TOOLS", jpLabel: "制作道具" },
];

type PluginFilter = "all" | "external" | "builtin" | "core" | "disabled";

type VaultExportFormat = "bitwarden_json" | "bitwarden_csv" | "json";
type GenericExportFormat = "json" | "csv";

function formatBytesShort(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ModulesPage({ bilingual, onPluginDisabled }: ModulesPageProps) {
  const modules = useSyncExternalStore(subscribeModules, getModulesSnapshot);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [copiedContext, setCopiedContext] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [filter, setFilter] = useState<PluginFilter>("all");
  const [installError, setInstallError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [installing, setInstalling] = useState(false);
  const [pendingInstall, setPendingInstall] = useState<{
    sourcePath: string;
    manifest: PluginManifestDto;
  } | null>(null);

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

  const orphanedUsage = useMemo(() => {
    const known = new Set(modules.map((m) => m.id));
    return dataUsage.filter((u) => !known.has(u.id));
  }, [dataUsage, modules]);

  const pickAndInspectPlugin = async (mode: "folder" | "archive") => {
    if (!isTauriRuntime()) return;
    setInstallError(null);
    try {
      const selected =
        mode === "folder"
          ? await openDialog({
              directory: true,
              multiple: false,
              title: "Select Atelier Plugin Folder (with manifest.json)",
            })
          : await openDialog({
              directory: false,
              multiple: false,
              title: "Select .atelier-plugin or .zip Package",
              filters: [
                { name: "Atelier Plugin", extensions: ["atelier-plugin", "zip"] },
              ],
            });
      if (!selected || typeof selected !== "string") return;
      const manifest = await inspectPluginPackage(selected);
      setPendingInstall({ sourcePath: selected, manifest });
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
      await installPluginFromDir(pendingInstall.sourcePath);
      setPendingInstall(null);
      await refreshDataUsage();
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

  const openUninstallModal = (mod: AtelierModule) => {
    setInstallError(null);
    setStatusNotice(null);
    setPendingUninstall({ id: mod.id, name: mod.name, purgeData: false });
  };

  const confirmUninstallPlugin = async () => {
    if (!pendingUninstall) return;
    setInstallError(null);
    setStatusNotice(null);
    setUninstalling(true);
    try {
      onPluginDisabled?.(pendingUninstall.id);
      await uninstallExternalPlugin(pendingUninstall.id, pendingUninstall.purgeData);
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
      setInstallError("Enter your Vault Master Password to decrypt and export.");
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
      ? `atelier-vault-${suffix}-${stamp}.${ext}`
      : `atelier-${pendingExport.id}-${stamp}.${ext}`;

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
        `Exported ${res.recordCount} record(s) (${formatBytesShort(res.sizeBytes)}) to ${res.path}`
      );
    } catch (err) {
      setInstallError(err instanceof Error ? err.message : String(err));
    } finally {
      setExporting(false);
    }
  };

  const aiContextPreview = buildAtelierModulesContext();

  const filteredModules = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return modules.filter((m) => {
      if (filter === "external" && !m.isExternal) return false;
      if (filter === "builtin" && (m.core || m.isExternal)) return false;
      if (filter === "core" && !m.core) return false;
      if (filter === "disabled" && m.enabled) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.id.toLowerCase().includes(q) ||
        (m.jpName && m.jpName.toLowerCase().includes(q)) ||
        (m.docs?.summary && m.docs.summary.toLowerCase().includes(q))
      );
    });
  }, [modules, searchQuery, filter]);

  const externalItems = filteredModules.filter((m) => m.isExternal);
  const builtinFiltered = filteredModules.filter((m) => !m.isExternal);

  const grouped: {
    id: string;
    label: string;
    jpLabel: string;
    items: AtelierModule[];
  }[] = [
    ...(externalItems.length > 0
      ? [{ id: "external", label: "INSTALLED PLUGINS", jpLabel: "外部プラグイン", items: externalItems }]
      : []),
    ...CATEGORY_GROUPS.map((g) => ({
      ...g,
      items: builtinFiltered.filter((m) => (m.category ?? "workspace") === g.id),
    })).filter((g) => g.items.length > 0),
  ];

  const enabledCount = modules.filter((m) => m.enabled).length;
  const externalCount = modules.filter((m) => m.isExternal).length;

  const handleCopyContext = () => {
    void navigator.clipboard?.writeText(aiContextPreview);
    setCopiedContext(true);
    window.setTimeout(() => setCopiedContext(false), 1500);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[12px] font-light" style={{ color: "var(--ink-muted)" }}>
          {enabledCount} active of {modules.length} plugins{externalCount > 0 ? ` (${externalCount} installed)` : ""}. Toggle optional plugins or install from <code className="font-mono-tech text-[11px]">.atelier/plugins</code>.
        </p>
        {isTauriRuntime() && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={installing}
              onClick={() => void pickAndInspectPlugin("archive")}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 border rounded-[2px] font-mono-tech text-[10px] tracking-[0.08em] uppercase hover:bg-[var(--bg-hover)] transition-colors cursor-pointer disabled:opacity-50"
              style={{
                borderColor: "var(--rule)",
                color: "var(--ink-primary)",
                backgroundColor: "var(--bg-surface)",
              }}
            >
              <PackagePlus className="w-3 h-3 stroke-[1.35]" />
              Install Package
            </button>
            <button
              type="button"
              disabled={installing}
              onClick={() => void pickAndInspectPlugin("folder")}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 border rounded-[2px] font-mono-tech text-[10px] tracking-[0.08em] uppercase hover:bg-[var(--bg-hover)] transition-colors cursor-pointer disabled:opacity-50"
              style={{
                borderColor: "var(--rule)",
                color: "var(--ink-primary)",
                backgroundColor: "var(--bg-surface)",
              }}
            >
              <FolderPlus className="w-3 h-3 stroke-[1.35]" />
              Install Folder
            </button>
          </div>
        )}
      </div>

      {/* Search & Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search
            className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
            style={{ color: "var(--ink-faint)" }}
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search plugins..."
            className="w-full h-8 pl-8 pr-3 border rounded-[2px] text-[12px] font-light outline-none"
            style={{
              borderColor: "var(--rule)",
              backgroundColor: "var(--bg-surface)",
              color: "var(--ink-primary)",
            }}
          />
        </div>
        <div className="flex items-center gap-1">
          {(
            [
              { id: "all", label: "All" },
              { id: "builtin", label: "Optional" },
              { id: "external", label: "Installed" },
              { id: "core", label: "Core" },
              { id: "disabled", label: "Off" },
            ] as const
          ).map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className="h-8 px-2.5 border rounded-[2px] font-mono-tech text-[9.5px] uppercase tracking-[0.08em] transition-colors cursor-pointer"
                style={{
                  borderColor: active ? "var(--accent)" : "var(--rule)",
                  backgroundColor: active ? "var(--bg-active)" : "var(--bg-surface)",
                  color: active ? "var(--accent)" : "var(--ink-muted)",
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>
      {installError && (
        <div
          className="px-3 py-2 border rounded-[2px] text-[11.5px] font-light"
          style={{
            borderColor: "var(--danger, #e5484d)",
            color: "var(--danger, #e5484d)",
            backgroundColor: "var(--bg-surface)",
          }}
        >
          {installError}
        </div>
      )}

      {grouped.map((group) => (
        <section key={group.id} className="space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-baseline gap-2">
              <span
                className="font-mono-tech text-[10px] uppercase tracking-[0.16em]"
                style={{ color: "var(--ink-muted)" }}
              >
                {group.label}
              </span>
              {bilingual && (
                <span
                  className="font-jp-display text-[9.5px] tracking-[0.12em] font-extralight"
                  style={{ color: "var(--ink-faint)" }}
                >
                  {group.jpLabel}
                </span>
              )}
            </div>
            <span
              className="font-mono-tech text-[9.5px]"
              style={{ color: "var(--ink-faint)" }}
            >
              {group.items.filter((i) => i.enabled).length} / {group.items.length} ACTIVE
            </span>
          </div>

          <div
            className="border rounded-[2px] divide-y"
            style={{
              borderColor: "var(--rule)",
              backgroundColor: "var(--bg-surface)",
            }}
          >
            {group.items.map((mod) => {
              const isExpanded = expandedId === mod.id;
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

              return (
                <div key={mod.id} style={{ borderColor: "var(--rule)" }}>
                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : mod.id)}
                    className="w-full px-4 py-3 text-left hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-4">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {isExpanded ? (
                          <ChevronDown
                            className="w-3 h-3 stroke-[1.35] shrink-0"
                            style={{ color: "var(--ink-faint)" }}
                          />
                        ) : (
                          <ChevronRight
                            className="w-3 h-3 stroke-[1.35] shrink-0"
                            style={{ color: "var(--ink-faint)" }}
                          />
                        )}
                        {(() => {
                          const Icon = resolvePluginIcon(
                            mod.tab?.icon ?? mod.sidebar?.icon
                          );
                          return (
                            <Icon
                              className="w-3.5 h-3.5 stroke-[1.35] shrink-0"
                              style={{
                                color: mod.enabled
                                  ? "var(--accent)"
                                  : "var(--ink-faint)",
                              }}
                            />
                          );
                        })()}
                        <span
                          className="text-[13px] font-normal truncate"
                          style={{ color: "var(--ink-primary)" }}
                        >
                          {mod.name}
                        </span>
                        {mod.version && (
                          <span
                            className="font-mono-tech text-[9.5px] shrink-0"
                            style={{ color: "var(--ink-faint)" }}
                          >
                            v{mod.version}
                          </span>
                        )}
                        {bilingual && mod.jpName && (
                          <span
                            className="text-[11px] font-extralight truncate"
                            style={{ color: "var(--ink-faint)" }}
                          >
                            {mod.jpName}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {capabilities.map((cap) => (
                          <span
                            key={cap}
                            className="font-mono-tech text-[9.5px] px-1.5 py-[1px] rounded-[2px] border"
                            style={{
                              borderColor: "var(--rule)",
                              color: "var(--ink-muted)",
                            }}
                          >
                            {cap}
                          </span>
                        ))}
                        {mod.core && (
                          <span
                            className="font-mono-tech text-[9.5px] px-1.5 py-[1px] rounded-[2px] border"
                            style={{
                              borderColor: "var(--rule)",
                              color: "var(--ink-faint)",
                            }}
                          >
                            CORE
                          </span>
                        )}
                        {mod.isExternal && (
                          <>
                            <span
                              className="font-mono-tech text-[9.5px] px-1.5 py-[1px] rounded-[2px] border"
                              style={{
                                borderColor: "var(--accent)",
                                color: "var(--accent)",
                              }}
                            >
                              PLUGIN
                            </span>
                            <span
                              role="button"
                              tabIndex={0}
                              title="Reload plugin"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleReloadPlugin(mod.id);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  void handleReloadPlugin(mod.id);
                                }
                              }}
                              className="p-1 rounded-[2px] hover:bg-[var(--bg-active)] cursor-pointer"
                              style={{ color: "var(--ink-faint)" }}
                            >
                              <RotateCw className="w-3 h-3 stroke-[1.35]" />
                            </span>
                            <span
                              role="button"
                              tabIndex={0}
                              title="Uninstall plugin"
                              onClick={(e) => {
                                e.stopPropagation();
                                openUninstallModal(mod);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  openUninstallModal(mod);
                                }
                              }}
                              className="p-1 rounded-[2px] hover:bg-[var(--bg-active)] cursor-pointer"
                              style={{ color: "var(--ink-faint)" }}
                            >
                              <Trash2 className="w-3 h-3 stroke-[1.35]" />
                            </span>
                          </>
                        )}
                        {mod.core ? (
                          <span
                            className="font-mono-tech text-[9.5px] px-1.5 py-[1px] rounded-[2px]"
                            style={{
                              backgroundColor: "var(--bg-active)",
                              color: "var(--ink-secondary)",
                            }}
                          >
                            ON
                          </span>
                        ) : (
                          <span
                            role="switch"
                            aria-checked={mod.enabled}
                            aria-label={`Toggle ${mod.name}`}
                            tabIndex={0}
                            onClick={(e) => {
                              e.stopPropagation();
                              const next = !mod.enabled;
                              setModuleEnabled(mod.id, next);
                              void savePreference("disabledPlugins", JSON.stringify(getDisabledModuleIds()));
                              if (!next) onPluginDisabled?.(mod.id);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                e.stopPropagation();
                                const next = !mod.enabled;
                                setModuleEnabled(mod.id, next);
                                void savePreference("disabledPlugins", JSON.stringify(getDisabledModuleIds()));
                                if (!next) onPluginDisabled?.(mod.id);
                              }
                            }}
                            className="relative inline-flex items-center w-8 h-4 rounded-full border cursor-pointer transition-colors shrink-0"
                            style={{
                              borderColor: mod.enabled ? "var(--accent)" : "var(--rule-strong)",
                              backgroundColor: mod.enabled ? "var(--accent)" : "var(--bg-elevated)",
                            }}
                          >
                            <span
                              className="inline-block w-2.5 h-2.5 rounded-full transition-transform"
                              style={{
                                backgroundColor: mod.enabled ? "var(--accent-ink, #fff)" : "var(--ink-faint)",
                                transform: mod.enabled ? "translateX(16px)" : "translateX(2px)",
                              }}
                            />
                          </span>
                        )}
                      </div>
                    </div>

                    {mod.docs?.summary && (
                      <p
                        className="mt-1 pl-[22px] text-[11.5px] font-light leading-relaxed"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        {mod.docs.summary}
                      </p>
                    )}
                  </button>

                  {isExpanded && mod.docs && (
                    <div
                      className="px-4 pb-3.5 pt-2.5 border-t space-y-3"
                      style={{
                        borderColor: "var(--rule)",
                        backgroundColor: "var(--bg-elevated)",
                      }}
                    >
                      {mod.docs.capabilities.length > 0 && (
                        <div className="space-y-1">
                          <div
                            className="font-mono-tech text-[9px] uppercase tracking-[0.14em]"
                            style={{ color: "var(--ink-faint)" }}
                          >
                            CAPABILITIES
                          </div>
                          <ul className="space-y-1 pl-3.5 list-disc">
                            {mod.docs.capabilities.map((cap, idx) => (
                              <li
                                key={idx}
                                className="text-[11.5px] font-light"
                                style={{ color: "var(--ink-secondary)" }}
                              >
                                {cap}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {mod.docs.shortcuts && mod.docs.shortcuts.length > 0 && (
                        <div className="flex items-center flex-wrap gap-1.5">
                          <span
                            className="font-mono-tech text-[9px] uppercase tracking-[0.14em] mr-1"
                            style={{ color: "var(--ink-faint)" }}
                          >
                            SHORTCUTS
                          </span>
                          {mod.docs.shortcuts.map((sc) => (
                            <span
                              key={sc}
                              className="font-mono-tech text-[9.5px] px-1.5 py-0.5 rounded-[2px] border"
                              style={{
                                borderColor: "var(--rule-strong)",
                                backgroundColor: "var(--bg-surface)",
                                color: "var(--ink-secondary)",
                              }}
                            >
                              {sc}
                            </span>
                          ))}
                        </div>
                      )}

                      {!mod.core && usageById.has(mod.id) && (() => {
                        const usage = usageById.get(mod.id)!;
                        return (
                          <div
                            className="p-2.5 rounded-[2px] border flex items-center justify-between gap-3 flex-wrap"
                            style={{
                              borderColor: "var(--rule)",
                              backgroundColor: "var(--bg-surface)",
                            }}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <Database
                                className="w-3.5 h-3.5 shrink-0 stroke-[1.35]"
                                style={{ color: "var(--ink-muted)" }}
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span
                                    className="font-mono-tech text-[9.5px] uppercase tracking-[0.14em]"
                                    style={{ color: "var(--ink-faint)" }}
                                  >
                                    LOCAL DATA
                                  </span>
                                  <span
                                    className="font-mono-tech text-[10.5px]"
                                    style={{ color: "var(--ink-primary)" }}
                                  >
                                    {formatBytesShort(usage.sizeBytes)}
                                  </span>
                                  {usage.hasDb && (
                                    <span
                                      className="font-mono-tech text-[9px] px-1 py-[0.5px] border rounded-[2px]"
                                      style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
                                    >
                                      SQLite
                                    </span>
                                  )}
                                  {usage.hasStateJson && (
                                    <span
                                      className="font-mono-tech text-[9px] px-1 py-[0.5px] border rounded-[2px]"
                                      style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
                                    >
                                      JSON
                                    </span>
                                  )}
                                  {usage.hasFiles && (
                                    <span
                                      className="font-mono-tech text-[9px] px-1 py-[0.5px] border rounded-[2px]"
                                      style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
                                    >
                                      Files
                                    </span>
                                  )}
                                  {usage.kvEntries > 0 && (
                                    <span
                                      className="font-mono-tech text-[9px] px-1 py-[0.5px] border rounded-[2px]"
                                      style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
                                    >
                                      KV ({usage.kvEntries})
                                    </span>
                                  )}
                                </div>
                                {mod.enabled && !mod.isExternal && (
                                  <div
                                    className="text-[10.5px] font-light mt-0.5"
                                    style={{ color: "var(--ink-faint)" }}
                                  >
                                    Disabling keeps this data intact. Disable plugin first to clear it.
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => openExportModal(mod.id, mod.name)}
                                className="h-6 px-2 rounded-[2px] border flex items-center gap-1 font-mono-tech text-[9.5px] hover:bg-[var(--bg-hover)] cursor-pointer"
                                style={{
                                  borderColor: "var(--rule-strong)",
                                  color: "var(--ink-secondary)",
                                }}
                              >
                                <Download className="w-2.5 h-2.5 stroke-[1.4]" />
                                <span>EXPORT</span>
                              </button>
                              {!mod.isExternal && !mod.enabled && (
                                <button
                                  type="button"
                                  onClick={() => openClearDataModal(mod.id, mod.name)}
                                  className="h-6 px-2 rounded-[2px] border flex items-center gap-1 font-mono-tech text-[9.5px] hover:bg-[var(--bg-hover)] cursor-pointer"
                                  style={{
                                    borderColor: "var(--danger, #c43b3b)",
                                    color: "var(--danger, #c43b3b)",
                                  }}
                                >
                                  <Trash2 className="w-2.5 h-2.5 stroke-[1.4]" />
                                  <span>CLEAR DATA</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })()}

                      <div className="space-y-1">
                        <div
                          className="font-mono-tech text-[9px] uppercase tracking-[0.14em]"
                          style={{ color: "var(--ink-faint)" }}
                        >
                          AI CONTEXT SNIPPET
                        </div>
                        <div
                          className="p-2 rounded-[2px] border font-mono-tech text-[10.5px] leading-relaxed select-text"
                          style={{
                            borderColor: "var(--rule)",
                            backgroundColor: "var(--bg-surface)",
                            color: "var(--ink-secondary)",
                          }}
                        >
                          {mod.docs.aiContext}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      ))}

      {statusNotice && (
        <div
          className="px-3.5 py-2.5 border rounded-[2px] text-[11.5px] flex items-center justify-between gap-2"
          style={{
            borderColor: "var(--accent)",
            backgroundColor: "var(--bg-surface)",
            color: "var(--ink-primary)",
          }}
        >
          <span className="truncate select-text">{statusNotice}</span>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            className="font-mono-tech text-[9.5px] uppercase shrink-0 cursor-pointer"
            style={{ color: "var(--ink-faint)" }}
          >
            DISMISS
          </button>
        </div>
      )}

      {/* Orphaned / Unused Plugin Data from previously uninstalled external plugins */}
      {orphanedUsage.length > 0 && (
        <section
          className="border rounded-[2px] overflow-hidden"
          style={{
            borderColor: "var(--rule)",
            backgroundColor: "var(--bg-surface)",
          }}
        >
          <div
            className="px-4 py-2.5 border-b flex items-center justify-between gap-2"
            style={{ borderColor: "var(--rule)" }}
          >
            <div className="flex items-center gap-2">
              <Database
                className="w-3.5 h-3.5 stroke-[1.35]"
                style={{ color: "var(--ink-muted)" }}
              />
              <span
                className="font-mono-tech text-[10.5px] uppercase tracking-[0.14em]"
                style={{ color: "var(--ink-primary)" }}
              >
                UNUSED PLUGIN DATA
              </span>
              <span
                className="font-mono-tech text-[9.5px]"
                style={{ color: "var(--ink-faint)" }}
              >
                ({orphanedUsage.length})
              </span>
            </div>
            <span
              className="text-[11px] font-light"
              style={{ color: "var(--ink-faint)" }}
            >
              Preserved from uninstalled external plugins
            </span>
          </div>
          <div className="divide-y" style={{ borderColor: "var(--rule)" }}>
            {orphanedUsage.map((item) => (
              <div
                key={item.id}
                className="px-4 py-2.5 flex items-center justify-between gap-3"
                style={{ borderColor: "var(--rule)" }}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className="font-mono-tech text-[11.5px] truncate"
                      style={{ color: "var(--ink-primary)" }}
                    >
                      {item.id}
                    </span>
                    <span
                      className="font-mono-tech text-[10px]"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      {formatBytesShort(item.sizeBytes)}
                    </span>
                    {item.hasDb && (
                      <span
                        className="font-mono-tech text-[9px] px-1 py-[0.5px] border rounded-[2px]"
                        style={{ borderColor: "var(--rule)", color: "var(--ink-faint)" }}
                      >
                        SQLite
                      </span>
                    )}
                    {item.hasFiles && (
                      <span
                        className="font-mono-tech text-[9px] px-1 py-[0.5px] border rounded-[2px]"
                        style={{ borderColor: "var(--rule)", color: "var(--ink-faint)" }}
                      >
                        Files
                      </span>
                    )}
                    {item.kvEntries > 0 && (
                      <span
                        className="font-mono-tech text-[9px] px-1 py-[0.5px] border rounded-[2px]"
                        style={{ borderColor: "var(--rule)", color: "var(--ink-faint)" }}
                      >
                        KV ({item.kvEntries})
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => openExportModal(item.id, item.id)}
                    className="h-6 px-2 rounded-[2px] border flex items-center gap-1 font-mono-tech text-[9.5px] hover:bg-[var(--bg-hover)] cursor-pointer"
                    style={{
                      borderColor: "var(--rule-strong)",
                      color: "var(--ink-secondary)",
                    }}
                  >
                    <Download className="w-2.5 h-2.5 stroke-[1.4]" />
                    <span>EXPORT</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openClearDataModal(item.id, item.id)}
                    className="h-6 px-2 rounded-[2px] border flex items-center gap-1 font-mono-tech text-[9.5px] hover:bg-[var(--bg-hover)] cursor-pointer"
                    style={{
                      borderColor: "var(--danger, #c43b3b)",
                      color: "var(--danger, #c43b3b)",
                    }}
                  >
                    <Trash2 className="w-2.5 h-2.5 stroke-[1.4]" />
                    <span>REMOVE</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Combined AI Context Preview */}
      <section
        className="border rounded-[2px] overflow-hidden"
        style={{
          borderColor: "var(--rule)",
          backgroundColor: "var(--bg-surface)",
        }}
      >
        <div className="px-4 py-3 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setPreviewOpen((v) => !v)}
            className="flex items-center gap-2 text-left cursor-pointer"
          >
            {previewOpen ? (
              <ChevronDown
                className="w-3 h-3 stroke-[1.35]"
                style={{ color: "var(--ink-muted)" }}
              />
            ) : (
              <ChevronRight
                className="w-3 h-3 stroke-[1.35]"
                style={{ color: "var(--ink-muted)" }}
              />
            )}
            <Sparkles
              className="w-3.5 h-3.5 stroke-[1.35]"
              style={{ color: "var(--accent)" }}
            />
            <span
              className="font-mono-tech text-[10.5px] uppercase tracking-[0.14em]"
              style={{ color: "var(--ink-primary)" }}
            >
              AI PLUGINS CONTEXT MANIFEST
            </span>
            <span
              className="font-mono-tech text-[9.5px]"
              style={{ color: "var(--ink-faint)" }}
            >
              ~{Math.ceil(aiContextPreview.length / 4)} TOKENS
            </span>
          </button>

          <button
            type="button"
            onClick={handleCopyContext}
            className="h-6 px-2 rounded-[2px] border flex items-center gap-1 font-mono-tech text-[9.5px] hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{
              borderColor: "var(--rule-strong)",
              color: copiedContext ? "var(--accent)" : "var(--ink-muted)",
            }}
          >
            {copiedContext ? (
              <Check className="w-2.5 h-2.5 stroke-[1.5]" />
            ) : (
              <Copy className="w-2.5 h-2.5 stroke-[1.3]" />
            )}
            <span>{copiedContext ? "COPIED" : "COPY"}</span>
          </button>
        </div>

        {previewOpen && (
          <pre
            className="px-4 py-3 border-t m-0 font-mono-tech text-[10.5px] leading-relaxed whitespace-pre-wrap break-words select-text"
            style={{
              borderColor: "var(--rule)",
              backgroundColor: "var(--bg-elevated)",
              color: "var(--ink-secondary)",
            }}
          >
            {aiContextPreview}
          </pre>
        )}
      </section>
      {pendingUninstall && (() => {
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
                  <code className="font-mono-tech text-[11px]">.atelier/plugins/</code>. Your saved
                  plugin data is kept by default so reinstalling or troubleshooting won&apos;t lose it.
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
                      Also permanently delete saved plugin data (SQLite DB, files, and KV storage)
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

      {pendingClear && (() => {
        const usage = usageById.get(pendingClear.id);
        const isVault = pendingClear.id === "vault";
        const canConfirm = !isVault || pendingClear.confirmation.trim() === "WIPE VAULT";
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
                      setPendingClear({ ...pendingClear, confirmation: e.target.value })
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
                        label: "Atelier Vault JSON (.json)",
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
                          setPendingExport({ ...pendingExport, vaultFormat: opt.id })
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
                        if (e.key === "Enter" && pendingExport.masterPassword && !exporting) {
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
                      The exported file is unencrypted — store it safely and delete it once imported.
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
                          setPendingExport({ ...pendingExport, genericFormat: opt.id })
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

      {pendingInstall && (
        <Modal
          title="Install Plugin"
          size="sm"
          onClose={() => !installing && setPendingInstall(null)}
        >
          <div className="p-5 space-y-4">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span
                  className="text-[14px] font-medium"
                  style={{ color: "var(--ink-primary)" }}
                >
                  {pendingInstall.manifest.name}
                </span>
                <span
                  className="font-mono-tech text-[10px] px-1.5 py-[1px] border rounded-[2px]"
                  style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
                >
                  v{pendingInstall.manifest.version}
                </span>
              </div>
              <div
                className="font-mono-tech text-[10.5px]"
                style={{ color: "var(--ink-faint)" }}
              >
                {pendingInstall.manifest.id}
                {pendingInstall.manifest.author ? ` · by ${pendingInstall.manifest.author}` : ""}
              </div>
              {pendingInstall.manifest.description && (
                <p
                  className="text-[12px] font-light pt-1"
                  style={{ color: "var(--ink-secondary)" }}
                >
                  {pendingInstall.manifest.description}
                </p>
              )}
            </div>

            <div
              className="p-3 border rounded-[2px] space-y-2"
              style={{
                borderColor: "var(--rule)",
                backgroundColor: "var(--bg-elevated)",
              }}
            >
              <div className="flex items-center gap-1.5">
                <ShieldAlert
                  className="w-3.5 h-3.5"
                  style={{ color: "var(--accent)" }}
                />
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
                  No special filesystem or storage permissions requested.
                </p>
              ) : (
                <ul className="space-y-1">
                  {pendingInstall.manifest.permissions.map((perm) => (
                    <li
                      key={perm}
                      className="font-mono-tech text-[11px]"
                      style={{ color: "var(--ink-secondary)" }}
                    >
                      • {perm}
                    </li>
                  ))}
                </ul>
              )}
              <p
                className="pt-2 border-t text-[10.5px] leading-relaxed"
                style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
              >
                External plugins run as trusted local code inside Atelier. Only install plugins from authors you trust.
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
                {installing ? "Installing..." : "Approve & Install"}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
