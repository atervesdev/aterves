import {
  clearNotificationsApi,
  deleteNotificationApi,
  listNotificationsApi,
  markAllNotificationsReadApi,
  markNotificationReadApi,
  recordNotificationApi,
  type NotificationDto,
  type NotificationLevel,
} from "./api";
import { MAX_IN_MEMORY, type NotificationEntry } from "./types";

export function persistNotificationEntry(entry: NotificationEntry): void {
  // Persist to SQLite asynchronously (never block UI)
  void recordNotificationApi({
    id: entry.id,
    level: entry.level,
    category: entry.category,
    source: entry.source,
    title: entry.title,
    message: entry.message,
    detail: entry.detail,
    workspaceId: entry.workspaceId,
    read: entry.read,
    createdAt: entry.createdAt,
  }).catch(() => {
    // Avoid recursive error loops if DB isn't configured yet
  });
}

export async function loadPersistedNotifications(limit = 300): Promise<NotificationDto[]> {
  return listNotificationsApi(limit);
}

/**
 * Merges in-session notifications recorded before hydration with persisted SQLite rows,
 * sorted newest-first and capped to MAX_IN_MEMORY.
 */
export function mergeHydratedNotifications(
  inSessionItems: NotificationEntry[],
  persistedRows: NotificationDto[],
  maxInMemory = MAX_IN_MEMORY
): NotificationEntry[] {
  const persistedIds = new Set(persistedRows.map((r) => r.id));
  const inSessionOnly = inSessionItems.filter((it) => !persistedIds.has(it.id));
  return [...inSessionOnly, ...persistedRows]
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, maxInMemory);
}

export function persistMarkNotificationRead(id: string): void {
  void markNotificationReadApi(id).catch(() => {});
}

export function persistMarkAllNotificationsRead(): void {
  void markAllNotificationsReadApi().catch(() => {});
}

export function persistDeleteNotification(id: string): void {
  void deleteNotificationApi(id).catch(() => {});
}

export function persistClearNotifications(opts?: {
  level?: NotificationLevel;
  onlyRead?: boolean;
}): void {
  void clearNotificationsApi(opts).catch(() => {});
}
