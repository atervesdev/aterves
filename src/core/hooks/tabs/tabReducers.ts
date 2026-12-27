import type { WorkspaceItem, WorkspaceTab } from "../../types";
import {
  createDefaultExplorerTab,
  createDefaultHomeTab,
  makeTabId,
  pushHistory,
  sortTabsHomeFirst,
  type ModuleTabKind,
  type WorkspaceTabBucket,
} from "./tabStorage";

export type CloseTabResult = {
  bucket: WorkspaceTabBucket;
  status: "closed" | "confirm-dirty";
};

function resolveAfterBulkRemoval(
  curr: WorkspaceTabBucket,
  remaining: WorkspaceTab[],
  preferredActiveId?: string
): WorkspaceTabBucket {
  const remainingIds = new Set(remaining.map((t) => t.id));
  const nextHistory = curr.history.filter((id) => remainingIds.has(id));
  const nextActiveId =
    preferredActiveId && remainingIds.has(preferredActiveId)
      ? preferredActiveId
      : remainingIds.has(curr.activeTabId)
      ? curr.activeTabId
      : nextHistory[0] ?? remaining[0].id;
  return {
    tabs: remaining,
    activeTabId: nextActiveId,
    history: pushHistory(nextHistory, nextActiveId),
  };
}

export function reduceActivateTab(
  curr: WorkspaceTabBucket,
  tabId: string
): WorkspaceTabBucket {
  if (!curr.tabs.some((t) => t.id === tabId)) return curr;
  if (curr.activeTabId === tabId) return curr;
  return {
    ...curr,
    activeTabId: tabId,
    history: pushHistory(curr.history, tabId),
  };
}

export function reduceOpenHomeTab(
  curr: WorkspaceTabBucket,
  workspaceId: string
): WorkspaceTabBucket {
  const existing = curr.tabs.find((t) => t.kind === "home");
  if (existing) {
    if (curr.activeTabId === existing.id) return curr;
    return {
      ...curr,
      activeTabId: existing.id,
      history: pushHistory(curr.history, existing.id),
    };
  }
  const homeTab = createDefaultHomeTab(workspaceId);
  return {
    tabs: sortTabsHomeFirst([homeTab, ...curr.tabs]),
    activeTabId: homeTab.id,
    history: pushHistory(curr.history, homeTab.id),
  };
}

export function reduceOpenExplorerTab(
  curr: WorkspaceTabBucket,
  workspaceId: string,
  relDir?: string,
  opts?: { newTab?: boolean }
): WorkspaceTabBucket {
  if (opts?.newTab) {
    const tab = createDefaultExplorerTab(workspaceId, relDir ?? "");
    return {
      tabs: [...curr.tabs, tab],
      activeTabId: tab.id,
      history: pushHistory(curr.history, tab.id),
    };
  }

  const active = curr.tabs.find((t) => t.id === curr.activeTabId);
  if (active && active.kind === "explorer") {
    if (relDir === undefined || active.relDir === relDir) return curr;
    return {
      ...curr,
      tabs: curr.tabs.map((t) => (t.id === active.id ? { ...t, relDir } : t)),
    };
  }

  // Reuse an existing explorer tab if one is open
  const existing = curr.tabs.find((t) => t.kind === "explorer");
  if (existing) {
    return {
      tabs:
        relDir !== undefined
          ? curr.tabs.map((t) =>
              t.id === existing.id ? { ...t, relDir } : t
            )
          : curr.tabs,
      activeTabId: existing.id,
      history: pushHistory(curr.history, existing.id),
    };
  }

  const tab = createDefaultExplorerTab(workspaceId, relDir ?? "");
  return {
    tabs: [...curr.tabs, tab],
    activeTabId: tab.id,
    history: pushHistory(curr.history, tab.id),
  };
}

export function reduceOpenEditorTab(
  curr: WorkspaceTabBucket,
  workspaceId: string,
  item: WorkspaceItem,
  replaceActive = false
): WorkspaceTabBucket {
  const existing = curr.tabs.find(
    (t) =>
      t.kind === "editor" &&
      (t.item?.path === item.path || t.item?.id === item.id)
  );
  if (existing) {
    return {
      tabs: curr.tabs.map((t) => (t.id === existing.id ? { ...t, item } : t)),
      activeTabId: existing.id,
      history: pushHistory(curr.history, existing.id),
    };
  }

  if (replaceActive) {
    const active = curr.tabs.find((t) => t.id === curr.activeTabId);
    if (active && active.kind === "editor" && !active.dirty) {
      return {
        tabs: curr.tabs.map((t) =>
          t.id === active.id ? { ...t, item, dirty: false } : t
        ),
        activeTabId: active.id,
        history: curr.history,
      };
    }
  }

  const newTab: WorkspaceTab = {
    id: makeTabId("editor"),
    kind: "editor",
    workspaceId,
    item,
    dirty: false,
  };
  return {
    tabs: [...curr.tabs, newTab],
    activeTabId: newTab.id,
    history: pushHistory(curr.history, newTab.id),
  };
}

