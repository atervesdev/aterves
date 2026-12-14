import { isTauriRuntime, tauriInvoke } from "../ipc";

export type NotificationLevel = "info" | "success" | "warning" | "error";

export type NotificationCategory =
  | "ai"
  | "auto-tag"
  | "media"
  | "files"
  | "vault"
  | "archive"
  | "downloads"
  | "focus"
  | "vpn"
  | "backup"
  | "module"
  | "system";

export interface NotificationDto {
  id: string;
  level: NotificationLevel;
  category: NotificationCategory;
  source: string;
  title: string;
  message: string;
  detail: string;
  workspaceId: string;
  read: boolean;
  createdAt: number;
}

export interface RecordNotificationInput {
  id?: string;
  level: NotificationLevel;
  category: NotificationCategory;
  source?: string;
  title: string;
  message?: string;
  detail?: string;
  workspaceId?: string;
  read?: boolean;
  createdAt?: number;
}

export async function listNotificationsApi(
  limit = 250,
  level?: NotificationLevel,
  category?: NotificationCategory
): Promise<NotificationDto[]> {
  if (!isTauriRuntime()) return [];
  return tauriInvoke<NotificationDto[]>("list_notifications", {
    limit,
    level: level ?? null,
    category: category ?? null,
  });
}

export async function recordNotificationApi(
  input: RecordNotificationInput
): Promise<NotificationDto | null> {
  if (!isTauriRuntime()) return null;
  return tauriInvoke<NotificationDto>("record_notification", { input });
}

export async function markNotificationReadApi(id: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await tauriInvoke<void>("mark_notification_read", { id });
}

export async function markAllNotificationsReadApi(): Promise<void> {
  if (!isTauriRuntime()) return;
  await tauriInvoke<void>("mark_all_notifications_read");
}

export async function deleteNotificationApi(id: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await tauriInvoke<void>("delete_notification", { id });
}

export async function clearNotificationsApi(opts?: {
  level?: NotificationLevel;
  onlyRead?: boolean;
}): Promise<void> {
  if (!isTauriRuntime()) return;
  await tauriInvoke<void>("clear_notifications", {
    level: opts?.level ?? null,
    onlyRead: opts?.onlyRead ?? false,
  });
}
