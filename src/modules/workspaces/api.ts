import { open } from "@tauri-apps/plugin-dialog";
import { isTauriRuntime, tauriInvoke } from "../../core/ipc";
import type {
  AtelierRootStatus,
  WorkspaceEntry,
  WorkspaceOrganizationMode,
} from "../../core/types";

export interface RootCandidateInfo {
  path: string;
  hasExistingDb: boolean;
  existingWorkspaceDirs: number;
}

export async function pickAtelierRootDialog(): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const selected = await open({
    directory: true,
    multiple: false,
    title: "Choose where to place Atelier (an Atelier folder will be created inside)",
  });
  return typeof selected === "string" ? selected : null;
}

export async function getAtelierRootStatus(): Promise<AtelierRootStatus> {
  if (!isTauriRuntime()) {
    return {
      configured: true,
      rootDir: "D:\\Atelier",
      configuredHint: "D:\\Atelier",
      missingOnDisk: false,
      hasLegacyAppdata: false,
      roots: ["D:\\Atelier"],
    };
  }
  return tauriInvoke<AtelierRootStatus>("get_atelier_root_status");
}

export async function inspectAtelierRootCandidate(
  path: string
): Promise<RootCandidateInfo> {
  if (!isTauriRuntime()) {
    return { path, hasExistingDb: false, existingWorkspaceDirs: 0 };
  }
  return tauriInvoke<RootCandidateInfo>("inspect_atelier_root_candidate", { path });
}

export async function configureAtelierRoot(
  rootPath: string,
  migrateLegacy = true
): Promise<AtelierRootStatus> {
  if (!isTauriRuntime()) {
    return {
      configured: true,
      rootDir: rootPath,
      configuredHint: rootPath,
      missingOnDisk: false,
      hasLegacyAppdata: false,
      roots: [rootPath],
    };
  }
  return tauriInvoke<AtelierRootStatus>("configure_atelier_root", {
    rootPath,
    migrateLegacy,
  });
}

export async function registerAtelierRoot(path: string): Promise<string[]> {
  return tauriInvoke<string[]>("register_atelier_root", { path });
}

export async function activateAtelierRoot(path: string): Promise<AtelierRootStatus> {
  return tauriInvoke<AtelierRootStatus>("activate_atelier_root", { path });
}

export async function pickFolderDialog(): Promise<string | null> {
  return pickAtelierRootDialog();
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
