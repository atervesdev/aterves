import { notifyError, notifyInfo, notifySuccess } from "../../core/notifications";
import { getModuleById } from "../../core/registry";
import type { AtervesModule, ModuleRuntimeContext, WorkspaceEntry, WorkspaceItem } from "../../core/types";
import { addToGitignore, type GitStatusDto } from "./api";
import { GitCloneModal } from "./GitCloneModal";
import { GitCommitModal } from "./GitCommitModal";
import { GitConfigCard } from "./GitConfigCard";
import { GitIgnoreModal } from "./GitIgnoreModal";
import { GitInitModal } from "./GitInitModal";
import { GitPane } from "./GitPane";
import { GitRemoteModal } from "./GitRemoteModal";
import { GitStatusPopover } from "./GitStatusPopover";

export const GIT_IGNORE_MODAL_ID = "git:gitignore";
export const GIT_CLONE_MODAL_ID = "git:clone";
export const GIT_INIT_MODAL_ID = "git:init";
export const GIT_COMMIT_MODAL_ID = "git:commit";
export const GIT_REMOTE_MODAL_ID = "git:remote";

export function isGitModuleEnabled(): boolean {
  return Boolean(getModuleById("git")?.enabled);
}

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

export const gitModule: AtervesModule = {
  id: "git",
  code: "PLG.26",
  name: "Git Integration",
  jpName: "版管理",
  category: "workspace",
  order: 9,
  enabled: true,
  tab: {
    title: "Git History",
    jpTitle: "版管理",
    titleKey: "gitTitle",
    icon: "git-branch",
    singleton: true,
  },
  contextActions: [
    {
      id: "git-init",
      moduleId: "git",
      label: "Git Init…",
      target: "background",
      secondary: true,
      group: "metadata",
    },
    {
      id: "git-add-gitignore",
      moduleId: "git",
      label: "Add to .gitignore",
      target: "item",
      secondary: true,
      group: "metadata",
    },
    {
      id: "git-menu",
      moduleId: "git",
      label: "Git",
      target: "background",
      secondary: true,
      group: "metadata",
      children: [
        {
          id: "git-commit",
          moduleId: "git",
          label: "Commit Changes…",
          target: "background",
          group: "metadata",
        },
        {
          id: "git-check-remote",
          moduleId: "git",
          label: "Check Remote",
          target: "background",
          group: "metadata",
        },
        {
          id: "git-push",
          moduleId: "git",
          label: "Push",
          target: "background",
          group: "metadata",
        },
        {
          id: "git-set-remote",
          moduleId: "git",
          label: "Configure Remote…",
          target: "background",
          group: "metadata",
        },
        {
          id: "git-history",
          moduleId: "git",
          label: "Commit History…",
          target: "background",
          group: "metadata",
        },
        {
          id: "git-gitignore-templates",
          moduleId: "git",
          label: ".gitignore Templates…",
          target: "background",
          group: "metadata",
        },
        {
          id: "git-global-config",
          moduleId: "git",
          label: "Global Git Config…",
          target: "background",
          group: "metadata",
        },
      ],
    },
  ],
  onAction: async (action, item, ctx) => {
    if (action.id === "git-add-gitignore") {
      if (!ctx.activeWorkspace) return;
      const targets = getSelectedTargets(item, ctx);
      const relPaths = targets.map((t) => t.relPath).filter(Boolean);
      if (relPaths.length === 0) return;
      try {
        const res = await addToGitignore(ctx.activeWorkspace.id, relPaths, ctx.activeRelDir);
        ctx.events.emit("git:refresh-status");
        if (res.addedCount === 0) {
          notifyInfo("Already ignored", {
            category: "system",
            source: "Git",
            workspaceId: ctx.activeWorkspace.id,
            message: "Selected path(s) are already in .gitignore.",
          });
        } else {
          notifySuccess(
            `Added ${res.addedCount} ${res.addedCount === 1 ? "entry" : "entries"} to .gitignore`,
            {
              category: "system",
              source: "Git",
              workspaceId: ctx.activeWorkspace.id,
            }
          );
        }
      } catch (err) {
        notifyError("Failed to update .gitignore", err, {
          category: "system",
          source: "Git",
          workspaceId: ctx.activeWorkspace.id,
        });
      }
    } else if (action.id === "git-init") {
      ctx.openModal(GIT_INIT_MODAL_ID);
    } else if (action.id === "git-commit") {
      ctx.openModal(GIT_COMMIT_MODAL_ID);
    } else if (action.id === "git-set-remote") {
      ctx.openModal(GIT_REMOTE_MODAL_ID);
    } else if (action.id === "git-check-remote") {
      ctx.events.emit("git:check-remote");
    } else if (action.id === "git-push") {
      ctx.events.emit("git:push");
    } else if (action.id === "git-history") {
      ctx.openGit();
    } else if (action.id === "git-gitignore-templates") {
      ctx.openModal(GIT_IGNORE_MODAL_ID);
    } else if (action.id === "git-global-config") {
      ctx.shell?.openSettings?.("tools");
    }
  },
  renderPane: ({ ctx }) =>
    ctx.activeWorkspace ? (
      <GitPane
        t={ctx.t}
        workspaceId={ctx.activeWorkspace.id}
        workspaceName={ctx.activeWorkspace.name}
        relDir={ctx.activeRelDir}
        onOpenRelPath={ctx.openWorkspaceRelPath}
        onStatusChange={(st: GitStatusDto) => ctx.events.emit("git:status-changed", st)}
      />
    ) : null,
  renderModal: (ctx) => {
    if (ctx.activeModal?.id === GIT_IGNORE_MODAL_ID && ctx.activeWorkspace) {
      return (
        <GitIgnoreModal
          workspaceId={ctx.activeWorkspace.id}
          workspaceName={ctx.activeWorkspace.name}
          relDir={ctx.activeRelDir}
          onClose={ctx.closeModal}
          onChanged={() => ctx.events.emit("git:refresh-status")}
        />
      );
    }
    if (ctx.activeModal?.id === GIT_INIT_MODAL_ID && ctx.activeWorkspace) {
      return (
        <GitInitModal
          workspaceId={ctx.activeWorkspace.id}
          relDir={ctx.activeRelDir}
          targetPath={ctx.currentFullPath || ctx.activeWorkspace.path}
          onClose={ctx.closeModal}
          onInitialized={(st: GitStatusDto) => {
            ctx.events.emit("git:status-changed", st);
            void ctx.refreshWorkspace();
          }}
        />
      );
    }
    if (ctx.activeModal?.id === GIT_COMMIT_MODAL_ID && ctx.activeWorkspace) {
      const status = (ctx.shell?.gitStatus as GitStatusDto | null | undefined);
      if (!status?.isRepo) return null;
      return (
        <GitCommitModal
          workspaceId={ctx.activeWorkspace.id}
          relDir={ctx.activeRelDir}
          status={status}
          onClose={ctx.closeModal}
          onCommitted={(st: GitStatusDto) => {
            ctx.events.emit("git:status-changed", st);
          }}
        />
      );
    }
    if (ctx.activeModal?.id === GIT_REMOTE_MODAL_ID && ctx.activeWorkspace) {
      const status = (ctx.shell?.gitStatus as GitStatusDto | null | undefined);
      return (
        <GitRemoteModal
          workspaceId={ctx.activeWorkspace.id}
          relDir={ctx.activeRelDir}
          hasRemote={Boolean(status?.hasRemote)}
          currentUrl={status?.remoteUrl ?? ""}
          onClose={ctx.closeModal}
          onUpdated={(st: GitStatusDto) => {
            ctx.events.emit("git:status-changed", st);
          }}
        />
      );
    }
    if (ctx.activeModal?.id === GIT_CLONE_MODAL_ID) {
      const rootDir = (ctx.shell?.rootDir as string | null | undefined) ?? null;
      return (
        <GitCloneModal
          rootDir={rootDir}
          targetWorkspaceId={ctx.activeWorkspace?.id}
          targetRelDir={ctx.activeRelDir}
          targetBasePath={ctx.currentFullPath || ctx.activeWorkspace?.path}
          onClose={ctx.closeModal}
          onCloned={(workspace: WorkspaceEntry) => {
            ctx.events.emit("git:workspace-cloned", workspace);
          }}
          onClonedIntoFolder={() => {
            void ctx.refreshWorkspace();
            ctx.events.emit("git:refresh-status");
          }}
        />
      );
    }
    return null;
  },
  docs: {
    summary:
      "Menu-first Git integration with workspace detection, global config, .gitignore templates/omitting, clone from URL, manual remote check, commit history, and push.",
    capabilities: [
      "Automatic local .git workspace detection (menus/badges stay hidden on non-Git workspaces)",
      "Intentional click-to-check remote sync status (ahead / behind / synced / diverged) & push",
      "Clone repositories directly into your Aterves Workspaces folder from a URL",
      "Global Git config editor in Settings → Tools & Binaries",
      ".gitignore template picker and right-click Add to .gitignore",
      "On-demand Commit History & diff viewer opened from the StatusBar popover",
    ],
    aiContext:
      "PLG.26 Git Integration provides menu-first Git tools: global config, .gitignore templates/omitting, clone URL, manual remote check, commit history viewer, and push.",
  },
};

export { GitPane, GitStatusPopover, GitIgnoreModal, GitCloneModal, GitConfigCard };
export {
  getGitStatus,
  gitCheckRemote,
  gitPush,
  gitCloneWorkspace,
  type GitStatusDto,
  type GitFileStatus,
  type GitSyncState,
} from "./api";
