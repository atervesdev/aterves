import { describe, expect, test } from "bun:test";
import { dictionaries } from "../../../i18n";
import type {
  AtervesModule,
  ModuleRuntimeContext,
  WorkspaceEntry,
  WorkspaceItem,
} from "../../../types";
import type { NotificationEntry } from "../../../notifications";
import {
  buildPaletteItems,
  type BuildPaletteParams,
} from "../../buildPaletteItems";
import {
  computeCursorScale,
  getCursorHotspot,
  mapCssCursorToKind,
} from "../../cursor/cursorResolution";
import {
  collectVideoSubtitles,
  formatInspectorFileId,
  isAiAutoTagUnsupported,
  normalizeTagInput,
} from "../../inspector/inspectorHelpers";
import {
  filterNotificationEntries,
  formatRelativeTime,
} from "../../notifications/notificationHelpers";
import {
  getOnboardingPrimaryLabel,
  normalizeSelectedRootPath,
} from "../../onboarding/OnboardingPrimitives";
import { buildLibraryNavItems } from "../../sidebar/LibrarySection";
import { buildSidebarPluginSections } from "../../sidebar/SidebarPluginSections";
import {
  filterCustomLibraryFolders,
  findDuplicateLibraryFolder,
  hydrateSidebarFromPreferences,
  loadCategoryState,
  parseSidebarCats,
  subscribeSidebarCategories,
} from "../../sidebar/sidebarStorage";

function makeWorkspace(overrides: Partial<WorkspaceEntry> = {}): WorkspaceEntry {
  return {
    id: "ws-studio",
    name: "studio",
    jpLabel: "制作室",
    path: "D:\\Aterves\\Workspaces\\studio",
    ...overrides,
  };
}

function makeItem(overrides: Partial<WorkspaceItem> = {}): WorkspaceItem {
  return {
    id: "file-1",
    name: "scene.mp4",
    relPath: "clips/scene.mp4",
    path: "D:\\Aterves\\Workspaces\\studio\\clips\\scene.mp4",
    ext: "mp4",
    category: "video",
    sizeBytes: 1024,
    sizeLabel: "1.0 KB",
    modified: "2026-01-01",
    modifiedMs: 1_767_225_600_000,
    tags: [],
    note: "",
    ...overrides,
  };
}

function makePaletteParams(
  overrides: Partial<BuildPaletteParams> = {}
): BuildPaletteParams {
  const ws = makeWorkspace();
  const noop = () => {};
  const moduleCtx = {
    activePluginId: null,
    fileClipboard: null,
    openModal: noop,
    openPluginTab: noop,
  } as unknown as ModuleRuntimeContext;

  return {
    screen: "workspace",
    t: dictionaries.en,
    locale: "en",
    bilingual: true,
    theme: "vesper-basalt",
    accent: "celadon",
    fontSize: "normal",
    cursorMode: "aterves",
    inspectorOpen: true,
    workspaces: [ws, makeWorkspace({ id: "ws-archive", name: "archive", path: "D:\\Aterves\\Workspaces\\archive" })],
    activeWorkspace: ws,
    activeRelDir: "",
    folderTree: [
      {
        name: "clips",
        relPath: "clips",
        children: [{ name: "raw", relPath: "clips/raw", children: [] }],
      },
    ],
    items: [
      makeItem({ id: "f-note", name: "readme.md", ext: "md", category: "text", tags: ["DOCS", "SPEC"] }),
      makeItem({ id: "f-clip", name: "reel.mp4", ext: "mp4", category: "video", sizeLabel: "42 MB", tags: [] }),
    ],
    selectedItem: null,
    selectedCount: 0,
    homeOpen: false,
    ashtrayOpen: false,
    ashtrayCount: 0,
    notesOpen: false,
    notesCount: 3,
    aiOpen: false,
    aiCount: 1,
    vaultOpen: false,
    vaultUnlocked: false,
    onOpenVault: noop,
    onLockVault: noop,
    thisPcOpen: false,
    onOpenThisPc: noop,
    libraryCounts: { documents: 4, pictures: 2, audio: 0, videos: 1 },
    editingItemId: null,
    moduleCtx,
    onSelectWorkspace: noop,
    onAddWorkspace: noop,
    onNavigateDir: noop,
    onNavigateUp: noop,
    onOpenHome: noop,
    onOpenExplorer: noop,
    onOpenAshtray: noop,
    onOpenNotes: noop,
    onOpenAi: noop,
    onOpenLibraryBucket: noop,
    vpnConnected: false,
    onOpenVpn: noop,
    onDisconnectVpn: noop,
    onOpenSettings: noop,
    onEmptyAshtray: noop,
    onRefreshWorkspace: noop,
    onOpenItem: noop,
    onToggleInspector: noop,
    onThemeChange: noop,
    onAccentChange: noop,
    onFontSizeChange: noop,
    onCursorModeChange: noop,
    onLocaleChange: noop,
    onBilingualChange: noop,
    ...overrides,
  };
}

