import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Bell,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  Copy,
  Info,
  Loader2,
  Pause,
  Play,
  RotateCw,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type { Dictionary } from "../i18n";
import type { AutoTagQueueState } from "../hooks/useAutoTagQueue";
import {
  clearNotificationLog,
  closeNotificationCenter,
  formatNotificationsLogText,
  getNotificationsState,
  markAllNotificationsRead,
  markNotificationRead,
  removeNotification,
  setDrawerFilterLevel,
  subscribeNotifications,
  type DrawerLevelFilter,
  type NotificationCategory,
  type NotificationEntry,
  type NotificationLevel,
} from "../notifications";

interface AutoTagQueueControls {
  state: AutoTagQueueState;
  onApproveBackfill: () => void;
  onPause: () => void;
  onResume: () => void;
  onRetryFailed: () => void;
}

interface NotificationCenterProps {
  t: Dictionary;
  bilingual: boolean;
  autoTagQueue?: AutoTagQueueControls;
}

const LEVEL_FILTERS: { id: DrawerLevelFilter; label: string }[] = [
  { id: "all", label: "ALL" },
  { id: "error", label: "ERRORS" },
  { id: "warning", label: "WARN" },
  { id: "success", label: "DONE" },
  { id: "info", label: "INFO" },
];

const CATEGORY_OPTIONS: { id: "all" | NotificationCategory; label: string }[] = [
  { id: "all", label: "All Categories" },
  { id: "ai", label: "AI Chat" },
  { id: "auto-tag", label: "Auto-Tag" },
  { id: "media", label: "Media & Image" },
  { id: "files", label: "Files & Workspace" },
  { id: "downloads", label: "Downloads & YouTube" },
  { id: "archive", label: "Archive" },
  { id: "vault", label: "Vault" },
  { id: "vpn", label: "VPN" },
  { id: "focus", label: "Focus Timer" },
  { id: "backup", label: "Backup" },
  { id: "module", label: "Modules" },
  { id: "system", label: "System" },
];

function formatRelativeTime(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 10) return "just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(ts).toLocaleDateString();
}

function formatFullTime(ts: number): string {
  try {
    return new Date(ts).toLocaleString();
  } catch {
    return String(ts);
  }
}

function LevelBadgeIcon({ level }: { level: NotificationLevel }) {
  switch (level) {
    case "error":
      return (
        <AlertCircle
          className="w-3.5 h-3.5 stroke-[1.6] shrink-0"
          style={{ color: "var(--accent)" }}
        />
      );
    case "warning":
      return (
        <AlertTriangle
          className="w-3.5 h-3.5 stroke-[1.55] shrink-0"
          style={{ color: "var(--accent)" }}
        />
      );
    case "success":
      return (
        <Check
          className="w-3.5 h-3.5 stroke-[1.65] shrink-0"
          style={{ color: "var(--accent)" }}
        />
      );
    case "info":
    default:
      return (
        <Info
          className="w-3.5 h-3.5 stroke-[1.45] shrink-0"
          style={{ color: "var(--ink-muted)" }}
        />
      );
  }
}

