import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { isTauriRuntime } from "../../core/ipc";
import type { AtelierModule } from "../../core/types";
import { ArchivePane } from "./ArchivePane";
import { compressToZip, extractArchive, isArchiveFileName } from "./api";

export const archiveModule: AtelierModule = {
  id: "archive",
  code: "MOD.23",
  name: "Archive Inspector",
  jpName: "書庫",
  category: "workspace",
  order: 7,
  enabled: true,
  editorPriority: 24,
  hideInspectorWhenEditing: false,
  docs: {
    summary: "Peek inside .zip / .tar / .tar.gz archives, extract files, or compress selections to .zip.",
    capabilities: [
      "Inspect archive entries, compression ratio, and sizes without extracting",
      "Extract full archives or cherry-picked files safely into the workspace",
      "Right-click single or multi-selected items to compress into a .zip archive",
    ],
    aiContext: "MOD.23 Archive Inspector views and extracts .zip/.tar/.tar.gz archives and compresses selected files into .zip.",
  },
  canEdit: (item) => item.category !== "folder" && isArchiveFileName(item.name, item.ext),
  renderEditor: (props) => <ArchivePane {...props} />,
  contextActions: [
    {
      id: "compress-to-zip",
      moduleId: "archive",
      label: "Compress to .zip",
      target: "item",
      secondary: true,
      group: "media",
    },
    {
      id: "extract-archive-subfolder",
      moduleId: "archive",
      label: "Extract Archive",
      target: "item",
      matchFileName: (name) => isArchiveFileName(name, name.split(".").pop() ?? ""),
      group: "core",
    },
    {
      id: "extract-archive-here",
      moduleId: "archive",
      label: "Extract Here",
      target: "item",
      matchFileName: (name) => isArchiveFileName(name, name.split(".").pop() ?? ""),
      group: "core",
    },
    {
      id: "extract-archive-to",
      moduleId: "archive",
      label: "Extract to...",
      target: "item",
      matchFileName: (name) => isArchiveFileName(name, name.split(".").pop() ?? ""),
      secondary: true,
      group: "core",
    },
  ],
  onAction: async (action, item, ctx) => {
    if (!item) return;
    if (action.id === "compress-to-zip") {
      const selected = ctx.items.filter((it) => ctx.selectedIds.includes(it.id));
      const targets = selected.length > 0 ? selected : [item];
      const paths = targets.map((t) => t.path);
      const jobId = `zip-${Date.now()}`;
      ctx.reportJob({
        id: jobId,
        moduleId: "archive",
        label: "Compress to .zip",
        targetFile: targets.length > 1 ? `${targets.length} items` : item.name,
        progress: 40,
        status: "running",
      });
      try {
        const res = await compressToZip(paths, ctx.currentFullPath || undefined);
        ctx.reportJob({
          id: jobId,
          moduleId: "archive",
          label: "Compressed",
          targetFile: res.zipPath.split(/[\\/]/).pop() ?? "archive.zip",
          progress: 100,
          status: "done",
          detail: `${res.fileCount} files`,
        });
        await ctx.refreshWorkspace();
      } catch (err) {
        ctx.reportJob({
          id: jobId,
          moduleId: "archive",
          label: "Compression failed",
          targetFile: item.name,
          progress: 0,
          status: "error",
          detail: err instanceof Error ? err.message : String(err),
        });
      }
      return;
    }

    if (
      action.id === "extract-archive-subfolder" ||
      action.id === "extract-archive-here" ||
      action.id === "extract-archive-to"
    ) {
      if (!isArchiveFileName(item.name, item.ext)) return;
      let destDir: string | undefined;
      let createSubfolder = action.id === "extract-archive-subfolder";
      if (action.id === "extract-archive-to") {
        if (!isTauriRuntime()) return;
        const picked = await openDialog({
          directory: true,
          multiple: false,
          title: `Extract ${item.name} to...`,
        });
        if (typeof picked !== "string" || !picked) return;
        destDir = picked;
        createSubfolder = false;
      }
      const jobId = `unzip-${Date.now()}`;
      ctx.reportJob({
        id: jobId,
        moduleId: "archive",
        label: "Extract Archive",
        targetFile: item.name,
        progress: 45,
        status: "running",
      });
      try {
        const res = await extractArchive(item.path, destDir, undefined, createSubfolder);
        ctx.reportJob({
          id: jobId,
          moduleId: "archive",
          label: "Extracted",
          targetFile: item.name,
          progress: 100,
          status: "done",
          detail: `${res.extractedCount} files`,
        });
        await ctx.refreshWorkspace();
      } catch (err) {
        ctx.reportJob({
          id: jobId,
          moduleId: "archive",
          label: "Extraction failed",
          targetFile: item.name,
          progress: 0,
          status: "error",
          detail: err instanceof Error ? err.message : String(err),
        });
      }
    }
  },
};

export { ArchivePane };
