import { open as openDialog } from "@tauri-apps/plugin-dialog";
import type {
  BackgroundJob,
  ContextAction,
  FileClipboardState,
  LibraryBucket,
  WorkspaceItem,
} from "../../core/types";
import { extractArchive, isArchiveFileName } from "../archive/api";
import {
  openInBrowser,
  openInTerminal,
  openWithDefault,
  revealInExplorer,
} from "../explorer/api";
import type { PcEntry } from "./api";
import { LIBRARY_BUCKETS, toPseudoWorkspaceItem } from "./helpers";

export interface BuildThisPcContextMenuOptions {
  ctxEntry: PcEntry | null;
  currentPath: string | null;
  selectedSet: Set<string>;
  selectedItems: PcEntry[];
  fileClipboard: FileClipboardState | null;
  activeWorkspaceId: string;
  activeWorkspaceName: string;
  hasMoveToVault: boolean;
}

export function buildThisPcContextMenuActions({
  ctxEntry,
  currentPath,
  selectedSet,
  selectedItems,
  fileClipboard,
  activeWorkspaceId,
  activeWorkspaceName,
  hasMoveToVault,
}: BuildThisPcContextMenuOptions): ContextAction[] {
  if (!currentPath) return [];
  if (!ctxEntry) {
    const bg: ContextAction[] = [
      { id: "pc:refresh", moduleId: "this-pc", label: "Refresh", group: "core" },
      {
        id: "pc:copy-path",
        moduleId: "this-pc",
        labelKey: "ctxCopyPath",
        shortcut: "ctrl+shift+c",
        group: "core",
      },
    ];
    if (fileClipboard && fileClipboard.items.length > 0) {
      bg.push({
        id: "pc:paste",
        moduleId: "this-pc",
        label: `Paste (${fileClipboard.items.length})`,
        shortcut: "ctrl+v",
        group: "core",
      });
    }
    bg.push(
      {
        id: "pc:new-file",
        moduleId: "this-pc",
        labelKey: "ctxNewFile",
        shortcut: "ctrl+n",
        group: "create",
      },
      {
        id: "pc:new-folder",
        moduleId: "this-pc",
        labelKey: "ctxNewFolder",
        shortcut: "ctrl+shift+n",
        group: "create",
      },
      {
        id: "pc:reveal-explorer",
        moduleId: "this-pc",
        labelKey: "ctxRevealExplorer",
        shortcut: "alt+r",
        secondary: true,
        group: "metadata",
      },
      {
        id: "pc:open-terminal",
        moduleId: "this-pc",
        labelKey: "ctxOpenInTerminal",
        shortcut: "alt+t",
        secondary: true,
        group: "metadata",
      }
    );
    return bg;
  }

  const targets = selectedSet.has(ctxEntry.path) ? selectedItems : [ctxEntry];
  const isHtml =
    !ctxEntry.isDir &&
    (ctxEntry.ext.toLowerCase() === "html" || ctxEntry.ext.toLowerCase() === "htm");
  const hasFiles = targets.some((it) => !it.isDir);
  const anyAutoLib = targets.some((it) => Boolean(it.libraryBucket));

  const actions: ContextAction[] = [
    {
      id: "pc:open",
      moduleId: "this-pc",
      label: ctxEntry.isDir ? "Open Folder" : "Open",
      shortcut: "enter",
      group: "core",
    },
  ];
  if (isHtml) {
    actions.push({
      id: "pc:open-browser",
      moduleId: "this-pc",
      labelKey: "ctxOpenInBrowser",
      group: "core",
    });
  }
  if (!ctxEntry.isDir) {
    actions.push({
      id: "pc:open-default",
      moduleId: "this-pc",
      labelKey: "ctxOpenDefault",
      group: "core",
    });
    if (isArchiveFileName(ctxEntry.name, ctxEntry.ext)) {
      actions.push(
        { id: "pc:extract-subfolder", moduleId: "this-pc", label: "Extract Archive", group: "core" },
        { id: "pc:extract-here", moduleId: "this-pc", label: "Extract Here", group: "core" },
        {
          id: "pc:extract-to",
          moduleId: "this-pc",
          label: "Extract to...",
          secondary: true,
          group: "core",
        }
      );
    }
  }
  if (activeWorkspaceId) {
    actions.push(
      { id: "pc:move-ws", moduleId: "this-pc", label: `Move → ${activeWorkspaceName}`, group: "core" },
      { id: "pc:copy-ws", moduleId: "this-pc", label: `Copy → ${activeWorkspaceName}`, group: "core" }
    );
  }
  actions.push({
    id: "pc:library-sub",
    moduleId: "this-pc",
    label: "Move → Library",
    group: "core",
    children: [
      ...(anyAutoLib
        ? [{ id: "pc:move-lib-auto", moduleId: "this-pc", label: "Auto-route by type", group: "core" as const }]
        : []),
      ...LIBRARY_BUCKETS.map((b) => ({
        id: `pc:move-lib-${b.id}`,
        moduleId: "this-pc",
        label: `Library / ${b.label}`,
        group: "core" as const,
      })),
    ],
  });
  actions.push(
    { id: "pc:copy", moduleId: "this-pc", labelKey: "ctxCopy", shortcut: "ctrl+c", group: "create" },
    { id: "pc:cut", moduleId: "this-pc", labelKey: "ctxCut", shortcut: "ctrl+x", group: "create" }
  );
  if (fileClipboard && fileClipboard.items.length > 0) {
    actions.push({
      id: "pc:paste",
      moduleId: "this-pc",
      label: `Paste (${fileClipboard.items.length})`,
      shortcut: "ctrl+v",
      group: "create",
    });
  }
  if (targets.length === 1) {
    actions.push({ id: "pc:rename", moduleId: "this-pc", labelKey: "ctxRename", shortcut: "f2", group: "core" });
  } else if (targets.length > 1) {
    actions.push({
      id: "pc:batch-rename",
      moduleId: "this-pc",
      labelKey: "ctxBatchRename",
      shortcut: "ctrl+shift+r",
      group: "core",
    });
  }
  actions.push(
    {
      id: "pc:copy-path",
      moduleId: "this-pc",
      labelKey: "ctxCopyPath",
      shortcut: "ctrl+shift+c",
      secondary: true,
      group: "metadata",
    },
    {
      id: "pc:reveal-explorer",
      moduleId: "this-pc",
      labelKey: "ctxRevealExplorer",
      shortcut: "alt+r",
      secondary: true,
      group: "metadata",
    },
    {
      id: "pc:open-terminal",
      moduleId: "this-pc",
      labelKey: "ctxOpenInTerminal",
      shortcut: "alt+t",
      secondary: true,
      group: "metadata",
    }
  );
  if (hasMoveToVault && hasFiles) {
    actions.push(
      { id: "pc:move-vault", moduleId: "this-pc", label: "Move to Vault (E2EE)", secondary: true, group: "transfer" },
      { id: "pc:copy-vault", moduleId: "this-pc", label: "Copy to Vault (E2EE)", secondary: true, group: "transfer" }
    );
  }
  actions.push({
    id: "pc:trash",
    moduleId: "this-pc",
    label: "Send to Recycle Bin",
    shortcut: "del",
    accent: true,
    group: "danger",
  });
  return actions;
}

