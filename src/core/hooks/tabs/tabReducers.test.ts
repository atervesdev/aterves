import { describe, expect, test } from "bun:test";
import type { WorkspaceItem } from "../../types";
import {
  createInitialBucket,
  deserializeTabBucket,
  normalizeBucket,
  resetExplorerTabsForWorkspaceSwitch,
  serializeTabBucket,
} from "./tabStorage";
import {
  reduceActivateTab,
  reduceActivateTabByIndex,
  reduceCloseAllTabs,
  reduceCloseOtherTabs,
  reduceClosePluginTabs,
  reduceCloseTab,
  reduceCloseTabsForPaths,
  reduceCloseTabsToRight,
  reduceCycleTab,
  reduceOpenEditorTab,
  reduceOpenExplorerTab,
  reduceOpenHomeTab,
  reduceOpenModuleTab,
  reduceOpenPluginTab,
  reduceReorderTab,
  reduceSetTabDirty,
  reduceSyncWorkspaceItems,
  reduceTogglePinTab,
} from "./tabReducers";

function makeItem(id: string, name: string, overrides?: Partial<WorkspaceItem>): WorkspaceItem {
  return {
    id,
    index: "01",
    name,
    ext: "md",
    category: "text",
    path: `/ws/${name}`,
    relPath: name,
    sizeBytes: 128,
    sizeLabel: "128 B",
    modified: "2026-01-01",
    tags: [],
    note: "",
    ...overrides,
  };
}

describe("tabStorage helpers", () => {
  test("creates initial bucket with pinned home tab and normalizes missing home/active", () => {
    const initial = createInitialBucket("ws-1");
    expect(initial.tabs).toHaveLength(1);
    expect(initial.tabs[0].kind).toBe("home");
    expect(initial.tabs[0].pinned).toBe(true);
    expect(initial.activeTabId).toBe(initial.tabs[0].id);

    const normalized = normalizeBucket(
      {
        tabs: [
          { id: "reg-1", kind: "downloads", workspaceId: "ws-1" },
          { id: "pin-1", kind: "ashtray", workspaceId: "ws-1", pinned: true },
        ],
        activeTabId: "non-existent",
        history: ["non-existent"],
      },
      "ws-1"
    );
    expect(normalized.tabs.map((t) => t.kind)).toEqual(["home", "ashtray", "downloads"]);
    expect(normalized.activeTabId).toBe(normalized.tabs[0].id);
    expect(normalized.history).toEqual([normalized.tabs[0].id]);
  });

  test("resets explorer tabs on workspace switch while preserving editor and plugin tabs", () => {
    let bucket = createInitialBucket("ws-1");
    bucket = reduceOpenExplorerTab(bucket, "ws-1", "src/nested");
    bucket = reduceOpenEditorTab(bucket, "ws-1", makeItem("f1", "readme.md"));
    bucket = reduceOpenPluginTab(bucket, "ws-1", "notes");

    const switched = resetExplorerTabsForWorkspaceSwitch(bucket, "ws-2");
    const explorer = switched.tabs.find((t) => t.kind === "explorer");
    const editor = switched.tabs.find((t) => t.kind === "editor");
    const plugin = switched.tabs.find((t) => t.kind === "plugin");

    expect(explorer?.workspaceId).toBe("ws-2");
    expect(explorer?.relDir).toBe("");
    expect(editor?.workspaceId).toBe("ws-1");
    expect(plugin?.pluginId).toBe("notes");
  });

  test("serializes and deserializes tab buckets safely", () => {
    let bucket = createInitialBucket("ws-1");
    bucket = reduceOpenModuleTab(bucket, "ws-1", "downloads");
    const roundTripped = deserializeTabBucket(serializeTabBucket(bucket), "ws-1");
    expect(roundTripped.tabs).toHaveLength(2);
    expect(roundTripped.activeTabId).toBe(bucket.activeTabId);

    const recovered = deserializeTabBucket("{invalid-json", "ws-1");
    expect(recovered.tabs).toHaveLength(1);
    expect(recovered.tabs[0].kind).toBe("home");
  });
});

