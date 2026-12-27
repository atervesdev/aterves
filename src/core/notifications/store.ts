import {
  DEFAULT_DURATION_MS,
  MAX_IN_MEMORY,
  MAX_VISIBLE_TOASTS,
  type ActiveToast,
  type DrawerLevelFilter,
  type LiveJobEntry,
  type LiveJobUpsertInput,
  type NotificationCategory,
  type NotificationEntry,
  type NotificationLevel,
  type NotificationsState,
  type NotifyInput,
} from "./types";
import {
  defaultSourceForCategory,
  extractErrorInfo,
  inferCategoryFromModule,
  makeNotificationId,
  recomputeCounts,
} from "./helpers";
import {
  loadPersistedNotifications,
  mergeHydratedNotifications,
  persistClearNotifications,
  persistDeleteNotification,
  persistMarkAllNotificationsRead,
  persistMarkNotificationRead,
  persistNotificationEntry,
} from "./persistence";
import {
  clearAllToastTimers,
  clearToastTimer,
  pauseToastCountdown,
  resumeToastCountdown,
  scheduleToastDismiss,
} from "./toastTimers";

let state: NotificationsState = {
  items: [],
  toasts: [],
  liveJobs: [],
  drawerOpen: false,
  drawerFilterLevel: "all",
  hydrated: false,
  unreadCount: 0,
  unreadErrorCount: 0,
  totalErrorCount: 0,
  activeWorkspaceId: "",
};

const listeners = new Set<() => void>();
const finalizedJobKeys = new Set<string>();

function emit(): void {
  const counts = recomputeCounts(state.items);
  state = {
    ...state,
    ...counts,
  };
  listeners.forEach((fn) => fn());
}