describe("Sidebar storage & section builders", () => {
  test("parses valid, partial, and invalid sidebar category payloads", () => {
    expect(parseSidebarCats('{"organize":true,"tools":false}')).toEqual({
      organize: true,
      tools: false,
    });
    expect(parseSidebarCats('{"tools":1}')).toEqual({
      organize: false,
      tools: true,
    });
    expect(parseSidebarCats("not-json")).toBeNull();
    expect(parseSidebarCats("[]")).toBeNull();
    expect(parseSidebarCats("null")).toBeNull();
  });

  test("hydrates sidebar categories from preferences and notifies subscribers", () => {
    const received: Array<Record<"organize" | "tools", boolean>> = [];
    const unsubscribe = subscribeSidebarCategories((state) => received.push(state));

    hydrateSidebarFromPreferences({
      sidebarCategories: JSON.stringify({ organize: true, tools: true }),
    });

    expect(received).toEqual([{ organize: true, tools: true }]);
    expect(loadCategoryState()).toEqual({ organize: true, tools: true });

    unsubscribe();
    hydrateSidebarFromPreferences({
      sidebarCategories: JSON.stringify({ organize: false, tools: false }),
    });
    expect(received).toHaveLength(1);
  });

  test("detects duplicate library folders case-insensitively and filters built-ins", () => {
    expect(findDuplicateLibraryFolder("  pictures ", ["Fonts"])).toBe("Pictures");
    expect(findDuplicateLibraryFolder("fonts", ["Fonts", "Assets"])).toBe("Fonts");
    expect(findDuplicateLibraryFolder("Textures", ["Fonts"])).toBeNull();
    expect(findDuplicateLibraryFolder("   ", ["Fonts"])).toBeNull();

    expect(
      filterCustomLibraryFolders(["Documents", "Fonts", "audio", "Shaders"])
    ).toEqual(["Fonts", "Shaders"]);
  });

  test("builds library navigation items and sorts plugin sidebar sections", () => {
    const openedBuckets: string[] = [];
    const libItems = buildLibraryNavItems({
      t: dictionaries.en,
      activeLibraryBucket: "Fonts",
      libraryCounts: { documents: 2, pictures: 0, audio: 1, videos: 3, Fonts: 9 },
      libraryFolders: ["Documents", "Fonts"],
      onOpenLibraryBucket: (b) => openedBuckets.push(b),
    });

    expect(libItems.map((i) => i.bucket)).toEqual([
      "documents",
      "pictures",
      "audio",
      "videos",
      "Fonts",
    ]);
    expect(libItems[4].active).toBe(true);
    expect(libItems[4].count).toBe(9);
    libItems[4].onClick();
    expect(openedBuckets).toEqual(["Fonts"]);

    const mockModules: AtervesModule[] = [
      {
        id: "vault",
        code: "VLT",
        name: "Vault",
        jpName: "金庫",
        description: "",
        category: "utility",
        core: false,
        enabled: true,
        sidebar: { section: "pillars", order: 20, label: "Vault" },
        renderPane: () => null,
      },
      {
        id: "notes",
        code: "NTS",
        name: "Notes",
        jpName: "記録",
        description: "",
        category: "workspace",
        core: true,
        enabled: true,
        sidebar: { section: "pillars", order: 10, label: "Notes" },
        renderPane: () => null,
      },
      {
        id: "vpn",
        code: "VPN",
        name: "VPN",
        jpName: "通信",
        description: "",
        category: "utility",
        core: false,
        enabled: true,
        sidebar: { section: "tools", order: 5, label: "VPN" },
        renderPane: () => null,
      },
      {
        id: "disabled-tool",
        code: "DIS",
        name: "Disabled",
        jpName: "無効",
        description: "",
        category: "utility",
        core: false,
        enabled: false,
        sidebar: { section: "workspace", order: 1, label: "Disabled" },
        renderPane: () => null,
      },
    ];

    const sections = buildSidebarPluginSections({
      modules: mockModules,
      t: dictionaries.en,
      activePluginId: "vault",
      pluginCounts: { vault: 12, notes: 4 },
      vaultUnlocked: false,
      vpnConnected: true,
    });

    expect(sections.coreItems.map((i) => i.key)).toEqual(["notes", "vault"]);
    expect(sections.coreItems[1].active).toBe(true);
    expect(sections.coreItems[1].count).toBe(0); // locked vault hides count
    expect(sections.categories.map((c) => c.id)).toEqual(["tools"]);
    expect(sections.categories[0].items[0].label).toBe("VPN · ON");
    expect(sections.categories[0].items[0].count).toBe(1);
  });
});