function NotificationRow({
  entry,
  expanded,
  onToggleExpand,
}: {
  entry: NotificationEntry;
  expanded: boolean;
  onToggleExpand: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const isError = entry.level === "error";
  const hasDetail = entry.detail.trim().length > 0;

  const copyDetail = () => {
    const text = formatNotificationsLogText([entry], false);
    void navigator.clipboard?.writeText(text).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    });
  };

  return (
    <div
      onClick={() => {
        if (!entry.read) markNotificationRead(entry.id);
      }}
      className="group px-3.5 py-2.5 border-b transition-colors"
      style={{
        borderColor: "var(--rule)",
        backgroundColor: !entry.read
          ? isError
            ? "var(--accent-soft)"
            : "var(--bg-hover)"
          : "transparent",
      }}
    >
      <div className="flex items-start gap-2.5">
        <div className="pt-[2px] shrink-0">
          <LevelBadgeIcon level={entry.level} />
        </div>

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              {!entry.read && (
                <span
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ backgroundColor: "var(--accent)" }}
                  title="Unread"
                />
              )}
              <span
                className="font-mono-tech text-[9px] tracking-[0.12em] uppercase truncate"
                style={{
                  color: isError ? "var(--accent)" : "var(--ink-muted)",
                }}
              >
                {entry.source || entry.category}
              </span>
              <span
                className="font-mono-tech text-[8.5px] px-1 py-[0.5px] border rounded-[2px] uppercase shrink-0"
                style={{
                  borderColor: isError ? "var(--accent)" : "var(--rule)",
                  color: isError ? "var(--accent)" : "var(--ink-muted)",
                }}
              >
                {entry.level}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <span
                className="font-mono-tech text-[9.5px]"
                style={{ color: "var(--ink-muted)" }}
                title={formatFullTime(entry.createdAt)}
              >
                {formatRelativeTime(entry.createdAt)}
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  copyDetail();
                }}
                className="w-5 h-5 flex items-center justify-center rounded-[2px] opacity-0 group-hover:opacity-100 hover:bg-[var(--bg-active)] cursor-pointer transition-opacity"
                style={{ color: copied ? "var(--accent)" : "var(--ink-muted)" }}
                title="Copy log entry"
              >
                {copied ? (
                  <Check className="w-3 h-3 stroke-[1.6]" />
                ) : (
                  <Copy className="w-3 h-3 stroke-[1.4]" />
                )}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  removeNotification(entry.id);
                }}
                className="w-5 h-5 flex items-center justify-center rounded-[2px] opacity-0 group-hover:opacity-100 hover:bg-[var(--bg-active)] cursor-pointer transition-opacity"
                style={{ color: "var(--ink-muted)" }}
                title="Remove entry"
              >
                <X className="w-3 h-3 stroke-[1.4]" />
              </button>
            </div>
          </div>

          <div
            className="text-[12px] font-normal leading-snug break-words"
            style={{ color: "var(--ink-primary)" }}
          >
            {entry.title}
          </div>

          {entry.message && (
            <div
              className="font-mono-tech text-[10.5px] leading-relaxed break-words"
              style={{
                color: isError ? "var(--accent)" : "var(--ink-secondary)",
              }}
            >
              {entry.message}
            </div>
          )}

          {hasDetail && (
            <div className="pt-0.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleExpand();
                }}
                className="inline-flex items-center gap-1 font-mono-tech text-[9.5px] tracking-[0.06em] uppercase hover:underline cursor-pointer"
                style={{ color: "var(--ink-muted)" }}
              >
                {expanded ? (
                  <ChevronDown className="w-3 h-3" />
                ) : (
                  <ChevronRight className="w-3 h-3" />
                )}
                <span>{expanded ? "Hide detail" : "Show detail"}</span>
              </button>

              {expanded && (
                <pre
                  className="mt-1.5 p-2 border rounded-[2px] font-mono-tech text-[10px] leading-relaxed whitespace-pre-wrap break-all max-h-44 overflow-auto select-text"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: isError ? "var(--accent)" : "var(--rule-strong)",
                    color: "var(--ink-secondary)",
                  }}
                >
                  {entry.detail}
                </pre>
              )}
            </div>
          )}

          {entry.actions && entry.actions.length > 0 && (
            <div className="pt-1 flex items-center flex-wrap gap-1.5">
              {entry.actions.map((act, idx) => (
                <button
                  key={`${entry.id}-act-${idx}`}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    markNotificationRead(entry.id);
                    void act.run();
                  }}
                  className="h-5 px-2 rounded-[2px] font-mono-tech text-[9.5px] tracking-[0.08em] uppercase border transition-colors cursor-pointer"
                  style={
                    act.accent
                      ? {
                          backgroundColor: "var(--accent)",
                          borderColor: "var(--accent)",
                          color: "var(--accent-ink)",
                        }
                      : {
                          backgroundColor: "transparent",
                          borderColor: "var(--rule-strong)",
                          color: "var(--ink-primary)",
                        }
                  }
                >
                  {act.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function NotificationCenter({
  t,
  bilingual,
  autoTagQueue,
}: NotificationCenterProps) {
  const notifState = useSyncExternalStore(
    subscribeNotifications,
    getNotificationsState
  );
  const [categoryFilter, setCategoryFilter] = useState<"all" | NotificationCategory>(
    "all"
  );
  const [query, setQuery] = useState("");
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [copiedLog, setCopiedLog] = useState(false);

  // Close drawer on Escape
  useEffect(() => {
    if (!notifState.drawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closeNotificationCenter();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [notifState.drawerOpen]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return notifState.items.filter((it) => {
      if (
        notifState.drawerFilterLevel !== "all" &&
        it.level !== notifState.drawerFilterLevel
      ) {
        return false;
      }
      if (categoryFilter !== "all" && it.category !== categoryFilter) {
        return false;
      }
      if (q) {
        const hay =
          `${it.title} ${it.message} ${it.detail} ${it.source} ${it.category} ${it.level}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [notifState.items, notifState.drawerFilterLevel, categoryFilter, query]);

  if (!notifState.drawerOpen) return null;

  const q = autoTagQueue?.state;
  const showActiveAutoTag = Boolean(
    q && (q.status !== "idle" || q.failedCount > 0)
  );
  const hasActiveOps = notifState.liveJobs.length > 0 || showActiveAutoTag;

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCopyErrors = () => {
    const onlyErrors = notifState.totalErrorCount > 0;
    const text = formatNotificationsLogText(notifState.items, onlyErrors);
    void navigator.clipboard?.writeText(text).then(() => {
      setCopiedLog(true);
      window.setTimeout(() => setCopiedLog(false), 1800);
    });
  };

  return (
    <div className="fixed inset-0 top-[32px] z-50 flex justify-end">
      {/* Subtle backdrop */}
      <div
        className="flex-1"
        style={{ backgroundColor: "rgba(0, 0, 0, 0.18)" }}
        onClick={closeNotificationCenter}
      />

      {/* Slide-over panel */}
      <aside
        className="w-[420px] max-w-[92vw] h-full border-l backdrop-blur-xl flex flex-col select-none"
        style={{
          backgroundColor: "var(--bg-glass)",
          borderColor: "var(--rule-strong)",
        }}
        aria-label={t.notificationsTitle}
      >
        {/* Header */}
        <div
          className="px-4 py-3 border-b flex items-center justify-between gap-2 shrink-0"
          style={{ borderColor: "var(--rule)" }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Bell
              className="w-3.5 h-3.5 stroke-[1.45] shrink-0"
              style={{ color: "var(--accent)" }}
            />
            <span
              className="text-[11px] font-medium tracking-[0.16em] uppercase"
              style={{ color: "var(--ink-primary)" }}
            >
              {t.notificationsTitle}
            </span>
            {bilingual && (
              <span
                className="font-mono-tech text-[9.5px] tracking-[0.06em]"
                style={{ color: "var(--ink-muted)" }}
              >
                // 通知・ログ
              </span>
            )}
            {notifState.unreadCount > 0 && (
              <span
                className="font-mono-tech text-[9.5px] px-1.5 py-[1px] rounded-[2px]"
                style={{
                  backgroundColor: "var(--accent-soft)",
                  color: "var(--accent)",
                }}
              >
                {notifState.unreadCount} NEW
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={closeNotificationCenter}
            className="w-6 h-6 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ color: "var(--ink-muted)" }}
            title="Close (Esc)"
          >
            <X className="w-3.5 h-3.5 stroke-[1.4]" />
          </button>
        </div>

        {/* Action Toolbar */}
        <div
          className="px-3.5 py-2 border-b flex items-center justify-between gap-2 flex-wrap shrink-0"
          style={{
            borderColor: "var(--rule)",
            backgroundColor: "var(--bg-surface)",
          }}
        >
          <div className="flex items-center gap-1">
            {LEVEL_FILTERS.map((f) => {
              const active = notifState.drawerFilterLevel === f.id;
              const isErrBtn = f.id === "error";
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setDrawerFilterLevel(f.id)}
                  className="h-6 px-2 rounded-[2px] font-mono-tech text-[9.5px] tracking-[0.08em] border transition-colors cursor-pointer flex items-center gap-1"
                  style={
                    active
                      ? {
                          backgroundColor: isErrBtn
                            ? "var(--accent)"
                            : "var(--ink-primary)",
                          borderColor: isErrBtn
                            ? "var(--accent)"
                            : "var(--ink-primary)",
                          color: isErrBtn ? "var(--accent-ink)" : "var(--bg-canvas)",
                        }
                      : {
                          backgroundColor: "transparent",
                          borderColor: "var(--rule)",
                          color:
                            isErrBtn && notifState.totalErrorCount > 0
                              ? "var(--accent)"
                              : "var(--ink-muted)",
                        }
                  }
                >
                  <span>{f.label}</span>
                  {isErrBtn && notifState.totalErrorCount > 0 && (
                    <span>{notifState.totalErrorCount}</span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleCopyErrors}
              className="h-6 px-2 rounded-[2px] font-mono-tech text-[9.5px] border hover:bg-[var(--bg-hover)] flex items-center gap-1 cursor-pointer"
              style={{
                borderColor: "var(--rule)",
                color: copiedLog ? "var(--accent)" : "var(--ink-secondary)",
              }}
              title={
                notifState.totalErrorCount > 0
                  ? t.notificationsCopyErrors
                  : "Copy activity log"
              }
            >
              {copiedLog ? (
                <Check className="w-3 h-3 stroke-[1.6]" />
              ) : (
                <Copy className="w-3 h-3 stroke-[1.35]" />
              )}
              <span>{copiedLog ? "COPIED" : "LOG"}</span>
            </button>

            <button
              type="button"
              onClick={markAllNotificationsRead}
              disabled={notifState.unreadCount === 0}
              className="w-6 h-6 rounded-[2px] border hover:bg-[var(--bg-hover)] disabled:opacity-35 flex items-center justify-center cursor-pointer disabled:cursor-default"
              style={{
                borderColor: "var(--rule)",
                color: "var(--ink-secondary)",
              }}
              title={t.notificationsMarkAllRead}
            >
              <CheckCheck className="w-3.5 h-3.5 stroke-[1.4]" />
            </button>

            <button
              type="button"
              onClick={() => clearNotificationLog()}
              disabled={notifState.items.length === 0}
              className="w-6 h-6 rounded-[2px] border hover:bg-[var(--bg-hover)] disabled:opacity-35 flex items-center justify-center cursor-pointer disabled:cursor-default"
              style={{
                borderColor: "var(--rule)",
                color: "var(--ink-secondary)",
              }}
              title={t.notificationsClearAll}
            >
              <Trash2 className="w-3 h-3 stroke-[1.4]" />
            </button>
          </div>
        </div>

        {/* Search + Category Filter */}
        <div
          className="px-3.5 py-2 border-b flex items-center gap-2 shrink-0"
          style={{ borderColor: "var(--rule)" }}
        >
          <div className="relative flex-1 min-w-0">
            <Search
              className="w-3 h-3 stroke-[1.4] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none"
              style={{ color: "var(--ink-muted)" }}
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.notificationsSearchPlaceholder}
              className="w-full h-7 pl-7 pr-6 rounded-[2px] border text-[11.5px] font-light outline-none"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--rule)",
                color: "var(--ink-primary)",
              }}
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 w-4 h-4 flex items-center justify-center cursor-pointer"
                style={{ color: "var(--ink-muted)" }}
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <select
            value={categoryFilter}
            onChange={(e) =>
              setCategoryFilter(e.target.value as "all" | NotificationCategory)
            }
            className="h-7 px-2 rounded-[2px] border font-mono-tech text-[10px] outline-none cursor-pointer"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--rule)",
              color: "var(--ink-secondary)",
            }}
          >
            {CATEGORY_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {/* Pinned Active Operations (Live Jobs + Auto-Tag Queue) */}
        {hasActiveOps && (
          <div
            className="px-3.5 py-2.5 border-b space-y-2 shrink-0"
            style={{
              borderColor: "var(--rule-strong)",
              backgroundColor: "var(--bg-surface)",
            }}
          >
            <div
              className="font-mono-tech text-[9px] tracking-[0.16em] uppercase"
              style={{ color: "var(--ink-muted)" }}
            >
              ACTIVE OPERATIONS
            </div>

            {showActiveAutoTag && q && autoTagQueue && (
              <div
                className="p-2 border rounded-[2px] flex items-center justify-between gap-2 font-mono-tech text-[10px]"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor:
                    q.status === "paused_offline" || q.failedCount > 0
                      ? "var(--accent)"
                      : "var(--rule)",
                }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Sparkles
                    className={`w-3.5 h-3.5 stroke-[1.45] shrink-0 ${
                      q.status === "running" ? "animate-pulse" : ""
                    }`}
                    style={{ color: "var(--accent)" }}
                  />
                  <div className="min-w-0">
                    {q.status === "running" && (
                      <div className="truncate" style={{ color: "var(--ink-primary)" }}>
                        Auto-tagging {q.currentFile || "…"} ({q.completedInBatch + 1}/
                        {q.totalInBatch})
                      </div>
                    )}
                    {q.status === "awaiting_approval" && (
                      <div style={{ color: "var(--ink-primary)" }}>
                        {q.pendingCount} untagged files waiting approval
                      </div>
                    )}
                    {q.status === "paused_user" && (
                      <div style={{ color: "var(--ink-secondary)" }}>
                        Auto-tag paused · {q.pendingCount} remaining
                      </div>
                    )}
                    {q.status === "paused_offline" && (
                      <div
                        className="truncate"
                        style={{ color: "var(--accent)" }}
                        title={q.lastError || undefined}
                      >
                        AI provider offline · {q.pendingCount} waiting
                      </div>
                    )}
                    {q.status === "idle" && q.failedCount > 0 && (
                      <div style={{ color: "var(--accent)" }}>
                        Auto-tag: {q.failedCount} failed file
                        {q.failedCount > 1 ? "s" : ""}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {q.status === "running" && (
                    <button
                      type="button"
                      onClick={autoTagQueue.onPause}
                      className="h-5 px-2 rounded-[2px] border hover:bg-[var(--bg-hover)] flex items-center gap-1 cursor-pointer"
                      style={{
                        borderColor: "var(--rule-strong)",
                        color: "var(--ink-secondary)",
                      }}
                    >
                      <Pause className="w-2.5 h-2.5" />
                      <span>PAUSE</span>
                    </button>
                  )}
                  {q.status === "awaiting_approval" && (
                    <button
                      type="button"
                      onClick={autoTagQueue.onApproveBackfill}
                      className="h-5 px-2 rounded-[2px] cursor-pointer"
                      style={{
                        backgroundColor: "var(--accent)",
                        color: "var(--accent-ink)",
                      }}
                    >
                      START
                    </button>
                  )}
                  {(q.status === "paused_user" || q.status === "paused_offline") && (
                    <button
                      type="button"
                      onClick={autoTagQueue.onResume}
                      className="h-5 px-2 rounded-[2px] border hover:bg-[var(--bg-hover)] flex items-center gap-1 cursor-pointer"
                      style={{
                        borderColor: "var(--accent)",
                        color: "var(--accent)",
                      }}
                    >
                      {q.status === "paused_offline" ? (
                        <RotateCw className="w-2.5 h-2.5" />
                      ) : (
                        <Play className="w-2.5 h-2.5" />
                      )}
                      <span>{q.status === "paused_offline" ? "RETRY" : "RESUME"}</span>
                    </button>
                  )}
                  {q.status === "idle" && q.failedCount > 0 && (
                    <button
                      type="button"
                      onClick={autoTagQueue.onRetryFailed}
                      className="h-5 px-2 rounded-[2px] border hover:bg-[var(--bg-hover)] flex items-center gap-1 cursor-pointer"
                      style={{
                        borderColor: "var(--accent)",
                        color: "var(--accent)",
                      }}
                    >
                      <RotateCw className="w-2.5 h-2.5" />
                      <span>RETRY</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {notifState.liveJobs.map((job) => (
              <div
                key={job.id}
                className="p-2 border rounded-[2px] space-y-1.5 font-mono-tech text-[10px]"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--rule)",
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Loader2
                      className="w-3 h-3 animate-spin shrink-0"
                      style={{ color: "var(--accent)" }}
                    />
                    <span style={{ color: "var(--ink-muted)" }}>{job.source}</span>
                    <span
                      className="truncate"
                      style={{ color: "var(--ink-primary)" }}
                    >
                      {job.targetFile}
                    </span>
                  </div>
                  <span style={{ color: "var(--ink-muted)" }}>{job.progress}%</span>
                </div>
                <div
                  className="w-full h-[2px] overflow-hidden"
                  style={{ backgroundColor: "var(--rule-strong)" }}
                >
                  <div
                    className="h-full transition-all duration-150"
                    style={{
                      width: `${job.progress}%`,
                      backgroundColor: "var(--accent)",
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Log List */}
        <div className="flex-1 min-h-0 overflow-y-auto">
          {filteredItems.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center p-8 text-center gap-2">
              <Bell
                className="w-6 h-6 stroke-[1.2]"
                style={{ color: "var(--ink-faint)" }}
              />
              <div
                className="text-[12px] font-light"
                style={{ color: "var(--ink-muted)" }}
              >
                {t.notificationsEmpty}
              </div>
              <div
                className="font-mono-tech text-[10px]"
                style={{ color: "var(--ink-faint)" }}
              >
                All operation events &amp; errors are logged here.
              </div>
            </div>
          ) : (
            filteredItems.map((entry) => (
              <NotificationRow
                key={entry.id}
                entry={entry}
                expanded={expandedIds.has(entry.id)}
                onToggleExpand={() => toggleExpand(entry.id)}
              />
            ))
          )}
        </div>

        {/* Footer telemetry */}
        <div
          className="px-3.5 py-2 border-t flex items-center justify-between font-mono-tech text-[9.5px] shrink-0"
          style={{
            borderColor: "var(--rule)",
            backgroundColor: "var(--bg-surface)",
            color: "var(--ink-muted)",
          }}
        >
          <span>
            {filteredItems.length} / {notifState.items.length} ENTRIES ·{" "}
            {notifState.totalErrorCount} ERRORS
          </span>
          <button
            type="button"
            onClick={() => clearNotificationLog({ onlyRead: true })}
            className="hover:underline cursor-pointer"
            style={{ color: "var(--ink-secondary)" }}
          >
            {t.notificationsClearRead}
          </button>
        </div>
      </aside>
    </div>
  );
}