export function reduceOpenModuleTab(
  curr: WorkspaceTabBucket,
  workspaceId: string,
  kind: ModuleTabKind,
  libraryFolder?: string
): WorkspaceTabBucket {
  const existing = curr.tabs.find(
    (t) => t.kind === kind && t.libraryFolder === libraryFolder
  );
  if (existing) {
    if (curr.activeTabId === existing.id) return curr;
    return {
      ...curr,
      activeTabId: existing.id,
      history: pushHistory(curr.history, existing.id),
    };
  }
  const newTab: WorkspaceTab = {
    id: makeTabId(kind),
    kind,
    workspaceId,
    libraryFolder,
  };
  return {
    tabs: [...curr.tabs, newTab],
    activeTabId: newTab.id,
    history: pushHistory(curr.history, newTab.id),
  };
}

export function reduceOpenPluginTab(
  curr: WorkspaceTabBucket,
  workspaceId: string,
  pluginId: string,
  pluginState?: unknown,
  singleton = true
): WorkspaceTabBucket {
  if (singleton) {
    const existing = curr.tabs.find(
      (t) => t.kind === "plugin" && t.pluginId === pluginId
    );
    if (existing) {
      const updatedTabs =
        pluginState !== undefined
          ? curr.tabs.map((t) =>
              t.id === existing.id ? { ...t, pluginState } : t
            )
          : curr.tabs;
      if (curr.activeTabId === existing.id && pluginState === undefined) {
        return curr;
      }
      return {
        tabs: updatedTabs,
        activeTabId: existing.id,
        history: pushHistory(curr.history, existing.id),
      };
    }
  }
  const newTab: WorkspaceTab = {
    id: makeTabId("plugin"),
    kind: "plugin",
    workspaceId,
    pluginId,
    pluginState,
  };
  return {
    tabs: [...curr.tabs, newTab],
    activeTabId: newTab.id,
    history: pushHistory(curr.history, newTab.id),
  };
}

export function reduceClosePluginTabs(
  curr: WorkspaceTabBucket,
  pluginId: string
): WorkspaceTabBucket {
  const remaining = curr.tabs.filter(
    (t) => !(t.kind === "plugin" && t.pluginId === pluginId)
  );
  if (remaining.length === curr.tabs.length) return curr;
  return resolveAfterBulkRemoval(curr, remaining);
}

export function reduceCloseTab(
  curr: WorkspaceTabBucket,
  tabId: string,
  opts?: { force?: boolean }
): CloseTabResult {
  const idx = curr.tabs.findIndex((t) => t.id === tabId);
  if (idx === -1) return { bucket: curr, status: "closed" };

  const target = curr.tabs[idx];
  if (target.kind === "home") return { bucket: curr, status: "closed" };
  if (target.dirty && !opts?.force) {
    return { bucket: curr, status: "confirm-dirty" };
  }

  const remaining = curr.tabs.filter(
    (t) => t.kind === "home" || t.id !== tabId
  );
  const remainingIds = new Set(remaining.map((t) => t.id));
  const nextHistory = curr.history.filter((id) => remainingIds.has(id));

  let nextActiveId = curr.activeTabId;
  if (curr.activeTabId === tabId) {
    nextActiveId =
      nextHistory[0] ?? remaining[Math.min(idx, remaining.length - 1)].id;
  }

  return {
    bucket: {
      tabs: remaining,
      activeTabId: nextActiveId,
      history: pushHistory(nextHistory, nextActiveId),
    },
    status: "closed",
  };
}

export function reduceCloseOtherTabs(
  curr: WorkspaceTabBucket,
  keepTabId: string
): WorkspaceTabBucket {
  const remaining = curr.tabs.filter(
    (t) => t.kind === "home" || t.id === keepTabId || t.pinned || t.dirty
  );
  if (remaining.length === curr.tabs.length) return curr;
  const nextActive = remaining.some((t) => t.id === keepTabId)
    ? keepTabId
    : remaining[0].id;
  return {
    tabs: remaining,
    activeTabId: nextActive,
    history: pushHistory(
      curr.history.filter((id) => remaining.some((t) => t.id === id)),
      nextActive
    ),
  };
}

export function reduceCloseTabsToRight(
  curr: WorkspaceTabBucket,
  anchorTabId: string
): WorkspaceTabBucket {
  const idx = curr.tabs.findIndex((t) => t.id === anchorTabId);
  if (idx === -1) return curr;
  const remaining = curr.tabs.filter(
    (t, i) => t.kind === "home" || i <= idx || t.pinned || t.dirty
  );
  if (remaining.length === curr.tabs.length) return curr;
  const nextActive = remaining.some((t) => t.id === curr.activeTabId)
    ? curr.activeTabId
    : anchorTabId;
  return {
    tabs: remaining,
    activeTabId: nextActive,
    history: pushHistory(
      curr.history.filter((id) => remaining.some((t) => t.id === id)),
      nextActive
    ),
  };
}

