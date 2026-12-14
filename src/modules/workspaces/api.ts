import { open } from "@tauri-apps/plugin-dialog";
import { isTauriRuntime, tauriInvoke } from "../../core/ipc";
import type { WorkspaceEntry } from "../../core/types";

export async function pickFolderDialog(): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const selected = await open({
    directory: true,
    multiple: false,
    title: "Select a folder to watch",
  });
  return typeof selected === "string" ? selected : null;
}

export async function listWorkspaces(): Promise<WorkspaceEntry[]> {
  if (!isTauriRuntime()) return [];
  return tauriInvoke<WorkspaceEntry[]>("list_workspaces");
}

export async function addWorkspace(path: string): Promise<WorkspaceEntry> {
  return tauriInvoke<WorkspaceEntry>("add_workspace", { path });
}

export async function watchWorkspace(workspaceId: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await tauriInvoke<void>("watch_workspace", { workspaceId });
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

export async function removeWorkspace(workspaceId: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await tauriInvoke<void>("remove_workspace", { workspaceId });
}
