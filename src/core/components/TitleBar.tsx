import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  ArrowDownToLine,
  Minus,
  RotateCw,
  Search,
  Settings,
  Square,
  Bell,
  X,
} from "lucide-react";
import type { Dictionary } from "../i18n";
import type { TypographyMode } from "../theme";
import {
  getNotificationsState,
  subscribeNotifications,
  toggleNotificationCenter,
} from "../notifications";
import {
  getUpdaterState,
  requestRestartToUpdate,
  subscribeUpdater,
} from "../updater";
import { ZineKanjiStamp } from "./ZineArt";
import { AtervesMark } from "./AtervesMark";

interface TitleBarProps {
  t: Dictionary;
  bilingual: boolean;
  typography: TypographyMode;
  onCycleTypography: () => void;
  settingsOpen: boolean;
  onToggleSettings: () => void;
  onOpenPalette: () => void;
  onOpenGlobalSearch: () => void;
  onOpenUpdates?: () => void;
  pluginActions?: ReactNode;
  minimal?: boolean;
}

const TYPOGRAPHY_BADGE: Record<TypographyMode, { jp: string; en: string }> = {
  "tokyo-editorial": { jp: "東京", en: "Tokyo Editorial" },
  "shibuya-street": { jp: "渋谷", en: "Shibuya Street" },
  "kyoto-mincho": { jp: "京都", en: "Kyoto Mincho" },
  "cyber-brutal": { jp: "電脳", en: "Neo Blueprint" },
};

function runWindowOp(op: (win: ReturnType<typeof getCurrentWindow>) => Promise<void>) {
  try {
    const win = getCurrentWindow();
    void op(win);
  } catch {
    // Browser preview fallback
  }
}

