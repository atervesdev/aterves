import { isTauriRuntime, tauriInvoke } from "../../core/ipc";

export interface BookmarkItem {
  id: string;
  workspaceId: string;
  url: string;
  title: string;
  description: string;
  siteName: string;
  imageUrl: string;
  faviconUrl: string;
  category: string;
  tags: string[];
  note: string;
  snapshotMd: string;
  pinned: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface BookmarkMetaFetch {
  url: string;
  title: string;
  description: string;
  siteName: string;
  imageUrl: string;
  faviconUrl: string;
  category: string;
  snapshotMd: string;
}

export async function fetchBookmarkMetadata(
  url: string,
  includeSnapshot = false
): Promise<BookmarkMetaFetch> {
  return tauriInvoke<BookmarkMetaFetch>("fetch_bookmark_metadata", {
    url,
    includeSnapshot,
  });
}

export async function listBookmarks(
  workspaceId?: string,
  scope: "workspace" | "all" = "workspace"
): Promise<BookmarkItem[]> {
  if (!isTauriRuntime()) return [];
  return tauriInvoke<BookmarkItem[]>("list_bookmarks", {
    workspaceId: workspaceId ?? null,
    scope,
  });
}

export async function createBookmark(input: {
  workspaceId: string;
  url: string;
  title?: string;
  description?: string;
  siteName?: string;
  imageUrl?: string;
  faviconUrl?: string;
  category?: string;
  tags?: string[];
  note?: string;
  snapshotMd?: string;
  pinned?: boolean;
}): Promise<BookmarkItem> {
  return tauriInvoke<BookmarkItem>("create_bookmark", { input });
}

export async function updateBookmark(input: {
  id: string;
  title?: string;
  description?: string;
  category?: string;
  tags?: string[];
  note?: string;
  snapshotMd?: string;
  pinned?: boolean;
}): Promise<BookmarkItem> {
  return tauriInvoke<BookmarkItem>("update_bookmark", { input });
}

export async function deleteBookmark(id: string): Promise<void> {
  return tauriInvoke<void>("delete_bookmark", { id });
}

export async function exportBookmarkSnapshot(
  id: string,
  workspaceId: string
): Promise<string> {
  return tauriInvoke<string>("export_bookmark_snapshot", { id, workspaceId });
}
