import type {
  CatalogPluginItemDto,
  PluginDataUsageDto,
  PluginManifestDto,
} from "../../../pluginLoader";
import type { AtervesModule, ModuleCategory } from "../../../types";

export type ModulesSubTab =
  | "catalog"
  | "workspace"
  | "editors"
  | "studio"
  | "external"
  | "storage";

export type PluginFilter = "all" | "builtin" | "core" | "disabled";

export type VaultExportFormat = "bitwarden_json" | "bitwarden_csv" | "json";
export type GenericExportFormat = "json" | "csv";

export type PendingInstall =
  | { kind: "local"; sourcePath: string; manifest: PluginManifestDto }
  | { kind: "catalog"; item: CatalogPluginItemDto; manifest: PluginManifestDto };

export interface PendingUninstall {
  id: string;
  name: string;
  purgeData: boolean;
}

export interface PendingClear {
  id: string;
  name: string;
  confirmation: string;
}

export interface PendingExport {
  id: string;
  name: string;
  isVault: boolean;
  vaultFormat: VaultExportFormat;
  genericFormat: GenericExportFormat;
  masterPassword: string;
}

export const CATEGORY_TABS: {
  id: ModuleCategory;
  label: string;
  shortLabel: string;
  jpLabel: string;
}[] = [
  {
    id: "workspace",
    label: "Workspace",
    shortLabel: "Workspace",
    jpLabel: "基本領域",
  },
  {
    id: "editors",
    label: "Editors & Media",
    shortLabel: "Editors & Media",
    jpLabel: "編集・変換",
  },
  {
    id: "studio",
    label: "Studio Tools",
    shortLabel: "Studio Tools",
    jpLabel: "制作道具",
  },
];

export const PERMISSION_DESCRIPTIONS: Record<string, string> = {
  "fs:workspace-read": "Read files and folders inside your active workspace",
  "fs:workspace-write": "Create and modify files inside your active workspace",
  "fs:workspace-scan":
    "Scan workspace directories to analyze sizes and duplicates",
  "storage:kv": "Store plugin settings and key-value data locally",
  "storage:sqlite":
    "Store structured data in an isolated local SQLite database",
  "storage:files":
    "Read and write files inside this plugin's private data folder",
  "dialogs:file-io":
    "Open native file dialogs to import or export files you pick",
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

export function formatBytesShort(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function describePermission(perm: string): string {
  return PERMISSION_DESCRIPTIONS[perm] ?? "Access this plugin capability";
}

export function getModuleCapabilities(mod: AtervesModule): string[] {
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

export function hasStoredData(usage?: PluginDataUsageDto): boolean {
  if (!usage) return false;
  return (
    usage.sizeBytes > 0 ||
    usage.hasDb ||
    usage.hasStateJson ||
    usage.hasFiles ||
    usage.kvEntries > 0
  );
}

export function resolveModulesSubTab(tab?: string): ModulesSubTab | null {
  if (!tab) return null;
  if (tab === "catalog") return "catalog";
  if (tab === "plugins" || tab === "workspace") return "workspace";
  if (
    tab === "editors" ||
    tab === "studio" ||
    tab === "external" ||
    tab === "storage"
  ) {
    return tab;
  }
  return null;
}

export function buildCatalogManifest(
  item: CatalogPluginItemDto
): PluginManifestDto {
  return {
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
  };
}

export function countModulesByCategory(
  modules: readonly AtervesModule[]
): Record<ModuleCategory, { enabled: number; total: number }> {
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
}

export function filterVisibleModules(
  modules: readonly AtervesModule[],
  subTab: ModulesSubTab,
  query: string,
  filter: PluginFilter
): AtervesModule[] {
  const trimmed = query.trim().toLowerCase();
  return modules.filter((m) => {
    if (trimmed) {
      const matchesQuery =
        m.name.toLowerCase().includes(trimmed) ||
        m.id.toLowerCase().includes(trimmed) ||
        (m.jpName && m.jpName.toLowerCase().includes(trimmed)) ||
        (m.docs?.summary && m.docs.summary.toLowerCase().includes(trimmed));
      if (!matchesQuery) return false;
    } else if (subTab === "external") {
      if (!m.isExternal) return false;
    } else if (subTab !== "storage") {
      if (m.isExternal || (m.category ?? "workspace") !== subTab) {
        return false;
      }
    }

    if (subTab !== "external") {
      if (filter === "builtin" && (m.core || m.isExternal)) return false;
      if (filter === "core" && !m.core) return false;
      if (filter === "disabled" && m.enabled) return false;
    }
    return true;
  });
}

export function filterCatalogPlugins(
  plugins: readonly CatalogPluginItemDto[],
  query: string
): CatalogPluginItemDto[] {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return [...plugins];
  return plugins.filter(
    (p) =>
      p.name.toLowerCase().includes(trimmed) ||
      p.id.toLowerCase().includes(trimmed) ||
      p.description.toLowerCase().includes(trimmed) ||
      p.jpName.toLowerCase().includes(trimmed)
  );
}

export function buildExportDefaultFilename(
  pending: Pick<PendingExport, "id" | "isVault" | "vaultFormat" | "genericFormat">,
  dateStamp: string
): { defaultName: string; isCsv: boolean } {
  const isCsv = pending.isVault
    ? pending.vaultFormat === "bitwarden_csv"
    : pending.genericFormat === "csv";
  const ext = isCsv ? "csv" : "json";
  const suffix = pending.isVault
    ? pending.vaultFormat.replace("_", "-")
    : pending.id;
  const defaultName = pending.isVault
    ? `aterves-vault-${suffix}-${dateStamp}.${ext}`
    : `aterves-${pending.id}-${dateStamp}.${ext}`;
  return { defaultName, isCsv };
}
