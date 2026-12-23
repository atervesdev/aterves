import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  WorkspaceItem,
  WorkspaceTab,
  WorkspaceTabKind,
} from "../types";

export type ModuleTabKind = Exclude<WorkspaceTabKind, "home" | "explorer" | "editor" | "plugin">;

interface WorkspaceTabBucket {
  tabs: WorkspaceTab[];
  activeTabId: string;
  history: string[];
}

let tabCounter = 0;
function makeTabId(kind: WorkspaceTabKind): string {
  tabCounter += 1;
  return `tab-${kind}-${Date.now().toString(36)}-${tabCounter}`;
}

function createDefaultHomeTab(workspaceId: string): WorkspaceTab {
  return {
    id: makeTabId("home"),
    kind: "home",
    workspaceId,
    pinned: true,
  };
}

function createDefaultExplorerTab(workspaceId: string, relDir = ""): WorkspaceTab {
  return {
    id: makeTabId("explorer"),
    kind: "explorer",
    workspaceId,
    relDir,
  };
}

function sortTabsHomeFirst(tabs: WorkspaceTab[]): WorkspaceTab[] {
  const home = tabs.filter((t) => t.kind === "home");
  const pinned = tabs.filter((t) => t.kind !== "home" && t.pinned);
  const regular = tabs.filter((t) => t.kind !== "home" && !t.pinned);
  return [...home, ...pinned, ...regular];
}

function createInitialBucket(workspaceId: string): WorkspaceTabBucket {
  const home = createDefaultHomeTab(workspaceId);
  return {
    tabs: [home],
    activeTabId: home.id,
    history: [home.id],
  };
}

function normalizeBucket(
  bucket: WorkspaceTabBucket | undefined,
  workspaceId: string
): WorkspaceTabBucket {
  if (!bucket || bucket.tabs.length === 0) {
    return createInitialBucket(workspaceId);
  }
  const hasHome = bucket.tabs.some((t) => t.kind === "home");
  const ensured = hasHome
    ? bucket.tabs
    : [createDefaultHomeTab(workspaceId), ...bucket.tabs];
  const sorted = sortTabsHomeFirst(ensured);
  const hasActive = sorted.some((t) => t.id === bucket.activeTabId);
  const activeTabId = hasActive ? bucket.activeTabId : sorted[0].id;
  const history = hasActive ? bucket.history : [activeTabId];
  return {
    tabs: sorted,
    activeTabId,
    history,
  };
}

function pushHistory(history: string[], tabId: string): string[] {
  return [tabId, ...history.filter((id) => id !== tabId)].slice(0, 30);
}

