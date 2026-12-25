import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { listen } from "@tauri-apps/api/event";
import { isTauriRuntime } from "./core/ipc";
import { dictionaries } from "./core/i18n";
import {
  dispatchModuleAction,
  dispatchModuleKeyDown,
  dispatchQuickAction,
  getContextActionsFor,
  getDisabledModuleIds,
  getEnabledModules,
  getModuleById,
  getModulesSnapshot,
  getOptionalModuleIds,
  getQuickActions,
  getStatusBarItems,
  getTitleBarActions,
  hydrateDisabledModules,
  resolveEditorModule,
  setModuleEnabled,
  subscribeModules,
} from "./core/registry";
import { loadInstalledPlugins } from "./core/pluginLoader";
import { PluginErrorBoundary } from "./core/components/PluginErrorBoundary";
import { savePreference } from "./modules/preferences/api";
import type {
  ActiveModal,
  LibraryBucket,
  ModuleRuntimeContext,
  WorkspaceItem,
  WorkspaceTab,
} from "./core/types";

// Core Shell Hooks
import { usePreferences } from "./core/hooks/usePreferences";
import { useWorkspace } from "./core/hooks/useWorkspace";
import { useTabs } from "./core/hooks/useTabs";
import { useBackgroundJobs } from "./core/hooks/useBackgroundJobs";
import { useAutoTagQueue } from "./core/hooks/useAutoTagQueue";
import { useDragAndDrop } from "./core/hooks/useDragAndDrop";
import { hydrateExplorerDisplayPrefs } from "./core/hooks/useExplorerDisplayPrefs";

// Core Shell Components
import { TitleBar } from "./core/components/TitleBar";
import { TabBar } from "./core/components/TabBar";
import { OnboardingView } from "./core/components/OnboardingView";
import { NewWorkspaceModal } from "./core/components/NewWorkspaceModal";
import { SettingsView, type SettingsPageId } from "./core/components/SettingsView";
import { Sidebar, hydrateSidebarFromPreferences } from "./core/components/Sidebar";
import { InspectorPane } from "./core/components/InspectorPane";
import type { LibrarySidebarActions } from "./core/components/ExplorerShellHeader";
import { ContextMenu } from "./core/components/ContextMenu";
import { StatusBar } from "./core/components/StatusBar";
import { NotificationCenter } from "./core/components/NotificationCenter";
import {
  hydrateNotifications,
  installGlobalErrorListeners,
  notify,
  notifyError,
  notifyInfo,
  notifySuccess,
  setNotificationWorkspaceContext,
  toggleNotificationCenter,
} from "./core/notifications";
import { CommandPalette, type PaletteItem } from "./core/components/CommandPalette";
import { buildPaletteItems } from "./core/components/buildPaletteItems";
import { AtervesCursor } from "./core/components/AtervesCursor";
import { Button, Modal } from "./core/ui";

// Feature Module Panes & Helpers
import { HomePane } from "./modules/home/HomePane";
import { hydrateHomeFromPreferences } from "./modules/home/api";
import { ExplorerPane } from "./modules/explorer/ExplorerPane";
import { UnlinkedRecordsModal } from "./modules/explorer/UnlinkedRecordsModal";
import {
  openInBrowser,
  openWithDefault,
  readWorkspaceFilePreview,
  revealInExplorer,
  transferWorkspaceItem,
} from "./modules/explorer/api";
import { AshtrayPane } from "./modules/ashtray/AshtrayPane";
import { LibraryPane } from "./modules/library/LibraryPane";
import {
  flickLibraryToAshtray,
  transferPathToLibraryDir,
} from "./modules/library/api";
import { ThisPcPane } from "./modules/this-pc/ThisPcPane";
import {
  transferPathToPcDir,
  transferPcToLibrary,
  transferPcToWorkspace,
} from "./modules/this-pc/api";
import { spawnStickyNote } from "./modules/notes";
import { hydrateNoteColorFromPreferences } from "./modules/notes/colors";
import {
  hydrateCalculatorFromPreferences,
  openFloatingCalculator,
} from "./modules/calculator/store";
import {
  openFloatingFocus,
  setFocusWorkspaceContext,
} from "./modules/focus";
import { hydrateFocusFromPreferences } from "./modules/focus/store";
import { createExpenseWallet, hydrateExpensePrefsFromPreferences, saveExpenseDisplayCurrency } from "./modules/expenses/api";
import { createLibraryRootFolder, listLibraryFolders, removeCustomLibraryFolder } from "./modules/library/api";
import { MiniAudioDeck } from "./modules/audio-player";
import { getAudioDeckState, subscribeAudioDeck } from "./modules/audio-player/store";
import { setCompareItems } from "./modules/compare";
import {
  GIT_CLONE_MODAL_ID,
  GIT_COMMIT_MODAL_ID,
  GIT_IGNORE_MODAL_ID,
  GIT_REMOTE_MODAL_ID,
  getGitStatus,
  gitCheckRemote,
  gitPush,
  type GitStatusDto,
} from "./modules/git";
import {
  getPackageProjectStatus,
  runPackageCommand,
  type PackageManagerId,
  type PackageProjectStatusDto,
} from "./modules/package-runner";
import {
  vpnDisconnect,
  vpnGetRuntimeStatus,
  type VpnRuntimeStatus,
} from "./modules/vpn";
import {
  VAULT_MOVE_MODAL_ID,
  vaultGetStatus,
  vaultImportFile,
  vaultLock,
  type VaultStatus,
} from "./modules/vault";
import { GLOBAL_SEARCH_MODAL_ID } from "./modules/global-search";
import { autoTagWorkspaceItem, inspectAiModel } from "./modules/ai/api";
import { handleSmartPasteEvent } from "./modules/smart-clipboard";
import { recordClipboardEntry } from "./modules/smart-clipboard/historyApi";
import {
  IMAGE_STUDIO_MODAL_ID,
  MEDIA_STUDIO_MODAL_ID,
  runQuickCompress,
} from "./modules/media";
import { probeMedia } from "./modules/media/api";
import { WAIFU2X_MODAL_ID, type Waifu2xDoneEvent } from "./modules/waifu2x";

