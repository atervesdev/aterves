import { convertFileSrc } from "@tauri-apps/api/core";
import { isTauriRuntime, tauriInvoke } from "./ipc";
import { initAtervesHostSdk } from "./pluginSdk";
import { registerModule, unregisterModule } from "./registry";
import type { AtervesPlugin, ModuleCategory } from "./types";

export interface PluginManifestDto {
  id: string;
  name: string;
  jpName: string;
  version: string;
  apiVersion: number;
  minAppVersion?: string | null;
  author: string;
  license?: string;
  homepage?: string;
  description: string;
  entry: string;
  styles?: string | null;
  icon?: string | null;
  category: string;
  permissions: string[];
}

export interface InstalledPluginDto {
  manifest: PluginManifestDto;
  pluginDir: string;
  entryPath: string;
  stylesPath?: string | null;
}

export type CatalogInstallStatus =
  | "not_installed"
  | "installed"
  | "update_available"
  | "incompatible";

export interface PluginChangelogEntryDto {
  version: string;
  date: string;
  added: string[];
  changed: string[];
  fixed: string[];
}

export interface PluginRegistryUpdatedRefDto {
  id: string;
  from: string;
  to: string;
}

export interface PluginRegistryChangesDto {
  added: string[];
  updated: PluginRegistryUpdatedRefDto[];
  removed: string[];
}

export interface CatalogPluginItemDto {
  id: string;
  name: string;
  jpName: string;
  version: string;
  installedVersion: string | null;
  apiVersion: number;
  minAppVersion: string;
  category: string;
  icon: string | null;
  author: string;
  license: string;
  homepage: string;
  description: string;
  permissions: string[];
  starter: boolean;
  size: number;
  sha256: string;
  status: CatalogInstallStatus;
  incompatibleReason: string | null;
  updatedAt: string;
  isNew: boolean;
  changelog: PluginChangelogEntryDto[];
}

export interface PluginCatalogResponseDto {
  signingConfigured: boolean;
  registryUrl: string;
  generatedAt: string;
  fetchedAt: number;
  updateCount: number;
  changes: PluginRegistryChangesDto | null;
  plugins: CatalogPluginItemDto[];
}

function normalizeCategory(cat: string): ModuleCategory {
  if (cat === "workspace" || cat === "editors" || cat === "studio") return cat;
  return "studio";
}

function removePluginStyles(pluginId: string): void {
  if (typeof document === "undefined") return;
  const existing = document.querySelectorAll(
    `link[data-aterves-plugin-style="${CSS.escape(pluginId)}"]`
  );
  existing.forEach((el) => el.remove());
}

function injectPluginStyles(
  pluginId: string,
  stylesPath: string | null | undefined,
  version: string
): void {
  if (typeof document === "undefined") return;
  removePluginStyles(pluginId);
  if (!stylesPath) return;

  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.setAttribute("data-aterves-plugin-style", pluginId);
  link.href = `${convertFileSrc(stylesPath)}?v=${encodeURIComponent(version)}&t=${Date.now()}`;
  document.head.appendChild(link);
}

export async function loadInstalledPlugins(): Promise<InstalledPluginDto[]> {
  if (!isTauriRuntime()) return [];
  initAtervesHostSdk();

  const installed = await tauriInvoke<InstalledPluginDto[]>("list_installed_plugins");
  for (const item of installed) {
    try {
      await loadSingleExternalPlugin(item);
    } catch (err) {
      console.error(`[plugin:${item.manifest.id}] failed to load:`, err);
    }
  }
  return installed;
}

export async function loadSingleExternalPlugin(item: InstalledPluginDto): Promise<void> {
  initAtervesHostSdk();
  injectPluginStyles(item.manifest.id, item.stylesPath, item.manifest.version);

  const assetUrl = `${convertFileSrc(item.entryPath)}?v=${encodeURIComponent(item.manifest.version)}&t=${Date.now()}`;
  const mod = (await import(/* @vite-ignore */ assetUrl)) as { default?: AtervesPlugin };
  const plugin = mod?.default;
  if (!plugin || typeof plugin !== "object") {
    removePluginStyles(item.manifest.id);
    throw new Error(`Plugin "${item.manifest.id}" did not export a default plugin object`);
  }

  registerModule({
    ...plugin,
    id: item.manifest.id,
    apiVersion: item.manifest.apiVersion,
    code: plugin.code || `PLG.${item.manifest.id.slice(0, 6).toUpperCase()}`,
    name: plugin.name || item.manifest.name,
    jpName: plugin.jpName || item.manifest.jpName || "",
    version: item.manifest.version,
    author: item.manifest.author,
    permissions: item.manifest.permissions,
    category: normalizeCategory(item.manifest.category),
    isExternal: true,
    core: false,
    enabled: plugin.enabled ?? true,
    docs: plugin.docs ?? {
      summary: item.manifest.description || `${item.manifest.name} external plugin`,
      capabilities: item.manifest.permissions.map((p) => `Permission: ${p}`),
      aiContext: `${item.manifest.name}: ${item.manifest.description}`,
    },
  });
}