export interface RunThisPcContextActionDeps {
  action: ContextAction;
  ctxEntry: PcEntry | null;
  targets: PcEntry[];
  filteredItems: PcEntry[];
  currentPath: string | null;
  selectedSet: Set<string>;
  onRefresh: () => Promise<void>;
  onOpenEntry: (entry: PcEntry) => void;
  onTransferToLibrary: (targets: PcEntry[], bucket: LibraryBucket | null, copyMode: boolean) => Promise<void>;
  onTransferToWorkspace: (targets: PcEntry[], copyMode: boolean) => Promise<void>;
  onCopyOrCut: (targets: PcEntry[], mode: "copy" | "cut") => void;
  onPaste: () => Promise<void>;
  onNewFile: () => void;
  onNewFolder: () => void;
  onStartRename: (entry: PcEntry) => void;
  onOpenBatchRename: (entries: PcEntry[]) => void;
  onMoveToVault?: (items: WorkspaceItem[], copyMode?: boolean) => void;
  onSetSelection: (paths: string[]) => void;
  onRequestTrash: () => void;
  onReportJob?: (job: BackgroundJob) => void;
  flashNotice: (msg: string) => void;
}

export function runThisPcContextAction({
  action,
  ctxEntry,
  targets,
  filteredItems,
  currentPath,
  selectedSet,
  onRefresh,
  onOpenEntry,
  onTransferToLibrary,
  onTransferToWorkspace,
  onCopyOrCut,
  onPaste,
  onNewFile,
  onNewFolder,
  onStartRename,
  onOpenBatchRename,
  onMoveToVault,
  onSetSelection,
  onRequestTrash,
  onReportJob,
  flashNotice,
}: RunThisPcContextActionDeps): void {
  if (action.id === "pc:move-lib-auto") {
    void onTransferToLibrary(targets, null, false);
    return;
  }
  if (action.id.startsWith("pc:move-lib-")) {
    const bucket = action.id.replace("pc:move-lib-", "") as LibraryBucket;
    void onTransferToLibrary(targets, bucket, false);
    return;
  }

  switch (action.id) {
    case "pc:refresh":
      void onRefresh();
      break;
    case "pc:open":
      if (ctxEntry) onOpenEntry(ctxEntry);
      break;
    case "pc:open-browser":
      if (ctxEntry) void openInBrowser(ctxEntry.path);
      break;
    case "pc:open-default":
      if (ctxEntry) void openWithDefault(ctxEntry.path);
      break;
    case "pc:extract-subfolder":
    case "pc:extract-here":
    case "pc:extract-to":
      if (ctxEntry && isArchiveFileName(ctxEntry.name, ctxEntry.ext)) {
        void (async () => {
          let destDir: string | undefined;
          let createSubfolder = action.id === "pc:extract-subfolder";
          if (action.id === "pc:extract-to") {
            const picked = await openDialog({
              directory: true,
              multiple: false,
              title: `Extract ${ctxEntry.name} to...`,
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
            targetFile: ctxEntry.name,
            progress: 45,
            status: "running",
          });
          try {
            const res = await extractArchive(ctxEntry.path, destDir, undefined, createSubfolder);
            await onRefresh();
            onReportJob?.({
              id: jobId,
              moduleId: "archive",
              label: "Extracted",
              targetFile: ctxEntry.name,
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
              targetFile: ctxEntry.name,
              progress: 0,
              status: "error",
              detail,
            });
            flashNotice(detail);
          }
        })();
      }
      break;
    case "pc:move-ws":
      void onTransferToWorkspace(targets, false);
      break;
    case "pc:copy-ws":
      void onTransferToWorkspace(targets, true);
      break;
    case "pc:copy":
      onCopyOrCut(targets, "copy");
      break;
    case "pc:cut":
      onCopyOrCut(targets, "cut");
      break;
    case "pc:paste":
      void onPaste();
      break;
    case "pc:new-file":
      onNewFile();
      break;
    case "pc:new-folder":
      onNewFolder();
      break;
    case "pc:rename":
      if (targets.length > 1) onOpenBatchRename(targets);
      else if (ctxEntry) onStartRename(ctxEntry);
      break;
    case "pc:batch-rename": {
      const list = targets.length > 0 ? targets : filteredItems;
      if (list.length > 0) onOpenBatchRename(list);
      break;
    }
    case "pc:copy-path": {
      const text =
        targets.length > 0
          ? targets.map((it) => it.path).join("\n")
          : currentPath ?? "";
      if (text) {
        void navigator.clipboard?.writeText(text);
        flashNotice(targets.length > 1 ? `Copied ${targets.length} paths` : "Copied path");
      }
      break;
    }
    case "pc:reveal-explorer": {
      const p = ctxEntry ? ctxEntry.path : currentPath;
      if (p) void revealInExplorer(p);
      break;
    }
    case "pc:open-terminal": {
      const p = ctxEntry ? ctxEntry.path : currentPath;
      if (p) void openInTerminal(p);
      break;
    }
    case "pc:move-vault":
      onMoveToVault?.(targets.map(toPseudoWorkspaceItem), false);
      break;
    case "pc:copy-vault":
      onMoveToVault?.(targets.map(toPseudoWorkspaceItem), true);
      break;
    case "pc:trash":
      if (targets.length > 0) {
        if (!selectedSet.has(targets[0].path)) {
          onSetSelection(targets.map((it) => it.path));
        }
        onRequestTrash();
      }
      break;
  }
}
