import { useEffect } from "react";
import { dispatchModuleKeyDown } from "../registry";
import { toggleNotificationCenter } from "../notifications";
import type {
  ActiveModal,
  FileClipboardState,
  ModuleRuntimeContext,
  WorkspaceTab,
} from "../types";
import { handleSmartPasteEvent } from "../../modules/smart-clipboard";
import { recordClipboardEntry } from "../../modules/smart-clipboard/historyApi";

interface UseGlobalShortcutsOptions {
  screen: "onboarding" | "workspace" | "settings";
  hasWorkspaces: boolean;
  activeWorkspaceId: string;
  activeTab: WorkspaceTab | undefined;
  activeModal: ActiveModal | null;
  paletteOpen: boolean;
  pendingCloseTabId: string | null;
  explorerOpen: boolean;
  vaultOpen: boolean;
  vaultUnlocked: boolean;
  editingItemId: string | null;
  selectedIdsCount: number;
  fileClipboard: FileClipboardState | null;
  moduleCtxRef: React.MutableRefObject<ModuleRuntimeContext>;
  setScreen: (screen: "onboarding" | "workspace" | "settings") => void;
  setPaletteOpen: React.Dispatch<React.SetStateAction<boolean>>;
  clearContextMenu: () => void;
  lockVault: () => void;
  cycleTab: (delta: -1 | 1) => void;
  requestCloseTab: (tabId: string) => void;
  openExplorerTab: (relDir?: string, opts?: { newTab?: boolean }) => void;
  activateTabByIndex: (index: number) => void;
  closeEditor: () => void;
  clearSelection: () => void;
  clearFileClipboard: () => void;
}

export function useGlobalShortcuts({
  screen,
  hasWorkspaces,
  activeWorkspaceId,
  activeTab,
  activeModal,
  paletteOpen,
  pendingCloseTabId,
  explorerOpen,
  vaultOpen,
  vaultUnlocked,
  editingItemId,
  selectedIdsCount,
  fileClipboard,
  moduleCtxRef,
  setScreen,
  setPaletteOpen,
  clearContextMenu,
  lockVault,
  cycleTab,
  requestCloseTab,
  openExplorerTab,
  activateTabByIndex,
  closeEditor,
  clearSelection,
  clearFileClipboard,
}: UseGlobalShortcutsOptions) {
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      void handleSmartPasteEvent(e, moduleCtxRef.current);
    };
    const onCopy = () => {
      if (vaultOpen) return;
      const sel = window.getSelection()?.toString() ?? "";
      if (sel.trim().length > 0) {
        void recordClipboardEntry({
          workspaceId: activeWorkspaceId,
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
  }, [activeWorkspaceId, moduleCtxRef, vaultOpen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;

      if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        clearContextMenu();
        setPaletteOpen((prev) => !prev);
        return;
      }

      if (mod && e.shiftKey && !e.altKey && e.key.toLowerCase() === "l") {
        if (vaultUnlocked) {
          e.preventDefault();
          lockVault();
          return;
        }
      }

      if (e.altKey && e.shiftKey && !mod && e.key.toLowerCase() === "n") {
        e.preventDefault();
        clearContextMenu();
        toggleNotificationCenter();
        return;
      }

      if (paletteOpen || pendingCloseTabId) return;

      if (screen === "workspace" && !activeModal && mod && !e.altKey) {
        if (e.key === "Tab") {
          e.preventDefault();
          cycleTab(e.shiftKey ? -1 : 1);
          return;
        }
        if (!e.shiftKey && e.key.toLowerCase() === "w") {
          if (activeTab && activeTab.kind !== "home" && !activeTab.pinned) {
            e.preventDefault();
            requestCloseTab(activeTab.id);
            return;
          }
        }
        if (!e.shiftKey && e.key.toLowerCase() === "t") {
          e.preventDefault();
          openExplorerTab("", { newTab: true });
          return;
        }
        if (!e.shiftKey && e.key >= "1" && e.key <= "9") {
          e.preventDefault();
          activateTabByIndex(Number(e.key));
          return;
        }
      }

      const targetEl = e.target as HTMLElement | null;
      const tag = targetEl?.tagName;
      const inInput =
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        Boolean(targetEl?.isContentEditable);

      if (dispatchModuleKeyDown(e, inInput, moduleCtxRef.current)) {
        return;
      }

      if (e.key === "Escape" && !inInput) {
        if (screen === "settings") {
          setScreen(hasWorkspaces ? "workspace" : "onboarding");
        } else if (screen === "onboarding" && hasWorkspaces) {
          setScreen("workspace");
        } else if (editingItemId) {
          closeEditor();
        } else if (explorerOpen && selectedIdsCount > 0) {
          clearSelection();
        } else if (explorerOpen && fileClipboard?.mode === "cut") {
          clearFileClipboard();
        }
        clearContextMenu();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    activateTabByIndex,
    activeModal,
    activeTab,
    clearContextMenu,
    clearFileClipboard,
    clearSelection,
    closeEditor,
    cycleTab,
    editingItemId,
    explorerOpen,
    fileClipboard?.mode,
    hasWorkspaces,
    lockVault,
    moduleCtxRef,
    openExplorerTab,
    paletteOpen,
    pendingCloseTabId,
    requestCloseTab,
    screen,
    selectedIdsCount,
    setPaletteOpen,
    setScreen,
    vaultUnlocked,
  ]);
}