export async function inspectPluginPackage(sourcePath: string): Promise<PluginManifestDto> {
  return tauriInvoke<PluginManifestDto>("inspect_plugin_package", { sourcePath });
}

export async function installPluginFromDir(sourceDir: string): Promise<InstalledPluginDto> {
  const dto = await tauriInvoke<InstalledPluginDto>("install_plugin_package", { sourceDir });
  unregisterModule(dto.manifest.id);
  await loadSingleExternalPlugin(dto);
  return dto;
}

export async function reloadExternalPlugin(pluginId: string): Promise<void> {
  if (!isTauriRuntime()) return;
  const installed = await tauriInvoke<InstalledPluginDto[]>("list_installed_plugins");
  const target = installed.find((p) => p.manifest.id === pluginId);
  if (!target) {
    throw new Error(`Plugin "${pluginId}" is not installed`);
  }
  unregisterModule(pluginId);
  await loadSingleExternalPlugin(target);
}

export async function fetchPluginRegistry(
  forceRefresh = false
): Promise<PluginCatalogResponseDto> {
  if (!isTauriRuntime()) {
    return {
      signingConfigured: false,
      registryUrl: "",
      generatedAt: "",
      fetchedAt: 0,
      updateCount: 0,
      changes: null,
      plugins: [],
    };
  }
  return tauriInvoke<PluginCatalogResponseDto>("plugin_registry_fetch", {
    forceRefresh,
  });
}

/**
 * Download, Ed25519/SHA-256 verify, atomically swap, and hot-reload an official
 * plugin from `atervesdev/plugins` with zero app restart.
 */
export async function installRegistryPlugin(
  pluginId: string
): Promise<InstalledPluginDto> {
  const dto = await tauriInvoke<InstalledPluginDto>("plugin_registry_install", {
    pluginId,
  });
  unregisterModule(dto.manifest.id);
  await loadSingleExternalPlugin(dto);
  return dto;
}

export interface PluginDataUsageDto {
  id: string;
  sizeBytes: number;
  hasDb: boolean;
  hasStateJson: boolean;
  hasFiles: boolean;
  kvEntries: number;
}

export interface PluginDataExportResultDto {
  path: string;
  format: string;
  recordCount: number;
  sizeBytes: number;
}

export async function uninstallExternalPlugin(
  pluginId: string,
  purgeData = false
): Promise<void> {
  unregisterModule(pluginId);
  removePluginStyles(pluginId);
  await tauriInvoke("uninstall_plugin_package", { pluginId, purgeData });
}

export async function listPluginDataUsage(): Promise<PluginDataUsageDto[]> {
  if (!isTauriRuntime()) return [];
  return tauriInvoke<PluginDataUsageDto[]>("list_plugin_data_usage");
}

export async function clearPluginData(
  pluginId: string,
  confirmation?: string
): Promise<void> {
  if (!isTauriRuntime()) return;
  await tauriInvoke("clear_plugin_data", {
    pluginId,
    confirmation: confirmation ?? null,
  });
}

export async function exportPluginData(
  pluginId: string,
  format: "json" | "csv",
  destPath: string
): Promise<PluginDataExportResultDto> {
  return tauriInvoke<PluginDataExportResultDto>("export_plugin_data", {
    pluginId,
    format,
    destPath,
  });
}

export async function exportVaultData(
  masterPassword: string,
  format: "bitwarden_json" | "bitwarden_csv" | "json",
  destPath: string
): Promise<PluginDataExportResultDto> {
  return tauriInvoke<PluginDataExportResultDto>("vault_export_data", {
    masterPassword,
    format,
    destPath,
  });
}