export function reduceCloseAllTabs(
  curr: WorkspaceTabBucket
): WorkspaceTabBucket {
  const remaining = curr.tabs.filter(
    (t) => t.kind === "home" || t.pinned || t.dirty
  );
  if (remaining.length === curr.tabs.length) return curr;
  return resolveAfterBulkRemoval(curr, remaining);
}

export function reduceTogglePinTab(
  curr: WorkspaceTabBucket,
  tabId: string
): WorkspaceTabBucket {
  const target = curr.tabs.find((t) => t.id === tabId);
  if (!target || target.kind === "home") return curr;
  const updated = curr.tabs.map((t) =>
    t.id === tabId ? { ...t, pinned: !t.pinned } : t
  );
  return {
    ...curr,
    tabs: sortTabsHomeFirst(updated),
  };
}

export function reduceReorderTab(
  curr: WorkspaceTabBucket,
  sourceTabId: string,
  targetTabId: string
): WorkspaceTabBucket {
  if (!sourceTabId || !targetTabId || sourceTabId === targetTabId) return curr;
  const fromIdx = curr.tabs.findIndex((t) => t.id === sourceTabId);
  const toIdx = curr.tabs.findIndex((t) => t.id === targetTabId);
  if (fromIdx === -1 || toIdx === -1) return curr;
  const source = curr.tabs[fromIdx];
  const target = curr.tabs[toIdx];
  if (source.kind === "home" || target.kind === "home") return curr;
  const nextTabs = [...curr.tabs];
  nextTabs.splice(fromIdx, 1);
  nextTabs.splice(toIdx, 0, source);
  return {
    ...curr,
    tabs: sortTabsHomeFirst(nextTabs),
  };
}

export function reduceSetTabDirty(
  curr: WorkspaceTabBucket,
  tabId: string,
  dirty: boolean
): WorkspaceTabBucket {
  const target = curr.tabs.find((t) => t.id === tabId);
  if (!target || Boolean(target.dirty) === dirty) return curr;
  return {
    ...curr,
    tabs: curr.tabs.map((t) => (t.id === tabId ? { ...t, dirty } : t)),
  };
}

export function reduceCycleTab(
  curr: WorkspaceTabBucket,
  direction: 1 | -1
): WorkspaceTabBucket {
  if (curr.tabs.length <= 1) return curr;
  const idx = curr.tabs.findIndex((t) => t.id === curr.activeTabId);
  const safeIdx = idx === -1 ? 0 : idx;
  const nextIdx = (safeIdx + direction + curr.tabs.length) % curr.tabs.length;
  const nextId = curr.tabs[nextIdx].id;
  return {
    ...curr,
    activeTabId: nextId,
    history: pushHistory(curr.history, nextId),
  };
}

export function reduceActivateTabByIndex(
  curr: WorkspaceTabBucket,
  oneBasedIndex: number
): WorkspaceTabBucket {
  if (curr.tabs.length === 0) return curr;
  const target =
    oneBasedIndex === 9
      ? curr.tabs[curr.tabs.length - 1]
      : curr.tabs[oneBasedIndex - 1];
  if (!target || target.id === curr.activeTabId) return curr;
  return {
    ...curr,
    activeTabId: target.id,
    history: pushHistory(curr.history, target.id),
  };
}

export function reduceSyncWorkspaceItems(
  curr: WorkspaceTabBucket,
  items: WorkspaceItem[]
): WorkspaceTabBucket {
  if (items.length === 0) return curr;
  const byPath = new Map(items.map((it) => [it.path, it]));
  const byId = new Map(items.map((it) => [it.id, it]));

  let changed = false;
  const nextTabs = curr.tabs.map((t) => {
    if (t.kind !== "editor" || !t.item) return t;
    const fresh = byPath.get(t.item.path) ?? byId.get(t.item.id);
    if (!fresh) return t;
    if (
      fresh.name === t.item.name &&
      fresh.path === t.item.path &&
      fresh.modified === t.item.modified &&
      fresh.sizeBytes === t.item.sizeBytes &&
      fresh.note === t.item.note &&
      fresh.tags.length === t.item.tags.length
    ) {
      return t;
    }
    changed = true;
    return { ...t, item: fresh };
  });
  return changed ? { ...curr, tabs: nextTabs } : curr;
}

export function reduceCloseTabsForPaths(
  curr: WorkspaceTabBucket,
  paths: string[]
): WorkspaceTabBucket {
  if (paths.length === 0) return curr;
  const pathSet = new Set(paths);
  const remaining = curr.tabs.filter(
    (t) =>
      t.kind === "home" ||
      !(t.kind === "editor" && t.item && pathSet.has(t.item.path))
  );
  if (remaining.length === curr.tabs.length) return curr;
  return resolveAfterBulkRemoval(curr, remaining);
}
