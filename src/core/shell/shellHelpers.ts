import {
  getOptionalModuleIds,
  hydrateDisabledModules,
} from "../registry";
import { hydrateExplorerDisplayPrefs } from "../hooks/useExplorerDisplayPrefs";
import { hydrateSidebarFromPreferences } from "../components/Sidebar";
import { hydrateUpdaterPreferences } from "../updater";
import { hydrateHomeFromPreferences } from "../../modules/home/api";
import { hydrateNoteColorFromPreferences } from "../../modules/notes/colors";
import type { LibraryBucket, WorkspaceTab } from "../types";

export function hydrateShellPreferences(
  loaded: Record<string, string>,
  applyCorePreferences: (loaded: Record<string, string>) => void
): void {
  applyCorePreferences(loaded);
  hydrateHomeFromPreferences(loaded);
  hydrateNoteColorFromPreferences(loaded);
  hydrateSidebarFromPreferences(loaded);
  hydrateExplorerDisplayPrefs(loaded);
  hydrateUpdaterPreferences(loaded);

  if (loaded.disabledPlugins) {
    try {
      const parsed = JSON.parse(loaded.disabledPlugins);
      if (Array.isArray(parsed)) {
        hydrateDisabledModules(
          parsed.filter((id): id is string => typeof id === "string")
        );
      }
    } catch {
      /* ignore malformed disabledPlugins */
    }
  } else {
    hydrateDisabledModules(getOptionalModuleIds());
  }
}

export function deriveActiveTabState(activeTab: WorkspaceTab | undefined) {
  const activePluginId = activeTab?.kind === "plugin" ? activeTab.pluginId ?? null : null;
  const activeLibraryBucket: LibraryBucket | null =
    activeTab?.kind === "library-documents"
      ? "documents"
      : activeTab?.kind === "library-pictures"
      ? "pictures"
      : activeTab?.kind === "library-audio"
      ? "audio"
      : activeTab?.kind === "library-videos"
      ? "videos"
      : activeTab?.kind === "library-custom"
      ? activeTab.libraryFolder ?? null
      : null;
  const editingItem = activeTab?.kind === "editor" ? activeTab.item ?? null : null;

  return {
    activePluginId,
    explorerOpen: activeTab?.kind === "explorer",
    homeOpen: activeTab?.kind === "home",
    aiOpen: activePluginId === "ai",
    notesOpen: activePluginId === "notes",
    moodboardOpen: activePluginId === "moodboard",
    downloadsOpen: activePluginId === "downloads",
    thisPcOpen: activeTab?.kind === "this-pc",
    vaultOpen: activePluginId === "vault",
    vpnOpen: activePluginId === "vpn",
    ashtrayOpen: activeTab?.kind === "ashtray",
    activeLibraryBucket,
    editingItem,
    editingItemId: editingItem?.id ?? null,
  };
}
