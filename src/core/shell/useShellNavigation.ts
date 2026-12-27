import { useCallback, useEffect, useRef } from "react";
import { resolveEditorModule } from "../registry";
import { notifyError } from "../notifications";
import type {
  LibraryBucket,
  WorkspaceEntry,
  WorkspaceItem,
  WorkspaceTab,
} from "../types";
import type { RequestedSubTab, SettingsPageId } from "../components/SettingsView";
import {
  openWithDefault,
  readWorkspaceFilePreview,
  revealInExplorer,
} from "../../modules/explorer/api";

interface UseShellNavigationOptions {
  workspaces: WorkspaceEntry[];
  activeWorkspace: WorkspaceEntry | undefined;
  activeWorkspaceId: string;
  activeRelDir: string;
  items: WorkspaceItem[];
  activeTab: WorkspaceTab | undefined;
  selectWorkspace: (wsId: string) => void;
  setSelectedId: (id: string | null) => void;
  wsNavigateToDir: (relDir: string) => void;
  wsNavigateUp: () => void;
  setActiveMoodboardId: (id: string | null) => void;
  setActiveNoteId: (id: string | null) => void;
  setActiveAiChatId: (id: string | null) => void;
  refreshLibraryCounts: () => Promise<void>;
  flickToAsh: (item: WorkspaceItem) => Promise<void>;
  flickManyToAsh: (items: WorkspaceItem[]) => Promise<void>;
  closeTab: (tabId: string, opts?: { force?: boolean }) => string | void;
  activateTab: (tabId: string) => void;
  closeTabsForPaths: (paths: string[]) => void;
  openHomeTab: () => void;
  openExplorerTab: (relDir?: string, opts?: { newTab?: boolean }) => void;
  openEditorTab: (item: WorkspaceItem, replaceActive?: boolean) => void;
  openModuleTab: (
    kind:
      | "ashtray"
      | "this-pc"
      | "library-documents"
      | "library-pictures"
      | "library-audio"
      | "library-videos"
      | "library-custom",
    libraryFolder?: string
  ) => void;
  openPluginTab: (pluginId: string, state?: unknown) => void;
  setScreen: (screen: "onboarding" | "workspace" | "settings") => void;
  setSettingsPage: (page: SettingsPageId) => void;
  setSettingsSubTab: React.Dispatch<React.SetStateAction<RequestedSubTab | null>>;
  setPendingCloseTabId: (id: string | null) => void;
  pluginEvents: {
    on: (event: string, handler: (payload?: unknown) => void) => () => void;
  };
}

