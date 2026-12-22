import { isTauriRuntime, tauriInvoke } from "../../core/ipc";
import type { WorkspaceEntry } from "../../core/types";

export type GitSyncState =
  | "synced"
  | "ahead"
  | "behind"
  | "diverged"
  | "no_upstream"
  | "no_remote";

export interface GitFileStatus {
  relPath: string;
  indexStatus: string;
  worktreeStatus: string;
  badge: string;
}

export interface GitStatusDto {
  isRepo: boolean;
  gitAvailable: boolean;
  repoRoot: string;
  branch: string;
  upstream: string;
  hasRemote: boolean;
  remoteUrl: string;
  syncState: GitSyncState;
  ahead: number;
  behind: number;
  stagedCount: number;
  modifiedCount: number;
  untrackedCount: number;
  lastCheckedUnix: number | null;
  files: GitFileStatus[];
}

export interface GitCommitDto {
  hash: string;
  shortHash: string;
  author: string;
  date: string;
  message: string;
}

export interface GitStashDto {
  stashRef: string;
  date: string;
  message: string;
}

export interface GlobalGitConfigDto {
  gitAvailable: boolean;
  version: string;
  userName: string;
  userEmail: string;
  defaultBranch: string;
  credentialHelper: string;
}

export interface GitPushResultDto {
  output: string;
  status: GitStatusDto;
}

export interface GitCommitResultDto {
  output: string;
  pushOutput: string | null;
  pushError: string | null;
  status: GitStatusDto;
}

export interface GitignoreTemplateDto {
  id: string;
  label: string;
  description: string;
  content: string;
}

export interface GitignoreUpdateDto {
  content: string;
  addedCount: number;
}

export const EMPTY_GIT_STATUS: GitStatusDto = {
  isRepo: false,
  gitAvailable: false,
  repoRoot: "",
  branch: "",
  upstream: "",
  hasRemote: false,
  remoteUrl: "",
  syncState: "no_remote",
  ahead: 0,
  behind: 0,
  stagedCount: 0,
  modifiedCount: 0,
  untrackedCount: 0,
  lastCheckedUnix: null,
  files: [],
};

export async function getGitStatus(
  workspaceId: string,
  relDir?: string
): Promise<GitStatusDto> {
  if (!isTauriRuntime() || !workspaceId) return EMPTY_GIT_STATUS;
  return tauriInvoke<GitStatusDto>("get_git_status", {
    workspaceId,
    relDir: relDir || null,
  });
}

export async function gitCheckRemote(
  workspaceId: string,
  relDir?: string
): Promise<GitStatusDto> {
  if (!isTauriRuntime() || !workspaceId) return EMPTY_GIT_STATUS;
  return tauriInvoke<GitStatusDto>("git_check_remote", {
    workspaceId,
    relDir: relDir || null,
  });
}

export async function gitInitRepo(params: {
  workspaceId: string;
  relDir?: string;
  defaultBranch?: string;
  remoteUrl?: string;
  useGlobalConfig: boolean;
  localUserName?: string;
  localUserEmail?: string;
}): Promise<GitStatusDto> {
  return tauriInvoke<GitStatusDto>("git_init_repo", {
    workspaceId: params.workspaceId,
    relDir: params.relDir || null,
    defaultBranch: params.defaultBranch || "main",
    remoteUrl: params.remoteUrl || null,
    useGlobalConfig: params.useGlobalConfig,
    localUserName: params.localUserName || null,
    localUserEmail: params.localUserEmail || null,
  });
}

export async function gitSetRemote(
  workspaceId: string,
  url: string,
  relDir?: string,
  remoteName = "origin"
): Promise<GitStatusDto> {
  return tauriInvoke<GitStatusDto>("git_set_remote", {
    workspaceId,
    relDir: relDir || null,
    remoteName,
    url,
  });
}

export async function gitCommit(params: {
  workspaceId: string;
  relDir?: string;
  message: string;
  stageAll?: boolean;
  pushAfter?: boolean;
}): Promise<GitCommitResultDto> {
  return tauriInvoke<GitCommitResultDto>("git_commit", {
    workspaceId: params.workspaceId,
    relDir: params.relDir || null,
    message: params.message,
    stageAll: params.stageAll ?? true,
    pushAfter: params.pushAfter ?? false,
  });
}