describe("tabReducers — opening & activating tabs", () => {
  test("opens and reuses explorer tabs, supporting newTab flag", () => {
    let bucket = createInitialBucket("ws-1");
    bucket = reduceOpenExplorerTab(bucket, "ws-1", "docs");
    const firstExplorerId = bucket.activeTabId;
    expect(bucket.tabs).toHaveLength(2);
    expect(bucket.tabs[1].relDir).toBe("docs");

    // Navigating while active explorer tab updates relDir in-place
    bucket = reduceOpenExplorerTab(bucket, "ws-1", "docs/sub");
    expect(bucket.tabs).toHaveLength(2);
    expect(bucket.tabs[1].id).toBe(firstExplorerId);
    expect(bucket.tabs[1].relDir).toBe("docs/sub");

    // Switching back to home then opening explorer reuses existing explorer tab
    bucket = reduceOpenHomeTab(bucket, "ws-1");
    bucket = reduceOpenExplorerTab(bucket, "ws-1", "images");
    expect(bucket.tabs).toHaveLength(2);
    expect(bucket.activeTabId).toBe(firstExplorerId);
    expect(bucket.tabs[1].relDir).toBe("images");

    // Opening with newTab creates a second explorer tab
    bucket = reduceOpenExplorerTab(bucket, "ws-1", "videos", { newTab: true });
    expect(bucket.tabs).toHaveLength(3);
    expect(bucket.activeTabId).not.toBe(firstExplorerId);
  });

  test("dedupes editor tabs by path/id and honors replaceActive only on clean editor tabs", () => {
    const a = makeItem("1", "a.md");
    const b = makeItem("2", "b.md");
    const c = makeItem("3", "c.md");

    let bucket = createInitialBucket("ws-1");
    bucket = reduceOpenEditorTab(bucket, "ws-1", a);
    const tabAId = bucket.activeTabId;

    // Opening same file updates snapshot and keeps single tab
    const aUpdated = makeItem("1", "a.md", { note: "updated" });
    bucket = reduceOpenEditorTab(bucket, "ws-1", aUpdated);
    expect(bucket.tabs).toHaveLength(2);
    expect(bucket.tabs[1].item?.note).toBe("updated");

    // replaceActive replaces clean active editor tab in-place
    bucket = reduceOpenEditorTab(bucket, "ws-1", b, true);
    expect(bucket.tabs).toHaveLength(2);
    expect(bucket.activeTabId).toBe(tabAId);
    expect(bucket.tabs[1].item?.path).toBe("/ws/b.md");

    // Dirty active editor tab is NOT replaced even when replaceActive=true
    bucket = reduceSetTabDirty(bucket, tabAId, true);
    bucket = reduceOpenEditorTab(bucket, "ws-1", c, true);
    expect(bucket.tabs).toHaveLength(3);
    expect(bucket.tabs[1].item?.path).toBe("/ws/b.md");
    expect(bucket.tabs[2].item?.path).toBe("/ws/c.md");
  });

  test("handles module tabs with libraryFolder and singleton vs multi-instance plugin tabs", () => {
    let bucket = createInitialBucket("ws-1");
    bucket = reduceOpenModuleTab(bucket, "ws-1", "library-custom", "Fonts");
    bucket = reduceOpenModuleTab(bucket, "ws-1", "library-custom", "Models");
    expect(bucket.tabs.filter((t) => t.kind === "library-custom")).toHaveLength(2);

    bucket = reduceOpenPluginTab(bucket, "ws-1", "ai", { chatId: "c1" }, true);
    const aiId = bucket.activeTabId;
    bucket = reduceOpenPluginTab(bucket, "ws-1", "ai", { chatId: "c2" }, true);
    expect(bucket.tabs.filter((t) => t.pluginId === "ai")).toHaveLength(1);
    expect(bucket.tabs.find((t) => t.id === aiId)?.pluginState).toEqual({ chatId: "c2" });

    // Non-singleton plugin tab spawns another instance
    bucket = reduceOpenPluginTab(bucket, "ws-1", "ai", { chatId: "c3" }, false);
    expect(bucket.tabs.filter((t) => t.pluginId === "ai")).toHaveLength(2);

    // Closing all tabs for plugin removes both
    bucket = reduceClosePluginTabs(bucket, "ai");
    expect(bucket.tabs.filter((t) => t.pluginId === "ai")).toHaveLength(0);
  });
});

