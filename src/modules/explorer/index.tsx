import { isTauriRuntime } from "../../core/ipc";
import type { AtelierModule, WorkspaceItem } from "../../core/types";
import {
  openInBrowser,
  openInTerminal,
  openWithDefault,
  renameItem,
  revealInExplorer,
} from "./api";
import { RenameModal } from "./RenameModal";

export const RENAME_MODAL_ID = "explorer:rename";

export const explorerModule: AtelierModule = {
  id: "explorer",
  code: "MOD.01",
  name: "Explorer",
  jpName: "閲覧",
  enabled: true,
  contextActions: [
    {
      id: "open-in-browser",
      moduleId: "explorer",
      labelKey: "ctxOpenInBrowser",
      target: "item",
      extensions: ["html", "htm"],
      group: "core",
    },
    {
      id: "open-default",
      moduleId: "explorer",
      labelKey: "ctxOpenDefault",
      target: "item",
      group: "core",
    },
    {
      id: "copy-path",
      moduleId: "explorer",
      labelKey: "ctxCopyPath",
      shortcut: "ctrl+c",
      target: "both",
      group: "core",
    },
    {
      id: "reveal-explorer",
      moduleId: "explorer",
      labelKey: "ctxRevealExplorer",
      shortcut: "alt+r",
      target: "both",
      group: "core",
    },
    {
      id: "open-in-terminal",
      moduleId: "explorer",
      labelKey: "ctxOpenInTerminal",
      shortcut: "alt+t",
      target: "both",
      group: "core",
    },
    {
      id: "rename",
      moduleId: "explorer",
      labelKey: "ctxRename",
      shortcut: "f2",
      target: "item",
      group: "core",
    },
  ],
  onAction: (action, item, ctx) => {
    if (action.id === "open-in-browser" && item) {
      void openInBrowser(item.path).catch(console.error);
    } else if (action.id === "open-default" && item) {
      if (item.category === "folder") {
        ctx.openItem(item);
      } else {
        void openWithDefault(item.path).catch(console.error);
      }
    } else if (action.id === "reveal-explorer") {
      const targetPath = item ? item.path : ctx.currentFullPath;
      if (targetPath) void revealInExplorer(targetPath).catch(console.error);
    } else if (action.id === "open-in-terminal") {
      const targetPath = item ? item.path : ctx.currentFullPath;
      if (targetPath) void openInTerminal(targetPath).catch(console.error);
    } else if (action.id === "rename" && item) {
      ctx.openModal(RENAME_MODAL_ID, item);
    } else if (action.id === "copy-path") {
      void navigator.clipboard?.writeText(item ? item.path : ctx.currentFullPath);
    }
  },
  onKeyDown: (e, inInput, ctx) => {
    if (inInput || ctx.ashtrayOpen || !ctx.selectedId) return false;
    const target = ctx.items.find((i) => i.id === ctx.selectedId);
    if (!target) return false;

    if (e.key === "Enter" && !ctx.editingItemId && !ctx.activeModal) {
      e.preventDefault();
      ctx.openItem(target);
      return true;
    }
    if (e.key === "F2") {
      e.preventDefault();
      ctx.openModal(RENAME_MODAL_ID, target);
      return true;
    }
    return false;
  },
  renderModal: (ctx) => {
    if (ctx.activeModal?.id !== RENAME_MODAL_ID) return null;
    const target = ctx.activeModal.payload as WorkspaceItem | undefined;
    if (!target) return null;

    const handleRenameConfirm = async (newName: string) => {
      if (!ctx.activeWorkspace) return;
      if (isTauriRuntime()) {
        try {
          await renameItem(ctx.activeWorkspace.id, target.relPath, newName);
          await ctx.refreshWorkspace();
        } catch (err) {
          console.error("Rename failed:", err);
        }
        return;
      }
      ctx.setItems((prev) =>
        prev.map((it) => (it.id === target.id ? { ...it, name: newName } : it))
      );
    };

    return (
      <RenameModal
        t={ctx.t}
        currentName={target.name}
        onClose={ctx.closeModal}
        onRename={(newName) => void handleRenameConfirm(newName)}
      />
    );
  },
};