describe("Command palette builders", () => {
  test("builds workspace, folder, file, navigation, settings, and appearance items", () => {
    const navigatedDirs: string[] = [];
    const openedItems: string[] = [];
    const selectedWorkspaces: string[] = [];
    const switchedThemes: string[] = [];

    const items = buildPaletteItems(
      makePaletteParams({
        activeRelDir: "clips",
        ashtrayCount: 5,
        onNavigateDir: (dir) => navigatedDirs.push(dir),
        onOpenItem: (it) => openedItems.push(it.id),
        onSelectWorkspace: (id) => selectedWorkspaces.push(id),
        onThemeChange: (th) => switchedThemes.push(th),
      })
    );

    const byId = new Map(items.map((item) => [item.id, item]));

    // Nested directory exposes nav-up and nav-root
    expect(byId.has("cmd:nav-up")).toBe(true);
    expect(byId.has("cmd:nav-root")).toBe(true);
    byId.get("cmd:nav-root")?.run();
    expect(navigatedDirs).toEqual([""]);

    // Ashtray clear command present when ashtrayCount > 0
    expect(byId.get("cmd:empty-ashtray")?.badge).toBe("5");

    // Workspaces & folders
    expect(byId.get("nav:ws:ws-studio")?.badge).toBe("ACTIVE");
    expect(byId.get("nav:ws:ws-archive")?.badge).toBe("WS");
    byId.get("nav:ws:ws-archive")?.run();
    expect(selectedWorkspaces).toEqual(["ws-archive"]);

    expect(byId.get("nav:folder:clips")?.badge).toBe("HERE");
    expect(byId.get("nav:folder:clips/raw")?.badge).toBe("DIR");

    // Files use tags as subLabel when tagged, sizeLabel otherwise
    expect(byId.get("file:f-note")?.subLabel).toBe("#DOCS #SPEC");
    expect(byId.get("file:f-clip")?.subLabel).toBe("42 MB");
    byId.get("file:f-note")?.run();
    expect(openedItems).toEqual(["f-note"]);

    // Library buckets and settings pages
    expect(byId.get("nav:library-documents")?.badge).toBe("4");
    expect(byId.has("nav:settings:appearance")).toBe(true);
    expect(byId.has("nav:settings:modules")).toBe(true);

    // Appearance state badges & action dispatch
    expect(byId.get("ui:toggle-inspector")?.badge).toBe("ON");
    expect(byId.get("ui:theme:vesper-basalt")?.badge).toBe("ACTIVE");
    expect(byId.get("ui:theme:vesper-pearl")?.badge).toBeUndefined();
    byId.get("ui:theme:vesper-pearl")?.run();
    expect(switchedThemes).toEqual(["vesper-pearl"]);
  });

  test("omits nested-folder and ashtray commands when at root with empty ashtray", () => {
    const items = buildPaletteItems(
      makePaletteParams({
        activeRelDir: "",
        ashtrayCount: 0,
      })
    );
    const ids = new Set(items.map((i) => i.id));
    expect(ids.has("cmd:nav-up")).toBe(false);
    expect(ids.has("cmd:nav-root")).toBe(false);
    expect(ids.has("cmd:empty-ashtray")).toBe(false);
  });
});

