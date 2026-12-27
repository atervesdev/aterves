import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { WorkspaceItem } from "../types";
import {
  createInitialBucket,
  normalizeBucket,
  resetExplorerTabsForWorkspaceSwitch,
  type ModuleTabKind,
  type WorkspaceTabBucket,
} from "./tabs/tabStorage";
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
} from "./tabs/tabReducers";

export type { ModuleTabKind };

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

    setBucket((curr) =>
      resetExplorerTabsForWorkspaceSwitch(curr, activeWorkspaceId)
    );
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
      mutateBucket((curr) => reduceActivateTab(curr, tabId));
    },
    [mutateBucket]
  );

  const openHomeTab = useCallback(() => {
    mutateBucket((curr, wsId) => reduceOpenHomeTab(curr, wsId));
  }, [mutateBucket]);

  const openExplorerTab = useCallback(
    (relDir?: string, opts?: { newTab?: boolean }) => {
      mutateBucket((curr, wsId) =>
        reduceOpenExplorerTab(curr, wsId, relDir, opts)
      );
    },
    [mutateBucket]
  );

  const openEditorTab = useCallback(
    (item: WorkspaceItem, replaceActive = false) => {
      mutateBucket((curr, wsId) =>
        reduceOpenEditorTab(curr, wsId, item, replaceActive)
      );
    },
    [mutateBucket]
  );

  const openModuleTab = useCallback(
    (kind: ModuleTabKind, libraryFolder?: string) => {
      mutateBucket((curr, wsId) =>
        reduceOpenModuleTab(curr, wsId, kind, libraryFolder)
      );
    },
    [mutateBucket]
  );

  const openPluginTab = useCallback(
    (pluginId: string, pluginState?: unknown, singleton = true) => {
      mutateBucket((curr, wsId) =>
        reduceOpenPluginTab(curr, wsId, pluginId, pluginState, singleton)
      );
    },
    [mutateBucket]
  );

  const closePluginTabs = useCallback(
    (pluginId: string) => {
      mutateBucket((curr) => reduceClosePluginTabs(curr, pluginId));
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

      mutateBucket((curr) => reduceCloseTab(curr, tabId, opts).bucket);
      return "closed";
    },
    [currentBucket.tabs, mutateBucket]
  );

  const closeOtherTabs = useCallback(
    (keepTabId: string) => {
      mutateBucket((curr) => reduceCloseOtherTabs(curr, keepTabId));
    },
    [mutateBucket]
  );

  const closeTabsToRight = useCallback(
    (anchorTabId: string) => {
      mutateBucket((curr) => reduceCloseTabsToRight(curr, anchorTabId));
    },
    [mutateBucket]
  );

  const closeAllTabs = useCallback(() => {
    mutateBucket((curr) => reduceCloseAllTabs(curr));
  }, [mutateBucket]);

  const togglePinTab = useCallback(
    (tabId: string) => {
      mutateBucket((curr) => reduceTogglePinTab(curr, tabId));
    },
    [mutateBucket]
  );

  const reorderTab = useCallback(
    (sourceTabId: string, targetTabId: string) => {
      mutateBucket((curr) => reduceReorderTab(curr, sourceTabId, targetTabId));
    },
    [mutateBucket]
  );

  const setTabDirty = useCallback(
    (tabId: string, dirty: boolean) => {
      mutateBucket((curr) => reduceSetTabDirty(curr, tabId, dirty));
    },
    [mutateBucket]
  );

  const cycleTab = useCallback(
    (direction: 1 | -1) => {
      mutateBucket((curr) => reduceCycleTab(curr, direction));
    },
    [mutateBucket]
  );

  const activateTabByIndex = useCallback(
    (oneBasedIndex: number) => {
      mutateBucket((curr) => reduceActivateTabByIndex(curr, oneBasedIndex));
    },
    [mutateBucket]
  );

  const syncWorkspaceItems = useCallback(
    (items: WorkspaceItem[]) => {
      mutateBucket((curr) => reduceSyncWorkspaceItems(curr, items));
    },
    [mutateBucket]
  );

  const closeTabsForPaths = useCallback(
    (paths: string[]) => {
      mutateBucket((curr) => reduceCloseTabsForPaths(curr, paths));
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
