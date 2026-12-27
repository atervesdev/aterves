import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Bell } from "lucide-react";
import type { Dictionary } from "../i18n";
import {
  clearNotificationLog,
  closeNotificationCenter,
  formatNotificationsLogText,
  getNotificationsState,
  subscribeNotifications,
  type NotificationCategory,
} from "../notifications";
import { ActiveOperationsBanner } from "./notifications/ActiveOperationsBanner";
import { NotificationHeader } from "./notifications/NotificationHeader";
import {
  filterNotificationEntries,
  type AutoTagQueueControls,
} from "./notifications/notificationHelpers";
import { NotificationRow } from "./notifications/NotificationRow";

interface NotificationCenterProps {
  t: Dictionary;
  bilingual: boolean;
  autoTagQueue?: AutoTagQueueControls;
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
  const [categoryFilter, setCategoryFilter] = useState<
    "all" | NotificationCategory
  >("all");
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

  const filteredItems = useMemo(
    () =>
      filterNotificationEntries(
        notifState.items,
        notifState.drawerFilterLevel,
        categoryFilter,
        query
      ),
    [notifState.items, notifState.drawerFilterLevel, categoryFilter, query]
  );

  if (!notifState.drawerOpen) return null;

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
        <NotificationHeader
          t={t}
          bilingual={bilingual}
          unreadCount={notifState.unreadCount}
          totalErrorCount={notifState.totalErrorCount}
          itemCount={notifState.items.length}
          drawerFilterLevel={notifState.drawerFilterLevel}
          categoryFilter={categoryFilter}
          query={query}
          copiedLog={copiedLog}
          onCategoryFilterChange={setCategoryFilter}
          onQueryChange={setQuery}
          onCopyErrors={handleCopyErrors}
        />

        <ActiveOperationsBanner
          liveJobs={notifState.liveJobs}
          autoTagQueue={autoTagQueue}
        />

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
