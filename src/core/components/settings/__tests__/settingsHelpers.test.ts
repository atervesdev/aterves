import { describe, expect, test } from "bun:test";
import type { AtervesModule } from "../../../types";
import type {
  CatalogPluginItemDto,
  PluginDataUsageDto,
} from "../../../pluginLoader";
import type { AiGenParams } from "../../../../modules/ai/types";
import {
  buildCatalogManifest,
  buildExportDefaultFilename,
  countModulesByCategory,
  describePermission,
  filterCatalogPlugins,
  filterVisibleModules,
  formatBytesShort,
  getModuleCapabilities,
  hasStoredData,
  resolveModulesSubTab,
} from "../modules/moduleHelpers";
import {
  formatModelMeta,
  formatSizeBytes,
  isPresetActive,
  isProviderPresetActive,
  QWEN35_PRESETS,
  resolveAiSubTab,
} from "../ai/aiHelpers";
import {
  formatBackupExportFilename,
  formatSortBreakdown,
  getWorkspaceSummaryFlags,
  resolveWorkspacesSubTab,
} from "../workspaces/workspaceHelpers";
import {
  formatAccentLabel,
  getAccentMetaForTheme,
  resolveAppearanceSubTab,
  updateHomeCurrencyWatchlist,
} from "../appearance/appearanceHelpers";
import {
  balanceShortcutColumns,
  filterShortcutCategories,
  formatBytes,
  formatCheckedAt,
  mergePluginShortcuts,
  resolveShortcutsSubTab,
  SHORTCUT_CATEGORIES,
} from "../shortcuts/shortcutsData";
import {
  buildDynamicToolsSearchEntries,
  searchSettingsIndex,
} from "../shell/settingsNavigation";

function makeModule(overrides: Partial<AtervesModule> = {}): AtervesModule {
  return {
    id: "sample",
    name: "Sample Module",
    enabled: true,
    category: "workspace",
    ...overrides,
  };
}

function makeCatalogItem(
  overrides: Partial<CatalogPluginItemDto> = {}
): CatalogPluginItemDto {
  return {
    id: "yt-dl",
    name: "YouTube Downloader",
    jpName: "動画保存",
    version: "1.2.0",
    apiVersion: "1",
    minAppVersion: "0.1.0",
    author: "Aterves",
    license: "Apache-2.0",
    homepage: "https://example.com",
    description: "Download media with yt-dlp",
    icon: "download",
    category: "editors",
    permissions: ["process:yt-dlp", "fs:workspace-write"],
    downloadUrl: "https://example.com/yt-dl.aterves-plugin",
    sha256: "abc123",
    size: 4096,
    status: "not_installed",
    installedVersion: null,
    incompatibleReason: null,
    ...overrides,
  };
}

