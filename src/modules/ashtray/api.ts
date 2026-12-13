import { isTauriRuntime, tauriInvoke } from "../../core/ipc";
import type { AshtrayItem } from "../../core/types";

export async function listAshtray(workspaceId: string): Promise<AshtrayItem[]> {
  if (!isTauriRuntime()) return [];
  return tauriInvoke<AshtrayItem[]>("list_ashtray", { workspaceId });
}

export async function flickToAshtray(
  workspaceId: string,
  relPath: string
): Promise<AshtrayItem> {
  return tauriInvoke<AshtrayItem>("flick_to_ashtray", {
    workspaceId,
    relPath,
  });
}

export async function retrieveFromAshtray(ashtrayId: string): Promise<string> {
  return tauriInvoke<string>("retrieve_from_ashtray", { ashtrayId });
}

export async function burnAshtrayItem(ashtrayId: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await tauriInvoke<void>("burn_ashtray_item", { ashtrayId });
}

export async function clearAshtray(workspaceId: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await tauriInvoke<void>("clear_ashtray", { workspaceId });
}
