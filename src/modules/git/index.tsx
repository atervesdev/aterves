import type { AtelierModule } from "../../core/types";
import { GitPane } from "./GitPane";

export const gitModule: AtelierModule = {
  id: "git",
  code: "MOD.26",
  name: "Git Integration",
  jpName: "版管理",
  category: "workspace",
  order: 9,
  enabled: true,
  tab: {
    title: "Git",
    jpTitle: "版管理",
    titleKey: "gitTitle",
    icon: "git-branch",
    singleton: true,
  },
  sidebar: {
    section: "tools",
    label: "Git",
    jpLabel: "版管理",
    labelKey: "gitTitle",
    icon: "git-branch",
    order: 50,
  },
  renderPane: ({ ctx }) =>
    ctx.activeWorkspace ? (
      <GitPane
        t={ctx.t}
        workspaceId={ctx.activeWorkspace.id}
        workspaceName={ctx.activeWorkspace.name}
        onOpenRelPath={ctx.openWorkspaceRelPath}
      />
    ) : null,
  docs: {
    summary: "Lightweight Git status badges in Explorer, StatusBar branch pill, and inline diff/stash viewer.",
    capabilities: [
      "Live branch name, ahead/behind, and dirty file count in the StatusBar",
      "Subtle M / A / ? / D badges directly on Explorer items",
      "Inspect working-tree & staged diffs, commit log, and stash diffs",
    ],
    aiContext: "MOD.26 Git Integration surfaces Git branch/dirty status, Explorer file badges, diffs, log, and stashes.",
  },
};

export { GitPane };
export { getGitStatus, type GitStatusDto, type GitFileStatus } from "./api";
