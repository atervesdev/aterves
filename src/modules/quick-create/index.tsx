import { isTauriRuntime } from "../../core/ipc";
import type { AtelierModule, WorkspaceItem } from "../../core/types";
import { createFile, createFolder } from "./api";
import { NewFileModal } from "./NewFileModal";
import { NewFolderModal } from "./NewFolderModal";

export const NEW_FILE_MODAL_ID = "quick-create:new-file";
export const NEW_FOLDER_MODAL_ID = "quick-create:new-folder";

export const quickCreateModule: AtelierModule = {
  id: "quick-create",
  code: "PLG.02",
  order: 2,
  category: "workspace",
  name: "Quick Create",
  jpName: "雛形生成",
  enabled: true,
  docs: {
    summary: "Create new files from templates or new folders inside the active workspace directory.",
    capabilities: [
      "New file modal with boilerplate templates (Markdown, JSON, code, CSV)",
      "New folder modal inside current directory",
    ],
    shortcuts: ["Ctrl+N", "Ctrl+Shift+N"],
    aiContext: "Creates new files (with templates) and folders in the current workspace directory (Ctrl+N, Ctrl+Shift+N).",
  },
  contextActions: [
    {
      id: "new-file",
      moduleId: "quick-create",
      labelKey: "ctxNewFile",
      shortcut: "ctrl+n",
      target: "background",
      group: "create",
    },
    {
      id: "new-folder",
      moduleId: "quick-create",
      labelKey: "ctxNewFolder",
      shortcut: "ctrl+shift+n",
      target: "background",
      group: "create",
    },
  ],
  quickActions: [
    {
      id: "new-file",
      moduleId: "quick-create",
      labelKey: "ctxNewFile",
      descriptionKey: "quickActionNewFileDesc",
      shortcut: "ctrl+n",
      icon: "file",
      order: 20,
    },
    {
      id: "new-folder",
      moduleId: "quick-create",
      labelKey: "ctxNewFolder",
      descriptionKey: "quickActionNewFolderDesc",
      shortcut: "ctrl+shift+n",
      icon: "folder",
      order: 30,
    },
  ],
  onAction: (action, _item, ctx) => {
    if (action.id === "new-file") {
      ctx.openModal(NEW_FILE_MODAL_ID);
    } else if (action.id === "new-folder") {
      ctx.openModal(NEW_FOLDER_MODAL_ID);
    }
  },
  onQuickAction: (action, ctx) => {
    if (action.id === "new-file") {
      ctx.openModal(NEW_FILE_MODAL_ID);
    } else if (action.id === "new-folder") {
      ctx.openModal(NEW_FOLDER_MODAL_ID);
    }
  },
  onKeyDown: (e, inInput, ctx) => {
    if (inInput) return false;
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "n") {
      if (
        ctx.screen === "workspace" &&
        ctx.activeWorkspaceId &&
        ctx.explorerOpen &&
        !ctx.activeModal
      ) {
        e.preventDefault();
        ctx.openModal(e.shiftKey ? NEW_FOLDER_MODAL_ID : NEW_FILE_MODAL_ID);
        return true;
      }
      return false;
    }
    return false;
  },
  renderModal: (ctx) => {
    if (ctx.activeModal?.id === NEW_FILE_MODAL_ID) {
      const handleCreateFile = async (filename: string) => {
        if (!ctx.activeWorkspace) return;
        if (isTauriRuntime()) {
          try {
            const created = await createFile(
              ctx.activeWorkspace.id,
              ctx.activeRelDir,
              filename
            );
            await ctx.refreshWorkspace();
            ctx.setSelectedId(created.id);
            if (created.category === "code" || created.category === "text") {
              ctx.openInEditor(created);
            }
          } catch (err) {
            console.error("Failed to create file:", err);
          }
          return;
        }

        const nextNum = String(ctx.items.length + 1).padStart(2, "0");
        const lastDot = filename.lastIndexOf(".");
        const extRaw =
          lastDot > 0 && lastDot < filename.length - 1
            ? filename.slice(lastDot + 1).toLowerCase()
            : "file";
        const newItem: WorkspaceItem = {
          id: `F-${Date.now()}`,
          index: nextNum,
          name: filename,
          ext: extRaw.toUpperCase(),
          category: "code",
          path: `${ctx.currentFullPath}\\${filename}`,
          relPath: ctx.activeRelDir ? `${ctx.activeRelDir}/${filename}` : filename,
          sizeBytes: 0,
          sizeLabel: "0 B",
          modified: "now",
          tags: [],
          note: "",
        };
        ctx.setItems((prev) => [newItem, ...prev]);
        ctx.openInEditor(newItem);
      };

      return (
        <NewFileModal
          t={ctx.t}
          onClose={ctx.closeModal}
          onCreate={(filename) => void handleCreateFile(filename)}
        />
      );
    }

    if (ctx.activeModal?.id === NEW_FOLDER_MODAL_ID) {
      const handleCreateFolder = async (folderName: string) => {
        if (!ctx.activeWorkspace) return;
        if (isTauriRuntime()) {
          try {
            const created = await createFolder(
              ctx.activeWorkspace.id,
              ctx.activeRelDir,
              folderName
            );
            await ctx.refreshWorkspace();
            ctx.setSelectedId(created.id);
          } catch (err) {
            console.error("Failed to create folder:", err);
          }
          return;
        }

        const nextNum = String(ctx.items.length + 1).padStart(2, "0");
        const newItem: WorkspaceItem = {
          id: `F-${Date.now()}`,
          index: nextNum,
          name: folderName,
          ext: "DIR",
          category: "folder",
          path: `${ctx.currentFullPath}\\${folderName}`,
          relPath: ctx.activeRelDir ? `${ctx.activeRelDir}/${folderName}` : folderName,
          sizeBytes: 0,
          sizeLabel: "—",
          modified: "now",
          tags: [],
          note: "",
        };
        ctx.setItems((prev) => [newItem, ...prev]);
        ctx.setSelectedId(newItem.id);
      };

      return (
        <NewFolderModal
          t={ctx.t}
          onClose={ctx.closeModal}
          onCreate={(folderName) => void handleCreateFolder(folderName)}
        />
      );
    }

    return null;
  },
};
