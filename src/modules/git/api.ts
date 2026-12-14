import { isTauriRuntime, tauriInvoke } from "../../core/ipc";

export interface GitFileStatus {
  relPath: string;
  indexStatus: string;
  worktreeStatus: string;
  badge: string;
}

export interface GitStatusDto {
  isRepo: boolean;
  gitAvailable: boolean;
  branch: string;
  ahead: number;
  behind: number;
  stagedCount: number;
  modifiedCount: number;
  untrackedCount: number;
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

export async function getGitStatus(workspaceId: string): Promise<GitStatusDto> {
  if (!isTauriRuntime() || !workspaceId) {
    return {
      isRepo: false,
      gitAvailable: false,
      branch: "",
      ahead: 0,
      behind: 0,
      stagedCount: 0,
      modifiedCount: 0,
      untrackedCount: 0,
      files: [],
    };
  }
  return tauriInvoke<GitStatusDto>("get_git_status", { workspaceId });
}

export async function getGitDiff(
  workspaceId: string,
  relPath?: string,
  staged = false
): Promise<string> {
  if (!isTauriRuntime()) return "";
  return tauriInvoke<string>("get_git_diff", {
    workspaceId,
    relPath: relPath || null,
    staged,
  });
}

export async function getGitLog(workspaceId: string, limit = 30): Promise<GitCommitDto[]> {
  if (!isTauriRuntime()) return [];
  return tauriInvoke<GitCommitDto[]>("get_git_log", { workspaceId, limit });
}

export async function listGitStashes(workspaceId: string): Promise<GitStashDto[]> {
  if (!isTauriRuntime()) return [];
  return tauriInvoke<GitStashDto[]>("list_git_stashes", { workspaceId });
}

export async function getGitStashDiff(
  workspaceId: string,
  stashRef: string
): Promise<string> {
  if (!isTauriRuntime()) return "";
  return tauriInvoke<string>("get_git_stash_diff", { workspaceId, stashRef });
}
