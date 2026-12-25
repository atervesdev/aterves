import type { AtervesModule } from "../../core/types";
import { StoragePane } from "./StoragePane";

export const storageModule: AtervesModule = {
  id: "storage",
  code: "PLG.25",
  name: "Storage Inspector",
  jpName: "容量解析",
  category: "workspace",
  order: 8,
  enabled: true,
  tab: {
    title: "Storage",
    jpTitle: "容量解析",
    titleKey: "storageTitle",
    icon: "hard-drive",
    singleton: true,
  },
  sidebar: {
    section: "tools",
    label: "Storage",
    jpLabel: "容量解析",
    labelKey: "storageTitle",
    icon: "hard-drive",
    order: 40,
  },
  renderPane: ({ ctx }) =>
    ctx.activeWorkspace ? (
      <StoragePane
        t={ctx.t}
        workspaceId={ctx.activeWorkspace.id}
        workspaceName={ctx.activeWorkspace.name}
        onOpenRelPath={ctx.openWorkspaceRelPath}
        onNavigateDir={ctx.navigateToDir}
        onRefreshWorkspace={ctx.refreshWorkspace}
      />
    ) : null,
  docs: {
    summary: "Workspace disk usage breakdown, largest files table, and SHA-256 duplicate finder.",
    capabilities: [
      "Folder and file-category disk space breakdown with proportional bars",
      "Top largest files list with direct click-to-open",
      "SHA-256 duplicate finder with one-click Send Extra Copies to Ashtray",
    ],
    aiContext: "PLG.25 Storage Inspector analyzes workspace disk usage and finds exact SHA-256 duplicate files.",
  },
};

export { StoragePane };
