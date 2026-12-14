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
      group: "core",
    },
    {
      id: "extract-archive-here",
      moduleId: "archive",
      label: "Extract Archive",
      target: "item",
      extensions: ["zip", "tar", "tgz", "gz"],
      group: "core",
    },
  ],
  onAction: async (action, item, ctx) => {
    if (!item) return;
    if (action.id === "compress-to-zip") {
      const selected = ctx.items.filter((it) => ctx.selectedIds.includes(it.id));
      const targets = selected.length > 0 ? selected : [item];
      const paths = targets.map((t) => t.path);
      ctx.reportJob({
        id: `zip-${Date.now()}`,
        moduleId: "archive",
        label: "Compress to .zip",
        targetFile: targets.length > 1 ? `${targets.length} items` : item.name,
        progress: 40,
        status: "running",
      });
      try {
        const res = await compressToZip(paths, ctx.currentFullPath || undefined);
        ctx.reportJob({
          id: `zip-${Date.now()}`,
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
          id: `zip-${Date.now()}`,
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

    if (action.id === "extract-archive-here") {
      if (!isArchiveFileName(item.name, item.ext)) return;
      ctx.reportJob({
        id: `unzip-${Date.now()}`,
        moduleId: "archive",
        label: "Extract Archive",
        targetFile: item.name,
        progress: 45,
        status: "running",
      });
      try {
        const res = await extractArchive(item.path, undefined, undefined, true);
        ctx.reportJob({
          id: `unzip-${Date.now()}`,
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
          id: `unzip-${Date.now()}`,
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