export function App() {
  const registeredModules = useSyncExternalStore(subscribeModules, getModulesSnapshot);
  const gitEnabled = registeredModules.some((m) => m.id === "git" && m.enabled);
  const pkgEnabled = registeredModules.some((m) => m.id === "package-runner" && m.enabled);
  const aiEnabled = registeredModules.some((m) => m.id === "ai" && m.enabled);
  const notesEnabled = registeredModules.some((m) => m.id === "notes" && m.enabled);
  const calculatorEnabled = registeredModules.some((m) => m.id === "calculator" && m.enabled);
  const focusEnabled = registeredModules.some((m) => m.id === "focus" && m.enabled);
  const expensesEnabled = registeredModules.some((m) => m.id === "expenses" && m.enabled);
  const tasksEnabled = registeredModules.some((m) => m.id === "tasks" && m.enabled);
  const vaultEnabled = registeredModules.some((m) => m.id === "vault" && m.enabled);
  const vpnEnabled = registeredModules.some((m) => m.id === "vpn" && m.enabled);
  const pluginListenersRef = useRef<Map<string, Set<(payload?: unknown) => void>>>(new Map());
  const pluginEvents = useMemo(
    () => ({
      emit: (event: string, payload?: unknown) => {
        const set = pluginListenersRef.current.get(event);
        if (!set) return;
        for (const handler of set) {
          try {
            handler(payload);
          } catch (err) {
            console.error(`[plugin:event:${event}] handler failed:`, err);
          }
        }
      },
      on: (event: string, handler: (payload?: unknown) => void) => {
        let set = pluginListenersRef.current.get(event);
        if (!set) {
          set = new Set();
          pluginListenersRef.current.set(event, set);
        }
        set.add(handler);
        return () => {
          set?.delete(handler);
        };
      },
    }),
    []
  );
  const [screen, setScreen] = useState<"onboarding" | "workspace" | "settings">(
    "workspace"
  );
  const [settingsPage, setSettingsPage] = useState<SettingsPageId>("appearance");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [recentCommandIds, setRecentCommandIds] = useState<string[]>([]);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    item: WorkspaceItem | null;
  } | null>(null);
  const [externalDossier, setExternalDossier] = useState<{ ownerTabId: string; item: WorkspaceItem | null } | null>(null);
  const handleExternalDossierSelection = useCallback((ownerTabId: string, item: WorkspaceItem | null) => {
    setExternalDossier({ ownerTabId, item });
    if (item?.category !== "video") return;
    void probeMedia(item.id, item.path).then((result) => {
      if (!result) return;
      setExternalDossier((current) => current?.ownerTabId === ownerTabId && current.item?.id === item.id
        ? { ...current, item: { ...current.item, media: result.media } }
        : current);
    }).catch((err) => console.info("[inspector] video metadata probe failed:", err));
  }, []);
  const [activeModal, setActiveModal] = useState<ActiveModal | null>(null);
  const [pendingCloseTabId, setPendingCloseTabId] = useState<string | null>(null);
  const [librarySidebarActions, setLibrarySidebarActions] = useState<LibrarySidebarActions | null>(null);
  const [newWorkspaceModalOpen, setNewWorkspaceModalOpen] = useState(false);
  const [unlinkedModalOpen, setUnlinkedModalOpen] = useState(false);
  const [onboardingInitialStep, setOnboardingInitialStep] = useState<
    "root" | "workspace" | undefined
  >(undefined);

  const prefs = usePreferences();
  const handleLoadedPreferences = useCallback(
    (loaded: Record<string, string>) => {
      prefs.applyLoadedPreferences(loaded);
      hydrateCalculatorFromPreferences(loaded);
      hydrateFocusFromPreferences(loaded);
      hydrateExpensePrefsFromPreferences(loaded);
      hydrateHomeFromPreferences(loaded);
      hydrateNoteColorFromPreferences(loaded);
      hydrateSidebarFromPreferences(loaded);
      hydrateExplorerDisplayPrefs(loaded);
      if (loaded.disabledPlugins) {
        try {
          const parsed = JSON.parse(loaded.disabledPlugins);
          if (Array.isArray(parsed)) {
            hydrateDisabledModules(parsed.filter((id): id is string => typeof id === "string"));
          }
        } catch {
          /* ignore malformed disabledPlugins */
        }
      } else {
        hydrateDisabledModules(getOptionalModuleIds());
      }
    },
    [prefs.applyLoadedPreferences]
  );

  const ws = useWorkspace({
    applyLoadedPreferences: handleLoadedPreferences,
    setScreen,
  });

  useEffect(() => {
    if (!ws.hydrated || !ws.rootStatus.configured) return;
    void loadInstalledPlugins();
  }, [ws.hydrated, ws.rootStatus.configured, ws.rootStatus.rootDir]);

  const tabState = useTabs(ws.activeWorkspaceId, ws.hydrated);

  const [thisPcRevision, setThisPcRevision] = useState(0);
  const bumpThisPc = useCallback(() => setThisPcRevision((v) => v + 1), []);

  useEffect(() => {
    const onOpenUnlinked = () => setUnlinkedModalOpen(true);
    window.addEventListener("aterves:open-unlinked-modal", onOpenUnlinked);
    return () => {
      window.removeEventListener("aterves:open-unlinked-modal", onOpenUnlinked);
    };
  }, []);

  const activeTab = tabState.activeTab;
  const focusedTab = activeTab;
  const activePluginId = activeTab?.kind === "plugin" ? activeTab.pluginId ?? null : null;
  const explorerOpen = focusedTab?.kind === "explorer";
  const homeOpen = activeTab?.kind === "home";
  const aiOpen = activePluginId === "ai";
  const notesOpen = activePluginId === "notes";
  const moodboardOpen = activePluginId === "moodboard";
  const downloadsOpen = activePluginId === "downloads";
  const thisPcOpen = activeTab?.kind === "this-pc";
  const vaultOpen = activePluginId === "vault";
  const activeLibraryBucket: LibraryBucket | null =
    activeTab?.kind === "library-documents"
      ? "documents"
      : activeTab?.kind === "library-pictures"
      ? "pictures"
      : activeTab?.kind === "library-audio"
      ? "audio"
      : activeTab?.kind === "library-videos"
      ? "videos"
      : activeTab?.kind === "library-custom" ? activeTab.libraryFolder ?? null : null;
  const [libraryFolders, setLibraryFolders] = useState<string[]>(["Documents", "Pictures", "Audio", "Videos"]);
  useEffect(() => {
    if (!ws.hydrated || !ws.rootStatus.configured) return;
    void listLibraryFolders().then(setLibraryFolders).catch(console.error);
  }, [ws.hydrated, ws.rootStatus.rootDir, ws.rootStatus.configured]);
  const addLibraryFolder = useCallback(async (name: string) => {
    const folder = await createLibraryRootFolder(name);
    setLibraryFolders((current) => current.includes(folder) ? current : [...current, folder].sort());
    ws.bumpLibrary();
    return folder;
  }, [ws.bumpLibrary]);
  const removeLibraryFolder = useCallback(async (name: string) => {
    await removeCustomLibraryFolder(name, ws.activeWorkspaceId);
    setLibraryFolders((current) => current.filter((folder) => folder.toLowerCase() !== name.toLowerCase()));
    const deletedTabs = tabState.tabs.filter(
      (tab) => tab.kind === "library-custom" && tab.libraryFolder?.toLowerCase() === name.toLowerCase()
    );
    for (const tab of deletedTabs) tabState.closeTab(tab.id, { force: true });
    if (activeTab?.kind === "library-custom" && activeTab.libraryFolder?.toLowerCase() === name.toLowerCase()) {
      setScreen("workspace");
      tabState.openExplorerTab("");
    }
    await ws.refreshCurrent();
    ws.bumpLibrary();
  }, [activeTab, tabState.tabs, tabState.closeTab, tabState.openExplorerTab, ws.activeWorkspaceId, ws.bumpLibrary, ws.refreshCurrent, setScreen]);
  const calculatorOpen = activePluginId === "calculator";
  const focusOpen = activePluginId === "focus";
  const expensesOpen = activePluginId === "expenses";
  const compareOpen = activePluginId === "compare";
  const tasksOpen = activePluginId === "tasks";
  const storageOpen = activePluginId === "storage";
  const gitOpen = activePluginId === "git";
  const swatchesOpen = activePluginId === "swatches";
  const bookmarksOpen = activePluginId === "bookmarks";
  const devToolsOpen = activePluginId === "devtools";
  const vpnOpen = activePluginId === "vpn";
  const youtubeOpen = activePluginId === "youtube";
  const ashtrayOpen = activeTab?.kind === "ashtray";
  const audioDeck = useSyncExternalStore(subscribeAudioDeck, getAudioDeckState);
  const [expensesRefreshTick, setExpensesRefreshTick] = useState(0);
  const [tasksRefreshTick, setTasksRefreshTick] = useState(0);
  const [gitStatus, setGitStatus] = useState<GitStatusDto | null>(null);
  const [pkgStatus, setPkgStatus] = useState<PackageProjectStatusDto | null>(null);
  const [vaultStatus, setVaultStatus] = useState<VaultStatus | null>(null);
  const [vaultRefreshTick, setVaultRefreshTick] = useState(0);
  const [vpnStatus, setVpnStatus] = useState<VpnRuntimeStatus | null>(null);
  const editingItem = activeTab?.kind === "editor" ? activeTab.item ?? null : null;
  const editingItemId = editingItem?.id ?? null;

  useEffect(() => {
    setFocusWorkspaceContext(ws.activeWorkspaceId);
    setNotificationWorkspaceContext(ws.activeWorkspaceId);
  }, [ws.activeWorkspaceId]);

  useEffect(() => {
    installGlobalErrorListeners();
  }, []);

  useEffect(() => {
    if (!ws.hydrated) return;
    void hydrateNotifications();
  }, [ws.hydrated, ws.rootStatus.rootDir]);

  // Keep Vault status synced (initial boot, root switch, and auto-lock check while unlocked)
  useEffect(() => {
    if (!vaultEnabled) {
      setVaultStatus(null);
      return;
    }
    let active = true;
    void vaultGetStatus()
      .then((s) => {
        if (active) setVaultStatus(s);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [ws.rootStatus.rootDir, vaultEnabled]);

  useEffect(() => {
    if (!vaultEnabled || !vaultStatus?.unlocked) return;
    const timer = window.setInterval(() => {
      void vaultGetStatus()
        .then((s) => setVaultStatus(s))
        .catch(() => {});
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [vaultEnabled, vaultStatus?.unlocked]);

  // Keep VPN runtime status synced on boot and while a tunnel is active
  useEffect(() => {
    if (!vpnEnabled) {
      setVpnStatus(null);
      return;
    }
    let active = true;
    void vpnGetRuntimeStatus()
      .then((s) => {
        if (active) setVpnStatus(s);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [ws.rootStatus.rootDir, vpnEnabled]);

  useEffect(() => {
    if (!vpnEnabled || !vpnStatus || vpnStatus.connectionState === "disconnected" || vpnOpen) return;
    const timer = window.setInterval(() => {
      void vpnGetRuntimeStatus()
        .then((s) => setVpnStatus(s))
        .catch(() => {});
    }, 3000);
    return () => window.clearInterval(timer);
  }, [vpnEnabled, vpnStatus?.connectionState, vpnOpen]);

  // Refresh local-only Git status for the currently open folder (detects nested repos; never runs git fetch)
  const refreshGitStatus = useCallback(async () => {
    if (!gitEnabled || !ws.activeWorkspaceId) {
      setGitStatus(null);
      return;
    }
    try {
      const st = await getGitStatus(ws.activeWorkspaceId, ws.activeRelDir);
      setGitStatus(st.isRepo ? st : null);
    } catch {
      setGitStatus(null);
    }
  }, [gitEnabled, ws.activeWorkspaceId, ws.activeRelDir]);

  useEffect(() => {
    if (!gitEnabled || !ws.activeWorkspaceId || screen !== "workspace") {
      setGitStatus(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void getGitStatus(ws.activeWorkspaceId, ws.activeRelDir)
        .then((st) => {
          if (!cancelled) setGitStatus(st.isRepo ? st : null);
        })
        .catch(() => {
          if (!cancelled) setGitStatus(null);
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [gitEnabled, ws.activeWorkspaceId, ws.activeRelDir, ws.items.length, screen]);

  const refreshPackageStatus = useCallback(async () => {
    if (!pkgEnabled || !ws.activeWorkspaceId) {
      setPkgStatus(null);
      return;
    }
    try {
      const st = await getPackageProjectStatus(ws.activeWorkspaceId, ws.activeRelDir);
      setPkgStatus(st.isProject ? st : null);
    } catch {
      setPkgStatus(null);
    }
  }, [pkgEnabled, ws.activeWorkspaceId, ws.activeRelDir]);

  useEffect(() => {
    if (!pkgEnabled || !ws.activeWorkspaceId || screen !== "workspace") {
      setPkgStatus(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void getPackageProjectStatus(ws.activeWorkspaceId, ws.activeRelDir)
        .then((st) => {
          if (!cancelled) {
            setPkgStatus(st.isProject ? st : null);
          }
        })
        .catch((err) => {
          console.warn("[package-runner] status check failed:", err);
          if (!cancelled) setPkgStatus(null);
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [pkgEnabled, ws.activeWorkspaceId, ws.activeRelDir, ws.items.length, screen]);

  const handleRunPackageScript = useCallback(
    async (script: string, overridePm?: PackageManagerId) => {
      if (!pkgEnabled || !ws.activeWorkspaceId) return;
      const cmd = await runPackageCommand(
        ws.activeWorkspaceId,
        ws.activeRelDir,
        "run",
        script,
        overridePm
      );
      notifySuccess(`Launched "${cmd}"`, {
        category: "system",
        source: "Package Runner",
        workspaceId: ws.activeWorkspaceId,
        message: "Opened in OS terminal.",
      });
    },
    [pkgEnabled, ws.activeWorkspaceId, ws.activeRelDir]
  );

  const handleInstallPackageDeps = useCallback(
    async (overridePm?: PackageManagerId) => {
      if (!pkgEnabled || !ws.activeWorkspaceId) return;
      const cmd = await runPackageCommand(
        ws.activeWorkspaceId,
        ws.activeRelDir,
        "install",
        undefined,
        overridePm
      );
      notifySuccess(`Launched "${cmd}"`, {
        category: "system",
        source: "Package Runner",
        workspaceId: ws.activeWorkspaceId,
        message: "Opened in OS terminal. Refresh after install completes.",
      });
    },
    [pkgEnabled, ws.activeWorkspaceId, ws.activeRelDir]
  );

  const handleCheckGitRemote = useCallback(async () => {
    if (!gitEnabled || !ws.activeWorkspaceId || !gitStatus?.isRepo) return;
    const st = await gitCheckRemote(ws.activeWorkspaceId, ws.activeRelDir);
    setGitStatus(st.isRepo ? st : null);
    const msg =
      st.syncState === "synced"
        ? "Up to date with remote"
        : st.syncState === "ahead"
        ? `Ahead by ${st.ahead} commit${st.ahead === 1 ? "" : "s"}`
        : st.syncState === "behind"
        ? `Behind by ${st.behind} commit${st.behind === 1 ? "" : "s"}`
        : st.syncState === "diverged"
        ? `Diverged (↑${st.ahead} ↓${st.behind})`
        : st.syncState === "no_upstream"
        ? "No upstream branch configured"
        : "No remote configured";
    notifyInfo(`Remote checked · ${st.branch || "HEAD"}`, {
      category: "system",
      source: "Git",
      workspaceId: ws.activeWorkspaceId,
      message: msg,
    });
  }, [gitEnabled, ws.activeWorkspaceId, ws.activeRelDir, gitStatus?.isRepo]);

  const handlePushGit = useCallback(
    async (setUpstream = false) => {
      if (!gitEnabled || !ws.activeWorkspaceId || !gitStatus?.isRepo) return;
      const res = await gitPush(ws.activeWorkspaceId, setUpstream, ws.activeRelDir);
      setGitStatus(res.status.isRepo ? res.status : null);
      notifySuccess("Pushed to remote", {
        category: "system",
        source: "Git",
        workspaceId: ws.activeWorkspaceId,
        message: res.output,
      });
    },
    [gitEnabled, ws.activeWorkspaceId, ws.activeRelDir, gitStatus?.isRepo]
  );

  const openGitIgnoreModal = useCallback(() => {
    if (!gitEnabled || !gitStatus?.isRepo) return;
    setActiveModal({ id: GIT_IGNORE_MODAL_ID });
  }, [gitEnabled, gitStatus?.isRepo]);

  const openGitCloneModal = useCallback(() => {
    if (!gitEnabled) return;
    setActiveModal({ id: GIT_CLONE_MODAL_ID });
  }, [gitEnabled]);

  useEffect(() => {
    const offs = [
      pluginEvents.on("git:status-changed", (payload) => {
        if (payload && typeof payload === "object") {
          setGitStatus(payload as GitStatusDto);
        }
      }),
      pluginEvents.on("git:refresh-status", () => {
        void refreshGitStatus();
      }),
      pluginEvents.on("git:check-remote", () => {
        void handleCheckGitRemote().catch((err) => {
          notifyError("Remote check failed", err, {
            category: "system",
            source: "Git",
            workspaceId: ws.activeWorkspaceId,
          });
        });
      }),
      pluginEvents.on("git:push", () => {
        const needsUpstream = Boolean(gitStatus?.hasRemote && !gitStatus.upstream);
        void handlePushGit(needsUpstream).catch((err) => {
          notifyError("Git push failed", err, {
            category: "system",
            source: "Git",
            workspaceId: ws.activeWorkspaceId,
          });
        });
      }),
      pluginEvents.on("git:workspace-cloned", (payload) => {
        if (payload && typeof payload === "object") {
          void ws.registerExistingWorkspace(payload as typeof ws.workspaces[number]);
        }
      }),
      pluginEvents.on("package-runner:install", () => {
        void handleInstallPackageDeps().catch((err) => {
          notifyError("Install launch failed", err, {
            category: "system",
            source: "Package Runner",
            workspaceId: ws.activeWorkspaceId,
          });
        });
      }),
    ];
    return () => {
      for (const off of offs) off();
    };
  }, [
    pluginEvents,
    refreshGitStatus,
    handleCheckGitRemote,
    handlePushGit,
    handleInstallPackageDeps,
    gitStatus?.hasRemote,
    gitStatus?.upstream,
    ws.activeWorkspaceId,
    ws.registerExistingWorkspace,
  ]);

  const gitFileBadges = useMemo(() => {
    if (!gitEnabled || !gitStatus?.isRepo || gitStatus.files.length === 0) return undefined;
    const map: Record<string, string> = {};
    for (const f of gitStatus.files) {
      map[f.relPath] = f.badge;
    }
    return map;
  }, [gitEnabled, gitStatus]);

  // Keep open editor tabs' metadata in sync with refreshed directory items
  useEffect(() => {
    tabState.syncWorkspaceItems(ws.items);
  }, [ws.items, tabState.syncWorkspaceItems]);

  // Sync active Explorer tab's folder with workspace directory
  useEffect(() => {
    if (activeTab?.kind === "explorer") {
      const targetDir = activeTab.relDir ?? "";
      if (targetDir !== ws.activeRelDir) {
        ws.navigateToDir(targetDir);
      }
    }
  }, [activeTab?.id, activeTab?.kind, activeTab?.relDir, ws.activeRelDir, ws.navigateToDir]);

  const requestCloseTab = useCallback(
    (tabId: string) => {
      const res = tabState.closeTab(tabId);
      if (res === "confirm-dirty") {
        tabState.activateTab(tabId);
        setPendingCloseTabId(tabId);
      }
    },
    [tabState.closeTab, tabState.activateTab]
  );

  const flickToAshAndSyncTabs = useCallback(
    async (item: WorkspaceItem) => {
      await ws.flickToAsh(item);
      tabState.closeTabsForPaths([item.path]);
    },
    [ws.flickToAsh, tabState.closeTabsForPaths]
  );

  const flickManyToAshAndSyncTabs = useCallback(
    async (itemsToFlick: WorkspaceItem[]) => {
      await ws.flickManyToAsh(itemsToFlick);
      tabState.closeTabsForPaths(itemsToFlick.map((it) => it.path));
    },
    [ws.flickManyToAsh, tabState.closeTabsForPaths]
  );

  const { reportJob } = useBackgroundJobs(() => {
    void ws.refreshCurrent();
  });

  const notifyVaultChanged = useCallback(() => {
    setVaultRefreshTick((v) => v + 1);
  }, []);

  const moveItemsToVault = useCallback(
    async (itemsToVault: WorkspaceItem[], copyMode = false) => {
      const files = itemsToVault.filter((it) => it.category !== "folder");
      if (files.length === 0) return;

      const status = await vaultGetStatus();
      setVaultStatus(status);
      if (!status.initialized || !status.unlocked) {
        setContextMenu(null);
        setActiveModal({
          id: VAULT_MOVE_MODAL_ID,
          payload: { items: files, copyMode },
        });
        return;
      }

      const jobId = `vault-move-${Date.now()}`;
      const verb = copyMode ? "Encrypting copy" : "Moving";
      reportJob({
        id: jobId,
        moduleId: "vault",
        label: `${verb} to Vault`,
        targetFile:
          files.length === 1 ? files[0].name : `${files.length} files`,
        progress: 15,
        status: "running",
      });

      try {
        for (let i = 0; i < files.length; i += 1) {
          const f = files[i];
          await vaultImportFile({
            sourcePath: f.path,
            workspaceId: ws.activeWorkspaceId,
            title: f.name,
            notes: f.note || undefined,
            tags: f.tags.length > 0 ? f.tags : undefined,
            deleteOriginal: !copyMode,
          });
          reportJob({
            id: jobId,
            moduleId: "vault",
            label: `${verb} to Vault`,
            targetFile: f.name,
            progress: Math.round(((i + 1) / files.length) * 95),
            status: "running",
          });
        }

        if (!copyMode) {
          tabState.closeTabsForPaths(files.map((f) => f.path));
          await ws.refreshCurrent();
        }
        const fresh = await vaultGetStatus();
        setVaultStatus(fresh);
        setVaultRefreshTick((v) => v + 1);

        reportJob({
          id: jobId,
          moduleId: "vault",
          label: copyMode ? "Copied to Vault" : "Moved to Vault",
          targetFile:
            files.length === 1 ? files[0].name : `${files.length} files`,
          progress: 100,
          status: "done",
          detail: "Encrypted with XChaCha20-Poly1305",
        });
      } catch (err) {
        reportJob({
          id: jobId,
          moduleId: "vault",
          label: "Vault import failed",
          targetFile:
            files.length === 1 ? files[0].name : `${files.length} files`,
          progress: 100,
          status: "error",
          detail: err instanceof Error ? err.message : String(err),
        });
      }
    },
    [
      reportJob,
      tabState.closeTabsForPaths,
      ws.activeWorkspaceId,
      ws.refreshCurrent,
    ]
  );

  const { dragState, startDrag } = useDragAndDrop({
    onDropAshtray: (items, meta) => {
      if (meta.sourceKind === "library" && meta.sourceBucket) {
        const bucket = meta.sourceBucket;
        void (async () => {
          for (const it of items) {
            try {
              await flickLibraryToAshtray(bucket, it.relPath, ws.activeWorkspaceId || null);
            } catch (err) {
              console.error("Failed to flick library item to ashtray:", err);
            }
          }
          tabState.closeTabsForPaths(items.map((it) => it.path));
          ws.bumpLibrary();
          await ws.refreshCurrent();
        })();
        return;
      }
      void flickManyToAshAndSyncTabs(items);
    },
    onDropFolder: (items, targetRelDir, copyMode, meta) => {
      if (meta.sourceKind === "workspace") {
        void ws.moveOrCopyItems(items, targetRelDir, copyMode);
        return;
      }
      if (!ws.activeWorkspaceId) return;
      void (async () => {
        await ws.runWithBatchGuard(async () => {
          for (const it of items) {
            try {
              await transferPcToWorkspace(
                it.path,
                ws.activeWorkspaceId,
                targetRelDir,
                copyMode,
                "rename"
              );
            } catch (err) {
              console.error("Failed to drop item into workspace folder:", err);
              notifyError(`Failed to transfer "${it.name}"`, err, {
                category: "files",
                source: "Drag & Drop",
              });
            }
          }
        });
        if (!copyMode) {
          tabState.closeTabsForPaths(items.map((it) => it.path));
        }
        await ws.refreshDirectoryAndTree(ws.activeWorkspaceId, ws.activeRelDir);
        if (meta.sourceKind === "library") ws.bumpLibrary();
        if (meta.sourceKind === "this-pc") bumpThisPc();
      })();
    },
    onDropLibrary: (items, bucket, copyMode, meta) => {
      if (meta.sourceKind === "workspace") {
        void ws.sendItemsToLibrary(items, bucket, copyMode).then(() => {
          if (!copyMode) {
            tabState.closeTabsForPaths(items.map((it) => it.path));
          }
        });
        return;
      }
      void (async () => {
        for (const it of items) {
          try {
            if (meta.sourceKind === "this-pc") {
              await transferPcToLibrary(it.path, bucket, copyMode);
            } else {
              await transferPathToLibraryDir(it.path, bucket, "", copyMode, "rename");
            }
          } catch (err) {
            console.error("Failed to drop item into library bucket:", err);
            notifyError(`Failed to transfer "${it.name}" to Library`, err, {
              category: "files",
              source: "Drag & Drop",
            });
          }
        }
        if (!copyMode) {
          tabState.closeTabsForPaths(items.map((it) => it.path));
        }
        ws.bumpLibrary();
        if (meta.sourceKind === "this-pc") bumpThisPc();
      })();
    },
    onDropLibraryFolder: (items, bucket, targetRelDir, copyMode, meta) => {
      void (async () => {
        await ws.runWithBatchGuard(async () => {
          for (const it of items) {
            try {
              await transferPathToLibraryDir(it.path, bucket, targetRelDir, copyMode, "rename");
            } catch (err) {
              console.error("Failed to drop item into library subfolder:", err);
              notifyError(`Failed to transfer "${it.name}"`, err, {
                category: "files",
                source: "Drag & Drop",
              });
            }
          }
        });
        if (!copyMode) {
          tabState.closeTabsForPaths(items.map((it) => it.path));
        }
        ws.bumpLibrary();
        if (meta.sourceKind === "workspace" && ws.activeWorkspaceId) {
          await ws.refreshDirectoryAndTree(ws.activeWorkspaceId, ws.activeRelDir);
        }
        if (meta.sourceKind === "this-pc") bumpThisPc();
      })();
    },
    onDropPcFolder: (items, targetDirPath, copyMode, meta) => {
      void (async () => {
        await ws.runWithBatchGuard(async () => {
          for (const it of items) {
            try {
              await transferPathToPcDir(it.path, targetDirPath, copyMode, "rename");
            } catch (err) {
              console.error("Failed to drop item into PC folder:", err);
              notifyError(`Failed to transfer "${it.name}"`, err, {
                category: "files",
                source: "Drag & Drop",
              });
            }
          }
        });
        if (!copyMode) {
          tabState.closeTabsForPaths(items.map((it) => it.path));
        }
        bumpThisPc();
        if (meta.sourceKind === "library") ws.bumpLibrary();
        if (meta.sourceKind === "workspace" && ws.activeWorkspaceId) {
          await ws.refreshDirectoryAndTree(ws.activeWorkspaceId, ws.activeRelDir);
        }
      })();
    },
    onDropVault: (items, copyMode, meta) => {
      void moveItemsToVault(items, copyMode).then(() => {
        if (!copyMode) {
          if (meta.sourceKind === "library") ws.bumpLibrary();
          if (meta.sourceKind === "this-pc") bumpThisPc();
        }
      });
    },
  });

  const t = dictionaries[prefs.locale];

  const navigateToDir = useCallback(
    (rel: string) => {
      setScreen("workspace");
      ws.navigateToDir(rel);
      tabState.openExplorerTab(rel);
    },
    [ws.navigateToDir, tabState.openExplorerTab]
  );

  const navigateUp = useCallback(() => {
    if (!ws.activeRelDir) return;
    const parts = ws.activeRelDir.split("/").filter(Boolean);
    parts.pop();
    const parentRel = parts.join("/");
    ws.navigateUp();
    tabState.openExplorerTab(parentRel);
  }, [ws.activeRelDir, ws.navigateUp, tabState.openExplorerTab]);

  const editorSiblingsRef = useRef<Map<string, WorkspaceItem[]>>(new Map());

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
      ws.setSelectedId(item.id);
      tabState.openEditorTab(item, replaceActive);
    },
    [activeTab, ws.setSelectedId, tabState.openEditorTab]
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
      const wsId = ws.activeWorkspace?.id;
      if (!wsId) return;
      const normalized = relPath.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
      const existing = ws.items.find(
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
    [ws.activeWorkspace?.id, ws.items, openItem]
  );

  const locateWorkspaceRelPath = useCallback(
    (relPath: string) => {
      const wsId = ws.activeWorkspace?.id;
      if (!wsId) return;
      const normalized = relPath.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
      const lastSlash = normalized.lastIndexOf("/");
      const parentDir = lastSlash >= 0 ? normalized.slice(0, lastSlash) : "";
      navigateToDir(parentDir);
      void (async () => {
        try {
          const preview = await readWorkspaceFilePreview(wsId, normalized, 512);
          window.setTimeout(() => {
            ws.setSelectedId(preview.id);
          }, 120);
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
    [ws.activeWorkspace?.id, ws.setSelectedId, navigateToDir]
  );

  const revealWorkspaceRelPath = useCallback(
    (relPath: string) => {
      const wsId = ws.activeWorkspace?.id;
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
    [ws.activeWorkspace?.id]
  );

  const openModal = useCallback((id: string, payload?: unknown) => {
    setContextMenu(null);
    setActiveModal({ id, payload });
  }, []);

  const closeModal = useCallback(() => {
    setActiveModal(null);
  }, []);

  const openYoutube = useCallback(() => {
    setScreen("workspace");
    tabState.openPluginTab("youtube");
  }, [tabState.openPluginTab]);

  const openAshtray = useCallback(() => {
    setScreen("workspace");
    tabState.openModuleTab("ashtray");
  }, [tabState.openModuleTab]);

  const openMoodboard = useCallback(() => {
    setScreen("workspace");
    ws.setActiveMoodboardId(null);
    tabState.openPluginTab("moodboard");
  }, [ws.setActiveMoodboardId, tabState.openPluginTab]);

  const openNotes = useCallback(
    (noteId?: string | null) => {
      setScreen("workspace");
      if (noteId !== undefined) {
        ws.setActiveNoteId(noteId);
      }
      tabState.openPluginTab("notes");
    },
    [ws.setActiveNoteId, tabState.openPluginTab]
  );

  const openAi = useCallback(
    (chatId?: string | null) => {
      setScreen("workspace");
      if (chatId !== undefined) {
        ws.setActiveAiChatId(chatId);
      }
      tabState.openPluginTab("ai");
    },
    [ws.setActiveAiChatId, tabState.openPluginTab]
  );

  const openThisPc = useCallback(() => {
    setScreen("workspace");
    tabState.openModuleTab("this-pc");
  }, [tabState.openModuleTab]);

  const openVault = useCallback(() => {
    setScreen("workspace");
    tabState.openPluginTab("vault");
  }, [tabState.openPluginTab]);

  const lockVault = useCallback(() => {
    void vaultLock()
      .then((s) => {
        setVaultStatus(s);
        notifyInfo("Vault locked", {
          category: "vault",
          source: "PLG.31 Vault",
          message: "Encryption key wiped from memory.",
        });
      })
      .catch((err) => {
        notifyError("Failed to lock Vault", err, {
          category: "vault",
          source: "PLG.31 Vault",
        });
      });
  }, []);

  const openLibraryBucket = useCallback(
    (bucket: LibraryBucket) => {
      setScreen("workspace");
      if (["documents", "pictures", "audio", "videos"].includes(bucket.toLowerCase())) {
        tabState.openModuleTab(`library-${bucket.toLowerCase()}` as "library-documents" | "library-pictures" | "library-audio" | "library-videos");
      } else {
        tabState.openModuleTab("library-custom", bucket);
      }
      void ws.refreshLibraryCounts();
    },
    [tabState.openModuleTab, ws.refreshLibraryCounts]
  );

  const openCalculator = useCallback(() => {
    setScreen("workspace");
    tabState.openPluginTab("calculator");
  }, [tabState.openPluginTab]);

  const openFocus = useCallback(() => {
    setScreen("workspace");
    tabState.openPluginTab("focus");
  }, [tabState.openPluginTab]);

  const openExpenses = useCallback(() => {
    setScreen("workspace");
    tabState.openPluginTab("expenses");
  }, [tabState.openPluginTab]);

  const openCompare = useCallback(() => {
    setScreen("workspace");
    tabState.openPluginTab("compare");
  }, [tabState.openPluginTab]);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let cancelled = false;
    let unlisten: (() => void) | undefined;

    const toImageItem = (pathStr: string): WorkspaceItem => {
      const existing = ws.items.find((it) => it.path === pathStr);
      if (existing) return existing;
      const normalized = pathStr.replace(/\\/g, "/");
      const name = normalized.split("/").pop() || "image.png";
      const dot = name.lastIndexOf(".");
      const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : "png";
      return {
        id: `w2x:${pathStr}`,
        index: "00",
        name,
        ext,
        category: "image",
        path: pathStr,
        relPath: name,
        sizeBytes: 0,
        sizeLabel: "",
        modified: "",
        tags: [],
        note: "",
      };
    };

    void listen<Waifu2xDoneEvent>("aterves://waifu2x-done", (event) => {
      const payload = event.payload;
      if (!payload?.outputPath) return;
      const outItem = toImageItem(payload.outputPath);
      const inItem = toImageItem(payload.inputPath);
      notify({
        level: "success",
        category: "media",
        source: "waifu2x",
        title: `Enlarged ${payload.scale}× · ${outItem.name}`,
        message: payload.model,
        actions: [
          {
            label: "Compare",
            accent: true,
            run: () => {
              setCompareItems(inItem, outItem);
              openCompare();
            },
          },
          {
            label: "Open",
            run: () => {
              openInEditor(outItem);
            },
          },
        ],
      });
    }).then((fn) => {
      if (cancelled) {
        fn();
      } else {
        unlisten = fn;
      }
    });

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [openCompare, openInEditor, ws.items]);

  const openTasks = useCallback(() => {
    setScreen("workspace");
    tabState.openPluginTab("tasks");
  }, [tabState.openPluginTab]);

  const openStorage = useCallback(() => {
    setScreen("workspace");
    tabState.openPluginTab("storage");
  }, [tabState.openPluginTab]);

  const openGit = useCallback(() => {
    setScreen("workspace");
    tabState.openPluginTab("git");
  }, [tabState.openPluginTab]);

  const openSwatches = useCallback(() => {
    setScreen("workspace");
    tabState.openPluginTab("swatches");
  }, [tabState.openPluginTab]);

  const openBookmarks = useCallback(() => {
    setScreen("workspace");
    tabState.openPluginTab("bookmarks");
  }, [tabState.openPluginTab]);

  const openDevTools = useCallback(() => {
    setScreen("workspace");
    tabState.openPluginTab("devtools");
  }, [tabState.openPluginTab]);

  const openVpn = useCallback(() => {
    setScreen("workspace");
    tabState.openPluginTab("vpn");
  }, [tabState.openPluginTab]);

  const disconnectVpn = useCallback(() => {
    void vpnDisconnect(null)
      .then((next) => {
        setVpnStatus(next);
        notifyInfo("VPN disconnected", {
          category: "vpn",
          source: "PLG.33 VPN",
        });
      })
      .catch((err) => {
        console.error(err);
        notifyError("Failed to disconnect VPN", err, {
          category: "vpn",
          source: "PLG.33 VPN",
        });
      });
  }, []);

  const notifyExpensesChanged = useCallback(() => {
    setExpensesRefreshTick((v) => v + 1);
  }, []);

  const openReceiptPath = useCallback(
    (receiptPath: string, receiptWorkspaceId?: string) => {
      if (!receiptPath) return;
      const targetWs =
        ws.workspaces.find((w) => w.id === receiptWorkspaceId) ?? ws.activeWorkspace;
      if (targetWs) {
        const normRoot = targetWs.path.replace(/\\/g, "/").replace(/\/+$/, "");
        const normFile = receiptPath.replace(/\\/g, "/");
        if (normFile.toLowerCase().startsWith(`${normRoot.toLowerCase()}/`)) {
          const rel = normFile.slice(normRoot.length + 1);
          if (ws.activeWorkspaceId !== targetWs.id) {
            ws.selectWorkspace(targetWs.id);
          }
          openWorkspaceRelPath(rel);
          return;
        }
      }
      void openWithDefault(receiptPath).catch(console.error);
    },
    [ws.workspaces, ws.activeWorkspace, ws.activeWorkspaceId, ws.selectWorkspace, openWorkspaceRelPath]
  );

  const openHome = useCallback(() => {
    setScreen(ws.workspaces.length > 0 ? "workspace" : "onboarding");
    tabState.openHomeTab();
  }, [ws.workspaces.length, tabState.openHomeTab]);

  const openExplorer = useCallback(() => {
    setScreen(ws.workspaces.length > 0 ? "workspace" : "onboarding");
    tabState.openExplorerTab();
  }, [ws.workspaces.length, tabState.openExplorerTab]);

  const openSettings = useCallback((page: SettingsPageId = "appearance") => {
    setSettingsPage(page);
    setScreen("settings");
  }, []);

  const [aiSupportsVision, setAiSupportsVision] = useState(false);
  const [aiAutoTaggingId, setAiAutoTaggingId] = useState<string | null>(null);
  const [aiChatStreaming, setAiChatStreaming] = useState(false);

  const handleAutoTagItemUpdated = useCallback(
    (
      itemId: string,
      patch: Partial<
        Pick<WorkspaceItem, "tags" | "note" | "aiTagStatus" | "aiTagError" | "aiTagAttempts">
      >
    ) => {
      ws.setItems((prev) =>
        prev.map((it) => (it.id === itemId ? { ...it, ...patch } : it))
      );
    },
    [ws.setItems]
  );

  const autoTagQueue = useAutoTagQueue({
    workspace: ws.activeWorkspace,
    aiSettings: prefs.aiSettings,
    aiSupportsVision,
    aiChatBusy: aiChatStreaming,
    onItemUpdated: handleAutoTagItemUpdated,
  });

  useEffect(() => {
    const model = prefs.aiSettings.defaultModel.trim();
    if (!model) {
      setAiSupportsVision(false);
      return;
    }
    let cancelled = false;
    void inspectAiModel(
      prefs.aiSettings.baseUrl,
      prefs.aiSettings.apiKey,
      prefs.aiSettings.providerMode,
      model
    ).then((caps) => {
      if (!cancelled) setAiSupportsVision(caps.vision);
    });
    return () => {
      cancelled = true;
    };
  }, [
    prefs.aiSettings.baseUrl,
    prefs.aiSettings.apiKey,
    prefs.aiSettings.providerMode,
    prefs.aiSettings.defaultModel,
  ]);

  const aiAutoTagItems = useCallback(
    async (targets: WorkspaceItem[]) => {
      if (!ws.activeWorkspaceId || targets.length === 0) return;
      const jobId = `ai-tag-${Date.now()}`;
      let taggedCount = 0;
      let skippedCount = 0;
      let lastError: string | null = null;

      for (let i = 0; i < targets.length; i++) {
        const target = targets[i];
        setAiAutoTaggingId(target.id);
        reportJob({
          id: jobId,
          moduleId: "ai",
          label: "AI AUTO-TAG",
          targetFile: target.name,
          progress: Math.round((i / targets.length) * 100),
          status: "running",
          detail: targets.length > 1 ? `${i + 1} / ${targets.length}` : undefined,
        });

        const res = await autoTagWorkspaceItem({
          workspaceId: ws.activeWorkspaceId,
          item: target,
          aiSettings: prefs.aiSettings,
        });

        if (res.ok && res.skipped) {
          skippedCount++;
        } else if (res.ok) {
          taggedCount++;
          ws.setItems((prev) =>
            prev.map((it) =>
              it.id === target.id
                ? {
                    ...it,
                    tags: res.tags ?? it.tags,
                    note: res.note !== undefined ? res.note : it.note,
                  }
                : it
            )
          );
        } else if (res.error) {
          lastError = res.error;
        }
      }

      setAiAutoTaggingId(null);

      if (lastError && taggedCount === 0) {
        reportJob({
          id: jobId,
          moduleId: "ai",
          label: "AI AUTO-TAG",
          targetFile: targets[0].name,
          progress: 100,
          status: "error",
          detail: lastError,
        });
      } else {
        const detailParts: string[] = [];
        if (taggedCount > 0) detailParts.push(`${taggedCount} tagged`);
        if (skippedCount > 0) detailParts.push(`${skippedCount} skipped`);
        reportJob({
          id: jobId,
          moduleId: "ai",
          label: "AI AUTO-TAG",
          targetFile:
            targets.length === 1 ? targets[0].name : `${targets.length} items`,
          progress: 100,
          status: "done",
          detail: detailParts.join(" · ") || "Done",
        });
      }
    },
    [ws.activeWorkspaceId, ws.setItems, prefs.aiSettings, reportJob]
  );

  const moduleCtx: ModuleRuntimeContext = {
    screen,
    workspaces: ws.workspaces,
    activeWorkspace: ws.activeWorkspace,
    activeWorkspaceId: ws.activeWorkspaceId,
    activeRelDir: ws.activeRelDir,
    currentFullPath: ws.currentFullPath,
    items: ws.items,
    notes: ws.notes,
    selectedId: ws.selectedId,
    selectedIds: ws.selectedIds,
    selectionAnchorId: ws.selectionAnchorId,
    fileClipboard: ws.fileClipboard,
    editingItemId,
    activePluginId,
    isPluginOpen: (id) => activePluginId === id,
    explorerOpen,
    homeOpen,
    ashtrayOpen,
    youtubeOpen,
    moodboardOpen,
    notesOpen,
    aiOpen,
    downloadsOpen,
    thisPcOpen,
    vaultOpen,
    libraryBucketOpen: activeLibraryBucket,
    calculatorOpen,
    focusOpen,
    expensesOpen,
    compareOpen,
    tasksOpen,
    storageOpen,
    gitOpen,
    swatchesOpen,
    bookmarksOpen,
    devToolsOpen,
    vpnOpen,
    activeModal,
    t,
    locale: prefs.locale,
    bilingual: prefs.bilingual,
    selectWorkspace: ws.selectWorkspace,
    refreshWorkspace: ws.refreshCurrent,
    setSelectedId: ws.setSelectedId,
    setSelectedIds: ws.setSelectedIds,
    setItems: ws.setItems,
    openInEditor,
    closeEditor,
    openItem,
    openWorkspaceRelPath,
    navigateToDir,
    navigateUp,
    openHome,
    openMoodboard,
    openYoutube,
    addEmbeddedYoutubeItem: async (videoId, url, title) => {
      await ws.addYoutubeItem(videoId, url, title);
    },
    openNotes,
    addQuickNote: ws.addQuickNote,
    saveNoteItem: ws.saveNoteItem,
    openAi,
    openThisPc,
    openVault,
    lockVault,
    moveItemsToVault,
    notifyVaultChanged,
    openLibraryBucket,
    openCalculator,
    openFocus,
    openExpenses,
    openCompare,
    openTasks,
    openStorage,
    openGit,
    openSwatches,
    openBookmarks,
    openDevTools,
    openVpn,
    disconnectVpn,
    openPluginTab: tabState.openPluginTab,
    events: pluginEvents,
    city: prefs.city,
    dateFormat: prefs.dateFormat,
    shell: {
      aiSettings: prefs.aiSettings,
      updateAiSettingsPersisted: prefs.updateAiSettingsPersisted,
      aiChats: ws.aiChats,
      activeAiChatId: ws.activeAiChatId,
      setActiveAiChatId: ws.setActiveAiChatId,
      setAiChatStreaming,
      createNewAiChat: ws.createNewAiChat,
      saveAiChat: ws.saveAiChat,
      removeAiChat: ws.removeAiChat,
      refreshAiChats: ws.refreshAiChats,
      exportAiChatToWorkspace: ws.exportAiChatToWorkspace,
      locateWorkspaceRelPath,
      revealWorkspaceRelPath,
      openSettings,
      rootDir: ws.rootStatus.rootDir,
      gitStatus,
      activeNoteId: ws.activeNoteId,
      setActiveNoteId: ws.setActiveNoteId,
      removeNoteItem: ws.removeNoteItem,
      exportNoteToWorkspace: ws.exportNoteToWorkspace,
      moodboards: ws.moodboards,
      activeMoodboard: ws.activeMoodboard,
      setActiveMoodboardId: ws.setActiveMoodboardId,
      createNewMoodboard: ws.createNewMoodboard,
      renameActiveMoodboard: ws.renameActiveMoodboard,
      deleteActiveMoodboard: ws.deleteActiveMoodboard,
      youtubeItems: ws.youtubeItems,
      addYoutubeItem: ws.addYoutubeItem,
      updateYoutubeItem: ws.updateYoutubeItem,
      removeYoutubeItem: ws.removeYoutubeItem,
      bumpLibrary: ws.bumpLibrary,
      openInBrowser,
      downloadsDir: ws.downloadsDir,
      downloadItems: ws.downloadItems,
      refreshDownloads: ws.refreshDownloads,
      transferDownload: ws.transferDownload,
      flickDownloadToAsh: ws.flickDownloadToAsh,
      openDownloadsDestination: (relPath: string) => {
        const parentRel = relPath.replace(/\\/g, "/").split("/").slice(0, -1).join("/");
        navigateToDir(parentRel);
        setScreen("workspace");
        tabState.openExplorerTab(parentRel);
      },
      vaultStatus,
      vaultRefreshTick,
      setVaultStatus,
      vpnStatus,
      setVpnStatus,
      wireguardPath: prefs.wireguardPath,
      setWireguardPath: prefs.setWireguardPath,
      expensesRefreshTick,
      openReceiptPath,
      bumpTasksRefresh: () => setTasksRefreshTick((v) => v + 1),
    },
    notifyExpensesChanged,
    openInspector: prefs.openInspector,
    openModal,
    closeModal,
    reportJob,
    notify,
    addTag: ws.addTag,
    aiAutoTagItems,
    flickToAsh: flickToAshAndSyncTabs,
    flickManyToAsh: flickManyToAshAndSyncTabs,
    copyItemsToClipboard: ws.copyItemsToClipboard,
    clearFileClipboard: ws.clearFileClipboard,
    pasteFileClipboard: ws.pasteFileClipboard,
  };

  // Global Smart Clipboard paste & copy-history listener
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      void handleSmartPasteEvent(e, moduleCtx);
    };
    const onCopy = () => {
      if (vaultOpen) return;
      const sel = window.getSelection()?.toString() ?? "";
      if (sel.trim().length > 0) {
        void recordClipboardEntry({
          workspaceId: ws.activeWorkspaceId,
          content: sel,
        });
      }
    };
    window.addEventListener("paste", onPaste);
    window.addEventListener("copy", onCopy);
    return () => {
      window.removeEventListener("paste", onPaste);
      window.removeEventListener("copy", onCopy);
    };
  });

  // Global keyboard shortcuts: Ctrl+K palette, tab shortcuts, registered modules, then shell Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;

      if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setContextMenu(null);
        setPaletteOpen((prev) => !prev);
        return;
      }

      // Ctrl+Shift+L locks the Vault immediately from anywhere when unlocked
      if (mod && e.shiftKey && !e.altKey && e.key.toLowerCase() === "l") {
        if (vaultStatus?.unlocked) {
          e.preventDefault();
          lockVault();
          return;
        }
      }

      // Alt+Shift+N toggles the centralized Notifications & Error Log drawer
      if (e.altKey && e.shiftKey && !mod && e.key.toLowerCase() === "n") {
        e.preventDefault();
        setContextMenu(null);
        toggleNotificationCenter();
        return;
      }

      if (paletteOpen || pendingCloseTabId) return;

      // Tab navigation shortcuts in workspace view
      if (screen === "workspace" && !activeModal && mod && !e.altKey) {
        if (e.key === "Tab") {
          e.preventDefault();
          tabState.cycleTab(e.shiftKey ? -1 : 1);
          return;
        }
        if (!e.shiftKey && e.key.toLowerCase() === "w") {
          if (
            activeTab &&
            activeTab.kind !== "home" &&
            !activeTab.pinned
          ) {
            e.preventDefault();
            requestCloseTab(activeTab.id);
            return;
          }
        }
        if (!e.shiftKey && e.key.toLowerCase() === "t") {
          e.preventDefault();
          tabState.openExplorerTab("", { newTab: true });
          return;
        }
        if (!e.shiftKey && e.key >= "1" && e.key <= "9") {
          e.preventDefault();
          tabState.activateTabByIndex(Number(e.key));
          return;
        }
      }

      const targetEl = e.target as HTMLElement | null;
      const tag = targetEl?.tagName;
      const inInput =
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        Boolean(targetEl?.isContentEditable);

      if (dispatchModuleKeyDown(e, inInput, moduleCtx)) {
        return;
      }

      if (e.key === "Escape" && !inInput) {
        if (screen === "settings") {
          setScreen(ws.workspaces.length > 0 ? "workspace" : "onboarding");
        } else if (screen === "onboarding" && ws.workspaces.length > 0) {
          setScreen("workspace");
        } else if (editingItemId) {
          closeEditor();
        } else if (explorerOpen && ws.selectedIds.length > 0) {
          ws.setSelectedIds([], null);
        } else if (explorerOpen && ws.fileClipboard?.mode === "cut") {
          ws.clearFileClipboard();
        }
        setContextMenu(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const paletteItems = useMemo(() => {
    if (!paletteOpen) return [];
    return buildPaletteItems({
      screen,
      t,
      locale: prefs.locale,
      bilingual: prefs.bilingual,
      theme: prefs.theme,
      accent: prefs.accent,
      fontSize: prefs.fontSize,
      cursorMode: prefs.cursorMode,
      inspectorOpen: prefs.inspectorOpen,
      workspaces: ws.workspaces,
      activeWorkspace: ws.activeWorkspace,
      activeRelDir: ws.activeRelDir,
      folderTree: ws.folderTree,
      items: ws.items,
      selectedItem: ws.selectedItem,
      selectedCount: ws.selectedIds.length,
      homeOpen,
      ashtrayOpen,
      ashtrayCount: ws.ashtrayItems.length,
      youtubeOpen,
      youtubeCount: ws.youtubeItems.length,
      notesOpen,
      notesCount: ws.notes.length,
      aiOpen,
      aiCount: ws.aiChats.length,
      vaultOpen,
      vaultUnlocked: Boolean(vaultStatus?.unlocked),
      onOpenVault: openVault,
      onLockVault: lockVault,
      thisPcOpen,
      onOpenThisPc: openThisPc,
      onSweepOsIntake: () => void ws.sweepOsIntakeNow(),
      osIntakePendingCount: ws.osIntake.totalPendingEnabled,
      libraryCounts: ws.libraryCounts,
      calculatorOpen,
      focusOpen,
      expensesOpen,
      editingItemId,
      moduleCtx,
      onSelectWorkspace: ws.selectWorkspace,
      onAddWorkspace: () => setNewWorkspaceModalOpen(true),
      onNavigateDir: navigateToDir,
      onNavigateUp: navigateUp,
      onOpenHome: openHome,
      onOpenExplorer: openExplorer,
      onOpenAshtray: openAshtray,
      onOpenYoutube: openYoutube,
      onOpenNotes: () => openNotes(),
      onOpenAi: () => openAi(),
      onOpenLibraryBucket: openLibraryBucket,
      onOpenCalculator: openCalculator,
      onOpenFocus: openFocus,
      onOpenExpenses: openExpenses,
      onOpenTasks: openTasks,
      onOpenBookmarks: openBookmarks,
      onOpenSwatches: openSwatches,
      onOpenCompare: openCompare,
      onOpenStorage: openStorage,
      gitEnabled,
      gitIsRepo: Boolean(gitStatus?.isRepo),
      onOpenGit: openGit,
      onCloneGitWorkspace: openGitCloneModal,
      onCheckGitRemote: () => {
        void handleCheckGitRemote().catch((err) => {
          notifyError("Remote check failed", err, {
            category: "system",
            source: "Git",
            workspaceId: ws.activeWorkspaceId,
          });
        });
      },
      onPushGit: () => {
        const needsUpstream = Boolean(gitStatus?.hasRemote && !gitStatus.upstream);
        void handlePushGit(needsUpstream).catch((err) => {
          notifyError("Git push failed", err, {
            category: "system",
            source: "Git",
            workspaceId: ws.activeWorkspaceId,
          });
        });
      },
      onOpenGitIgnore: openGitIgnoreModal,
      onOpenDevTools: openDevTools,
      vpnConnected: vpnStatus?.connectionState === "connected",
      onOpenVpn: openVpn,
      onDisconnectVpn: disconnectVpn,
      onOpenSettings: openSettings,
      onEmptyAshtray: () => void ws.emptyAshtray(),
      onRefreshWorkspace: () => void ws.refreshCurrent(),
      onOpenItem: openItem,
      onToggleInspector: prefs.toggleInspector,
      onThemeChange: prefs.setThemePersisted,
      onAccentChange: prefs.setAccentPersisted,
      onFontSizeChange: prefs.setFontSizePersisted,
      onCursorModeChange: prefs.setCursorModePersisted,
      onLocaleChange: prefs.setLocalePersisted,
      onBilingualChange: prefs.setBilingualPersisted,
    });
  }, [
    paletteOpen,
    screen,
    t,
    prefs,
    ws,
    homeOpen,
    ashtrayOpen,
    youtubeOpen,
    notesOpen,
    aiOpen,
    thisPcOpen,
    vaultOpen,
    vaultStatus?.unlocked,
    lockVault,
    calculatorOpen,
    focusOpen,
    expensesOpen,
    editingItemId,
    moduleCtx,
    navigateToDir,
    navigateUp,
    openHome,
    openExplorer,
    openAshtray,
    openYoutube,
    openNotes,
    openAi,
    openThisPc,
    openVault,
    lockVault,
    moveItemsToVault,
    notifyVaultChanged,
    openLibraryBucket,
    openCalculator,
    openFocus,
    openExpenses,
    openVpn,
    disconnectVpn,
    disconnectVpn,
    vpnStatus?.connectionState,
    openSettings,
    openItem,
  ]);

  const handleExecutePaletteItem = useCallback((item: PaletteItem) => {
    setPaletteOpen(false);
    setRecentCommandIds((prev) => [
      item.id,
      ...prev.filter((id) => id !== item.id),
    ].slice(0, 5));
    item.run();
  }, []);

  const activeEditorModule = resolveEditorModule(editingItem);
  const inspectedItem =
    editingItem ??
    (thisPcOpen || Boolean(activeLibraryBucket)
      ? externalDossier?.ownerTabId === activeTab?.id
        ? externalDossier.item
        : null
      : ws.selectedItem);

  const quickActions = getQuickActions();
  const showInspector =
    prefs.inspectorOpen &&
    !homeOpen &&
    !ashtrayOpen &&
    activeTab?.kind !== "plugin" &&
    !activeEditorModule?.hideInspectorWhenEditing;

  const pendingCloseTab = pendingCloseTabId
    ? tabState.tabs.find((tab) => tab.id === pendingCloseTabId) ?? null
    : null;

  const renderTabPane = (tab: WorkspaceTab, isActive: boolean) => {
    if (!ws.activeWorkspace) return null;

    switch (tab.kind) {
      case "home":
        return (
          <HomePane
            t={t}
            locale={prefs.locale}
            bilingual={prefs.bilingual}
            city={prefs.city}
            comparisonCity={prefs.homeComparisonCity}
            homeCurrencies={prefs.homeCurrencies}
            dateFormat={prefs.dateFormat}
            workspaceId={ws.activeWorkspace.id}
            workspaceName={ws.activeWorkspace.name}
            workspaceJpLabel={ws.activeWorkspace.jpLabel}
            itemCount={ws.items.length}
            notesCount={ws.notes.length}
            aiCount={ws.aiChats.length}
            onOpenExplorer={openExplorer}
            onOpenAi={aiEnabled ? () => openAi() : undefined}
            onOpenQuickNote={notesEnabled ? () => spawnStickyNote() : undefined}
            onOpenNotesTab={notesEnabled ? () => openNotes() : undefined}
            onOpenQuickCalculator={calculatorEnabled ? () => openFloatingCalculator() : undefined}
            onOpenCalculatorTab={calculatorEnabled ? openCalculator : undefined}
            onOpenQuickFocus={focusEnabled ? () => openFloatingFocus() : undefined}
            onOpenFocusTab={focusEnabled ? openFocus : undefined}
            onOpenExpenses={expensesEnabled ? openExpenses : undefined}
            onOpenTasks={tasksEnabled ? openTasks : undefined}
            tasksRefreshTick={tasksRefreshTick}
            isActive={isActive}
          />
        );
      case "this-pc":
        return (
          <ThisPcPane
            t={t}
            bilingual={prefs.bilingual}
            revision={thisPcRevision}
            activeWorkspaceId={ws.activeWorkspace.id}
            activeWorkspaceName={ws.activeWorkspace.name}
            activeRelDir={ws.activeRelDir}
            fileClipboard={ws.fileClipboard}
            onCopyItemsToClipboard={ws.copyItemsToClipboard}
            onClearFileClipboard={ws.clearFileClipboard}
            dragState={dragState}
            onStartDrag={startDrag}
            onMoveToVault={(items, copyMode) =>
              void moveItemsToVault(items, copyMode).then(() => {
                if (!copyMode) bumpThisPc();
              })
            }
            onWorkspaceMutated={ws.refreshCurrent}
            onLibraryMutated={ws.bumpLibrary}
            onOpenInAterves={openItem}
            onDossierSelectionChange={(item) => handleExternalDossierSelection(tab.id, item)}
            inspectorOpen={prefs.inspectorOpen}
            onToggleInspector={prefs.toggleInspector}
            onReportJob={reportJob}
            isActive={isActive}
          />
        );
      case "library-documents":
      case "library-pictures":
      case "library-audio":
      case "library-videos": {
        const bucket = tab.kind.replace("library-", "") as LibraryBucket;
        return (
          <LibraryPane
            t={t}
            bilingual={prefs.bilingual}
            bucket={bucket}
            revision={ws.libraryRevision}
            activeWorkspaceId={ws.activeWorkspace.id}
            activeWorkspaceName={ws.activeWorkspace.name}
            activeRelDir={ws.activeRelDir}
            fileClipboard={ws.fileClipboard}
            onCopyItemsToClipboard={ws.copyItemsToClipboard}
            onClearFileClipboard={ws.clearFileClipboard}
            dragState={dragState}
            onStartDrag={startDrag}
            onMoveToVault={(items, copyMode) =>
              void moveItemsToVault(items, copyMode).then(() => {
                if (!copyMode) ws.bumpLibrary();
              })
            }
            onLibraryMutated={ws.bumpLibrary}
            onWorkspaceMutated={ws.refreshCurrent}
            onThisPcMutated={bumpThisPc}
            onOpenInAterves={openItem}
            onOpenImageStudio={(items) =>
              openModal(IMAGE_STUDIO_MODAL_ID, { item: items[0], items })
            }
            onOpenMediaStudio={(items) =>
              openModal(MEDIA_STUDIO_MODAL_ID, { item: items[0], items })
            }
            onOpenWaifu2x={(items) => openModal(WAIFU2X_MODAL_ID, items)}
            onDossierSelectionChange={(item) => setExternalDossier({ ownerTabId: tab.id, item })}
            inspectorOpen={prefs.inspectorOpen}
            onToggleInspector={prefs.toggleInspector}
            osIntake={ws.osIntake}
            onSweepOsIntake={() => ws.sweepOsIntakeNow()}
            onOpenIntakeSettings={() => openSettings("workspaces")}
            onRegisterSidebarActions={setLibrarySidebarActions}
            onReportJob={reportJob}
            isActive={isActive}
          />
        );
      }
      case "library-custom": {
        const bucket = tab.libraryFolder ?? "";
        return <LibraryPane t={t} bilingual={prefs.bilingual} bucket={bucket} revision={ws.libraryRevision} activeWorkspaceId={ws.activeWorkspace.id} activeWorkspaceName={ws.activeWorkspace.name} activeRelDir={ws.activeRelDir} fileClipboard={ws.fileClipboard} onCopyItemsToClipboard={ws.copyItemsToClipboard} onClearFileClipboard={ws.clearFileClipboard} dragState={dragState} onStartDrag={startDrag} onMoveToVault={(items, copyMode) => void moveItemsToVault(items, copyMode).then(() => { if (!copyMode) ws.bumpLibrary(); })} onLibraryMutated={ws.bumpLibrary} onRemoveCustomLibrary={() => removeLibraryFolder(bucket)} onWorkspaceMutated={ws.refreshCurrent} onThisPcMutated={bumpThisPc} onOpenInAterves={openItem} onOpenImageStudio={(items) => openModal(IMAGE_STUDIO_MODAL_ID, { item: items[0], items })} onOpenMediaStudio={(items) => openModal(MEDIA_STUDIO_MODAL_ID, { item: items[0], items })} onOpenWaifu2x={(items) => openModal(WAIFU2X_MODAL_ID, items)} onDossierSelectionChange={(item) => handleExternalDossierSelection(tab.id, item)} inspectorOpen={prefs.inspectorOpen} onToggleInspector={prefs.toggleInspector} onRegisterSidebarActions={setLibrarySidebarActions} isActive={isActive} />;
      }
      case "ashtray":
        return (
          <AshtrayPane
            t={t}
            locale={prefs.locale}
            bilingual={prefs.bilingual}
            items={ws.ashtrayItems}
            workspaces={ws.workspaces}
            onRetrieve={async (id) => {
              const item = ws.ashtrayItems.find((entry) => entry.id === id);
              await ws.retrieveAshtray(id);
              if (item?.sourceKind === "library_root") {
                const folders = await listLibraryFolders();
                setLibraryFolders(folders);
                ws.bumpLibrary();
              }
            }}
            onRetrieveToMoodboard={(id) => void ws.retrieveAshtrayToBoard(id)}
            onRetrieveToWorkspace={(id) => void ws.retrieveAshtrayToWs(id)}
            onBurn={(id) => void ws.burnAshtray(id)}
            onClearAll={() => ws.emptyAshtray()}
            onOpenItem={openItem}
            isActive={isActive}
          />
        );
      case "editor": {
        const editorMod = resolveEditorModule(tab.item);
        if (tab.item && editorMod?.renderEditor) {
          return (
            <PluginErrorBoundary
              pluginId={editorMod.id}
              pluginName={editorMod.name}
              canDisable={!editorMod.core}
              onDisable={(id) => {
                setModuleEnabled(id, false);
                void savePreference("disabledPlugins", JSON.stringify(getDisabledModuleIds()));
              }}
            >
              {editorMod.renderEditor({
                item: tab.item,
                t,
                inspectorOpen: prefs.inspectorOpen,
                onToggleInspector: prefs.toggleInspector,
                onClose: () => requestCloseTab(tab.id),
                ctx: moduleCtx,
                siblings: editorSiblingsRef.current.get(tab.item.path),
                isActive,
                onDirtyChange: (dirty) => tabState.setTabDirty(tab.id, dirty),
              })}
            </PluginErrorBoundary>
          );
        }
        return null;
      }
      case "plugin": {
        const pluginMod = tab.pluginId ? getModuleById(tab.pluginId) : undefined;
        if (!pluginMod || !pluginMod.enabled || !pluginMod.renderPane) {
          return (
            <div
              className="flex-1 flex items-center justify-center text-[12px] font-light"
              style={{ color: "var(--ink-muted)" }}
            >
              Plugin &ldquo;{tab.pluginId}&rdquo; is disabled or unavailable.
            </div>
          );
        }
        return (
          <PluginErrorBoundary
            pluginId={pluginMod.id}
            pluginName={pluginMod.name}
            canDisable={!pluginMod.core}
            onDisable={(id) => {
              setModuleEnabled(id, false);
              void savePreference("disabledPlugins", JSON.stringify(getDisabledModuleIds()));
              tabState.closePluginTabs(id);
            }}
          >
            {pluginMod.renderPane({
              ctx: moduleCtx,
              tab,
              isActive,
              onClose: () => requestCloseTab(tab.id),
            })}
          </PluginErrorBoundary>
        );
      }
      case "explorer":
      default:
        return (
          <ExplorerPane
            t={t}
            bilingual={prefs.bilingual}
            workspaceId={ws.activeWorkspace.id}
            workspaceName={ws.activeWorkspace.name}
            workspaceJpLabel={ws.activeWorkspace.jpLabel}
            currentFullPath={ws.currentFullPath}
            activeRelDir={ws.activeRelDir}
            items={ws.items}
            selectedIds={ws.selectedIds}
            selectionAnchorId={ws.selectionAnchorId}
            fileClipboard={ws.fileClipboard}
            onSelectIds={ws.setSelectedIds}
            onOpenItem={openItem}
            onOpenFileLocation={(item) => {
              locateWorkspaceRelPath(item.relPath);
            }}
            onCopyItems={(selected) => ws.copyItemsToClipboard(selected, "copy")}
            onCutItems={(selected) => ws.copyItemsToClipboard(selected, "cut")}
            onFlickItemsToAshtray={(selected) => void flickManyToAshAndSyncTabs(selected)}
            onNavigateUp={navigateUp}
            onRefresh={() => void ws.refreshCurrent()}
            onContextMenu={(e, item) => {
              e.preventDefault();
              e.stopPropagation();
              setContextMenu({ x: e.clientX, y: e.clientY, item });
            }}
            onStartDrag={startDrag}
            dragState={dragState}
            inspectorOpen={prefs.inspectorOpen}
            onToggleInspector={prefs.toggleInspector}
            gitFileBadges={gitFileBadges}
            pkgStatus={pkgEnabled ? pkgStatus : null}
            onInstallPackageDeps={() => {
              void handleInstallPackageDeps().catch((err) => {
                notifyError("Install launch failed", err, {
                  category: "system",
                  source: "Package Runner",
                  workspaceId: ws.activeWorkspaceId,
                });
              });
            }}
            unlinkedCount={ws.unlinkedRecords.length}
            onOpenUnlinkedModal={() => setUnlinkedModalOpen(true)}
          />
        );
    }
  };

  const dragBadgeLabel = dragState
    ? dragState.dropKind === "ashtray"
      ? t.dragAsh
      : dragState.dropKind === "vault"
      ? dragState.copyMode
        ? "COPY TO VAULT"
        : "MOVE TO VAULT"
      : dragState.dropKind === "library" || dragState.dropKind === "library-folder"
      ? `${dragState.copyMode ? t.dragCopy : t.dragLibrary} · ${(
          dragState.dropBucket ||
          dragState.dropRelDir ||
          ""
        ).toUpperCase()}`
      : dragState.copyMode
      ? t.dragCopy
      : t.dragMove
    : "";

  return (
    <div
      onContextMenu={(e) => {
        const targetEl = e.target as HTMLElement | null;
        const tag = targetEl?.tagName;
        if (tag !== "INPUT" && tag !== "TEXTAREA" && !targetEl?.isContentEditable) {
          e.preventDefault();
          setContextMenu(null);
        }
      }}
      className="h-screen w-screen flex flex-col border overflow-hidden relative"
      style={{
        backgroundColor: "var(--bg-canvas)",
        borderColor: "var(--rule-strong)",
        cursor: dragState ? (dragState.copyMode ? "copy" : "grabbing") : undefined,
      }}
    >
      {/* Ultra-subtle analog matte grain */}
      <div className="aterves-grain" aria-hidden="true" />

      <TitleBar
        t={t}
        bilingual={prefs.bilingual}
        jpStyle={prefs.jpStyle}
        onCycleJpStyle={prefs.cycleJpStyle}
        settingsOpen={screen === "settings"}
        minimal={
          !ws.hydrated ||
          (screen !== "settings" &&
            (screen === "onboarding" ||
              !ws.rootStatus.configured ||
              !ws.activeWorkspace))
        }
        pluginActions={getTitleBarActions().map(({ module, action }) => (
          <PluginErrorBoundary key={`${module.id}:${action.id}`} pluginId={module.id} pluginName={module.name}>
            {action.render(moduleCtx)}
          </PluginErrorBoundary>
        ))}
        onOpenGlobalSearch={() => {
          setContextMenu(null);
          openModal(GLOBAL_SEARCH_MODAL_ID);
        }}
        onOpenPalette={() => {
          setContextMenu(null);
          setPaletteOpen(true);
        }}
        onToggleSettings={() =>
          setScreen((prev) =>
            prev === "settings"
              ? ws.workspaces.length > 0
                ? "workspace"
                : "onboarding"
              : "settings"
          )
        }
      />

      {!ws.hydrated ? (
        <main className="flex-1" style={{ backgroundColor: "var(--bg-canvas)" }} />
      ) : screen === "settings" ? (
        <SettingsView
          t={t}
          locale={prefs.locale}
          initialPage={settingsPage}
          onLocaleChange={prefs.setLocalePersisted}
          city={prefs.city}
          homeComparisonCity={prefs.homeComparisonCity}
          homeCurrencies={prefs.homeCurrencies}
          currency={prefs.currency}
          dateFormat={prefs.dateFormat}
          onCityChange={prefs.setCityPersisted}
          onHomeComparisonCityChange={prefs.setHomeComparisonCityPersisted}
          onHomeCurrenciesChange={prefs.setHomeCurrenciesPersisted}
          onCurrencyChange={(value) => { prefs.setCurrencyPersisted(value); saveExpenseDisplayCurrency(value); }}
          onDateFormatChange={prefs.setDateFormatPersisted}
          bilingual={prefs.bilingual}
          onBilingualChange={prefs.setBilingualPersisted}
          theme={prefs.theme}
          onThemeChange={prefs.setThemePersisted}
          accent={prefs.accent}
          onAccentChange={prefs.setAccentPersisted}
          fontSize={prefs.fontSize}
          onFontSizeChange={prefs.setFontSizePersisted}
          jpStyle={prefs.jpStyle}
          onJpStyleChange={prefs.setJpStylePersisted}
          cursorMode={prefs.cursorMode}
          onCursorModeChange={prefs.setCursorModePersisted}
          ffmpegPath={prefs.ffmpegPath}
          onFfmpegPathChange={prefs.setFfmpegPath}
          ffprobePath={prefs.ffprobePath}
          onFfprobePathChange={prefs.setFfprobePath}
          ytDlpPath={prefs.ytDlpPath}
          onYtDlpPathChange={prefs.setYtDlpPath}
          waifu2xPath={prefs.waifu2xPath}
          onWaifu2xPathChange={prefs.setWaifu2xPath}
          aiSettings={prefs.aiSettings}
          onUpdateAiSettings={prefs.updateAiSettingsPersisted}
          rootDir={ws.rootStatus.rootDir}
          roots={ws.rootStatus.roots}
          onAddRoot={ws.addRoot}
          onSelectRoot={ws.switchRoot}
          workspaces={ws.workspaces}
          activeWorkspaceId={ws.activeWorkspaceId}
          onSelectWorkspace={ws.selectWorkspace}
          onRemoveWorkspace={(id) => void ws.deleteWorkspace(id)}
          onToggleWorkspaceAutoTag={(id, enabled) => void ws.toggleWorkspaceAutoTag(id, enabled)}
          onToggleWorkspaceAutoSort={(id, enabled) => void ws.toggleWorkspaceAutoSort(id, enabled)}
          onSortWorkspaceNow={(id) => ws.sortWorkspaceNow(id)}
          onChangeWorkspaceMode={(id, mode) => void ws.changeWorkspaceOrganizationMode(id, mode)}
          osIntake={ws.osIntake}
          onUpdateOsIntakeMode={ws.updateOsIntakeMode}
          onSweepOsIntakeNow={ws.sweepOsIntakeNow}
          onBack={() =>
            setScreen(
              ws.rootStatus.configured && ws.workspaces.length > 0
                ? "workspace"
                : "onboarding"
            )
          }
          onAddWorkspace={() => setNewWorkspaceModalOpen(true)}
          onOpenOnboarding={() => {
            setOnboardingInitialStep("root");
            setScreen("onboarding");
          }}
          onPluginDisabled={(pluginId) => tabState.closePluginTabs(pluginId)}
        />
      ) : screen === "onboarding" || !ws.rootStatus.configured || !ws.activeWorkspace ? (
        <OnboardingView
          t={t}
          locale={prefs.locale}
          bilingual={prefs.bilingual}
          onBilingualChange={prefs.setBilingualPersisted}
          rootStatus={ws.rootStatus}
          initialStep={onboardingInitialStep}
          hasWorkspaces={ws.workspaces.length > 0}
          onConfigureRoot={ws.configureRoot}
          onCreateWorkspace={async (name) => {
            if (ws.workspaces.length === 0) {
              void savePreference("onboardingCompleted", "false");
            }
            await ws.createNewWorkspace(name, false);
            setOnboardingInitialStep(undefined);
          }}
          city={prefs.city}
          comparisonCity={prefs.homeComparisonCity}
          homeCurrencies={prefs.homeCurrencies}
          currency={prefs.currency}
          dateFormat={prefs.dateFormat}
          onLocaleChange={prefs.setLocalePersisted}
          onCityChange={prefs.setCityPersisted}
          onComparisonCityChange={prefs.setHomeComparisonCityPersisted}
          onCurrencyChange={(value) => { prefs.setCurrencyPersisted(value); saveExpenseDisplayCurrency(value); }}
          onHomeCurrenciesChange={prefs.setHomeCurrenciesPersisted}
          onDateFormatChange={prefs.setDateFormatPersisted}
          theme={prefs.theme}
          onThemeChange={prefs.setThemePersisted}
          onFinishSetup={async (options) => {
            for (const id of getOptionalModuleIds()) {
              setModuleEnabled(id, options.enabledPluginIds.includes(id));
            }
            void savePreference("disabledPlugins", JSON.stringify(getDisabledModuleIds()));
            if (options.walletName || options.walletType) {
              if (!options.walletName || !options.walletType) throw new Error("Enter both wallet name and type, or leave both blank.");
              await createExpenseWallet({ name: options.walletName, walletType: options.walletType, currency: prefs.currency, initialBalance: 0 });
            }
            if (options.libraryFolder) await addLibraryFolder(options.libraryFolder);
            void savePreference("onboardingCompleted", "true");
            setOnboardingInitialStep(undefined);
            setScreen("workspace");
            if (options.openPluginsSettings) openSettings("modules");
            else if (options.openVault) openVault();
            else if (options.openAi) openSettings("ai");
          }}
          onEnterWorkspace={() => {
            void savePreference("onboardingCompleted", "true");
            setOnboardingInitialStep(undefined);
            setScreen("workspace");
          }}
        />
      ) : (
        <div className="flex-1 flex min-h-0 overflow-hidden">
          <Sidebar
            t={t}
            bilingual={prefs.bilingual}
            workspaces={ws.workspaces}
            activeWorkspaceId={ws.activeWorkspace.id}
            onSelectWorkspace={ws.selectWorkspace}
            onAddWorkspace={() => setNewWorkspaceModalOpen(true)}
            onCloneWorkspace={gitEnabled ? openGitCloneModal : undefined}
            showGitIndicators={gitEnabled}
            folderTree={ws.folderTree}
            activeRelDir={ws.activeRelDir}
            onNavigateDir={navigateToDir}
            homeOpen={homeOpen}
            onOpenHome={openHome}
            thisPcOpen={thisPcOpen}
            onOpenThisPc={openThisPc}
            activeLibraryBucket={activeLibraryBucket}
            libraryCounts={ws.libraryCounts}
            libraryFolders={libraryFolders}
            onAddLibraryFolder={addLibraryFolder}
            onOpenLibraryBucket={openLibraryBucket}
            vaultUnlocked={Boolean(vaultStatus?.unlocked)}
            vpnConnected={vpnStatus?.connectionState === "connected"}
            ashtrayOpen={ashtrayOpen}
            ashtrayCount={ws.ashtrayItems.length}
            onOpenAshtray={openAshtray}
            onOpenExplorer={openExplorer}
            collapsed={prefs.sidebarCollapsed}
            onToggleCollapse={prefs.toggleSidebarCollapsed}
            dragState={dragState}
            activePluginId={activePluginId}
            onOpenPlugin={(pluginId) => {
              setScreen("workspace");
              tabState.openPluginTab(pluginId);
              if (pluginId === "downloads") void ws.refreshDownloads();
            }}
            pluginCounts={{
              ai: ws.aiChats.length,
              notes: ws.notes.length,
              moodboard: ws.moodboards.length,
              youtube: ws.youtubeItems.length,
              downloads: ws.downloadItems.length,
              vault: vaultStatus?.itemCount ?? 0,
            }}
          />

          <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
            <TabBar
              t={t}
              workspaceName={ws.activeWorkspace.name}
              tabs={tabState.tabs}
              activeTabId={tabState.activeTabId}
              onActivate={tabState.activateTab}
              onClose={requestCloseTab}
              onReorderTab={tabState.reorderTab}
              onCloseOthers={tabState.closeOtherTabs}
              onCloseToRight={tabState.closeTabsToRight}
              onCloseAll={tabState.closeAllTabs}
              onTogglePin={tabState.togglePinTab}
              onNewExplorerTab={() => tabState.openExplorerTab("", { newTab: true })}
            />

            <div className="flex-1 flex min-w-0 min-h-0 overflow-hidden">
              <div className="flex-1 flex min-w-0 min-h-0 overflow-hidden">
                {tabState.tabs.map((tab) => {
                  const isActive = tab.id === tabState.activeTabId;
                  const shortcutsBlocked =
                    screen !== "workspace" ||
                    paletteOpen ||
                    Boolean(activeModal) ||
                    Boolean(pendingCloseTabId);
                  return (
                    <div
                      key={tab.id}
                      className={isActive ? "flex-1 flex min-w-0 min-h-0 overflow-hidden" : "hidden"}
                    >
                      {renderTabPane(tab, !shortcutsBlocked && isActive)}
                    </div>
                  );
                })}
              </div>

              <InspectorPane
                open={showInspector}
                t={t}
                locale={prefs.locale}
                bilingual={prefs.bilingual}
                workspace={ws.activeWorkspace}
                itemCount={ws.items.length}
                workspaceItems={ws.items}
                workspaceMemo={ws.activeWorkspace.memo}
                onChangeWorkspaceMemo={ws.updateMemo}
                quickActions={quickActions}
                onRunQuickAction={(action) => dispatchQuickAction(action, moduleCtx)}
                recentNotes={ws.notes}
                onOpenNote={(id) => openNotes(id)}
                item={inspectedItem}
                readOnly={thisPcOpen || Boolean(activeLibraryBucket)}
                isHome={homeOpen}
                libraryActions={activeLibraryBucket ? librarySidebarActions : null}
                onClose={prefs.toggleInspector}
                onOpenInEditor={openInEditor}
                onOpenInBrowser={(p) => void openInBrowser(p).catch(console.error)}
                onOpenMediaStudio={(it) => openModal(MEDIA_STUDIO_MODAL_ID, { item: it })}
                onOpenImageStudio={(it) => openModal(IMAGE_STUDIO_MODAL_ID, it)}
                onOpenWaifu2x={(it) => openModal(WAIFU2X_MODAL_ID, [it])}
                onUpdateMedia={ws.updateMedia}
                onUpdateNote={ws.updateNote}
                onAddTag={ws.addTag}
                onRemoveTag={ws.removeTag}
                onAiAutoTag={(it) => aiAutoTagItems([it])}
                aiAutoTaggingId={aiAutoTaggingId}
                aiSupportsVision={aiSupportsVision}
                onTriggerMediaJob={(it) => runQuickCompress(it, 8, moduleCtx)}
              />
            </div>
          </div>
        </div>
      )}

      <MiniAudioDeck
        activeEditingPath={editingItem?.path ?? null}
        onOpenTrack={(track) => openInEditor(track)}
      />

      <StatusBar
        sidebarCollapsed={prefs.sidebarCollapsed}
        gitEnabled={gitEnabled}
        gitStatus={gitStatus}
        gitWorkspaceName={ws.activeWorkspace?.name ?? ""}
        onOpenGit={openGit}
        onCheckGitRemote={handleCheckGitRemote}
        onPushGit={handlePushGit}
        onOpenGitCommit={() => setActiveModal({ id: GIT_COMMIT_MODAL_ID })}
        onOpenGitRemote={() => setActiveModal({ id: GIT_REMOTE_MODAL_ID })}
        onOpenGitIgnore={openGitIgnoreModal}
        onOpenGitConfig={() => openSettings("tools")}
        pkgEnabled={pkgEnabled}
        pkgStatus={pkgStatus}
        onRunPackageScript={handleRunPackageScript}
        onInstallPackageDeps={handleInstallPackageDeps}
        onRefreshPackageStatus={refreshPackageStatus}
        pluginLeftItems={getStatusBarItems("left").map(({ module, item }) => (
          <PluginErrorBoundary key={`${module.id}:${item.id}`} pluginId={module.id} pluginName={module.name}>
            {item.render(moduleCtx)}
          </PluginErrorBoundary>
        ))}
        pluginRightItems={getStatusBarItems("right").map(({ module, item }) => (
          <PluginErrorBoundary key={`${module.id}:${item.id}`} pluginId={module.id} pluginName={module.name}>
            {item.render(moduleCtx)}
          </PluginErrorBoundary>
        ))}
        bottomOffset={Boolean(
          audioDeck.track && editingItem?.path !== audioDeck.track.path
        )}
      />

      <NotificationCenter
        t={t}
        bilingual={prefs.bilingual}
        autoTagQueue={{
          state: autoTagQueue.queueState,
          onApproveBackfill: autoTagQueue.approveBackfill,
          onPause: autoTagQueue.pause,
          onResume: autoTagQueue.resume,
          onRetryFailed: () => void autoTagQueue.retryFailed(),
        }}
      />

      {/* Sleek Floating Drag Pill */}
      {dragState && (
        <div
          className="fixed z-50 pointer-events-none px-3 py-1.5 border rounded-[3px] backdrop-blur-xl flex items-center gap-2.5 select-none"
          style={{
            left: dragState.x + 14,
            top: dragState.y + 12,
            backgroundColor: "var(--bg-glass)",
            borderColor:
              dragState.dropKind !== null ? "var(--accent)" : "var(--rule-strong)",
          }}
        >
          <span
            className="text-[12px] font-light max-w-[180px] truncate"
            style={{ color: "var(--ink-primary)" }}
          >
            {dragState.items.length > 1
              ? `${dragState.item.name} (+${dragState.items.length - 1})`
              : dragState.item.name}
          </span>
          <span
            className="font-mono-tech text-[9.5px] tracking-[0.12em] px-1.5 py-[1px] rounded-[2px]"
            style={{
              backgroundColor:
                dragState.dropKind !== null ? "var(--accent)" : "var(--bg-active)",
              color:
                dragState.dropKind !== null
                  ? "var(--accent-ink)"
                  : "var(--ink-muted)",
            }}
          >
            {dragBadgeLabel}
          </span>
        </div>
      )}

      {contextMenu && (
        <ContextMenu
          t={t}
          x={contextMenu.x}
          y={contextMenu.y}
          item={contextMenu.item}
          actions={(() => {
            const effectiveCount = contextMenu.item
              ? ws.selectedIds.includes(contextMenu.item.id)
                ? ws.selectedIds.length
                : 1
              : 0;
            const actions = getContextActionsFor(
              contextMenu.item ? "item" : "background",
              contextMenu.item?.category,
              contextMenu.item?.ext,
              effectiveCount,
              contextMenu.item?.name
            ).filter((a) => {
              if (a.moduleId === "package-runner") {
                return Boolean(pkgStatus?.isProject);
              }
              if (a.moduleId !== "git") return true;
              if (gitStatus?.isRepo) return a.id !== "git-init";
              return a.id === "git-init";
            });
            if (!contextMenu.item || !ws.activeWorkspaceId) return actions;
            const destinations = ws.workspaces.filter((w) => w.id !== ws.activeWorkspaceId);
            if (destinations.length === 0) return actions;
            return [
              ...actions,
              {
                id: "transfer-to-workspace",
                moduleId: "explorer",
                label: "Transfer to workspace",
                target: "item" as const,
                secondary: true,
                group: "transfer" as const,
                children: destinations.map((workspace) => ({
                  id: `transfer-to-workspace:${workspace.id}`,
                  moduleId: "explorer",
                  label: `${workspace.name} · ${workspace.path}`,
                  target: "item" as const,
                  group: "transfer" as const,
                })),
              },
            ];
          })()}
          onClose={() => setContextMenu(null)}
          onAction={(action, item) => {
            if (action.id.startsWith("transfer-to-workspace:")) {
              const destinationId = action.id.slice("transfer-to-workspace:".length);
              const destination = ws.workspaces.find((workspace) => workspace.id === destinationId);
              const source = ws.activeWorkspace;
              const selected = item && ws.selectedIds.includes(item.id) && ws.selectedIds.length > 1
                ? ws.items.filter((candidate) => ws.selectedIds.includes(candidate.id))
                : item ? [item] : [];
              setContextMenu(null);
              if (!source || !destination || selected.length === 0) return;
              void (async () => {
                let moved = 0;
                const errors: string[] = [];
                for (const candidate of selected) {
                  try {
                    await transferWorkspaceItem(source.id, candidate.relPath, destination.id);
                    moved += 1;
                  } catch (error) {
                    errors.push(`${candidate.name}: ${String(error)}`);
                  }
                }
                await moduleCtx.refreshWorkspace();
                if (moved > 0) {
                  notify({
                    title: `Transferred ${moved} item${moved === 1 ? "" : "s"}`,
                    message: `Moved to ${destination.name}${errors.length ? `; ${errors.length} failed` : ""}`,
                    category: "files",
                    source: "Explorer",
                    workspaceId: source.id,
                  });
                }
                if (errors.length > 0) {
                  notifyError("Some items could not be transferred", errors.join("\n"), {
                    category: "files",
                    source: "Explorer",
                    workspaceId: source.id,
                  });
                }
              })();
              return;
            }
            dispatchModuleAction(action, item, moduleCtx);
          }}
        />
      )}

      {/* Module-owned modals */}
      {getEnabledModules().map((mod) =>
        mod.renderModal ? (
          <PluginErrorBoundary key={mod.id} pluginId={mod.id} pluginName={mod.name}>
            {mod.renderModal(moduleCtx)}
          </PluginErrorBoundary>
        ) : null
      )}

      {pendingCloseTab && (
        <Modal
          title="Unsaved Changes"
          size="sm"
          onClose={() => setPendingCloseTabId(null)}
        >
          <div className="p-5 space-y-4">
            <p
              className="text-[12.5px] font-light leading-relaxed"
              style={{ color: "var(--ink-secondary)" }}
            >
              <span style={{ color: "var(--ink-primary)" }}>
                {pendingCloseTab.item?.name ?? "This tab"}
              </span>{" "}
              has unsaved changes. Discard them and close the tab?
            </p>
            <div className="flex items-center justify-end gap-2">
              <Button variant="ghost" onClick={() => setPendingCloseTabId(null)}>
                {t.newFileCancel}
              </Button>
              <Button
                variant="primary"
                onClick={() => {
                  const id = pendingCloseTab.id;
                  setPendingCloseTabId(null);
                  tabState.closeTab(id, { force: true });
                }}
              >
                Discard &amp; Close
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Software-rendered Aterves cursor (immune to Windows 11 cursor disappearance bug) */}
      <AtervesCursor
        mode={prefs.cursorMode}
        overrideCursor={dragState ? (dragState.copyMode ? "copy" : "grabbing") : null}
      />

      {newWorkspaceModalOpen && (
        <NewWorkspaceModal
          rootDir={ws.rootStatus.rootDir}
          onCreate={async (name) => {
            await ws.createNewWorkspace(name);
          }}
          onClose={() => setNewWorkspaceModalOpen(false)}
        />
      )}

      {unlinkedModalOpen && ws.activeWorkspace && (
        <UnlinkedRecordsModal
          workspaceId={ws.activeWorkspace.id}
          workspaceName={ws.activeWorkspace.name}
          records={ws.unlinkedRecords}
          onClose={() => setUnlinkedModalOpen(false)}
          onRescan={ws.reconcileActiveWorkspace}
          onRelink={ws.relinkRecord}
          onDiscard={ws.discardUnlinkedRecords}
        />
      )}

      {paletteOpen && (
        <CommandPalette
          t={t}
          locale={prefs.locale}
          bilingual={prefs.bilingual}
          items={paletteItems}
          recentIds={recentCommandIds}
          selectionLabel={
            ws.selectedIds.length > 1 && ws.selectedItem
              ? `${ws.selectedItem.name} (+${ws.selectedIds.length - 1})`
              : ws.selectedItem?.name ?? null
          }
          onExecute={handleExecutePaletteItem}
          onClose={() => setPaletteOpen(false)}
        />
      )}
    </div>
  );
}

export default App;
