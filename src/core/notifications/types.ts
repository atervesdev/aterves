import type {
  NotificationCategory,
  NotificationDto,
  NotificationLevel,
} from "./api";

export type { NotificationCategory, NotificationDto, NotificationLevel };

export interface NotificationAction {
  label: string;
  accent?: boolean;
  run: () => void | Promise<void>;
}

export interface NotificationEntry extends NotificationDto {
  /** Optional interactive action buttons (session-only, not serialized to SQLite). */
  actions?: NotificationAction[];
  /** Optional dedupe key to replace an existing active entry/toast in-place. */
  dedupeKey?: string;
}

export interface LiveJobEntry {
  id: string;
  moduleId: string;
  category: NotificationCategory;
  source: string;
  label: string;
  targetFile: string;
  progress: number;
  status: "running" | "done" | "error";
  detail?: string;
  cancellable?: boolean;
  onCancel?: () => void;
  startedAt: number;
  updatedAt: number;
}

export interface LiveJobUpsertInput {
  id: string;
  moduleId: string;
  label: string;
  targetFile: string;
  progress: number;
  status: "running" | "done" | "error";
  detail?: string;
  cancellable?: boolean;
  onCancel?: () => void;
}

export interface ActiveToast {
  id: string;
  notificationId: string;
  level: NotificationLevel;
  category: NotificationCategory;
  source: string;
  title: string;
  message: string;
  detail: string;
  actions?: NotificationAction[];
  sticky: boolean;
  createdAt: number;
}

export type DrawerLevelFilter = "all" | NotificationLevel;

export interface NotificationsState {
  items: NotificationEntry[];
  toasts: ActiveToast[];
  liveJobs: LiveJobEntry[];
  drawerOpen: boolean;
  drawerFilterLevel: DrawerLevelFilter;
  hydrated: boolean;
  unreadCount: number;
  unreadErrorCount: number;
  totalErrorCount: number;
  activeWorkspaceId: string;
}

export interface NotifyInput {
  id?: string;
  level?: NotificationLevel;
  category?: NotificationCategory;
  source?: string;
  title: string;
  message?: string;
  detail?: string;
  workspaceId?: string;
  actions?: NotificationAction[];
  /** Show a floating toast (default: true). Set false to log silently in history. */
  toast?: boolean;
  /** Persist to SQLite log (default: true). */
  persist?: boolean;
  /** Keep toast visible until dismissed (otherwise auto-dismisses by level). */
  sticky?: boolean;
  /** Override auto-dismiss duration in ms (0 = sticky). */
  durationMs?: number;
  /** Replace an existing notification/toast with the same dedupeKey instead of stacking. */
  dedupeKey?: string;
}

export const MAX_IN_MEMORY = 500;
export const MAX_VISIBLE_TOASTS = 4;

export const DEFAULT_DURATION_MS: Record<NotificationLevel, number> = {
  info: 4200,
  success: 4200,
  warning: 6800,
  error: 10500,
};
