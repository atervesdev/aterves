import { useSyncExternalStore } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  Info,
  Loader2,
  X,
} from "lucide-react";
import {
  dismissLiveJob,
  dismissToast,
  getNotificationsState,
  markNotificationRead,
  openNotificationCenter,
  pauseToastTimer,
  subscribeNotifications,
  type ActiveToast,
  type NotificationLevel,
} from "../notifications";

function LevelIcon({ level }: { level: NotificationLevel }) {
  switch (level) {
    case "error":
      return (
        <AlertCircle
          className="w-3.5 h-3.5 stroke-[1.6] shrink-0 mt-[1px]"
          style={{ color: "var(--accent)" }}
        />
      );
    case "warning":
      return (
        <AlertTriangle
          className="w-3.5 h-3.5 stroke-[1.55] shrink-0 mt-[1px]"
          style={{ color: "var(--accent)" }}
        />
      );
    case "success":
      return (
        <Check
          className="w-3.5 h-3.5 stroke-[1.65] shrink-0 mt-[1px]"
          style={{ color: "var(--accent)" }}
        />
      );
    case "info":
    default:
      return (
        <Info
          className="w-3.5 h-3.5 stroke-[1.5] shrink-0 mt-[1px]"
          style={{ color: "var(--ink-secondary)" }}
        />
      );
  }
}

function ToastCard({ toast }: { toast: ActiveToast }) {
  const isError = toast.level === "error";
  const isWarning = toast.level === "warning";

  return (
    <div
      onMouseEnter={() => pauseToastTimer(toast.id, true)}
      onMouseLeave={() => pauseToastTimer(toast.id, false)}
      className="w-[340px] max-w-[calc(100vw-2.5rem)] border rounded-[3px] backdrop-blur-xl px-3 py-2.5 transition-all duration-100"
      style={{
        backgroundColor: "var(--bg-glass)",
        borderColor: isError
          ? "var(--accent)"
          : isWarning
          ? "var(--rule-strong)"
          : "var(--rule-strong)",
      }}
      role={isError ? "alert" : "status"}
    >
      <div className="flex items-start gap-2.5">
        <LevelIcon level={toast.level} />

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span
              className="font-mono-tech text-[9px] tracking-[0.14em] uppercase truncate"
              style={{
                color: isError ? "var(--accent)" : "var(--ink-muted)",
              }}
            >
              {toast.source}
            </span>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              className="w-4 h-4 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
              style={{ color: "var(--ink-muted)" }}
              aria-label="Dismiss notification"
            >
              <X className="w-3 h-3 stroke-[1.5]" />
            </button>
          </div>

          <div
            className="text-[12px] font-normal leading-snug break-words"
            style={{ color: "var(--ink-primary)" }}
          >
            {toast.title}
          </div>

          {toast.message && (
            <div
              className="font-mono-tech text-[10.5px] leading-snug break-words line-clamp-2"
              style={{
                color: isError ? "var(--accent)" : "var(--ink-secondary)",
              }}
              title={toast.detail || toast.message}
            >
              {toast.message}
            </div>
          )}

          {(toast.actions && toast.actions.length > 0) || isError ? (
            <div className="pt-1 flex items-center flex-wrap gap-1.5">
              {toast.actions?.map((act, idx) => (
                <button
                  key={`${toast.id}-act-${idx}`}
                  type="button"
                  onClick={() => {
                    markNotificationRead(toast.notificationId);
                    dismissToast(toast.id);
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

              {isError && (
                <button
                  type="button"
                  onClick={() => {
                    dismissToast(toast.id);
                    openNotificationCenter("error");
                  }}
                  className="h-5 px-2 rounded-[2px] font-mono-tech text-[9.5px] tracking-[0.08em] uppercase border hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                  style={{
                    borderColor: "var(--rule-strong)",
                    color: "var(--ink-secondary)",
                  }}
                >
                  ERROR LOG
                </button>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/** Live running jobs + floating notification toasts rendered inside the bottom-right dock. */
export function NotificationToasts() {
  const notifState = useSyncExternalStore(
    subscribeNotifications,
    getNotificationsState
  );

  if (notifState.liveJobs.length === 0 && notifState.toasts.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-col items-end gap-2">
      {notifState.toasts.map((toast) => (
        <ToastCard key={toast.id} toast={toast} />
      ))}

      {notifState.liveJobs.map((job) => (
        <div
          key={job.id}
          className="w-[340px] max-w-[calc(100vw-2.5rem)] px-3 py-2 border rounded-[3px] backdrop-blur-xl font-mono-tech text-[10.5px] space-y-1.5"
          style={{
            backgroundColor: "var(--bg-glass)",
            borderColor: "var(--rule-strong)",
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Loader2
                className="w-3 h-3 stroke-[1.6] animate-spin shrink-0"
                style={{ color: "var(--accent)" }}
              />
              <span
                className="text-[9px] tracking-[0.14em] uppercase shrink-0"
                style={{ color: "var(--ink-muted)" }}
              >
                {job.source}
              </span>
              <span
                className="truncate text-[10.5px]"
                style={{ color: "var(--ink-primary)" }}
                title={job.targetFile}
              >
                {job.targetFile}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <span style={{ color: "var(--ink-muted)" }}>{job.progress}%</span>
              {job.cancellable && job.onCancel && (
                <button
                  type="button"
                  onClick={() => job.onCancel?.()}
                  className="h-4 px-1.5 rounded-[2px] border text-[8.5px] tracking-[0.08em] uppercase hover:bg-[var(--bg-hover)] cursor-pointer"
                  style={{
                    borderColor: "var(--accent)",
                    color: "var(--accent)",
                  }}
                  title="Cancel operation"
                >
                  CANCEL
                </button>
              )}
              <button
                type="button"
                onClick={() => dismissLiveJob(job.id)}
                className="w-4 h-4 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{ color: "var(--ink-muted)" }}
                title="Hide progress card"
              >
                <X className="w-2.5 h-2.5" />
              </button>
            </div>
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

          {job.detail && (
            <div
              className="text-[9.5px] truncate"
              style={{ color: "var(--ink-muted)" }}
            >
              {job.label} · {job.detail}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