describe("Modules settings helpers", () => {
  test("formats short byte sizes cleanly across units", () => {
    expect(formatBytesShort(0)).toBe("0 B");
    expect(formatBytesShort(512)).toBe("512 B");
    expect(formatBytesShort(1536)).toBe("1.5 KB");
    expect(formatBytesShort(2 * 1024 * 1024)).toBe("2.00 MB");
  });

  test("describes known permissions and falls back for unknown ones", () => {
    expect(describePermission("fs:workspace-read")).toContain("Read files");
    expect(describePermission("process:ffmpeg")).toContain("FFmpeg");
    expect(describePermission("custom:unknown")).toBe(
      "Access this plugin capability"
    );
  });

  test("extracts UI surface capabilities from a module definition", () => {
    const mod = makeModule({
      sidebar: { icon: "folder", label: "Files", render: () => null },
      statusBarItems: [{ id: "st", render: () => null }],
      titleBarActions: [{ id: "tb", render: () => null }],
      contextActions: [
        { id: "a", label: "A", run: () => {} },
        { id: "b", label: "B", run: () => {} },
      ],
      renderEditor: () => null,
      renderModal: () => null,
      onKeyDown: () => false,
    });
    expect(getModuleCapabilities(mod)).toEqual([
      "Sidebar",
      "Status Bar",
      "Title Bar",
      "Right-click (2)",
      "Editor",
      "Modal",
      "Shortcut",
    ]);
    expect(getModuleCapabilities(makeModule())).toEqual([]);
  });

  test("detects stored plugin data across db, json, files, kv, and size", () => {
    const empty: PluginDataUsageDto = {
      id: "x",
      sizeBytes: 0,
      hasDb: false,
      hasStateJson: false,
      hasFiles: false,
      kvEntries: 0,
    };
    expect(hasStoredData(undefined)).toBe(false);
    expect(hasStoredData(empty)).toBe(false);
    expect(hasStoredData({ ...empty, sizeBytes: 12 })).toBe(true);
    expect(hasStoredData({ ...empty, hasDb: true })).toBe(true);
    expect(hasStoredData({ ...empty, hasStateJson: true })).toBe(true);
    expect(hasStoredData({ ...empty, hasFiles: true })).toBe(true);
    expect(hasStoredData({ ...empty, kvEntries: 3 })).toBe(true);
  });

  test("resolves sub-tabs including legacy plugins alias", () => {
    expect(resolveModulesSubTab("plugins")).toBe("workspace");
    expect(resolveModulesSubTab("catalog")).toBe("catalog");
    expect(resolveModulesSubTab("storage")).toBe("storage");
    expect(resolveModulesSubTab("unknown")).toBeNull();
    expect(resolveModulesSubTab(undefined)).toBeNull();
  });

  test("counts non-external modules by category and filters visible modules", () => {
    const modules: AtervesModule[] = [
      makeModule({ id: "core-nav", name: "Explorer", core: true, category: "workspace" }),
      makeModule({ id: "notes", name: "Notes", jpName: "メモ", enabled: true, category: "workspace" }),
      makeModule({ id: "img", name: "Image Editor", enabled: false, category: "editors" }),
      makeModule({ id: "ext-1", name: "External Tool", enabled: true, isExternal: true, category: "studio" }),
    ];

    expect(countModulesByCategory(modules)).toEqual({
      workspace: { enabled: 2, total: 2 },
      editors: { enabled: 0, total: 1 },
      studio: { enabled: 0, total: 0 },
    });

    expect(
      filterVisibleModules(modules, "workspace", "", "all").map((m) => m.id)
    ).toEqual(["core-nav", "notes"]);
    expect(
      filterVisibleModules(modules, "workspace", "", "core").map((m) => m.id)
    ).toEqual(["core-nav"]);
    expect(
      filterVisibleModules(modules, "workspace", "", "builtin").map((m) => m.id)
    ).toEqual(["notes"]);
    expect(
      filterVisibleModules(modules, "editors", "", "disabled").map((m) => m.id)
    ).toEqual(["img"]);
    expect(
      filterVisibleModules(modules, "external", "", "all").map((m) => m.id)
    ).toEqual(["ext-1"]);
    // Searching crosses category boundaries and supports Japanese name matching
    expect(
      filterVisibleModules(modules, "editors", "メモ", "all").map((m) => m.id)
    ).toEqual(["notes"]);
  });

  test("filters catalog items and builds catalog install manifests", () => {
    const items = [
      makeCatalogItem(),
      makeCatalogItem({
        id: "music",
        name: "Music Player",
        jpName: "音楽",
        description: "Local audio playback",
      }),
    ];
    expect(filterCatalogPlugins(items, "")).toHaveLength(2);
    expect(filterCatalogPlugins(items, "音楽").map((i) => i.id)).toEqual(["music"]);
    expect(filterCatalogPlugins(items, "yt-dlp").map((i) => i.id)).toEqual(["yt-dl"]);

    const manifest = buildCatalogManifest(items[0]);
    expect(manifest.id).toBe("yt-dl");
    expect(manifest.entry).toBe("index.js");
    expect(manifest.permissions).toEqual(["process:yt-dlp", "fs:workspace-write"]);
  });

  test("builds deterministic export default filenames", () => {
    expect(
      buildExportDefaultFilename(
        {
          id: "vault",
          isVault: true,
          vaultFormat: "bitwarden_csv",
          genericFormat: "json",
        },
        "2026-04-01"
      )
    ).toEqual({
      defaultName: "aterves-vault-bitwarden-csv-2026-04-01.csv",
      isCsv: true,
    });
    expect(
      buildExportDefaultFilename(
        {
          id: "vault",
          isVault: true,
          vaultFormat: "bitwarden_json",
          genericFormat: "json",
        },
        "2026-04-01"
      )
    ).toEqual({
      defaultName: "aterves-vault-bitwarden-json-2026-04-01.json",
      isCsv: false,
    });
    expect(
      buildExportDefaultFilename(
        {
          id: "bookmarks",
          isVault: false,
          vaultFormat: "bitwarden_json",
          genericFormat: "csv",
        },
        "2026-04-01"
      )
    ).toEqual({
      defaultName: "aterves-bookmarks-2026-04-01.csv",
      isCsv: true,
    });
  });
});

