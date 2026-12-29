import { open } from "@tauri-apps/plugin-dialog";
import { isTauriRuntime, tauriInvoke } from "../../core/ipc";
import type {
  AtervesRootStatus,
  WorkspaceEntry,
  WorkspaceOrganizationMode,
} from "../../core/types";

export interface RootCandidateInfo {
  path: string;
  hasExistingDb: boolean;
  existingWorkspaceDirs: number;
}

export async function pickAtervesRootDialog(): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const selected = await open({
    directory: true,
    multiple: false,
    title: "Choose where to place Aterves (an Aterves folder will be created inside)",
  });
  return typeof selected === "string" ? selected : null;
}

export async function getAtervesRootStatus(): Promise<AtervesRootStatus> {
  if (!isTauriRuntime()) {
    return {
      configured: true,
      rootDir: "D:\\Aterves",
      configuredHint: "D:\\Aterves",
      missingOnDisk: false,
      roots: ["D:\\Aterves"],
    };
  }
  return tauriInvoke<AtervesRootStatus>("get_aterves_root_status");
}

export async function inspectAtervesRootCandidate(
  path: string
): Promise<RootCandidateInfo> {
  if (!isTauriRuntime()) {
    return { path, hasExistingDb: false, existingWorkspaceDirs: 0 };
  }
  return tauriInvoke<RootCandidateInfo>("inspect_aterves_root_candidate", { path });
}

export async function configureAtervesRoot(
  rootPath: string
): Promise<AtervesRootStatus> {
  if (!isTauriRuntime()) {
    return {
      configured: true,
      rootDir: rootPath,
      configuredHint: rootPath,
      missingOnDisk: false,
      roots: [rootPath],
    };
  }
  return tauriInvoke<AtervesRootStatus>("configure_aterves_root", {
    rootPath,
  });
}

export async function registerAtervesRoot(path: string): Promise<string[]> {
  return tauriInvoke<string[]>("register_aterves_root", { path });
}

export async function activateAtervesRoot(path: string): Promise<AtervesRootStatus> {
  return tauriInvoke<AtervesRootStatus>("activate_aterves_root", { path });
}

export async function removeAtervesRoot(path: string): Promise<string[]> {
  return tauriInvoke<string[]>("remove_aterves_root", { path });
}

export async function pickFolderDialog(): Promise<string | null> {
  return pickAtervesRootDialog();
}

export async function listWorkspaces(): Promise<WorkspaceEntry[]> {
  if (!isTauriRuntime()) return [];
  return tauriInvoke<WorkspaceEntry[]>("list_workspaces");
}

export async function createWorkspace(name: string): Promise<WorkspaceEntry> {
  return tauriInvoke<WorkspaceEntry>("create_workspace", { name });
}

export async function addWorkspace(path: string): Promise<WorkspaceEntry> {
  return tauriInvoke<WorkspaceEntry>("add_workspace", { path });
}

export async function watchWorkspace(workspaceId: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await tauriInvoke<void>("watch_workspace", { workspaceId });
}

export async function watchLibrary(): Promise<void> {
  if (!isTauriRuntime()) return;
  await tauriInvoke<void>("watch_library");
}

export async function updateWorkspaceMemo(
  workspaceId: string,
  memo: string
): Promise<void> {
  if (!isTauriRuntime()) return;
  await tauriInvoke<void>("update_workspace_memo", { workspaceId, memo });
}

export async function setWorkspaceAutoTag(
  workspaceId: string,
  enabled: boolean
): Promise<void> {
  if (!isTauriRuntime()) return;
  await tauriInvoke<void>("set_workspace_auto_tag", { workspaceId, enabled });
}

export async function setWorkspaceAutoSort(
  workspaceId: string,
  enabled: boolean
): Promise<void> {
  if (!isTauriRuntime()) return;
  await tauriInvoke<void>("set_workspace_auto_sort", { workspaceId, enabled });
}

export async function setWorkspaceOrganizationMode(
  workspaceId: string,
  mode: WorkspaceOrganizationMode
): Promise<WorkspaceOrganizationMode> {
  if (!isTauriRuntime()) return mode;
  return tauriInvoke<WorkspaceOrganizationMode>("set_workspace_organization_mode", {
    workspaceId,
    mode,
  });
}

export async function removeWorkspace(workspaceId: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await tauriInvoke<void>("remove_workspace", { workspaceId });
}
