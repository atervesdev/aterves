import {
  Bell,
  Check,
  CheckCheck,
  Copy,
  Search,
  Trash2,
  X,
} from "lucide-react";
import type { Dictionary } from "../../i18n";
import {
  clearNotificationLog,
  closeNotificationCenter,
  markAllNotificationsRead,
  setDrawerFilterLevel,
  type DrawerLevelFilter,
  type NotificationCategory,
} from "../../notifications";
import { Dropdown } from "../../ui";
import { CATEGORY_OPTIONS, LEVEL_FILTERS } from "./notificationHelpers";

interface NotificationHeaderProps {
  t: Dictionary;
  bilingual: boolean;
  unreadCount: number;
  totalErrorCount: number;
  itemCount: number;
  drawerFilterLevel: DrawerLevelFilter;
  categoryFilter: "all" | NotificationCategory;
  query: string;
  copiedLog: boolean;
  onCategoryFilterChange: (value: "all" | NotificationCategory) => void;
  onQueryChange: (value: string) => void;
  onCopyErrors: () => void;
}

export function NotificationHeader({
  t,
  bilingual,
  unreadCount,
  totalErrorCount,
  itemCount,
  drawerFilterLevel,
  categoryFilter,
  query,
  copiedLog,
  onCategoryFilterChange,
  onQueryChange,
  onCopyErrors,
}: NotificationHeaderProps) {
  return (
    <>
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
          {unreadCount > 0 && (
            <span
              className="font-mono-tech text-[9.5px] px-1.5 py-[1px] rounded-[2px]"
              style={{
                backgroundColor: "var(--accent-soft)",
                color: "var(--accent)",
              }}
            >
              {unreadCount} NEW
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
            const active = drawerFilterLevel === f.id;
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
                        color: isErrBtn
                          ? "var(--accent-ink)"
                          : "var(--bg-canvas)",
                      }
                    : {
                        backgroundColor: "transparent",
                        borderColor: "var(--rule)",
                        color:
                          isErrBtn && totalErrorCount > 0
                            ? "var(--accent)"
                            : "var(--ink-muted)",
                      }
                }
              >
                <span>{f.label}</span>
                {isErrBtn && totalErrorCount > 0 && (
                  <span>{totalErrorCount}</span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onCopyErrors}
            className="h-6 px-2 rounded-[2px] font-mono-tech text-[9.5px] border hover:bg-[var(--bg-hover)] flex items-center gap-1 cursor-pointer"
            style={{
              borderColor: "var(--rule)",
              color: copiedLog ? "var(--accent)" : "var(--ink-secondary)",
            }}
            title={
              totalErrorCount > 0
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
            disabled={unreadCount === 0}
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
            disabled={itemCount === 0}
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
            onChange={(e) => onQueryChange(e.target.value)}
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
              onClick={() => onQueryChange("")}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 w-4 h-4 flex items-center justify-center cursor-pointer"
              style={{ color: "var(--ink-muted)" }}
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        <Dropdown
          size="sm"
          align="right"
          value={categoryFilter}
          activeHighlight={categoryFilter !== "all"}
          options={CATEGORY_OPTIONS.map((opt) => ({
            value: opt.id,
            label: opt.label,
          }))}
          onChange={(v) =>
            onCategoryFilterChange(v as "all" | NotificationCategory)
          }
          ariaLabel="Filter notifications by category"
        />
      </div>
    </>
  );
}