export function subscribeNotifications(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getNotificationsState(): NotificationsState {
  return state;
}

export function setNotificationWorkspaceContext(workspaceId: string): void {
  if (state.activeWorkspaceId !== workspaceId) {
    state.activeWorkspaceId = workspaceId;
  }
}

export function pauseToastTimer(toastId: string, paused: boolean): void {
  const toast = state.toasts.find((t) => t.id === toastId);
  if (!toast || toast.sticky) return;

  if (paused) {
    pauseToastCountdown(toastId, DEFAULT_DURATION_MS[toast.level]);
  } else {
    resumeToastCountdown(toastId, dismissToast);
  }
}

export function dismissToast(toastId: string): void {
  clearToastTimer(toastId);
  const next = state.toasts.filter((t) => t.id !== toastId);
  if (next.length !== state.toasts.length) {
    state.toasts = next;
    emit();
  }
}

export function dismissAllToasts(): void {
  clearAllToastTimers(state.toasts.map((t) => t.id));
  if (state.toasts.length > 0) {
    state.toasts = [];
    emit();
  }
}

export function notify(input: NotifyInput): NotificationEntry {
  const level: NotificationLevel = input.level ?? "info";
  const category: NotificationCategory = input.category ?? "system";
  const now = Date.now();
  const dedupeKey = input.dedupeKey?.trim() || undefined;

  let existingIndex = -1;
  if (dedupeKey) {
    existingIndex = state.items.findIndex((it) => it.dedupeKey === dedupeKey);
  } else if (input.id) {
    existingIndex = state.items.findIndex((it) => it.id === input.id);
  }

  const entryId =
    existingIndex >= 0
      ? state.items[existingIndex].id
      : input.id?.trim() || makeNotificationId();

  const entry: NotificationEntry = {
    id: entryId,
    level,
    category,
    source: input.source?.trim() || defaultSourceForCategory(category),
    title: input.title.trim() || "Notification",
    message: input.message?.trim() ?? "",
    detail: input.detail?.trim() ?? "",
    workspaceId: input.workspaceId ?? state.activeWorkspaceId,
    read: state.drawerOpen,
    createdAt: now,
    actions: input.actions,
    dedupeKey,
  };

  if (existingIndex >= 0) {
    const without = state.items.filter((_, idx) => idx !== existingIndex);
    state.items = [entry, ...without].slice(0, MAX_IN_MEMORY);
  } else {
    state.items = [entry, ...state.items].slice(0, MAX_IN_MEMORY);
  }

  if (input.persist !== false) {
    persistNotificationEntry(entry);
  }

  if (input.toast !== false) {
    const sticky = Boolean(input.sticky || input.durationMs === 0);
    const durationMs = sticky
      ? 0
      : input.durationMs ?? DEFAULT_DURATION_MS[level];

    const existingToast = state.toasts.find((t) => t.notificationId === entry.id);
    const toastId = existingToast?.id ?? `toast-${entry.id}`;

    const toastItem: ActiveToast = {
      id: toastId,
      notificationId: entry.id,
      level: entry.level,
      category: entry.category,
      source: entry.source,
      title: entry.title,
      message: entry.message,
      detail: entry.detail,
      actions: entry.actions,
      sticky,
      createdAt: now,
    };

    const filtered = state.toasts.filter((t) => t.id !== toastId);
    const nextToasts = [...filtered, toastItem];

    // Enforce max visible toasts by evicting oldest non-sticky toast first
    while (nextToasts.length > MAX_VISIBLE_TOASTS) {
      const evictIdx = nextToasts.findIndex((t) => !t.sticky);
      const idxToRemove = evictIdx >= 0 ? evictIdx : 0;
      const [evicted] = nextToasts.splice(idxToRemove, 1);
      if (evicted) clearToastTimer(evicted.id);
    }

    state.toasts = nextToasts;
    if (!sticky) {
      scheduleToastDismiss(toastId, durationMs, dismissToast);
    } else {
      clearToastTimer(toastId);
    }
  }

  emit();
  return entry;
}

export function notifyInfo(
  title: string,
  opts?: Omit<NotifyInput, "title" | "level">
): NotificationEntry {
  return notify({ ...opts, title, level: "info" });
}

export function notifySuccess(
  title: string,
  opts?: Omit<NotifyInput, "title" | "level">
): NotificationEntry {
  return notify({ ...opts, title, level: "success" });
}

export function notifyWarning(
  title: string,
  opts?: Omit<NotifyInput, "title" | "level">
): NotificationEntry {
  return notify({ ...opts, title, level: "warning" });
}

export function notifyError(
  title: string,
  err?: unknown,
  opts?: Omit<NotifyInput, "title" | "level">
): NotificationEntry {
  const parsed = err !== undefined ? extractErrorInfo(err) : null;
  const message = opts?.message ?? parsed?.summary ?? "";
  const detail =
    opts?.detail ??
    parsed?.detail ??
    (parsed && parsed.summary !== message ? parsed.summary : "");
  return notify({
    ...opts,
    title,
    message,
    detail,
    level: "error",
  });
}

/**
 * Tracks a live background job (FFmpeg, Image Studio, yt-dlp, Archive, Vault, Manual AI Tag).
 * While running, renders in the live jobs stack; upon completion or error, logs a permanent
 * notification to SQLite and surfaces a toast.
 */
export function upsertLiveJob(job: LiveJobUpsertInput): void {
  const { category, source } = inferCategoryFromModule(job.moduleId, job.targetFile);
  const now = Date.now();
  const existing = state.liveJobs.find((j) => j.id === job.id);

  if (job.status === "running") {
    const nextJob: LiveJobEntry = {
      id: job.id,
      moduleId: job.moduleId,
      category,
      source,
      label: job.label && job.label !== "running" ? job.label : "Processing",
      targetFile: job.targetFile,
      progress: Math.max(0, Math.min(100, Math.round(job.progress))),
      status: "running",
      detail: job.detail,
      cancellable: job.cancellable ?? existing?.cancellable,
      onCancel: job.onCancel ?? existing?.onCancel,
      startedAt: existing?.startedAt ?? now,
      updatedAt: now,
    };

    if (existing) {
      state.liveJobs = state.liveJobs.map((j) => (j.id === job.id ? nextJob : j));
    } else {
      state.liveJobs = [...state.liveJobs, nextJob];
    }
    emit();
    return;
  }

  // Remove from active live jobs once finished or errored
  state.liveJobs = state.liveJobs.filter((j) => j.id !== job.id);

  const finalizeKey = `${job.id}:${job.status}`;
  if (finalizedJobKeys.has(finalizeKey)) {
    emit();
    return;
  }
  finalizedJobKeys.add(finalizeKey);
  if (finalizedJobKeys.size > 200) {
    const first = finalizedJobKeys.values().next().value;
    if (first) finalizedJobKeys.delete(first);
  }

  const normalizedLabel =
    job.label && job.label !== "done" && job.label !== "error" && job.label !== "running"
      ? job.label
      : job.status === "done"
      ? `${source} completed`
      : `${source} failed`;

  if (job.status === "done") {
    notifySuccess(normalizedLabel, {
      category,
      source,
      message: job.detail ? `${job.targetFile} · ${job.detail}` : job.targetFile,
      dedupeKey: `job:${job.id}`,
    });
  } else {
    const parsed = extractErrorInfo(job.detail || "Operation failed");
    notifyError(normalizedLabel, undefined, {
      category,
      source,
      message: job.targetFile ? `${job.targetFile} — ${parsed.summary}` : parsed.summary,
      detail: job.detail || parsed.detail,
      dedupeKey: `job:${job.id}`,
    });
  }
}

export function dismissLiveJob(jobId: string): void {
  const next = state.liveJobs.filter((j) => j.id !== jobId);
  if (next.length !== state.liveJobs.length) {
    state.liveJobs = next;
    emit();
  }
}

export function openNotificationCenter(filterLevel?: DrawerLevelFilter): void {
  state.drawerOpen = true;
  if (filterLevel) {
    state.drawerFilterLevel = filterLevel;
  }
  emit();
}

export function closeNotificationCenter(): void {
  if (!state.drawerOpen) return;
  state.drawerOpen = false;
  emit();
}

export function toggleNotificationCenter(): void {
  state.drawerOpen = !state.drawerOpen;
  emit();
}

export function setDrawerFilterLevel(level: DrawerLevelFilter): void {
  state.drawerFilterLevel = level;
  emit();
}

export async function hydrateNotifications(): Promise<void> {
  try {
    const rows = await loadPersistedNotifications(300);
    state.items = mergeHydratedNotifications(state.items, rows, MAX_IN_MEMORY);
    state.hydrated = true;
    emit();
  } catch {
    state.hydrated = true;
    emit();
  }
}

export function markNotificationRead(id: string): void {
  let changed = false;
  state.items = state.items.map((it) => {
    if (it.id === id && !it.read) {
      changed = true;
      return { ...it, read: true };
    }
    return it;
  });
  if (changed) {
    emit();
    persistMarkNotificationRead(id);
  }
}

export function markAllNotificationsRead(): void {
  let changed = false;
  state.items = state.items.map((it) => {
    if (!it.read) {
      changed = true;
      return { ...it, read: true };
    }
    return it;
  });
  if (changed) {
    emit();
    persistMarkAllNotificationsRead();
  }
}

export function removeNotification(id: string): void {
  state.items = state.items.filter((it) => it.id !== id);
  const matchingToast = state.toasts.find((t) => t.notificationId === id);
  if (matchingToast) {
    clearToastTimer(matchingToast.id);
    state.toasts = state.toasts.filter((t) => t.id !== matchingToast.id);
  }
  emit();
  persistDeleteNotification(id);
}

export function clearNotificationLog(opts?: {
  level?: NotificationLevel;
  onlyRead?: boolean;
}): void {
  const level = opts?.level;
  const onlyRead = Boolean(opts?.onlyRead);

  state.items = state.items.filter((it) => {
    const matchesLevel = !level || it.level === level;
    const matchesRead = !onlyRead || it.read;
    return !(matchesLevel && matchesRead);
  });

  if (!onlyRead && !level) {
    dismissAllToasts();
  }

  emit();
  persistClearNotifications(opts);
}