export function TitleBar({
  t,
  bilingual,
  typography,
  onCycleTypography,
  settingsOpen,
  onToggleSettings,
  onOpenPalette,
  onOpenGlobalSearch,
  onOpenUpdates,
  pluginActions,
  minimal = false,
}: TitleBarProps) {
  const badge = TYPOGRAPHY_BADGE[typography];
  const notifState = useSyncExternalStore(
    subscribeNotifications,
    getNotificationsState
  );
  const updaterState = useSyncExternalStore(subscribeUpdater, getUpdaterState);
  const upd = updaterState.status;
  const hasUnread = notifState.unreadCount > 0;
  const hasErrors = notifState.unreadErrorCount > 0;
  const hasLiveJobs = notifState.liveJobs.length > 0;
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let cancelled = false;
    try {
      const win = getCurrentWindow();
      const sync = () => {
        void win
          .isMaximized()
          .then((maximized) => {
            if (!cancelled) setIsMaximized(maximized);
          })
          .catch(() => {});
      };
      sync();
      void win
        .onResized(() => sync())
        .then((fn) => {
          if (cancelled) fn();
          else unlisten = fn;
        })
        .catch(() => {});
    } catch {
      // Browser preview fallback
    }
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, []);

  return (
    <header
      data-tauri-drag-region
      className="h-[32px] shrink-0 flex items-center justify-between border-b pl-3.5 pr-1 select-none"
      style={{
        backgroundColor: "var(--bg-canvas)",
        borderColor: "var(--rule)",
      }}
    >
      {/* Left: Brand + Cohesive Japanese Editorial Mark */}
      <div data-tauri-drag-region className="flex items-center gap-2">
        <AtervesMark
          size={15}
          className="shrink-0 text-[var(--ink-primary)] pointer-events-none"
        />
        <span
          data-tauri-drag-region
          className="aterves-title text-[12px]"
          style={{ color: "var(--ink-primary)" }}
        >
          {t.appName}
        </span>
        {!minimal && bilingual && (
          <ZineKanjiStamp kanji="宵" label="アテルヴェス" showSlash />
        )}
      </div>

      {/* Right: Typography Switcher + Command Palette + Gear + Window Chrome */}
      <div className="flex items-center gap-0.5">
        {!minimal && (
          <>
            <button
          onClick={onCycleTypography}
          className="aterves-control h-[22px] px-2 mr-1 flex items-center gap-1.5 border hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
          style={{
            borderColor: "var(--rule-strong)",
            color: "var(--ink-secondary)",
          }}
          title={`Typography: ${badge.en} (${badge.jp}) — click to switch preset`}
          aria-label={`Switch Typography (${badge.en})`}
        >
          <span
            className="w-1.5 h-1.5 shrink-0"
            style={{
              backgroundColor: "var(--accent)",
              borderRadius: "var(--ui-radius)",
            }}
          />
          <span className="font-jp-display text-[10px] tracking-[0.12em]">
            {badge.jp}
          </span>
        </button>

        <button
          onClick={onOpenGlobalSearch}
          className="aterves-control h-[22px] px-2 mr-1 flex items-center gap-1.5 border hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
          style={{
            borderColor: "var(--rule)",
            color: "var(--ink-muted)",
          }}
          title={`${t.globalSearchTitle} (Ctrl+Shift+F)`}
          aria-label={t.globalSearchTitle}
        >
          <Search className="w-3 h-3 stroke-[1.35]" />
          <span className="font-mono-tech text-[9.5px] tracking-[0.06em]">
            Search
          </span>
        </button>

        <button
          onClick={onOpenPalette}
          className="aterves-control h-[22px] px-2 mr-1 flex items-center gap-1.5 border hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
          style={{
            borderColor: "var(--rule)",
            color: "var(--ink-muted)",
          }}
          title={`${t.paletteTitle} (Ctrl+K)`}
          aria-label={t.paletteTitle}
        >
          <span className="font-mono-tech text-[9.5px] tracking-[0.06em]">
            Ctrl+K
          </span>
        </button>

        {pluginActions}

        {upd.phase === "ready" && upd.release && (
          <button
            type="button"
            onClick={() => requestRestartToUpdate()}
            className="aterves-control h-[22px] px-2 mr-1 flex items-center gap-1.5 border transition-opacity duration-100 hover:opacity-90 cursor-pointer"
            style={{
              backgroundColor: "var(--accent)",
              borderColor: "var(--accent)",
              color: "var(--accent-ink)",
            }}
            title={`Aterves v${upd.release.version} is downloaded and verified — click to restart and update`}
            aria-label={`Restart to update to v${upd.release.version}`}
          >
            <RotateCw className="w-3 h-3 stroke-[1.6]" />
            <span className="font-mono-tech text-[9.5px] tracking-[0.06em] uppercase">
              Restart · v{upd.release.version}
            </span>
          </button>
        )}

        {upd.phase === "downloading" && (
          <button
            type="button"
            onClick={() => onOpenUpdates?.()}
            className="aterves-control h-[22px] px-2 mr-1 flex items-center gap-1.5 border hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
            style={{
              borderColor: "var(--rule-strong)",
              color: "var(--ink-secondary)",
            }}
            title={`Downloading Aterves update (${upd.progressPercent}%)`}
            aria-label={`Downloading update (${upd.progressPercent}%)`}
          >
            <ArrowDownToLine
              className="w-3 h-3 stroke-[1.5] animate-pulse"
              style={{ color: "var(--accent)" }}
            />
            <span className="font-mono-tech text-[9.5px] tracking-[0.06em]">
              {upd.progressPercent}%
            </span>
          </button>
        )}

        {upd.phase === "available" && upd.release && (
          <button
            type="button"
            onClick={() => onOpenUpdates?.()}
            className="aterves-control h-[22px] px-2 mr-1 flex items-center gap-1.5 border hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
            style={{
              borderColor: "var(--accent)",
              color: "var(--accent)",
            }}
            title={`Aterves v${upd.release.version} is available — click to review and download`}
            aria-label={`Update v${upd.release.version} available`}
          >
            <ArrowDownToLine className="w-3 h-3 stroke-[1.5]" />
            <span className="font-mono-tech text-[9.5px] tracking-[0.06em]">
              v{upd.release.version}
            </span>
          </button>
        )}

        <button
          onClick={toggleNotificationCenter}
          className="relative w-8 h-[30px] flex items-center justify-center hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
          style={{
            color:
              notifState.drawerOpen || hasErrors
                ? "var(--accent)"
                : hasUnread
                ? "var(--ink-primary)"
                : "var(--ink-muted)",
          }}
          title={`${t.notificationsTitle} (Alt+Shift+N)${
            notifState.unreadErrorCount > 0
              ? ` · ${notifState.unreadErrorCount} unread error${
                  notifState.unreadErrorCount > 1 ? "s" : ""
                }`
              : notifState.unreadCount > 0
              ? ` · ${notifState.unreadCount} unread`
              : ""
          }`}
          aria-label={t.notificationsTitle}
        >
          <Bell className={`w-3.5 h-3.5 stroke-[1.3] ${hasLiveJobs ? "animate-pulse" : ""}`} />
          {(hasUnread || hasLiveJobs) && (
            <span
              className="absolute top-[5px] right-[4px] min-w-[13px] h-[13px] px-[3px] rounded-[2px] font-mono-tech text-[8px] leading-[13px] text-center font-medium"
              style={{
                backgroundColor: hasErrors
                  ? "var(--accent)"
                  : hasUnread
                  ? "var(--ink-primary)"
                  : "var(--accent)",
                color: hasErrors
                  ? "var(--accent-ink)"
                  : hasUnread
                  ? "var(--bg-canvas)"
                  : "var(--accent-ink)",
              }}
            >
              {notifState.unreadCount > 99
                ? "99+"
                : notifState.unreadCount > 0
                ? notifState.unreadCount
                : notifState.liveJobs.length}
            </span>
          )}
        </button>

        <button
          onClick={onToggleSettings}
          className="w-8 h-[30px] flex items-center justify-center hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
          style={{
            color: settingsOpen ? "var(--accent)" : "var(--ink-muted)",
          }}
          title={t.settingsTitle}
          aria-label={t.settingsTitle}
        >
          <Settings className="w-3.5 h-3.5 stroke-[1.3]" />
        </button>

        <span
          className="w-[1px] h-3 mx-1"
          style={{ backgroundColor: "var(--rule)" }}
        />
          </>
        )}

        <div className="flex items-center">
          <button
            onClick={() => runWindowOp((w) => w.minimize())}
            className="w-8 h-[30px] flex items-center justify-center hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
            style={{ color: "var(--ink-muted)" }}
            aria-label="Minimize"
          >
            <Minus className="w-3 h-3 stroke-[1.25]" />
          </button>
          <button
            onClick={() =>
              runWindowOp(async (w) => {
                await w.toggleMaximize();
                setIsMaximized(await w.isMaximized());
              })
            }
            className="w-8 h-[30px] flex items-center justify-center hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
            style={{ color: "var(--ink-muted)" }}
            title={isMaximized ? "Restore down" : "Maximize"}
            aria-label={isMaximized ? "Restore down" : "Maximize"}
          >
            {isMaximized ? (
              <svg
                width="10"
                height="10"
                viewBox="0 0 10 10"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                aria-hidden="true"
              >
                <path
                  d="M3 2.5V1.25H8.75V7H7.5"
                  stroke="currentColor"
                  strokeWidth="1.05"
                />
                <rect
                  x="1.25"
                  y="3"
                  width="6"
                  height="6"
                  stroke="currentColor"
                  strokeWidth="1.05"
                />
              </svg>
            ) : (
              <Square className="w-2.5 h-2.5 stroke-[1.25]" />
            )}
          </button>
          <button
            onClick={() => runWindowOp((w) => w.close())}
            className="w-8 h-[30px] flex items-center justify-center hover:bg-[var(--accent)] hover:text-[var(--accent-ink)] transition-colors duration-100 cursor-pointer"
            style={{ color: "var(--ink-muted)" }}
            aria-label="Close"
          >
            <X className="w-3.5 h-3.5 stroke-[1.25]" />
          </button>
        </div>
      </div>
    </header>
  );
}
