import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  WorkspaceItem,
  WorkspaceTab,
  WorkspaceTabKind,
} from "../types";
import { savePreference } from "../../modules/preferences/api";

export type ModuleTabKind = Exclude<WorkspaceTabKind, "home" | "explorer" | "editor">;

interface WorkspaceTabBucket {
  tabs: WorkspaceTab[];
  activeTabId: string;
  splitTabId?: string | null;
  history: string[];
}

type PersistedTab = Omit<WorkspaceTab, "dirty">;

interface PersistedTabBucket {
  tabs: PersistedTab[];
  activeTabId: string;
}

const PREF_KEY = "workspaceTabs";
const HOME_MIGRATED_KEY = "homeTabDefaulted";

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
  const hasActive = bucket.tabs.some((t) => t.id === bucket.activeTabId);
  if (hasActive) return bucket;
  const fallback = bucket.tabs[0].id;
  return {
    ...bucket,
    activeTabId: fallback,
    history: [fallback],
  };
}

function sortPinnedFirst(tabs: WorkspaceTab[]): WorkspaceTab[] {
  const pinned = tabs.filter((t) => t.pinned);
  const regular = tabs.filter((t) => !t.pinned);
  return [...pinned, ...regular];
}

function pushHistory(history: string[], tabId: string): string[] {
  return [tabId, ...history.filter((id) => id !== tabId)].slice(0, 30);
}

