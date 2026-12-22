import { createElement } from "react";
import type { AtelierModule } from "../../core/types";
import { DownloadsPane } from "./DownloadsPane";

export const downloadsModule: AtelierModule = {
  id: "downloads",
  code: "PLG.15",
  order: 15,
  category: "studio",
  name: "Downloads",
  jpName: "受信箱",
  enabled: true,
  tab: {
    title: "Downloads",
    jpTitle: "受信箱",
    titleKey: "downloadsTitle",
    icon: "download",
    singleton: true,
  },
  sidebar: {
    section: "pillars",
    label: "Downloads",
    jpLabel: "受信箱",
    labelKey: "downloadsTitle",
    icon: "download",
    order: 50,
  },
  renderPane: ({ ctx, isActive }) => {
    const s = ctx.shell;
    if (!ctx.activeWorkspace || !s) return null;
    return createElement(DownloadsPane, {
      t: ctx.t,
      bilingual: ctx.bilingual,
      downloadsDir: s.downloadsDir,
      items: s.downloadItems,
      activeWorkspaceName: ctx.activeWorkspace.name,
      onOpenDestination: (relPath: string) => s.openDownloadsDestination(relPath),
      onRefresh: s.refreshDownloads,
      onMoveToWorkspace: (item: any, strategy: any) => s.transferDownload(item, false, strategy),
      onCopyToWorkspace: (item: any, strategy: any) => s.transferDownload(item, true, strategy),
      onFlickToAshtray: (item: any) => s.flickDownloadToAsh(item),
      isActive,
    });
  },
  docs: {
    summary: "Shared OS Downloads inbox across all workspaces with quick move/copy into the active workspace or Ashtray.",
    capabilities: [
      "Reads directly from the OS Downloads folder without breaking browser links",
      "Move or copy downloaded files straight into the active workspace",
      "Flick unwanted downloads directly to the shared Ashtray",
    ],
    aiContext: "Shared OS Downloads inbox for quickly triaging, moving, copying, or discarding downloaded files.",
  },
  contextActions: [],
};
