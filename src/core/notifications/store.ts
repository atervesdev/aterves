import {
  clearNotificationsApi,
  deleteNotificationApi,
  listNotificationsApi,
  markAllNotificationsReadApi,
  markNotificationReadApi,
  recordNotificationApi,
  type NotificationCategory,
  type NotificationDto,
  type NotificationLevel,
} from "./api";

export type { NotificationCategory, NotificationLevel };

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
  /** Keep toast visible until dismissed (defaults true for errors if durationMs omitted? No: 10s for error unless sticky). */
  sticky?: boolean;
  /** Override auto-dismiss duration in ms (0 = sticky). */
  durationMs?: number;
  /** Replace an existing notification/toast with the same dedupeKey instead of stacking. */
  dedupeKey?: string;
}

const MAX_IN_MEMORY = 500;
const MAX_VISIBLE_TOASTS = 4;

const DEFAULT_DURATION_MS: Record<NotificationLevel, number> = {
  info: 4200,
  success: 4200,
  warning: 6800,
  error: 10500,
};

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
const toastTimers = new Map<string, number>();
const toastRemainingMs = new Map<string, number>();
const toastTimerStartedAt = new Map<string, number>();
const finalizedJobKeys = new Set<string>();
let globalListenersInstalled = false;
let lastGlobalErrorSig = "";
let lastGlobalErrorAt = 0;

function recomputeCounts(items: NotificationEntry[]) {
  let unreadCount = 0;
  let unreadErrorCount = 0;
  let totalErrorCount = 0;
  for (const it of items) {
    if (!it.read) {
      unreadCount += 1;
      if (it.level === "error") unreadErrorCount += 1;
    }
    if (it.level === "error") totalErrorCount += 1;
  }
  return { unreadCount, unreadErrorCount, totalErrorCount };
}

