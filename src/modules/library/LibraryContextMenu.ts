import { open as openDialog } from "@tauri-apps/plugin-dialog";
import type {
  BackgroundJob,
  ContextAction,
  FileClipboardState,
  LibraryItem,
  WorkspaceItem,
} from "../../core/types";
import { isHtmlExtension, libraryItemToWorkspaceItem } from "../../core/file-browser";
import { extractArchive, isArchiveFileName } from "../archive/api";
import {
  openInBrowser,
  openInTerminal,
  openWithDefault,
  revealInExplorer,
} from "../explorer/api";

export interface BuildLibraryContextMenuOptions {
  item: LibraryItem | null;
  selectedSet: Set<string>;
  selectedItems: LibraryItem[];
  fileClipboard: FileClipboardState | null;
  activeWorkspaceId: string;
  activeWorkspaceName: string;
  hasMoveToVault: boolean;
  hasOpenImageStudio: boolean;
  hasOpenMediaStudio: boolean;
  hasOpenWaifu2x: boolean;
}

export function buildLibraryContextMenuActions({
  item: ctxItem,
  selectedSet,
  selectedItems,
  fileClipboard,
  activeWorkspaceId,
  activeWorkspaceName,
  hasMoveToVault,
  hasOpenImageStudio,
  hasOpenMediaStudio,
  hasOpenWaifu2x,
}: BuildLibraryContextMenuOptions): ContextAction[] {
  if (!ctxItem) {
    const bg: ContextAction[] = [
      { id: "lib:refresh", moduleId: "library", label: "Refresh", group: "core" },
      {
        id: "lib:copy-path",
        moduleId: "library",
        labelKey: "ctxCopyPath",
        shortcut: "ctrl+shift+c",
        group: "core",
      },
    ];
    if (fileClipboard && fileClipboard.items.length > 0) {
      bg.push({
        id: "lib:paste",
        moduleId: "library",
        label: `Paste (${fileClipboard.items.length})`,
        shortcut: "ctrl+v",
        group: "core",
      });
    }
    bg.push(
      {
        id: "lib:new-file",
        moduleId: "library",
        labelKey: "ctxNewFile",
        shortcut: "ctrl+n",
        group: "create",
      },
      {
        id: "lib:new-folder",
        moduleId: "library",
        labelKey: "ctxNewFolder",
        shortcut: "ctrl+shift+n",
        group: "create",
      },
      {
        id: "lib:reveal-explorer",
        moduleId: "library",
        labelKey: "ctxRevealExplorer",
        shortcut: "alt+r",
        secondary: true,
        group: "metadata",
      },
      {
        id: "lib:open-terminal",
        moduleId: "library",
        labelKey: "ctxOpenInTerminal",
        shortcut: "alt+t",
        secondary: true,
        group: "metadata",
      }
    );
    return bg;
  }

  const targets = selectedSet.has(ctxItem.relPath) ? selectedItems : [ctxItem];
  const isHtml = !ctxItem.isDir && isHtmlExtension(ctxItem.ext);
  const hasFiles = targets.some((it) => !it.isDir);
  const imageTargets = targets.filter((it) => !it.isDir && it.category === "image");
  const mediaTargets = targets.filter(
    (it) => !it.isDir && (it.category === "video" || it.category === "audio")
  );

  const actions: ContextAction[] = [
    {
      id: "lib:open",
      moduleId: "library",
      label: ctxItem.isDir ? "Open Folder" : "Open in Aterves",
      shortcut: "enter",
      group: "core",
    },
  ];
  if (isHtml) {
    actions.push({
      id: "lib:open-browser",
      moduleId: "library",
      labelKey: "ctxOpenInBrowser",
      group: "core",
    });
  }
  if (imageTargets.length > 0 && (hasOpenImageStudio || hasOpenWaifu2x)) {
    if (hasOpenImageStudio) {
      actions.push({
        id: "lib:image-studio",
        moduleId: "media-ffmpeg",
        label:
          imageTargets.length > 1
            ? `Image Studio (${imageTargets.length})`
            : "Image Studio",
        group: "media",
      });
    }
    if (hasOpenWaifu2x) {
      actions.push({
        id: "lib:waifu2x",
        moduleId: "waifu2x",
        label:
          imageTargets.length > 1
            ? `AI Upscale (${imageTargets.length})`
            : "AI Upscale (Waifu2x)",
        group: "media",
      });
    }
  }
  if (mediaTargets.length > 0 && hasOpenMediaStudio) {
    actions.push({
      id: "lib:media-studio",
      moduleId: "media-ffmpeg",
      label:
        mediaTargets.length > 1
          ? `Media Studio (${mediaTargets.length})`
          : "Media Studio",
      group: "media",
    });
  }
  if (!ctxItem.isDir) {
    actions.push({
      id: "lib:open-default",
      moduleId: "library",
      labelKey: "ctxOpenDefault",
      group: "core",
    });
    if (isArchiveFileName(ctxItem.name, ctxItem.ext)) {
      actions.push(
        {
          id: "lib:extract-subfolder",
          moduleId: "library",
          label: "Extract Archive",
          group: "core",
        },
        {
          id: "lib:extract-here",
          moduleId: "library",
          label: "Extract Here",
          group: "core",
        },
        {
          id: "lib:extract-to",
          moduleId: "library",
          label: "Extract to...",
          secondary: true,
          group: "core",
        }
      );
    }
  }
  if (activeWorkspaceId) {
    actions.push(
      {
        id: "lib:move-ws",
        moduleId: "library",
        label: `Move → ${activeWorkspaceName}`,
        group: "core",
      },
      {
        id: "lib:copy-ws",
        moduleId: "library",
        label: `Copy → ${activeWorkspaceName}`,
        group: "core",
      }
    );
  }
  actions.push(
    {
      id: "lib:copy",
      moduleId: "library",
      labelKey: "ctxCopy",
      shortcut: "ctrl+c",
      group: "create",
    },
    {
      id: "lib:cut",
      moduleId: "library",
      labelKey: "ctxCut",
      shortcut: "ctrl+x",
      group: "create",
    }
  );
  if (fileClipboard && fileClipboard.items.length > 0) {
    actions.push({
      id: "lib:paste",
      moduleId: "library",
      label: `Paste (${fileClipboard.items.length})`,
      shortcut: "ctrl+v",
      group: "create",
    });
  }
  if (targets.length === 1) {
    actions.push({
      id: "lib:rename",
      moduleId: "library",
      labelKey: "ctxRename",
      shortcut: "f2",
      group: "core",
    });
  } else if (targets.length > 1) {
    actions.push({
      id: "lib:batch-rename",
      moduleId: "library",
      labelKey: "ctxBatchRename",
      shortcut: "ctrl+shift+r",
      group: "core",
    });
  }
  actions.push(
    {
      id: "lib:copy-path",
      moduleId: "library",
      labelKey: "ctxCopyPath",
      shortcut: "ctrl+shift+c",
      secondary: true,
      group: "metadata",
    },
    {
      id: "lib:reveal-explorer",
      moduleId: "library",
      labelKey: "ctxRevealExplorer",
      shortcut: "alt+r",
      secondary: true,
      group: "metadata",
    },
    {
      id: "lib:open-terminal",
      moduleId: "library",
      labelKey: "ctxOpenInTerminal",
      shortcut: "alt+t",
      secondary: true,
      group: "metadata",
    }
  );
  if (hasMoveToVault && hasFiles) {
    actions.push(
      {
        id: "lib:move-vault",
        moduleId: "library",
        label: "Move to Vault (E2EE)",
        secondary: true,
        group: "transfer",
      },
      {
        id: "lib:copy-vault",
        moduleId: "library",
        label: "Copy to Vault (E2EE)",
        secondary: true,
        group: "transfer",
      }
    );
  }
  actions.push({
    id: "lib:ashtray",
    moduleId: "library",
    labelKey: "ctxFlickToAsh",
    shortcut: "del",
    accent: true,
    group: "danger",
  });
  return actions;
}

