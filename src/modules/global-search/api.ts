import { isTauriRuntime, tauriInvoke } from "../../core/ipc";

export type GlobalSearchKind = "file" | "note" | "moodboard" | "youtube" | "bookmark" | "plugin";

export interface GlobalSearchHit {
  kind: GlobalSearchKind;
  id: string;
  workspaceId: string;
  workspaceName: string;
  title: string;
  subtitle: string;
  snippet: string;
  score: number;
  relPath?: string | null;
  category?: string | null;
  ext?: string | null;
  boardId?: string | null;
  url?: string | null;
  pluginId?: string | null;
  onPluginOpen?: () => void;
  tags: string[];
}

export async function runGlobalSearch(params: {
  query: string;
  scope: "active" | "all";
  activeWorkspaceId?: string;
  kinds?: GlobalSearchKind[];
  limit?: number;
}): Promise<GlobalSearchHit[]> {
  if (!params.query.trim()) return [];
  if (!isTauriRuntime()) return [];
  return tauriInvoke<GlobalSearchHit[]>("global_search", {
    query: params.query,
    scope: params.scope,
    activeWorkspaceId: params.activeWorkspaceId ?? null,
    kinds: params.kinds && params.kinds.length > 0 ? params.kinds : null,
    limit: params.limit ?? 50,
  });
}