describe("Cursor, Inspector, Notification & Onboarding pure helpers", () => {
  test("maps CSS cursor aliases, hotspots, and press/size scaling", () => {
    expect(mapCssCursorToKind(" col-resize ")).toBe("ew-resize");
    expect(mapCssCursorToKind("row-resize")).toBe("ns-resize");
    expect(mapCssCursorToKind("progress")).toBe("wait");
    expect(mapCssCursorToKind("no-drop")).toBe("not-allowed");
    expect(mapCssCursorToKind("all-scroll")).toBe("move");
    expect(mapCssCursorToKind("unknown-cursor")).toBeNull();

    expect(getCursorHotspot("pointer")).toEqual({ x: 8.5, y: 2.5 });
    expect(computeCursorScale("aterves", "default", false)).toBe(1);
    expect(computeCursorScale("aterves", "pointer", true)).toBe(0.92);
    expect(computeCursorScale("aterves", "text", true)).toBe(1);
    expect(computeCursorScale("aterves-large", "default", false)).toBe(1.28);
    expect(computeCursorScale("aterves-large", "pointer", true)).toBeCloseTo(
      1.28 * 0.92,
      5
    );
  });

  test("formats inspector file IDs, collects embedded/sidecar subtitles, and validates AI tagging", () => {
    expect(formatInspectorFileId("lazy:abc-123")).toBe("ABC-123");
    expect(formatInspectorFileId("pc:disk0")).toBe("DISK0");
    expect(formatInspectorFileId("lib:pictures:img-9")).toBe("IMG-9");
    expect(normalizeTagInput("  cyber_punk  ")).toBe("CYBER_PUNK");

    const video = makeItem({
      relPath: "episodes\\ep01.mkv",
      media: { codec: "H.265", bitrate: "8 Mbps", subtitleTracks: ["Japanese (ASS)"] },
    });
    const siblings = [
      makeItem({ name: "ep01.en.srt", relPath: "episodes\\ep01.en.srt", ext: "srt", category: "text" }),
      makeItem({ name: "ep01.vtt", relPath: "episodes/ep01.vtt", ext: "vtt", category: "text" }),
      makeItem({ name: "ep02.srt", relPath: "episodes/ep02.srt", ext: "srt", category: "text" }),
    ];
    expect(collectVideoSubtitles(video, siblings, [])).toEqual([
      "Japanese (ASS)",
      "ep01.en.srt",
      "ep01.vtt",
    ]);

    const videoWithProbed = makeItem({ relPath: "clip.mp4", media: undefined });
    expect(
      collectVideoSubtitles(videoWithProbed, [], [
        { streamIndex: 2, codec: "subrip", language: "eng", title: "English" },
      ])
    ).toEqual(["English (SUBRIP)"]);

    expect(isAiAutoTagUnsupported({ category: "video" }, true)).toBe(true);
    expect(isAiAutoTagUnsupported({ category: "image" }, false)).toBe(true);
    expect(isAiAutoTagUnsupported({ category: "image" }, true)).toBe(false);
    expect(isAiAutoTagUnsupported({ category: "code" }, false)).toBe(false);
  });

  test("formats relative notification timestamps and filters entries by level, category, and query", () => {
    const now = 1_700_000_000_000;
    expect(formatRelativeTime(now - 5_000, now)).toBe("just now");
    expect(formatRelativeTime(now - 45_000, now)).toBe("45s ago");
    expect(formatRelativeTime(now - 12 * 60_000, now)).toBe("12m ago");
    expect(formatRelativeTime(now - 5 * 3_600_000, now)).toBe("5h ago");
    expect(formatRelativeTime(now - 3 * 86_400_000, now)).toBe("3d ago");

    const entries: NotificationEntry[] = [
      {
        id: "n1",
        level: "error",
        category: "media",
        source: "FFMPEG",
        title: "Transcode failed",
        message: "Codec libx265 missing",
        detail: "exit code 1",
        workspaceId: "ws-1",
        read: false,
        createdAt: now - 10_000,
      },
      {
        id: "n2",
        level: "success",
        category: "ai",
        source: "AI",
        title: "Auto-tag complete",
        message: "Tagged 3 files",
        detail: "",
        workspaceId: "ws-1",
        read: true,
        createdAt: now - 20_000,
      },
    ];

    expect(filterNotificationEntries(entries, "error", "all", "")).toHaveLength(1);
    expect(filterNotificationEntries(entries, "all", "ai", "")).toHaveLength(1);
    expect(filterNotificationEntries(entries, "all", "all", "libx265")).toHaveLength(1);
    expect(filterNotificationEntries(entries, "error", "ai", "")).toHaveLength(0);
  });

  test("normalizes onboarding root paths and computes optional step button labels", () => {
    expect(normalizeSelectedRootPath("D:\\Data\\", false)).toBe("D:\\Data\\Aterves");
    expect(normalizeSelectedRootPath("D:\\Aterves\\", false)).toBe("D:\\Aterves");
    expect(normalizeSelectedRootPath("D:\\ExistingRoot", true)).toBe("D:\\ExistingRoot");

    expect(getOnboardingPrimaryLabel("finish", [], "")).toBe("Finish");
    expect(getOnboardingPrimaryLabel("plugins", [], "")).toBe("Skip");
    expect(getOnboardingPrimaryLabel("plugins", ["vault"], "")).toBe("Continue");
    expect(getOnboardingPrimaryLabel("library", [], "   ")).toBe("Skip");
    expect(getOnboardingPrimaryLabel("library", [], "Fonts")).toBe("Continue");
    expect(getOnboardingPrimaryLabel("theme", [], "")).toBe("Continue");
  });
});
