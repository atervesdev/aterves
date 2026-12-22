import { convertFileSrc } from "@tauri-apps/api/core";
import { isTauriRuntime, tauriInvoke } from "./ipc";
import { initAtelierHostSdk } from "./pluginSdk";
import { registerModule, unregisterModule } from "./registry";
import type { AtelierPlugin, ModuleCategory } from "./types";

export interface PluginManifestDto {
  id: string;
  name: string;
  jpName: string;
  version: string;
  apiVersion: number;
  author: string;
  description: string;
  entry: string;
  category: string;
  permissions: string[];
}

export interface InstalledPluginDto {
  manifest: PluginManifestDto;
  pluginDir: string;
  entryPath: string;
}

function normalizeCategory(cat: string): ModuleCategory {
  if (cat === "workspace" || cat === "editors" || cat === "studio") return cat;
  return "studio";
}

export async function loadInstalledPlugins(): Promise<InstalledPluginDto[]> {
  if (!isTauriRuntime()) return [];
  initAtelierHostSdk();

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
  initAtelierHostSdk();
  const assetUrl = `${convertFileSrc(item.entryPath)}?v=${encodeURIComponent(item.manifest.version)}&t=${Date.now()}`;
  const mod = (await import(/* @vite-ignore */ assetUrl)) as { default?: AtelierPlugin };
  const plugin = mod?.default;
  if (!plugin || typeof plugin !== "object") {
    throw new Error(`Plugin "${item.manifest.id}" did not export a default plugin object`);
  }

  registerModule({
    ...plugin,
    id: item.manifest.id,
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

export async function uninstallExternalPlugin(
  pluginId: string,
  purgeData = true
): Promise<void> {
  unregisterModule(pluginId);
  await tauriInvoke("uninstall_plugin_package", { pluginId, purgeData });
}