describe("AI settings helpers", () => {
  test("matches active Qwen 3.5 sampling presets accurately", () => {
    const base: AiGenParams = {
      think: true,
      temperature: 1.0,
      topP: 0.95,
      topK: 20,
      minP: 0.0,
      maxTokens: 0,
      repeatPenalty: 1.0,
      presencePenalty: 1.5,
      frequencyPenalty: 0.0,
      numCtx: 16384,
    };
    const generalThink = QWEN35_PRESETS.find((p) => p.id === "general-think")!;
    const codingThink = QWEN35_PRESETS.find((p) => p.id === "coding-think")!;

    expect(isPresetActive(base, generalThink)).toBe(true);
    expect(isPresetActive(base, codingThink)).toBe(false);
    expect(isPresetActive({ ...base, temperature: 0.99 }, generalThink)).toBe(
      false
    );
  });

  test("formats model size bytes and combined metadata", () => {
    expect(formatSizeBytes(undefined)).toBe("");
    expect(formatSizeBytes(512 * 1024 * 1024)).toBe("512 MB");
    expect(formatSizeBytes(5.4 * 1024 * 1024 * 1024)).toBe("5.4 GB");
    expect(
      formatModelMeta({
        id: "qwen3.5:9b",
        name: "qwen3.5:9b",
        parameterSize: "9B",
        quantization: "Q4_K_M",
        sizeBytes: 6 * 1024 * 1024 * 1024,
      })
    ).toBe("9B · Q4_K_M · 6.0 GB");
    expect(formatModelMeta(null)).toBe("");
  });

  test("matches provider presets ignoring trailing slashes and resolves AI sub-tabs", () => {
    expect(
      isProviderPresetActive(
        "ollama",
        "http://localhost:11434/v1///",
        "ollama",
        "http://localhost:11434/v1"
      )
    ).toBe(true);
    expect(
      isProviderPresetActive(
        "openai",
        "http://localhost:11434/v1",
        "ollama",
        "http://localhost:11434/v1"
      )
    ).toBe(false);
    expect(resolveAiSubTab("parameters")).toBe("parameters");
    expect(resolveAiSubTab("invalid")).toBeNull();
  });
});

describe("Workspaces settings helpers", () => {
  test("computes summary flags, sort breakdowns, and backup filenames", () => {
    expect(resolveWorkspacesSubTab("intake")).toBe("intake");
    expect(resolveWorkspacesSubTab("other")).toBeNull();

    expect(
      getWorkspaceSummaryFlags({
        organizationMode: "virtual",
        autoSortEnabled: true,
        autoTagEnabled: true,
      })
    ).toEqual(["Virtual", "Auto-Sort", "Auto-Tag"]);
    expect(getWorkspaceSummaryFlags({})).toEqual([]);

    expect(
      formatSortBreakdown({ documents: 2, pictures: 0, audio: 1, videos: 3 })
    ).toBe("2 Doc, 1 Audio, 3 Video");
    expect(
      formatSortBreakdown({ documents: 0, pictures: 0, audio: 0, videos: 0 })
    ).toBe("");

    expect(formatBackupExportFilename("all", "zip", "2026-04-01")).toBe(
      "aterves-backup-all-2026-04-01.zip"
    );
    expect(formatBackupExportFilename("active", "json", "2026-04-01")).toBe(
      "aterves-backup-workspace-2026-04-01.aterves.json"
    );
  });
});