export interface RunLibraryContextActionDeps {
  action: ContextAction;
  ctxItem: LibraryItem | null;
  targets: LibraryItem[];
  filtered: LibraryItem[];
  currentDir: string;
  onOpenItem: (item: LibraryItem) => void;
  onOpenImageStudio?: (items: WorkspaceItem[]) => void;
  onOpenWaifu2x?: (items: WorkspaceItem[]) => void;
  onOpenMediaStudio?: (items: WorkspaceItem[]) => void;
  onMoveToVault?: (items: WorkspaceItem[], copyMode?: boolean) => void;
  onTransferBatch: (targets: LibraryItem[], copyMode: boolean) => Promise<void>;
  onCopyOrCut: (targets: LibraryItem[], mode: "copy" | "cut") => void;
  onPaste: () => Promise<void>;
  onNewFile: () => void;
  onNewFolder: () => void;
  onStartRename: (item: LibraryItem) => void;
  onOpenBatchRename: (items: LibraryItem[]) => void;
  onRefresh: () => Promise<void>;
  onFlickBatch: (targets: LibraryItem[]) => Promise<void>;
  onReportJob?: (job: BackgroundJob) => void;
  flashNotice: (msg: string) => void;
}

export function runLibraryContextAction({
  action,
  ctxItem,
  targets,
  filtered,
  currentDir,
  onOpenItem,
  onOpenImageStudio,
  onOpenWaifu2x,
  onOpenMediaStudio,
  onMoveToVault,
  onTransferBatch,
  onCopyOrCut,
  onPaste,
  onNewFile,
  onNewFolder,
  onStartRename,
  onOpenBatchRename,
  onRefresh,
  onFlickBatch,
  onReportJob,
  flashNotice,
}: RunLibraryContextActionDeps): void {
  switch (action.id) {
    case "lib:open":
      if (ctxItem) onOpenItem(ctxItem);
      break;
    case "lib:image-studio": {
      const imgs = targets
        .filter((it) => !it.isDir && it.category === "image")
        .map(libraryItemToWorkspaceItem);
      if (imgs.length > 0) onOpenImageStudio?.(imgs);
      break;
    }
    case "lib:waifu2x": {
      const imgs = targets
        .filter((it) => !it.isDir && it.category === "image")
        .map(libraryItemToWorkspaceItem);
      if (imgs.length > 0) onOpenWaifu2x?.(imgs);
      break;
    }
    case "lib:media-studio": {
      const media = targets
        .filter((it) => !it.isDir && (it.category === "video" || it.category === "audio"))
        .map(libraryItemToWorkspaceItem);
      if (media.length > 0) onOpenMediaStudio?.(media);
      break;
    }
    case "lib:open-browser":
      if (ctxItem) void openInBrowser(ctxItem.path);
      break;
    case "lib:open-default":
      if (ctxItem) void openWithDefault(ctxItem.path);
      break;
    case "lib:extract-subfolder":
    case "lib:extract-here":
    case "lib:extract-to":
      if (ctxItem && isArchiveFileName(ctxItem.name, ctxItem.ext)) {
        void (async () => {
          let destDir: string | undefined;
          let createSubfolder = action.id === "lib:extract-subfolder";
          if (action.id === "lib:extract-to") {
            const picked = await openDialog({
              directory: true,
              multiple: false,
              title: `Extract ${ctxItem.name} to...`,
            });
            if (typeof picked !== "string" || !picked) return;
            destDir = picked;
            createSubfolder = false;
          }
          const jobId = `unzip-${Date.now()}`;
          onReportJob?.({
            id: jobId,
            moduleId: "archive",
            label: "Extract Archive",
            targetFile: ctxItem.name,
            progress: 45,
            status: "running",
          });
          try {
            const res = await extractArchive(ctxItem.path, destDir, undefined, createSubfolder);
            await onRefresh();
            onReportJob?.({
              id: jobId,
              moduleId: "archive",
              label: "Extracted",
              targetFile: ctxItem.name,
              progress: 100,
              status: "done",
              detail: `${res.extractedCount} files`,
            });
            flashNotice(`Extracted ${res.extractedCount} file${res.extractedCount === 1 ? "" : "s"}`);
          } catch (err) {
            const detail = err instanceof Error ? err.message : String(err);
            onReportJob?.({
              id: jobId,
              moduleId: "archive",
              label: "Extraction failed",
              targetFile: ctxItem.name,
              progress: 0,
              status: "error",
              detail,
            });
            flashNotice(detail);
          }
        })();
      }
      break;
    case "lib:move-ws":
      void onTransferBatch(targets, false);
      break;
    case "lib:copy-ws":
      void onTransferBatch(targets, true);
      break;
    case "lib:copy":
      onCopyOrCut(targets, "copy");
      break;
    case "lib:cut":
      onCopyOrCut(targets, "cut");
      break;
    case "lib:paste":
      void onPaste();
      break;
    case "lib:new-file":
      onNewFile();
      break;
    case "lib:new-folder":
      onNewFolder();
      break;
    case "lib:rename":
      if (targets.length > 1) {
        onOpenBatchRename(targets);
      } else if (ctxItem) {
        onStartRename(ctxItem);
      }
      break;
    case "lib:batch-rename": {
      const list = targets.length > 0 ? targets : filtered;
      if (list.length > 0) onOpenBatchRename(list);
      break;
    }
    case "lib:copy-path": {
      const text = targets.length > 0 ? targets.map((it) => it.path).join("\n") : currentDir;
      if (text) {
        void navigator.clipboard?.writeText(text);
        flashNotice(targets.length > 1 ? `Copied ${targets.length} paths` : "Copied path");
      }
      break;
    }
    case "lib:refresh":
      void onRefresh();
      break;
    case "lib:reveal-explorer": {
      const p = ctxItem ? ctxItem.path : currentDir;
      if (p) void revealInExplorer(p);
      break;
    }
    case "lib:open-terminal": {
      const p = ctxItem ? ctxItem.path : currentDir;
      if (p) void openInTerminal(p);
      break;
    }
    case "lib:move-vault":
      onMoveToVault?.(targets.map(libraryItemToWorkspaceItem), false);
      break;
    case "lib:copy-vault":
      onMoveToVault?.(targets.map(libraryItemToWorkspaceItem), true);
      break;
    case "lib:ashtray":
      void onFlickBatch(targets);
      break;
  }
}