function emit() {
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

function makeId(): string {
  return `ntf-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function clearToastTimer(toastId: string) {
  const handle = toastTimers.get(toastId);
  if (handle !== undefined) {
    window.clearTimeout(handle);
    toastTimers.delete(toastId);
  }
  toastRemainingMs.delete(toastId);
  toastTimerStartedAt.delete(toastId);
}

function scheduleToastDismiss(toastId: string, durationMs: number) {
  clearToastTimer(toastId);
  if (durationMs <= 0) return;
  toastRemainingMs.set(toastId, durationMs);
  toastTimerStartedAt.set(toastId, Date.now());
  const handle = window.setTimeout(() => {
    dismissToast(toastId);
  }, durationMs);
  toastTimers.set(toastId, handle);
}

export function pauseToastTimer(toastId: string, paused: boolean): void {
  const toast = state.toasts.find((t) => t.id === toastId);
  if (!toast || toast.sticky) return;

  if (paused) {
    const handle = toastTimers.get(toastId);
    if (handle !== undefined) {
      window.clearTimeout(handle);
      toastTimers.delete(toastId);
      const started = toastTimerStartedAt.get(toastId) ?? Date.now();
      const prevRem = toastRemainingMs.get(toastId) ?? DEFAULT_DURATION_MS[toast.level];
      const elapsed = Date.now() - started;
      toastRemainingMs.set(toastId, Math.max(1200, prevRem - elapsed));
    }
  } else {
    const rem = toastRemainingMs.get(toastId) ?? 2500;
    scheduleToastDismiss(toastId, rem);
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
  for (const t of state.toasts) {
    clearToastTimer(t.id);
  }
  if (state.toasts.length > 0) {
    state.toasts = [];
    emit();
  }
}

export function extractErrorInfo(err: unknown): { summary: string; detail: string } {
  if (err === null || err === undefined) {
    return { summary: "Unknown error", detail: "" };
  }
  if (typeof err === "string") {
    const trimmed = err.trim();
    const firstLine = trimmed.split(/\r?\n/)[0] ?? trimmed;
    return {
      summary: firstLine.slice(0, 180) || "Unknown error",
      detail: trimmed.length > firstLine.length || trimmed.length > 180 ? trimmed : "",
    };
  }
  if (err instanceof Error) {
    const msg = (err.message || err.name || "Unknown error").trim();
    const firstLine = msg.split(/\r?\n/)[0] ?? msg;
    const stack = err.stack?.trim() || "";
    const detail = stack && stack !== firstLine ? stack : msg.length > 180 ? msg : "";
    return {
      summary: firstLine.slice(0, 180),
      detail,
    };
  }
  try {
    const raw = JSON.stringify(err, null, 2);
    return {
      summary: raw.slice(0, 180),
      detail: raw.length > 180 ? raw : "",
    };
  } catch {
    const s = String(err);
    return { summary: s.slice(0, 180), detail: s.length > 180 ? s : "" };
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
      : input.id?.trim() || makeId();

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

  // Persist to SQLite asynchronously (never block UI)
  if (input.persist !== false) {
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

  // Push floating toast unless suppressed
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
      scheduleToastDismiss(toastId, durationMs);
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
  const detail = opts?.detail ?? parsed?.detail ?? (parsed && parsed.summary !== message ? parsed.summary : "");
  return notify({
    ...opts,
    title,
    message,
    detail,
    level: "error",
  });
}

export function inferCategoryFromModule(moduleId: string, targetFile?: string): {
  category: NotificationCategory;
  source: string;
} {
  const m = moduleId.toLowerCase();
  const tf = (targetFile ?? "").toLowerCase();
  if (m.includes("youtube") || tf.includes("yt-dlp")) {
    return { category: "downloads", source: "MOD.12 YouTube" };
  }
  if (m.includes("media") || m.includes("ffmpeg")) {
    return { category: "media", source: "MOD.09 Media" };
  }
  if (m.includes("image-editor")) {
    return { category: "media", source: "MOD.08 Image Editor" };
  }
  if (m.includes("ai")) {
    return { category: "auto-tag", source: "MOD.13 AI" };
  }
  if (m.includes("vault")) {
    return { category: "vault", source: "MOD.31 Vault" };
  }
  if (m.includes("archive")) {
    return { category: "archive", source: "MOD.23 Archive" };
  }
  if (m.includes("clipboard")) {
    return { category: "downloads", source: "MOD.04 Clipboard" };
  }
  if (m.includes("file-op") || m === "files") {
    return { category: "files", source: "File Transfer" };
  }
  if (m.includes("vpn")) {
    return { category: "vpn", source: "MOD.33 VPN" };
  }
  if (m.includes("focus")) {
    return { category: "focus", source: "MOD.19 Focus" };
  }
  if (m.includes("backup")) {
    return { category: "backup", source: "Backup" };
  }
  return { category: "module", source: moduleId || "Operation" };
}

export function defaultSourceForCategory(category: NotificationCategory): string {
  switch (category) {
    case "ai":
      return "MOD.13 AI";
    case "auto-tag":
      return "Auto-Tag";
    case "media":
      return "MOD.09 Media";
    case "files":
      return "Files";
    case "vault":
      return "MOD.31 Vault";
    case "archive":
      return "MOD.23 Archive";
    case "downloads":
      return "Downloads";
    case "focus":
      return "MOD.19 Focus";
    case "vpn":
      return "MOD.33 VPN";
    case "backup":
      return "Backup";
    case "module":
      return "Atelier";
    case "system":
    default:
      return "System";
  }
}

/**
 * Tracks a live background job (FFmpeg, Image Studio, yt-dlp, Archive, Vault, Manual AI Tag).
 * While running, renders in the live jobs stack; upon completion or error, logs a permanent
 * notification to SQLite and surfaces a toast.
 */
export function upsertLiveJob(job: {
  id: string;
  moduleId: string;
  label: string;
  targetFile: string;
  progress: number;
  status: "running" | "done" | "error";
  detail?: string;
  cancellable?: boolean;
  onCancel?: () => void;
}): void {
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
    const rows = await listNotificationsApi(300);
    // Preserve any in-session runtime notifications that happened before hydration finished
    const persistedIds = new Set(rows.map((r) => r.id));
    const inSessionOnly = state.items.filter((it) => !persistedIds.has(it.id));
    const merged = [...inSessionOnly, ...rows]
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, MAX_IN_MEMORY);
    state.items = merged;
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
    void markNotificationReadApi(id).catch(() => {});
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
    void markAllNotificationsReadApi().catch(() => {});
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
  void deleteNotificationApi(id).catch(() => {});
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
  void clearNotificationsApi(opts).catch(() => {});
}

export function formatNotificationsLogText(
  entries: NotificationEntry[],
  onlyErrors = false
): string {
  const list = onlyErrors ? entries.filter((e) => e.level === "error") : entries;
  if (list.length === 0) return "No log entries.";
  return list
    .map((e) => {
      const ts = new Date(e.createdAt).toISOString();
      const head = `[${ts}] [${e.level.toUpperCase()}] [${e.source || e.category}] ${e.title}`;
      const body = e.message ? `\n  Message: ${e.message}` : "";
      const detail = e.detail ? `\n  Detail: ${e.detail.replace(/\n/g, "\n    ")}` : "";
      return `${head}${body}${detail}`;
    })
    .join("\n\n");
}

export function installGlobalErrorListeners(): void {
  if (globalListenersInstalled || typeof window === "undefined") return;
  globalListenersInstalled = true;

  const logOnce = (title: string, err: unknown) => {
    const info = extractErrorInfo(err);
    const sig = `${title}:${info.summary}`;
    const now = Date.now();
    if (sig === lastGlobalErrorSig && now - lastGlobalErrorAt < 2500) {
      return;
    }
    lastGlobalErrorSig = sig;
    lastGlobalErrorAt = now;
    notifyError(title, err, {
      category: "system",
      source: "Runtime",
    });
  };

  window.addEventListener("error", (event) => {
    // Ignore benign ResizeObserver loop notifications
    if (
      typeof event.message === "string" &&
      event.message.includes("ResizeObserver loop")
    ) {
      return;
    }
    logOnce("Unhandled runtime error", event.error ?? event.message);
  });

  window.addEventListener("unhandledrejection", (event) => {
    logOnce("Unhandled async error", event.reason);
  });
}
