import { useCallback, useEffect, useState } from "react";
import type { WorkspaceTab } from "../types";
import {
  createLibraryRootFolder,
  listLibraryFolders,
  removeCustomLibraryFolder,
} from "../../modules/library/api";

interface UseLibraryFoldersOptions {
  hydrated: boolean;
  rootConfigured: boolean;
  rootDir: string | null;
  activeWorkspaceId: string;
  tabs: WorkspaceTab[];
  activeTab: WorkspaceTab | undefined;
  closeTab: (tabId: string, opts?: { force?: boolean }) => unknown;
  openExplorerTab: (relDir?: string) => void;
  setScreen: (screen: "onboarding" | "workspace" | "settings") => void;
  refreshCurrent: () => Promise<void>;
  bumpLibrary: () => void;
}

export function useLibraryFolders({
  hydrated,
  rootConfigured,
  rootDir,
  activeWorkspaceId,
  tabs,
  activeTab,
  closeTab,
  openExplorerTab,
  setScreen,
  refreshCurrent,
  bumpLibrary,
}: UseLibraryFoldersOptions) {
  const [libraryFolders, setLibraryFolders] = useState<string[]>([
    "Documents",
    "Pictures",
    "Audio",
    "Videos",
  ]);

  useEffect(() => {
    if (!hydrated || !rootConfigured) return;
    void listLibraryFolders().then(setLibraryFolders).catch(console.error);
  }, [hydrated, rootDir, rootConfigured]);

  const addLibraryFolder = useCallback(
    async (name: string) => {
      const folder = await createLibraryRootFolder(name);
      setLibraryFolders((current) =>
        current.includes(folder) ? current : [...current, folder].sort()
      );
      bumpLibrary();
      return folder;
    },
    [bumpLibrary]
  );

  const removeLibraryFolder = useCallback(
    async (name: string) => {
      await removeCustomLibraryFolder(name, activeWorkspaceId);
      setLibraryFolders((current) =>
        current.filter((folder) => folder.toLowerCase() !== name.toLowerCase())
      );
      const deletedTabs = tabs.filter(
        (tab) =>
          tab.kind === "library-custom" &&
          tab.libraryFolder?.toLowerCase() === name.toLowerCase()
      );
      for (const tab of deletedTabs) closeTab(tab.id, { force: true });
      if (
        activeTab?.kind === "library-custom" &&
        activeTab.libraryFolder?.toLowerCase() === name.toLowerCase()
      ) {
        setScreen("workspace");
        openExplorerTab("");
      }
      await refreshCurrent();
      bumpLibrary();
    },
    [
      activeTab,
      activeWorkspaceId,
      bumpLibrary,
      closeTab,
      openExplorerTab,
      refreshCurrent,
      setScreen,
      tabs,
    ]
  );

  return {
    libraryFolders,
    setLibraryFolders,
    addLibraryFolder,
    removeLibraryFolder,
  };
}