describe("Appearance settings helpers", () => {
  test("formats accent labels, selects dark/light swatches, and swaps watchlist currencies", () => {
    expect(resolveAppearanceSubTab("display")).toBe("display");
    expect(resolveAppearanceSubTab("nope")).toBeNull();

    expect(formatAccentLabel("CELADON", "en")).toBe("Celadon");
    expect(formatAccentLabel("青磁", "ja")).toBe("青磁");

    expect(getAccentMetaForTheme("ember", false).color).toBe("#d93829");
    expect(getAccentMetaForTheme("ember", true).color).toBe("#ef4b3c");

    expect(updateHomeCurrencyWatchlist(["USD", "JPY", "EUR"], 1, "EUR")).toEqual(
      ["USD", "EUR", "JPY"]
    );
    expect(updateHomeCurrencyWatchlist(["USD", "JPY", "EUR"], 2, "GBP")).toEqual(
      ["USD", "JPY", "GBP"]
    );
  });
});

describe("Shortcuts & updater helpers", () => {
  test("merges plugin shortcuts, filters by query, and balances columns", () => {
    expect(resolveShortcutsSubTab("about")).toBe("about");
    expect(resolveShortcutsSubTab("nope")).toBeNull();

    const merged = mergePluginShortcuts(SHORTCUT_CATEGORIES, [
      { doc: { keys: "Ctrl + M", action: "Open Moodboard" } },
      { doc: { keys: "Ctrl + B", action: "Jump Bookmark", category: "navigation" } },
    ]);
    const studio = merged.find((c) => c.id === "studio")!;
    const nav = merged.find((c) => c.id === "navigation")!;
    expect(studio.items.some((i) => i.keys === "Ctrl + M")).toBe(true);
    expect(nav.items.some((i) => i.keys === "Ctrl + B")).toBe(true);

    const vaultMatches = filterShortcutCategories(merged, "vault");
    expect(vaultMatches).toHaveLength(1);
    expect(vaultMatches[0].id).toBe("studio");
    expect(vaultMatches[0].items[0].keys).toBe("Ctrl + Shift + L");

    const balancedAll = balanceShortcutColumns(SHORTCUT_CATEGORIES, true);
    expect(balancedAll.left.map((c) => c.id)).toEqual(["files", "search"]);
    expect(balancedAll.right.map((c) => c.id)).toEqual(["studio", "navigation"]);

    const balancedFiltered = balanceShortcutColumns(
      SHORTCUT_CATEGORIES.slice(0, 3),
      false
    );
    expect(balancedFiltered.left.length + balancedFiltered.right.length).toBe(3);

    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(-5)).toBe("0 B");
    expect(formatBytes(2048)).toBe("2.0 KB");
    expect(formatBytes(3 * 1024 * 1024)).toBe("3.00 MB");
    expect(formatCheckedAt(null)).toBe("Never checked");
    expect(formatCheckedAt(1700000000)).not.toBe("Never checked");
  });
});

describe("Settings shell navigation & search helpers", () => {
  test("searches static and dynamic plugin entries with multi-token queries", () => {
    expect(searchSettingsIndex("")).toEqual([]);
    expect(searchSettingsIndex("   ")).toEqual([]);

    const themeMatches = searchSettingsIndex("vesper accent");
    expect(themeMatches.map((m) => m.id)).toContain("theme-palette");

    const jaMatches = searchSettingsIndex("アップデート");
    expect(jaMatches.map((m) => m.id)).toContain("updates");

    const dynamic = buildDynamicToolsSearchEntries([
      {
        module: { id: "image-studio", name: "Image Studio" },
        section: {
          id: "upscale",
          tabLabel: "Upscaler",
          tabJpLabel: "高画質化",
          keywords: ["realesrgan", "png"],
        },
      },
    ]);
    const dynMatches = searchSettingsIndex("realesrgan", dynamic);
    expect(dynMatches).toHaveLength(1);
    expect(dynMatches[0]).toMatchObject({
      pageId: "tools",
      subTab: "upscale",
      labelEn: "Upscaler (Image Studio)",
    });
  });
});