export async function gitPush(
  workspaceId: string,
  setUpstream = false,
  relDir?: string
): Promise<GitPushResultDto> {
  return tauriInvoke<GitPushResultDto>("git_push", {
    workspaceId,
    relDir: relDir || null,
    setUpstream,
  });
}

export async function gitCloneWorkspace(url: string): Promise<WorkspaceEntry> {
  return tauriInvoke<WorkspaceEntry>("git_clone_workspace", { url });
}

export async function gitCloneIntoDir(
  workspaceId: string,
  relDir: string | undefined,
  url: string
): Promise<string> {
  return tauriInvoke<string>("git_clone_into_dir", {
    workspaceId,
    relDir: relDir || null,
    url,
  });
}

export async function getGlobalGitConfig(): Promise<GlobalGitConfigDto> {
  if (!isTauriRuntime()) {
    return {
      gitAvailable: false,
      version: "",
      userName: "",
      userEmail: "",
      defaultBranch: "",
      credentialHelper: "",
    };
  }
  return tauriInvoke<GlobalGitConfigDto>("get_global_git_config");
}

export async function setGlobalGitConfig(
  userName: string,
  userEmail: string,
  defaultBranch: string
): Promise<GlobalGitConfigDto> {
  return tauriInvoke<GlobalGitConfigDto>("set_global_git_config", {
    userName,
    userEmail,
    defaultBranch,
  });
}

export async function getGitDiff(
  workspaceId: string,
  relPath?: string,
  staged = false,
  relDir?: string
): Promise<string> {
  if (!isTauriRuntime()) return "";
  return tauriInvoke<string>("get_git_diff", {
    workspaceId,
    relDir: relDir || null,
    relPath: relPath || null,
    staged,
  });
}

export async function getGitLog(
  workspaceId: string,
  limit = 40,
  relDir?: string
): Promise<GitCommitDto[]> {
  if (!isTauriRuntime()) return [];
  return tauriInvoke<GitCommitDto[]>("get_git_log", {
    workspaceId,
    relDir: relDir || null,
    limit,
  });
}

export async function getGitCommitDiff(
  workspaceId: string,
  commitHash: string,
  relDir?: string
): Promise<string> {
  if (!isTauriRuntime()) return "";
  return tauriInvoke<string>("get_git_commit_diff", {
    workspaceId,
    relDir: relDir || null,
    commitHash,
  });
}

export async function listGitStashes(
  workspaceId: string,
  relDir?: string
): Promise<GitStashDto[]> {
  if (!isTauriRuntime()) return [];
  return tauriInvoke<GitStashDto[]>("list_git_stashes", {
    workspaceId,
    relDir: relDir || null,
  });
}

export async function getGitStashDiff(
  workspaceId: string,
  stashRef: string,
  relDir?: string
): Promise<string> {
  if (!isTauriRuntime()) return "";
  return tauriInvoke<string>("get_git_stash_diff", {
    workspaceId,
    relDir: relDir || null,
    stashRef,
  });
}

export async function listGitignoreTemplates(): Promise<GitignoreTemplateDto[]> {
  if (!isTauriRuntime()) return [];
  return tauriInvoke<GitignoreTemplateDto[]>("list_gitignore_templates");
}

export async function readGitignore(
  workspaceId: string,
  relDir?: string
): Promise<string> {
  if (!isTauriRuntime() || !workspaceId) return "";
  return tauriInvoke<string>("read_gitignore", {
    workspaceId,
    relDir: relDir || null,
  });
}

export async function applyGitignoreTemplate(
  workspaceId: string,
  templateId: string,
  mode: "append" | "replace",
  relDir?: string
): Promise<GitignoreUpdateDto> {
  return tauriInvoke<GitignoreUpdateDto>("apply_gitignore_template", {
    workspaceId,
    relDir: relDir || null,
    templateId,
    mode,
  });
}

export async function addToGitignore(
  workspaceId: string,
  relPaths: string[],
  relDir?: string
): Promise<GitignoreUpdateDto> {
  return tauriInvoke<GitignoreUpdateDto>("add_to_gitignore", {
    workspaceId,
    relDir: relDir || null,
    relPaths,
  });
}