export function useTabs(activeWorkspaceId: string, _hydrated?: boolean) {
  const [bucket, setBucket] = useState<WorkspaceTabBucket>(() =>
    createInitialBucket(activeWorkspaceId || "global")
  );
  const prevWorkspaceIdRef = useRef<string>(activeWorkspaceId);

  // Preserve all open tabs across workspace switches; only reset explorer relDir
  // when switching from one non-empty workspace to another so it opens at the new root.
  useEffect(() => {
    const prev = prevWorkspaceIdRef.current;
    prevWorkspaceIdRef.current = activeWorkspaceId;
    if (!activeWorkspaceId || !prev || prev === activeWorkspaceId) return;

    setBucket((curr) => {
      let changed = false;
      const nextTabs = curr.tabs.map((t) => {
        if (t.kind === "explorer" && (t.relDir || t.workspaceId !== activeWorkspaceId)) {
          changed = true;
          return { ...t, workspaceId: activeWorkspaceId, relDir: "" };
        }
        return t;
      });
      return changed ? { ...curr, tabs: nextTabs } : curr;
    });
  }, [activeWorkspaceId]);

  const currentBucket = useMemo(
    () => normalizeBucket(bucket, activeWorkspaceId || "global"),
    [bucket, activeWorkspaceId]
  );

  const tabs = currentBucket.tabs;
  const activeTabId = currentBucket.activeTabId;
  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) ?? tabs[0] ?? null,
    [tabs, activeTabId]
  );

  const mutateBucket = useCallback(
    (updater: (prev: WorkspaceTabBucket, wsId: string) => WorkspaceTabBucket) => {
      const wsId = activeWorkspaceId || "global";
      setBucket((prev) => {
        const base = normalizeBucket(prev, wsId);
        const next = updater(base, wsId);
        if (next === base) return prev;
        return normalizeBucket(next, wsId);
      });
    },
    [activeWorkspaceId]
  );

  const activateTab = useCallback(
    (tabId: string) => {
      mutateBucket((curr) => {
        if (!curr.tabs.some((t) => t.id === tabId)) return curr;
        if (curr.activeTabId === tabId) return curr;
        return {
          ...curr,
          activeTabId: tabId,
          history: pushHistory(curr.history, tabId),
        };
      });
    },
    [mutateBucket]
  );

  const openHomeTab = useCallback(() => {
    mutateBucket((curr, wsId) => {
      const existing = curr.tabs.find((t) => t.kind === "home");
      if (existing) {
        if (curr.activeTabId === existing.id) return curr;
        return {
          ...curr,
          activeTabId: existing.id,
          history: pushHistory(curr.history, existing.id),
        };
      }
      const homeTab = createDefaultHomeTab(wsId);
      return {
        tabs: sortTabsHomeFirst([homeTab, ...curr.tabs]),
        activeTabId: homeTab.id,
        history: pushHistory(curr.history, homeTab.id),
      };
    });
  }, [mutateBucket]);

  const openExplorerTab = useCallback(
    (relDir?: string, opts?: { newTab?: boolean }) => {
      mutateBucket((curr, wsId) => {
        if (opts?.newTab) {
          const tab = createDefaultExplorerTab(wsId, relDir ?? "");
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
            tabs: curr.tabs.map((t) =>
              t.id === active.id ? { ...t, relDir } : t
            ),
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

        const tab = createDefaultExplorerTab(wsId, relDir ?? "");
        return {
          tabs: [...curr.tabs, tab],
          activeTabId: tab.id,
          history: pushHistory(curr.history, tab.id),
        };
      });
    },
    [mutateBucket]
  );

  const openEditorTab = useCallback(
    (item: WorkspaceItem, replaceActive = false) => {
      mutateBucket((curr, wsId) => {
        const existing = curr.tabs.find(
          (t) =>
            t.kind === "editor" &&
            (t.item?.path === item.path || t.item?.id === item.id)
        );
        if (existing) {
          return {
            tabs: curr.tabs.map((t) =>
              t.id === existing.id ? { ...t, item } : t
            ),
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
          workspaceId: wsId,
          item,
          dirty: false,
        };
        return {
          tabs: [...curr.tabs, newTab],
          activeTabId: newTab.id,
          history: pushHistory(curr.history, newTab.id),
        };
      });
    },
    [mutateBucket]
  );

  const openModuleTab = useCallback(
    (kind: ModuleTabKind, libraryFolder?: string) => {
      mutateBucket((curr, wsId) => {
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
          workspaceId: wsId,
          libraryFolder,
        };
        return {
          tabs: [...curr.tabs, newTab],
          activeTabId: newTab.id,
          history: pushHistory(curr.history, newTab.id),
        };
      });
    },
    [mutateBucket]
  );

  const openPluginTab = useCallback(
    (pluginId: string, pluginState?: unknown, singleton = true) => {
      mutateBucket((curr, wsId) => {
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
          workspaceId: wsId,
          pluginId,
          pluginState,
        };
        return {
          tabs: [...curr.tabs, newTab],
          activeTabId: newTab.id,
          history: pushHistory(curr.history, newTab.id),
        };
      });
    },
    [mutateBucket]
  );

  const closePluginTabs = useCallback(
    (pluginId: string) => {
      mutateBucket((curr) => {
        const remaining = curr.tabs.filter(
          (t) => !(t.kind === "plugin" && t.pluginId === pluginId)
        );
        if (remaining.length === curr.tabs.length) return curr;
        const remainingIds = new Set(remaining.map((t) => t.id));
        const nextHistory = curr.history.filter((id) => remainingIds.has(id));
        const nextActiveId = remainingIds.has(curr.activeTabId)
          ? curr.activeTabId
          : nextHistory[0] ?? remaining[0].id;
        return {
          tabs: remaining,
          activeTabId: nextActiveId,
          history: pushHistory(nextHistory, nextActiveId),
        };
      });
    },
    [mutateBucket]
  );

  const closeTab = useCallback(
    (tabId: string, opts?: { force?: boolean }): "closed" | "confirm-dirty" => {
      const target = currentBucket.tabs.find((t) => t.id === tabId);
      if (!target || target.kind === "home") return "closed";
      if (target.dirty && !opts?.force) {
        return "confirm-dirty";
      }

      mutateBucket((curr) => {
        const idx = curr.tabs.findIndex((t) => t.id === tabId);
        if (idx === -1) return curr;

        const remaining = curr.tabs.filter(
          (t) => t.kind === "home" || t.id !== tabId
        );
        const remainingIds = new Set(remaining.map((t) => t.id));
        const nextHistory = curr.history.filter((id) => remainingIds.has(id));

        let nextActiveId = curr.activeTabId;
        if (curr.activeTabId === tabId) {
          nextActiveId =
            nextHistory[0] ??
            remaining[Math.min(idx, remaining.length - 1)].id;
        }

        return {
          tabs: remaining,
          activeTabId: nextActiveId,
          history: pushHistory(nextHistory, nextActiveId),
        };
      });

      return "closed";
    },
    [currentBucket.tabs, mutateBucket]
  );

  const closeOtherTabs = useCallback(
    (keepTabId: string) => {
      mutateBucket((curr) => {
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
      });
    },
    [mutateBucket]
  );

  const closeTabsToRight = useCallback(
    (anchorTabId: string) => {
      mutateBucket((curr) => {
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
      });
    },
    [mutateBucket]
  );

  const closeAllTabs = useCallback(() => {
    mutateBucket((curr) => {
      const remaining = curr.tabs.filter(
        (t) => t.kind === "home" || t.pinned || t.dirty
      );
      if (remaining.length === curr.tabs.length) return curr;
      const remainingIds = new Set(remaining.map((t) => t.id));
      const nextHistory = curr.history.filter((id) => remainingIds.has(id));
      const nextActiveId = remainingIds.has(curr.activeTabId)
        ? curr.activeTabId
        : nextHistory[0] ?? remaining[0].id;
      return {
        tabs: remaining,
        activeTabId: nextActiveId,
        history: pushHistory(nextHistory, nextActiveId),
      };
    });
  }, [mutateBucket]);

  const togglePinTab = useCallback(
    (tabId: string) => {
      mutateBucket((curr) => {
        const target = curr.tabs.find((t) => t.id === tabId);
        if (!target || target.kind === "home") return curr;
        const updated = curr.tabs.map((t) =>
          t.id === tabId ? { ...t, pinned: !t.pinned } : t
        );
        return {
          ...curr,
          tabs: sortTabsHomeFirst(updated),
        };
      });
    },
    [mutateBucket]
  );

  const reorderTab = useCallback(
    (sourceTabId: string, targetTabId: string) => {
      if (!sourceTabId || !targetTabId || sourceTabId === targetTabId) return;
      mutateBucket((curr) => {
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
      });
    },
    [mutateBucket]
  );

  const setTabDirty = useCallback(
    (tabId: string, dirty: boolean) => {
      mutateBucket((curr) => {
        const target = curr.tabs.find((t) => t.id === tabId);
        if (!target || Boolean(target.dirty) === dirty) return curr;
        return {
          ...curr,
          tabs: curr.tabs.map((t) => (t.id === tabId ? { ...t, dirty } : t)),
        };
      });
    },
    [mutateBucket]
  );

  const cycleTab = useCallback(
    (direction: 1 | -1) => {
      mutateBucket((curr) => {
        if (curr.tabs.length <= 1) return curr;
        const idx = curr.tabs.findIndex((t) => t.id === curr.activeTabId);
        const safeIdx = idx === -1 ? 0 : idx;
        const nextIdx =
          (safeIdx + direction + curr.tabs.length) % curr.tabs.length;
        const nextId = curr.tabs[nextIdx].id;
        return {
          ...curr,
          activeTabId: nextId,
          history: pushHistory(curr.history, nextId),
        };
      });
    },
    [mutateBucket]
  );

  const activateTabByIndex = useCallback(
    (oneBasedIndex: number) => {
      mutateBucket((curr) => {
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
      });
    },
    [mutateBucket]
  );

  const syncWorkspaceItems = useCallback(
    (items: WorkspaceItem[]) => {
      if (items.length === 0) return;
      const byPath = new Map(items.map((it) => [it.path, it]));
      const byId = new Map(items.map((it) => [it.id, it]));

      mutateBucket((curr) => {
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
      });
    },
    [mutateBucket]
  );

  const closeTabsForPaths = useCallback(
    (paths: string[]) => {
      if (paths.length === 0) return;
      const pathSet = new Set(paths);
      mutateBucket((curr) => {
        const remaining = curr.tabs.filter(
          (t) =>
            t.kind === "home" ||
            !(t.kind === "editor" && t.item && pathSet.has(t.item.path))
        );
        if (remaining.length === curr.tabs.length) return curr;
        const remainingIds = new Set(remaining.map((t) => t.id));
        const nextHistory = curr.history.filter((id) => remainingIds.has(id));
        const nextActiveId = remainingIds.has(curr.activeTabId)
          ? curr.activeTabId
          : nextHistory[0] ?? remaining[0].id;
        return {
          tabs: remaining,
          activeTabId: nextActiveId,
          history: pushHistory(nextHistory, nextActiveId),
        };
      });
    },
    [mutateBucket]
  );

  return {
    tabs,
    activeTabId,
    activeTab,
    activateTab,
    openHomeTab,
    openExplorerTab,
    openEditorTab,
    openModuleTab,
    openPluginTab,
    closePluginTabs,
    closeTab,
    closeOtherTabs,
    closeTabsToRight,
    closeAllTabs,
    togglePinTab,
    reorderTab,
    setTabDirty,
    cycleTab,
    activateTabByIndex,
    syncWorkspaceItems,
    closeTabsForPaths,
  };
}