export function useTabs(activeWorkspaceId: string, hydrated: boolean) {
  const [buckets, setBuckets] = useState<Record<string, WorkspaceTabBucket>>({});
  const loadedFromPrefsRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);

  const currentBucket = useMemo<WorkspaceTabBucket>(() => {
    if (!activeWorkspaceId) {
      return { tabs: [], activeTabId: "", history: [] };
    }
    return normalizeBucket(buckets[activeWorkspaceId], activeWorkspaceId);
  }, [buckets, activeWorkspaceId]);

  const tabs = currentBucket.tabs;
  const activeTabId = currentBucket.activeTabId;
  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) ?? tabs[0] ?? null,
    [tabs, activeTabId]
  );
  const splitTabId =
    currentBucket.splitTabId &&
    currentBucket.splitTabId !== activeTabId &&
    tabs.some((t) => t.id === currentBucket.splitTabId)
      ? currentBucket.splitTabId
      : null;
  const splitTab = useMemo(
    () => (splitTabId ? tabs.find((t) => t.id === splitTabId) ?? null : null),
    [tabs, splitTabId]
  );

  // Ensure active workspace always has an initialized bucket in state
  useEffect(() => {
    if (!activeWorkspaceId) return;
    setBuckets((prev) => {
      if (prev[activeWorkspaceId] && prev[activeWorkspaceId].tabs.length > 0) {
        return prev;
      }
      return {
        ...prev,
        [activeWorkspaceId]: createInitialBucket(activeWorkspaceId),
      };
    });
  }, [activeWorkspaceId]);

  // Hydrate tabs from SQLite preferences
  const applyLoadedTabs = useCallback((prefs: Record<string, string>) => {
    loadedFromPrefsRef.current = true;
    const raw = prefs[PREF_KEY];
    const needsHomeDefault = prefs[HOME_MIGRATED_KEY] !== "true";
    if (!raw) {
      if (needsHomeDefault) {
        void savePreference(HOME_MIGRATED_KEY, "true");
      }
      return;
    }
    try {
      const parsed = JSON.parse(raw) as Record<string, PersistedTabBucket>;
      if (!parsed || typeof parsed !== "object") return;
      const next: Record<string, WorkspaceTabBucket> = {};
      for (const [wsId, bucket] of Object.entries(parsed)) {
        if (!wsId || !bucket || !Array.isArray(bucket.tabs)) continue;
        let validTabs: WorkspaceTab[] = bucket.tabs
          .filter(
            (t): t is PersistedTab =>
              Boolean(t && typeof t.id === "string" && typeof t.kind === "string") &&
              (t.kind !== "editor" || Boolean(t.item && t.item.path))
          )
          .map((t) => ({
            ...t,
            workspaceId: wsId,
            dirty: false,
          }));
        if (validTabs.length === 0) continue;

        let activeId = validTabs.some((t) => t.id === bucket.activeTabId)
          ? bucket.activeTabId
          : validTabs[0].id;

        if (needsHomeDefault) {
          const existingHome = validTabs.find((t) => t.kind === "home");
          if (existingHome) {
            activeId = existingHome.id;
          } else {
            const homeTab = createDefaultHomeTab(wsId);
            validTabs = [homeTab, ...validTabs];
            activeId = homeTab.id;
          }
        }

        next[wsId] = {
          tabs: sortPinnedFirst(validTabs),
          activeTabId: activeId,
          history: [activeId],
        };
      }
      if (needsHomeDefault) {
        void savePreference(HOME_MIGRATED_KEY, "true");
      }
      if (Object.keys(next).length > 0) {
        setBuckets(next);
      }
    } catch (err) {
      console.error("Failed to parse persisted workspace tabs:", err);
    }
  }, []);

  // Persist tabs to SQLite preferences (debounced)
  useEffect(() => {
    if (!hydrated) return;
    if (Object.keys(buckets).length === 0) return;

    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      const serialized: Record<string, PersistedTabBucket> = {};
      for (const [wsId, bucket] of Object.entries(buckets)) {
        if (!wsId || bucket.tabs.length === 0) continue;
        serialized[wsId] = {
          activeTabId: bucket.activeTabId,
          tabs: bucket.tabs.map(({ dirty: _dirty, ...rest }) => rest),
        };
      }
      void savePreference(PREF_KEY, JSON.stringify(serialized));
    }, 300);

    return () => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, [buckets, hydrated]);

  const mutateActiveBucket = useCallback(
    (updater: (bucket: WorkspaceTabBucket, wsId: string) => WorkspaceTabBucket) => {
      if (!activeWorkspaceId) return;
      setBuckets((prev) => {
        const base = normalizeBucket(prev[activeWorkspaceId], activeWorkspaceId);
        const next = updater(base, activeWorkspaceId);
        if (next === base) return prev;
        return { ...prev, [activeWorkspaceId]: next };
      });
    },
    [activeWorkspaceId]
  );

  const activateTab = useCallback(
    (tabId: string) => {
      mutateActiveBucket((bucket) => {
        if (!bucket.tabs.some((t) => t.id === tabId)) return bucket;
        if (bucket.activeTabId === tabId) return bucket;
        return {
          ...bucket,
          activeTabId: tabId,
          history: pushHistory(bucket.history, tabId),
        };
      });
    },
    [mutateActiveBucket]
  );

  const openHomeTab = useCallback(() => {
    mutateActiveBucket((bucket, wsId) => {
      const existing = bucket.tabs.find((t) => t.kind === "home");
      if (existing) {
        if (bucket.activeTabId === existing.id) return bucket;
        return {
          ...bucket,
          activeTabId: existing.id,
          history: pushHistory(bucket.history, existing.id),
        };
      }
      const homeTab = createDefaultHomeTab(wsId);
      const pinned = bucket.tabs.filter((t) => t.pinned);
      const regular = bucket.tabs.filter((t) => !t.pinned);
      return {
        tabs: [...pinned, homeTab, ...regular],
        activeTabId: homeTab.id,
        history: pushHistory(bucket.history, homeTab.id),
      };
    });
  }, [mutateActiveBucket]);

  const openExplorerTab = useCallback(
    (relDir?: string, opts?: { newTab?: boolean }) => {
      mutateActiveBucket((bucket, wsId) => {
        if (opts?.newTab) {
          const tab = createDefaultExplorerTab(wsId, relDir ?? "");
          return {
            tabs: [...bucket.tabs, tab],
            activeTabId: tab.id,
            history: pushHistory(bucket.history, tab.id),
          };
        }

        const active = bucket.tabs.find((t) => t.id === bucket.activeTabId);
        if (active && active.kind === "explorer") {
          if (relDir === undefined || active.relDir === relDir) return bucket;
          return {
            ...bucket,
            tabs: bucket.tabs.map((t) =>
              t.id === active.id ? { ...t, relDir } : t
            ),
          };
        }

        // Reuse an existing explorer tab if one is open
        const existing = bucket.tabs.find((t) => t.kind === "explorer");
        if (existing) {
          return {
            tabs:
              relDir !== undefined
                ? bucket.tabs.map((t) =>
                    t.id === existing.id ? { ...t, relDir } : t
                  )
                : bucket.tabs,
            activeTabId: existing.id,
            history: pushHistory(bucket.history, existing.id),
          };
        }

        const tab = createDefaultExplorerTab(wsId, relDir ?? "");
        return {
          tabs: [...bucket.tabs, tab],
          activeTabId: tab.id,
          history: pushHistory(bucket.history, tab.id),
        };
      });
    },
    [mutateActiveBucket]
  );

  const openEditorTab = useCallback(
    (item: WorkspaceItem) => {
      mutateActiveBucket((bucket, wsId) => {
        const existing = bucket.tabs.find(
          (t) =>
            t.kind === "editor" &&
            (t.item?.path === item.path || t.item?.id === item.id)
        );
        if (existing) {
          return {
            tabs: bucket.tabs.map((t) =>
              t.id === existing.id ? { ...t, item } : t
            ),
            activeTabId: existing.id,
            history: pushHistory(bucket.history, existing.id),
          };
        }

        const newTab: WorkspaceTab = {
          id: makeTabId("editor"),
          kind: "editor",
          workspaceId: wsId,
          item,
          dirty: false,
        };
        return {
          tabs: [...bucket.tabs, newTab],
          activeTabId: newTab.id,
          history: pushHistory(bucket.history, newTab.id),
        };
      });
    },
    [mutateActiveBucket]
  );

  const openModuleTab = useCallback(
    (kind: ModuleTabKind) => {
      mutateActiveBucket((bucket, wsId) => {
        const existing = bucket.tabs.find((t) => t.kind === kind);
        if (existing) {
          if (bucket.activeTabId === existing.id) return bucket;
          return {
            ...bucket,
            activeTabId: existing.id,
            history: pushHistory(bucket.history, existing.id),
          };
        }
        const newTab: WorkspaceTab = {
          id: makeTabId(kind),
          kind,
          workspaceId: wsId,
        };
        return {
          tabs: [...bucket.tabs, newTab],
          activeTabId: newTab.id,
          history: pushHistory(bucket.history, newTab.id),
        };
      });
    },
    [mutateActiveBucket]
  );

  const closeTab = useCallback(
    (tabId: string, opts?: { force?: boolean }): "closed" | "confirm-dirty" => {
      const target = currentBucket.tabs.find((t) => t.id === tabId);
      if (!target) return "closed";
      if (target.dirty && !opts?.force) {
        return "confirm-dirty";
      }

      mutateActiveBucket((bucket, wsId) => {
        const idx = bucket.tabs.findIndex((t) => t.id === tabId);
        if (idx === -1) return bucket;

        const remaining = bucket.tabs.filter((t) => t.id !== tabId);
        if (remaining.length === 0) {
          return createInitialBucket(wsId);
        }

        const remainingIds = new Set(remaining.map((t) => t.id));
        const nextHistory = bucket.history.filter((id) => remainingIds.has(id));

        let nextActiveId = bucket.activeTabId;
        if (bucket.activeTabId === tabId) {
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
    [currentBucket.tabs, mutateActiveBucket]
  );

  const closeOtherTabs = useCallback(
    (keepTabId: string) => {
      mutateActiveBucket((bucket) => {
        const remaining = bucket.tabs.filter(
          (t) => t.id === keepTabId || t.pinned || t.dirty
        );
        if (remaining.length === bucket.tabs.length) return bucket;
        const nextActive = remaining.some((t) => t.id === keepTabId)
          ? keepTabId
          : remaining[0].id;
        return {
          tabs: remaining,
          activeTabId: nextActive,
          history: pushHistory(
            bucket.history.filter((id) => remaining.some((t) => t.id === id)),
            nextActive
          ),
        };
      });
    },
    [mutateActiveBucket]
  );

  const closeTabsToRight = useCallback(
    (anchorTabId: string) => {
      mutateActiveBucket((bucket) => {
        const idx = bucket.tabs.findIndex((t) => t.id === anchorTabId);
        if (idx === -1) return bucket;
        const remaining = bucket.tabs.filter(
          (t, i) => i <= idx || t.pinned || t.dirty
        );
        if (remaining.length === bucket.tabs.length) return bucket;
        const nextActive = remaining.some((t) => t.id === bucket.activeTabId)
          ? bucket.activeTabId
          : anchorTabId;
        return {
          tabs: remaining,
          activeTabId: nextActive,
          history: pushHistory(
            bucket.history.filter((id) => remaining.some((t) => t.id === id)),
            nextActive
          ),
        };
      });
    },
    [mutateActiveBucket]
  );

  const closeAllTabs = useCallback(() => {
    mutateActiveBucket((bucket, wsId) => {
      const remaining = bucket.tabs.filter((t) => t.pinned || t.dirty);
      if (remaining.length === bucket.tabs.length) return bucket;
      if (remaining.length === 0) {
        if (bucket.tabs.length === 1 && bucket.tabs[0].kind === "home") {
          return bucket;
        }
        const existingHome = bucket.tabs.find((t) => t.kind === "home");
        if (existingHome) {
          return {
            tabs: [existingHome],
            activeTabId: existingHome.id,
            history: [existingHome.id],
          };
        }
        return createInitialBucket(wsId);
      }
      const remainingIds = new Set(remaining.map((t) => t.id));
      const nextHistory = bucket.history.filter((id) => remainingIds.has(id));
      const nextActiveId = remainingIds.has(bucket.activeTabId)
        ? bucket.activeTabId
        : nextHistory[0] ?? remaining[0].id;
      return {
        tabs: remaining,
        activeTabId: nextActiveId,
        history: pushHistory(nextHistory, nextActiveId),
      };
    });
  }, [mutateActiveBucket]);

  const togglePinTab = useCallback(
    (tabId: string) => {
      mutateActiveBucket((bucket) => {
        const updated = bucket.tabs.map((t) =>
          t.id === tabId ? { ...t, pinned: !t.pinned } : t
        );
        return {
          ...bucket,
          tabs: sortPinnedFirst(updated),
        };
      });
    },
    [mutateActiveBucket]
  );

  const setTabDirty = useCallback(
    (tabId: string, dirty: boolean) => {
      mutateActiveBucket((bucket) => {
        const target = bucket.tabs.find((t) => t.id === tabId);
        if (!target || Boolean(target.dirty) === dirty) return bucket;
        return {
          ...bucket,
          tabs: bucket.tabs.map((t) => (t.id === tabId ? { ...t, dirty } : t)),
        };
      });
    },
    [mutateActiveBucket]
  );

  const cycleTab = useCallback(
    (direction: 1 | -1) => {
      mutateActiveBucket((bucket) => {
        if (bucket.tabs.length <= 1) return bucket;
        const idx = bucket.tabs.findIndex((t) => t.id === bucket.activeTabId);
        const safeIdx = idx === -1 ? 0 : idx;
        const nextIdx =
          (safeIdx + direction + bucket.tabs.length) % bucket.tabs.length;
        const nextId = bucket.tabs[nextIdx].id;
        return {
          ...bucket,
          activeTabId: nextId,
          history: pushHistory(bucket.history, nextId),
        };
      });
    },
    [mutateActiveBucket]
  );

  const activateTabByIndex = useCallback(
    (oneBasedIndex: number) => {
      mutateActiveBucket((bucket) => {
        if (bucket.tabs.length === 0) return bucket;
        const target =
          oneBasedIndex === 9
            ? bucket.tabs[bucket.tabs.length - 1]
            : bucket.tabs[oneBasedIndex - 1];
        if (!target || target.id === bucket.activeTabId) return bucket;
        return {
          ...bucket,
          activeTabId: target.id,
          history: pushHistory(bucket.history, target.id),
        };
      });
    },
    [mutateActiveBucket]
  );

  const syncWorkspaceItems = useCallback(
    (items: WorkspaceItem[]) => {
      if (items.length === 0) return;
      const byPath = new Map(items.map((it) => [it.path, it]));
      const byId = new Map(items.map((it) => [it.id, it]));

      mutateActiveBucket((bucket) => {
        let changed = false;
        const nextTabs = bucket.tabs.map((t) => {
          if (t.kind !== "editor" || !t.item) return t;
          const fresh = byPath.get(t.item.path) ?? byId.get(t.item.id);
          if (!fresh) return t;
          // Only update if metadata or path actually changed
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
        return changed ? { ...bucket, tabs: nextTabs } : bucket;
      });
    },
    [mutateActiveBucket]
  );

  const closeTabsForPaths = useCallback(
    (paths: string[]) => {
      if (paths.length === 0) return;
      const pathSet = new Set(paths);
      mutateActiveBucket((bucket, wsId) => {
        const remaining = bucket.tabs.filter(
          (t) => !(t.kind === "editor" && t.item && pathSet.has(t.item.path))
        );
        if (remaining.length === bucket.tabs.length) return bucket;
        if (remaining.length === 0) return createInitialBucket(wsId);
        const remainingIds = new Set(remaining.map((t) => t.id));
        const nextHistory = bucket.history.filter((id) => remainingIds.has(id));
        const nextActiveId = remainingIds.has(bucket.activeTabId)
          ? bucket.activeTabId
          : nextHistory[0] ?? remaining[0].id;
        return {
          tabs: remaining,
          activeTabId: nextActiveId,
          history: pushHistory(nextHistory, nextActiveId),
        };
      });
    },
    [mutateActiveBucket]
  );

  const openInSplitPane = useCallback(
    (tabId?: string) => {
      mutateActiveBucket((bucket) => {
        const targetId =
          tabId && tabId !== bucket.activeTabId
            ? tabId
            : bucket.tabs.find((t) => t.id !== bucket.activeTabId)?.id ?? null;
        if (!targetId) return bucket;
        if (bucket.splitTabId === targetId) {
          return { ...bucket, splitTabId: null };
        }
        return { ...bucket, splitTabId: targetId };
      });
    },
    [mutateActiveBucket]
  );

  const closeSplitPane = useCallback(() => {
    mutateActiveBucket((bucket) => {
      if (!bucket.splitTabId) return bucket;
      return { ...bucket, splitTabId: null };
    });
  }, [mutateActiveBucket]);

  const swapSplitPanes = useCallback(() => {
    mutateActiveBucket((bucket) => {
      if (!bucket.splitTabId || bucket.splitTabId === bucket.activeTabId) return bucket;
      return {
        ...bucket,
        activeTabId: bucket.splitTabId,
        splitTabId: bucket.activeTabId,
        history: pushHistory(bucket.history, bucket.splitTabId),
      };
    });
  }, [mutateActiveBucket]);

  return {
    tabs,
    activeTabId,
    activeTab,
    splitTabId,
    splitTab,
    applyLoadedTabs,
    activateTab,
    openInSplitPane,
    closeSplitPane,
    swapSplitPanes,
    openHomeTab,
    openExplorerTab,
    openEditorTab,
    openModuleTab,
    closeTab,
    closeOtherTabs,
    closeTabsToRight,
    closeAllTabs,
    togglePinTab,
    setTabDirty,
    cycleTab,
    activateTabByIndex,
    syncWorkspaceItems,
    closeTabsForPaths,
  };
}