describe("tabReducers — closing & dirty tab protection", () => {
  test("guards dirty tabs unless forced, never closes home, and restores focus from history", () => {
    const a = makeItem("1", "a.md");
    const b = makeItem("2", "b.md");
    const c = makeItem("3", "c.md");

    let bucket = createInitialBucket("ws-1");
    const homeId = bucket.tabs[0].id;
    bucket = reduceOpenEditorTab(bucket, "ws-1", a);
    const tabA = bucket.activeTabId;
    bucket = reduceOpenEditorTab(bucket, "ws-1", b);
    const tabB = bucket.activeTabId;
    bucket = reduceOpenEditorTab(bucket, "ws-1", c);
    const tabC = bucket.activeTabId;

    // Activate A then C so history is [C, A, B, Home]
    bucket = reduceActivateTab(bucket, tabA);
    bucket = reduceActivateTab(bucket, tabC);
    bucket = reduceSetTabDirty(bucket, tabC, true);

    // Closing home is ignored
    const homeClose = reduceCloseTab(bucket, homeId);
    expect(homeClose.status).toBe("closed");
    expect(homeClose.bucket.tabs).toHaveLength(4);

    // Closing dirty tab C without force asks for confirmation
    const dirtyClose = reduceCloseTab(bucket, tabC);
    expect(dirtyClose.status).toBe("confirm-dirty");
    expect(dirtyClose.bucket).toBe(bucket);

    // Force-closing dirty tab C succeeds and activates A (most recent in history)
    const forced = reduceCloseTab(bucket, tabC, { force: true });
    expect(forced.status).toBe("closed");
    expect(forced.bucket.tabs.map((t) => t.id)).toEqual([homeId, tabA, tabB]);
    expect(forced.bucket.activeTabId).toBe(tabA);
  });

  test("bulk close operations preserve home, pinned, and dirty tabs", () => {
    let bucket = createInitialBucket("ws-1");
    const homeId = bucket.tabs[0].id;
    bucket = reduceOpenEditorTab(bucket, "ws-1", makeItem("1", "1.md"));
    const tab1 = bucket.activeTabId;
    bucket = reduceOpenEditorTab(bucket, "ws-1", makeItem("2", "2.md"));
    const tab2 = bucket.activeTabId;
    bucket = reduceOpenEditorTab(bucket, "ws-1", makeItem("3", "3.md"));
    const tab3 = bucket.activeTabId;
    bucket = reduceOpenEditorTab(bucket, "ws-1", makeItem("4", "4.md"));
    const tab4 = bucket.activeTabId;

    bucket = reduceTogglePinTab(bucket, tab1);
    bucket = reduceSetTabDirty(bucket, tab3, true);

    // Close tabs to the right of tab2: keeps home, pinned tab1, anchor tab2, and dirty tab3; closes tab4
    const afterRight = reduceCloseTabsToRight(bucket, tab2);
    expect(afterRight.tabs.map((t) => t.id)).toEqual([homeId, tab1, tab2, tab3]);

    // Close other tabs keeping tab2: keeps home, pinned tab1, kept tab2, dirty tab3
    const afterOther = reduceCloseOtherTabs(bucket, tab2);
    expect(afterOther.tabs.map((t) => t.id)).toEqual([homeId, tab1, tab2, tab3]);
    expect(afterOther.activeTabId).toBe(tab2);

    // Close all tabs: keeps home, pinned tab1, dirty tab3
    const afterAll = reduceCloseAllTabs(bucket);
    expect(afterAll.tabs.map((t) => t.id)).toEqual([homeId, tab1, tab3]);
  });

  test("closes editor tabs for deleted paths and syncs updated item metadata", () => {
    const a = makeItem("1", "a.md");
    const b = makeItem("2", "b.md");
    let bucket = createInitialBucket("ws-1");
    bucket = reduceOpenEditorTab(bucket, "ws-1", a);
    bucket = reduceOpenEditorTab(bucket, "ws-1", b);

    // Unchanged sync preserves reference
    const same = reduceSyncWorkspaceItems(bucket, [a, b]);
    expect(same).toBe(bucket);

    // Metadata update refreshes snapshot
    const updatedA = makeItem("1", "a.md", { tags: ["work"], sizeBytes: 999 });
    const synced = reduceSyncWorkspaceItems(bucket, [updatedA, b]);
    expect(synced).not.toBe(bucket);
    expect(synced.tabs[1].item?.sizeBytes).toBe(999);
    expect(synced.tabs[1].item?.tags).toEqual(["work"]);

    // Closing deleted path removes only matching editor tab
    const afterDelete = reduceCloseTabsForPaths(synced, ["/ws/b.md"]);
    expect(afterDelete.tabs).toHaveLength(2);
    expect(afterDelete.tabs[1].item?.path).toBe("/ws/a.md");
  });
});