export function useShellNavigation({
  workspaces,
  activeWorkspace,
  activeWorkspaceId,
  activeRelDir,
  items,
  activeTab,
  selectWorkspace,
  setSelectedId,
  wsNavigateToDir,
  wsNavigateUp,
  setActiveMoodboardId,
  setActiveNoteId,
  setActiveAiChatId,
  refreshLibraryCounts,
  flickToAsh,
  flickManyToAsh,
  closeTab,
  activateTab,
  closeTabsForPaths,
  openHomeTab,
  openExplorerTab,
  openEditorTab,
  openModuleTab,
  openPluginTab,
  setScreen,
  setSettingsPage,
  setSettingsSubTab,
  setPendingCloseTabId,
  pluginEvents,
}: UseShellNavigationOptions) {
  const editorSiblingsRef = useRef<Map<string, WorkspaceItem[]>>(new Map());

  const requestCloseTab = useCallback(
    (tabId: string) => {
      const res = closeTab(tabId);
      if (res === "confirm-dirty") {
        activateTab(tabId);
        setPendingCloseTabId(tabId);
      }
    },
    [activateTab, closeTab, setPendingCloseTabId]
  );

  const flickToAshAndSyncTabs = useCallback(
    async (item: WorkspaceItem) => {
      await flickToAsh(item);
      closeTabsForPaths([item.path]);
    },
    [closeTabsForPaths, flickToAsh]
  );

  const flickManyToAshAndSyncTabs = useCallback(
    async (itemsToFlick: WorkspaceItem[]) => {
      await flickManyToAsh(itemsToFlick);
      closeTabsForPaths(itemsToFlick.map((it) => it.path));
    },
    [closeTabsForPaths, flickManyToAsh]
  );

  const navigateToDir = useCallback(
    (rel: string) => {
      setScreen("workspace");
      wsNavigateToDir(rel);
      openExplorerTab(rel);
    },
    [openExplorerTab, setScreen, wsNavigateToDir]
  );

  const navigateUp = useCallback(() => {
    if (!activeRelDir) return;
    const parts = activeRelDir.split("/").filter(Boolean);
    parts.pop();
    const parentRel = parts.join("/");
    wsNavigateUp();
    openExplorerTab(parentRel);
  }, [activeRelDir, openExplorerTab, wsNavigateUp]);

  const openInEditor = useCallback(
    (item: WorkspaceItem, siblings?: WorkspaceItem[], replaceActive = false) => {
      setScreen("workspace");
      if (siblings && siblings.length > 0) {
        editorSiblingsRef.current.set(item.path, siblings);
      } else if (activeTab?.kind === "editor" && activeTab.item) {
        const inherited = editorSiblingsRef.current.get(activeTab.item.path);
        if (inherited) {
          editorSiblingsRef.current.set(item.path, inherited);
        }
      }
      setSelectedId(item.id);
      openEditorTab(item, replaceActive);
    },
    [activeTab, openEditorTab, setScreen, setSelectedId]
  );

  const closeEditor = useCallback(() => {
    if (activeTab?.kind === "editor") {
      requestCloseTab(activeTab.id);
    }
  }, [activeTab, requestCloseTab]);

  const openItem = useCallback(
    (item: WorkspaceItem, siblings?: WorkspaceItem[]) => {
      if (item.category === "folder") {
        navigateToDir(item.relPath);
      } else if (resolveEditorModule(item)) {
        openInEditor(item, siblings);
      } else {
        void openWithDefault(item.path).catch((err) => {
          console.error(err);
          notifyError(`Failed to open "${item.name}"`, err, {
            category: "files",
            source: "PLG.01 Explorer",
          });
        });
      }
    },
    [navigateToDir, openInEditor]
  );

  const openWorkspaceRelPath = useCallback(
    (relPath: string) => {
      const wsId = activeWorkspace?.id;
      if (!wsId) return;
      const normalized = relPath.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
      const existing = items.find(
        (it) => it.relPath.replace(/\\/g, "/") === normalized
      );
      if (existing) {
        openItem(existing);
        return;
      }
      void (async () => {
        try {
          const preview = await readWorkspaceFilePreview(wsId, normalized, 512);
          const item: WorkspaceItem = {
            id: preview.id,
            index: "01",
            name: preview.name,
            ext: preview.ext,
            category: preview.category,
            path: preview.path,
            relPath: preview.relPath,
            sizeBytes: preview.sizeBytes,
            sizeLabel: "",
            modified: preview.modified,
            tags: preview.tags,
            note: preview.note,
            media: preview.media ?? undefined,
          };
          openItem(item);
        } catch (err) {
          console.error("Failed to open workspace file:", err);
          notifyError("Failed to open workspace file", err, {
            category: "files",
            source: "PLG.01 Explorer",
            message: normalized,
          });
        }
      })();
    },
    [activeWorkspace?.id, items, openItem]
  );

  const locateWorkspaceRelPath = useCallback(
    (relPath: string) => {
      const wsId = activeWorkspace?.id;
      if (!wsId) return;
      const normalized = relPath.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
      const lastSlash = normalized.lastIndexOf("/");
      const parentDir = lastSlash >= 0 ? normalized.slice(0, lastSlash) : "";
      navigateToDir(parentDir);
      void (async () => {
        try {
          const preview = await readWorkspaceFilePreview(wsId, normalized, 512);
          window.setTimeout(() => setSelectedId(preview.id), 120);
        } catch (err) {
          console.error("Failed to locate workspace file:", err);
          notifyError("Failed to locate workspace file", err, {
            category: "files",
            source: "PLG.01 Explorer",
            message: normalized,
          });
        }
      })();
    },
    [activeWorkspace?.id, navigateToDir, setSelectedId]
  );

  const revealWorkspaceRelPath = useCallback(
    (relPath: string) => {
      const wsId = activeWorkspace?.id;
      if (!wsId) return;
      const normalized = relPath.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
      void (async () => {
        try {
          const preview = await readWorkspaceFilePreview(wsId, normalized, 512);
          await revealInExplorer(preview.path);
        } catch (err) {
          console.error("Failed to reveal workspace file:", err);
          notifyError("Failed to reveal file in Explorer", err, {
            category: "files",
            source: "PLG.01 Explorer",
            message: normalized,
          });
        }
      })();
    },
    [activeWorkspace?.id]
  );

  const openReceiptPath = useCallback(
    (receiptPath: string, receiptWorkspaceId?: string) => {
      if (!receiptPath) return;
      const targetWs =
        workspaces.find((w) => w.id === receiptWorkspaceId) ?? activeWorkspace;
      if (targetWs) {
        const normRoot = targetWs.path.replace(/\\/g, "/").replace(/\/+$/, "");
        const normFile = receiptPath.replace(/\\/g, "/");
        if (normFile.toLowerCase().startsWith(`${normRoot.toLowerCase()}/`)) {
          const rel = normFile.slice(normRoot.length + 1);
          if (activeWorkspaceId !== targetWs.id) {
            selectWorkspace(targetWs.id);
          }
          openWorkspaceRelPath(rel);
          return;
        }
      }
      void openWithDefault(receiptPath).catch(console.error);
    },
    [workspaces, activeWorkspace, activeWorkspaceId, selectWorkspace, openWorkspaceRelPath]
  );

  useEffect(() => {
    return pluginEvents.on("workspace:open-file-path", (payload) => {
      if (typeof payload === "string") {
        openReceiptPath(payload);
      } else if (payload && typeof payload === "object") {
        const obj = payload as { path?: string; workspaceId?: string };
        if (obj.path) openReceiptPath(obj.path, obj.workspaceId);
      }
    });
  }, [pluginEvents, openReceiptPath]);

  const openHome = useCallback(() => {
    setScreen(workspaces.length > 0 ? "workspace" : "onboarding");
    openHomeTab();
  }, [openHomeTab, setScreen, workspaces.length]);

  const openExplorer = useCallback(() => {
    setScreen(workspaces.length > 0 ? "workspace" : "onboarding");
    openExplorerTab();
  }, [openExplorerTab, setScreen, workspaces.length]);

  const openAshtray = useCallback(() => {
    setScreen("workspace");
    openModuleTab("ashtray");
  }, [openModuleTab, setScreen]);

  const openMoodboard = useCallback(() => {
    setScreen("workspace");
    setActiveMoodboardId(null);
    openPluginTab("moodboard");
  }, [openPluginTab, setActiveMoodboardId, setScreen]);

  const openNotes = useCallback(
    (noteId?: string | null) => {
      setScreen("workspace");
      if (noteId !== undefined) setActiveNoteId(noteId);
      openPluginTab("notes");
    },
    [openPluginTab, setActiveNoteId, setScreen]
  );

  const openAi = useCallback(
    (chatId?: string | null) => {
      setScreen("workspace");
      if (chatId !== undefined) setActiveAiChatId(chatId);
      openPluginTab("ai");
    },
    [openPluginTab, setActiveAiChatId, setScreen]
  );

  const openThisPc = useCallback(() => {
    setScreen("workspace");
    openModuleTab("this-pc");
  }, [openModuleTab, setScreen]);

  const openVault = useCallback(() => {
    setScreen("workspace");
    openPluginTab("vault");
  }, [openPluginTab, setScreen]);

  const openVpn = useCallback(() => {
    setScreen("workspace");
    openPluginTab("vpn");
  }, [openPluginTab, setScreen]);

  const openLibraryBucket = useCallback(
    (bucket: LibraryBucket) => {
      setScreen("workspace");
      if (["documents", "pictures", "audio", "videos"].includes(bucket.toLowerCase())) {
        openModuleTab(
          `library-${bucket.toLowerCase()}` as
            | "library-documents"
            | "library-pictures"
            | "library-audio"
            | "library-videos"
        );
      } else {
        openModuleTab("library-custom", bucket);
      }
      void refreshLibraryCounts();
    },
    [openModuleTab, refreshLibraryCounts, setScreen]
  );

  const openSettings = useCallback(
    (page: SettingsPageId = "appearance", subTab?: string) => {
      setSettingsPage(page);
      if (subTab) {
        setSettingsSubTab((prev) => ({
          page,
          tab: subTab,
          nonce: (prev?.nonce ?? 0) + 1,
        }));
      } else {
        setSettingsSubTab(null);
      }
      setScreen("settings");
    },
    [setScreen, setSettingsPage, setSettingsSubTab]
  );

  return {
    editorSiblingsRef,
    requestCloseTab,
    flickToAshAndSyncTabs,
    flickManyToAshAndSyncTabs,
    navigateToDir,
    navigateUp,
    openInEditor,
    closeEditor,
    openItem,
    openWorkspaceRelPath,
    locateWorkspaceRelPath,
    revealWorkspaceRelPath,
    openReceiptPath,
    openHome,
    openExplorer,
    openAshtray,
    openMoodboard,
    openNotes,
    openAi,
    openThisPc,
    openVault,
    openVpn,
    openLibraryBucket,
    openSettings,
  };
}
