import { useEffect } from "react";
import { listen } from "@tauri-apps/api/event";
import { isTauriRuntime } from "../ipc";
import { loadInstalledPlugins } from "../pluginLoader";
import {
  hydrateNotifications,
  installGlobalErrorListeners,
  setNotificationWorkspaceContext,
} from "../notifications";
import {
  applyStagedUpdateNow,
  initUpdaterLifecycle,
  registerUpdaterRestartHandler,
} from "../updater";
import type { WorkspaceEntry, WorkspaceItem, WorkspaceTab } from "../types";

interface UseShellLifecyclesOptions {
  hydrated: boolean;
  rootConfigured: boolean;
  rootDir: string | null;
  activeWorkspace: WorkspaceEntry | undefined;
  activeWorkspaceId: string;
  activeRelDir: string;
  items: WorkspaceItem[];
  screen: "onboarding" | "workspace" | "settings";
  tabs: WorkspaceTab[];
  activeTab: WorkspaceTab | undefined;
  vpnConnected: boolean;
  pluginEvents: {
    emit: (event: string, payload?: unknown) => void;
    on: (event: string, handler: (payload?: unknown) => void) => () => void;
  };
  registerExistingWorkspace: (ws: WorkspaceEntry) => Promise<void>;
  syncWorkspaceItems: (items: WorkspaceItem[]) => void;
  navigateToDir: (relDir: string) => void;
  onOpenUnlinkedModal: () => void;
  onOpenUpdateRestartModal: () => void;
}

export function useShellLifecycles({
  hydrated,
  rootConfigured,
  rootDir,
  activeWorkspace,
  activeWorkspaceId,
  activeRelDir,
  items,
  screen,
  tabs,
  activeTab,
  vpnConnected,
  pluginEvents,
  registerExistingWorkspace,
  syncWorkspaceItems,
  navigateToDir,
  onOpenUnlinkedModal,
  onOpenUpdateRestartModal,
}: UseShellLifecyclesOptions) {
  useEffect(() => {
    installGlobalErrorListeners();
    window.addEventListener("aterves:open-unlinked-modal", onOpenUnlinkedModal);
    return () =>
      window.removeEventListener("aterves:open-unlinked-modal", onOpenUnlinkedModal);
  }, [onOpenUnlinkedModal]);

  useEffect(() => {
    if (!hydrated) return;
    void hydrateNotifications();
    initUpdaterLifecycle();
  }, [hydrated, rootDir]);

  useEffect(() => {
    if (!hydrated || !rootConfigured) return;
    void loadInstalledPlugins();
  }, [hydrated, rootConfigured, rootDir]);

  useEffect(() => {
    setNotificationWorkspaceContext(activeWorkspaceId);
    pluginEvents.emit("workspace:active-changed", {
      workspaceId: activeWorkspaceId,
      workspaceName: activeWorkspace?.name ?? "",
    });
  }, [activeWorkspaceId, activeWorkspace?.name, pluginEvents]);

  useEffect(() => {
    pluginEvents.emit("workspace:dir-changed", {
      workspaceId: activeWorkspaceId,
      relDir: activeRelDir,
      itemCount: items.length,
      screen,
    });
  }, [pluginEvents, activeWorkspaceId, activeRelDir, items.length, screen]);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let cancelled = false;
    let unlisten: (() => void) | undefined;
    void listen("aterves://file-moved", (event) => {
      pluginEvents.emit("workspace:file-moved", event.payload);
    }).then((fn) => {
      if (cancelled) fn();
      else unlisten = fn;
    });
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [pluginEvents]);

  useEffect(() => {
    return pluginEvents.on("workspace:registered", (payload) => {
      if (payload && typeof payload === "object") {
        void registerExistingWorkspace(payload as WorkspaceEntry);
      }
    });
  }, [pluginEvents, registerExistingWorkspace]);

  useEffect(() => {
    syncWorkspaceItems(items);
  }, [items, syncWorkspaceItems]);

  useEffect(() => {
    if (activeTab?.kind === "explorer") {
      const targetDir = activeTab.relDir ?? "";
      if (targetDir !== activeRelDir) {
        navigateToDir(targetDir);
      }
    }
  }, [activeTab?.id, activeTab?.kind, activeTab?.relDir, activeRelDir, navigateToDir]);

  useEffect(() => {
    registerUpdaterRestartHandler(() => {
      const hasDirty = tabs.some((tab) => tab.dirty);
      if (hasDirty || vpnConnected) {
        onOpenUpdateRestartModal();
      } else {
        void applyStagedUpdateNow(true);
      }
    });
    return () => registerUpdaterRestartHandler(null);
  }, [onOpenUpdateRestartModal, tabs, vpnConnected]);
}