describe("tabReducers — pinning, reordering, cycling & index shortcuts", () => {
  test("pins non-home tabs left of regular tabs and prevents unpinning or moving home", () => {
    let bucket = createInitialBucket("ws-1");
    const homeId = bucket.tabs[0].id;
    bucket = reduceOpenEditorTab(bucket, "ws-1", makeItem("1", "1.md"));
    const tab1 = bucket.activeTabId;
    bucket = reduceOpenEditorTab(bucket, "ws-1", makeItem("2", "2.md"));
    const tab2 = bucket.activeTabId;
    bucket = reduceOpenEditorTab(bucket, "ws-1", makeItem("3", "3.md"));
    const tab3 = bucket.activeTabId;

    // Home cannot be unpinned
    expect(reduceTogglePinTab(bucket, homeId)).toBe(bucket);

    // Pinning tab3 moves it immediately after home
    bucket = reduceTogglePinTab(bucket, tab3);
    expect(bucket.tabs.map((t) => t.id)).toEqual([homeId, tab3, tab1, tab2]);

    // Reordering tab2 before tab1 works within regular group
    bucket = reduceReorderTab(bucket, tab2, tab1);
    expect(bucket.tabs.map((t) => t.id)).toEqual([homeId, tab3, tab2, tab1]);

    // Reordering involving home is a no-op
    expect(reduceReorderTab(bucket, tab1, homeId)).toBe(bucket);
    expect(reduceReorderTab(bucket, homeId, tab1)).toBe(bucket);

    // Unpinning tab3 moves it back to regular group
    bucket = reduceTogglePinTab(bucket, tab3);
    expect(bucket.tabs.map((t) => t.id)).toEqual([homeId, tab3, tab2, tab1]);
    expect(bucket.tabs[1].pinned).toBe(false);
  });

  test("cycles forward/backward with wrap-around and jumps by 1-based index (9 = last)", () => {
    let bucket = createInitialBucket("ws-1");
    const homeId = bucket.tabs[0].id;
    bucket = reduceOpenModuleTab(bucket, "ws-1", "downloads");
    const dlId = bucket.activeTabId;
    bucket = reduceOpenModuleTab(bucket, "ws-1", "ashtray");
    const ashId = bucket.activeTabId;

    // Currently on last tab (ashId); cycle +1 wraps to homeId
    bucket = reduceCycleTab(bucket, 1);
    expect(bucket.activeTabId).toBe(homeId);

    // Cycle -1 wraps back to ashId
    bucket = reduceCycleTab(bucket, -1);
    expect(bucket.activeTabId).toBe(ashId);

    // Index 2 selects downloads
    bucket = reduceActivateTabByIndex(bucket, 2);
    expect(bucket.activeTabId).toBe(dlId);

    // Index 9 always selects last tab
    bucket = reduceActivateTabByIndex(bucket, 9);
    expect(bucket.activeTabId).toBe(ashId);
  });
});
