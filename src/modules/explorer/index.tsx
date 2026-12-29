import { isTauriRuntime } from "../../core/ipc";
import type { AtervesModule, ModuleRuntimeContext, WorkspaceItem } from "../../core/types";
import {
  batchRenameItems,
  openInBrowser,
  openInTerminal,
  openWithDefault,
  renameItem,
  revealInExplorer,
} from "./api";
import { BatchRenameModal } from "./BatchRenameModal";
import { RenameModal } from "./RenameModal";

export const RENAME_MODAL_ID = "explorer:rename";
export const BATCH_RENAME_MODAL_ID = "explorer:batch-rename";

function getSelectedTargets(
  item: WorkspaceItem | null,
  ctx: ModuleRuntimeContext
): WorkspaceItem[] {
  if (item && ctx.selectedIds.includes(item.id) && ctx.selectedIds.length > 1) {
    const set = new Set(ctx.selectedIds);
    return ctx.items.filter((i) => set.has(i.id));
  }
  if (item) return [item];
  if (ctx.selectedIds.length > 0) {
    const set = new Set(ctx.selectedIds);
    return ctx.items.filter((i) => set.has(i.id));
  }
  return [];
}

export const explorerModule: AtervesModule = {
  id: "explorer",
  code: "PLG.01",
  order: 1,
  category: "workspace",
  name: "Explorer",
  jpName: "閲覧",
  enabled: true,
  docs: {
    summary: "Browse, select, drag-and-drop, copy/cut/paste, and rename files across watched workspaces.",
    capabilities: [
      "Folder tree & breadcrumb navigation",
      "Multi-select, drag-and-drop move/copy, inline rename",
      "Reveal in OS Explorer, open in terminal, or open HTML in browser",
    ],
    shortcuts: ["Enter", "F2", "Ctrl+C / X / V", "Backspace"],
    aiContext: "Workspace file browser with multi-select, drag-and-drop, copy/cut/paste, rename, and OS shell actions.",
  },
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
      id: "copy-item",
      moduleId: "explorer",
      labelKey: "ctxCopy",
      shortcut: "ctrl+c",
      target: "item",
      group: "core",
    },
    {
      id: "cut-item",
      moduleId: "explorer",
      labelKey: "ctxCut",
      shortcut: "ctrl+x",
      target: "item",
      group: "core",
    },
    {
      id: "paste-item",
      moduleId: "explorer",
      labelKey: "ctxPaste",
      shortcut: "ctrl+v",
      target: "both",
      group: "core",
    },
    {
      id: "copy-path",
      moduleId: "explorer",
      labelKey: "ctxCopyPath",
      shortcut: "ctrl+shift+c",
      target: "both",
      secondary: true,
      group: "metadata",
    },
    {
      id: "refresh-view",
      moduleId: "explorer",
      label: "Refresh",
      target: "both",
      group: "core",
    },
    {
      id: "reveal-explorer",
      moduleId: "explorer",
      labelKey: "ctxRevealExplorer",
      shortcut: "alt+r",
      target: "both",
      secondary: true,
      group: "metadata",
    },
    {
      id: "open-in-terminal",
      moduleId: "explorer",
      labelKey: "ctxOpenInTerminal",
      shortcut: "alt+t",
      target: "both",
      secondary: true,
      group: "metadata",
    },
    {
      id: "rename",
      moduleId: "explorer",
      labelKey: "ctxRename",
      shortcut: "f2",
      target: "item",
      maxSelection: 1,
      group: "core",
    },
    {
      id: "batch-rename",
      moduleId: "explorer",
      labelKey: "ctxBatchRename",
      shortcut: "ctrl+shift+r",
      target: "item",
      minSelection: 2,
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
    } else if (action.id === "copy-item") {
      const targets = getSelectedTargets(item, ctx);
      if (targets.length > 0) ctx.copyItemsToClipboard(targets, "copy");
    } else if (action.id === "cut-item") {
      const targets = getSelectedTargets(item, ctx);
      if (targets.length > 0) ctx.copyItemsToClipboard(targets, "cut");
    } else if (action.id === "paste-item") {
      void ctx.pasteFileClipboard();
    } else if (action.id === "reveal-explorer") {
      const targetPath = item ? item.path : ctx.currentFullPath;
      if (targetPath) void revealInExplorer(targetPath).catch(console.error);
    } else if (action.id === "open-in-terminal") {
      const targetPath = item ? item.path : ctx.currentFullPath;
      if (targetPath) void openInTerminal(targetPath).catch(console.error);
    } else if (action.id === "rename" && item) {
      const targets = getSelectedTargets(item, ctx);
      if (targets.length > 1) {
        ctx.openModal(BATCH_RENAME_MODAL_ID, targets);
      } else {
        ctx.openModal(RENAME_MODAL_ID, item);
      }
    } else if (action.id === "batch-rename") {
      const targets = getSelectedTargets(item, ctx);
      const list = targets.length > 0 ? targets : ctx.items;
      if (list.length > 0) {
        ctx.openModal(BATCH_RENAME_MODAL_ID, list);
      }
    } else if (action.id === "copy-path") {
      const targets = getSelectedTargets(item, ctx);
      const text =
        targets.length > 0
          ? targets.map((t) => t.path).join("\n")
          : ctx.currentFullPath;
      void navigator.clipboard?.writeText(text);
    } else if (action.id === "refresh-view") {
      void ctx.refreshWorkspace();
    }
  },
  onKeyDown: (e, inInput, ctx) => {
    if (
      inInput ||
      ctx.screen !== "workspace" ||
      !ctx.explorerOpen ||
      ctx.editingItemId ||
      ctx.activeModal
    ) {
      return false;
    }

    const mod = e.ctrlKey || e.metaKey;
    const keyLower = e.key.toLowerCase();

    // Ctrl+Shift+R: Batch rename selected items (or all items in current folder)
    if (mod && e.shiftKey && !e.altKey && keyLower === "r") {
      e.preventDefault();
      const targets = getSelectedTargets(null, ctx);
      const list = targets.length > 0 ? targets : ctx.items;
      if (list.length > 0) {
        ctx.openModal(BATCH_RENAME_MODAL_ID, list);
      }
      return true;
    }

    // Alt+R: Reveal selected item or current folder in OS Explorer
    if (e.altKey && !mod && !e.shiftKey && keyLower === "r") {
      e.preventDefault();
      const target = ctx.selectedId
        ? ctx.items.find((i) => i.id === ctx.selectedId)
        : null;
      const targetPath = target?.path || ctx.currentFullPath;
      if (targetPath) {
        void revealInExplorer(targetPath).catch(console.error);
      }
      return true;
    }

    // Alt+T: Open selected item or current folder in Terminal
    if (e.altKey && !mod && !e.shiftKey && keyLower === "t") {
      e.preventDefault();
      const target = ctx.selectedId
        ? ctx.items.find((i) => i.id === ctx.selectedId)
        : null;
      const targetPath = target?.path || ctx.currentFullPath;
      if (targetPath) {
        void openInTerminal(targetPath).catch(console.error);
      }
      return true;
    }

    // Ctrl+A: Select all items in current directory
    if (mod && !e.shiftKey && keyLower === "a") {
      e.preventDefault();
      if (ctx.items.length > 0) {
        ctx.setSelectedIds(
          ctx.items.map((it) => it.id),
          ctx.items[0].id
        );
      }
      return true;
    }

    // Ctrl+C: Copy selected items to file clipboard
    if (mod && !e.shiftKey && keyLower === "c") {
      const targets = getSelectedTargets(null, ctx);
      if (targets.length > 0) {
        e.preventDefault();
        ctx.copyItemsToClipboard(targets, "copy");
        return true;
      }
      return false;
    }

    // Ctrl+Shift+C: Copy path(s)
    if (mod && e.shiftKey && keyLower === "c") {
      e.preventDefault();
      const targets = getSelectedTargets(null, ctx);
      const text =
        targets.length > 0
          ? targets.map((t) => t.path).join("\n")
          : ctx.currentFullPath;
      void navigator.clipboard?.writeText(text);
      return true;
    }

    // Ctrl+X: Cut selected items
    if (mod && !e.shiftKey && keyLower === "x") {
      const targets = getSelectedTargets(null, ctx);
      if (targets.length > 0) {
        e.preventDefault();
        ctx.copyItemsToClipboard(targets, "cut");
        return true;
      }
      return false;
    }

    // Backspace: Navigate up to parent folder
    if (e.key === "Backspace" && !mod && ctx.activeRelDir !== "") {
      e.preventDefault();
      ctx.navigateUp();
      return true;
    }

    // ArrowUp / ArrowDown: Move or extend selection
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && ctx.items.length > 0) {
      e.preventDefault();
      const delta = e.key === "ArrowDown" ? 1 : -1;
      const currentIdx = ctx.selectedId
        ? ctx.items.findIndex((i) => i.id === ctx.selectedId)
        : -1;
      const nextIdx =
        currentIdx < 0
          ? delta > 0
            ? 0
            : ctx.items.length - 1
          : Math.max(0, Math.min(ctx.items.length - 1, currentIdx + delta));
      const nextItem = ctx.items[nextIdx];
      if (!nextItem) return true;

      if (e.shiftKey) {
        const anchorIdx = ctx.selectionAnchorId
          ? ctx.items.findIndex((i) => i.id === ctx.selectionAnchorId)
          : currentIdx >= 0
          ? currentIdx
          : nextIdx;
        const start = Math.min(anchorIdx >= 0 ? anchorIdx : 0, nextIdx);
        const end = Math.max(anchorIdx >= 0 ? anchorIdx : 0, nextIdx);
        const rangeIds = ctx.items.slice(start, end + 1).map((it) => it.id);
        // Ensure nextItem is last in array so selectedId tracks the active cursor
        const ordered = [...rangeIds.filter((id) => id !== nextItem.id), nextItem.id];
        ctx.setSelectedIds(ordered, ctx.selectionAnchorId ?? ctx.items[start]?.id ?? nextItem.id);
      } else {
        ctx.setSelectedIds([nextItem.id], nextItem.id);
      }
      return true;
    }

    if (!ctx.selectedId) return false;
    const target = ctx.items.find((i) => i.id === ctx.selectedId);
    if (!target) return false;

    if (e.key === "Enter") {
      e.preventDefault();
      ctx.openItem(target);
      return true;
    }
    if (e.key === "F2") {
      e.preventDefault();
      const targets = getSelectedTargets(target, ctx);
      if (targets.length > 1) {
        ctx.openModal(BATCH_RENAME_MODAL_ID, targets);
      } else {
        ctx.openModal(RENAME_MODAL_ID, target);
      }
      return true;
    }
    return false;
  },
  renderModal: (ctx) => {
    if (ctx.activeModal?.id === BATCH_RENAME_MODAL_ID) {
      const targets = (ctx.activeModal.payload as WorkspaceItem[] | undefined) ?? [];
      if (targets.length === 0) return null;
      const parentName =
        ctx.activeRelDir.split("/").filter(Boolean).pop() ||
        ctx.activeWorkspace?.name ||
        "root";

      return (
        <BatchRenameModal
          t={ctx.t}
          items={targets}
          parentFolderName={parentName}
          onClose={ctx.closeModal}
          onConfirm={async (entries) => {
            if (!ctx.activeWorkspace) return [];
            if (isTauriRuntime()) {
              const res = await batchRenameItems(
                ctx.activeWorkspace.id,
                entries.map((e) => ({ oldRelPath: e.oldRelPath, newName: e.newName }))
              );
              await ctx.refreshWorkspace();
              return res.errors;
            }
            const byId = new Map(entries.map((e) => [e.id, e.newName]));
            ctx.setItems((prev) =>
              prev.map((it) => (byId.has(it.id) ? { ...it, name: byId.get(it.id)! } : it))
            );
            return [];
          }}
        />
      );
    }

    if (ctx.activeModal?.id !== RENAME_MODAL_ID) return null;
    const target = ctx.activeModal.payload as WorkspaceItem | undefined;
    if (!target) return null;

    const handleRenameConfirm = async (newName: string) => {
      if (!ctx.activeWorkspace) return;
      if (isTauriRuntime()) {
        await renameItem(ctx.activeWorkspace.id, target.relPath, newName);
        await ctx.refreshWorkspace();
        return;
      }
      ctx.setItems((prev) =>
        prev.map((it) => (it.id === target.id ? { ...it, name: newName } : it))
      );
    };

    const targetParent = target.relPath.includes("/")
      ? target.relPath.slice(0, target.relPath.lastIndexOf("/"))
      : "";
    const siblingNames = ctx.items
      .filter((it) => {
        const parent = it.relPath.includes("/")
          ? it.relPath.slice(0, it.relPath.lastIndexOf("/"))
          : "";
        return parent === targetParent;
      })
      .map((it) => it.name);

    return (
      <RenameModal
        t={ctx.t}
        currentName={target.name}
        siblingNames={siblingNames}
        isDir={target.category === "folder"}
        onClose={ctx.closeModal}
        onRename={handleRenameConfirm}
      />
    );
  },
};
