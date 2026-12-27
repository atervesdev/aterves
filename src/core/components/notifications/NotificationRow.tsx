import { useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Info,
  X,
} from "lucide-react";
import {
  formatNotificationsLogText,
  markNotificationRead,
  removeNotification,
  type NotificationEntry,
  type NotificationLevel,
} from "../../notifications";
import { formatFullTime, formatRelativeTime } from "./notificationHelpers";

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

interface NotificationRowProps {
  entry: NotificationEntry;
  expanded: boolean;
  onToggleExpand: () => void;
}

export function NotificationRow({
  entry,
  expanded,
  onToggleExpand,
}: NotificationRowProps) {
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
                    borderColor: isError
                      ? "var(--accent)"
                      : "var(--rule-strong)",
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
