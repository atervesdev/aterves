import { useSyncExternalStore } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Minus, Square, X, Settings, Search, Calculator, Timer, Bell } from "lucide-react";
import type { Dictionary } from "../i18n";
import type { JpStyleMode } from "../theme";
import {
  getNotificationsState,
  subscribeNotifications,
  toggleNotificationCenter,
} from "../notifications";
import { ZineKanjiStamp } from "./ZineArt";

interface TitleBarProps {
  t: Dictionary;
  bilingual: boolean;
  jpStyle: JpStyleMode;
  onCycleJpStyle: () => void;
  settingsOpen: boolean;
  onToggleSettings: () => void;
  onOpenPalette: () => void;
  onOpenGlobalSearch: () => void;
  showCalculator?: boolean;
  calculatorOpen: boolean;
  onToggleCalculator: () => void;
  showFocus?: boolean;
  focusOpen: boolean;
  onToggleFocus: () => void;
}

const JP_STYLE_BADGE: Record<JpStyleMode, { jp: string; en: string }> = {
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
  jpStyle,
  onCycleJpStyle,
  settingsOpen,
  onToggleSettings,
  onOpenPalette,
  onOpenGlobalSearch,
  showCalculator = true,
  calculatorOpen,
  onToggleCalculator,
  showFocus = true,
  focusOpen,
  onToggleFocus,
}: TitleBarProps) {
  const badge = JP_STYLE_BADGE[jpStyle];
  const notifState = useSyncExternalStore(
    subscribeNotifications,
    getNotificationsState
  );
  const hasUnread = notifState.unreadCount > 0;
  const hasErrors = notifState.unreadErrorCount > 0;
  const hasLiveJobs = notifState.liveJobs.length > 0;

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
      <div data-tauri-drag-region className="flex items-center gap-2.5">
        <span
          className="inline-block w-1.5 h-1.5 rounded-full shrink-0"
          style={{ backgroundColor: "var(--accent)" }}
        />
        <span
          data-tauri-drag-region
          className="atelier-title text-[12px]"
          style={{ color: "var(--ink-primary)" }}
        >
          {t.appName}
        </span>
        {bilingual && <ZineKanjiStamp kanji="跡" label="アトリエ" showSlash />}
      </div>

      {/* Right: Style Variant Switcher + Command Palette + Gear + Window Chrome */}
      <div className="flex items-center gap-0.5">
        <button
          onClick={onCycleJpStyle}
          className="atelier-control h-[22px] px-2 mr-1 flex items-center gap-1.5 border hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
          style={{
            borderColor: "var(--rule-strong)",
            color: "var(--ink-secondary)",
          }}
          title={`UI Style: ${badge.en} (${badge.jp}) — click to switch variant`}
          aria-label={`Switch UI Style (${badge.en})`}
        >
          <span
            className="w-1.5 h-1.5 shrink-0"
            style={{
              backgroundColor: "var(--accent)",
              borderRadius: jpStyle === "kyoto-mincho" ? "999px" : "0px",
            }}
          />
          <span className="font-jp-display text-[10px] tracking-[0.12em]">
            {badge.jp}
          </span>
        </button>

        <button
          onClick={onOpenGlobalSearch}
          className="atelier-control h-[22px] px-2 mr-1 flex items-center gap-1.5 border hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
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
          className="atelier-control h-[22px] px-2 mr-1 flex items-center gap-1.5 border hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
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

        {showFocus && (
          <button
            onClick={onToggleFocus}
            className="w-8 h-[30px] flex items-center justify-center hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
            style={{
              color: focusOpen ? "var(--accent)" : "var(--ink-muted)",
            }}
            title={`${t.focusQuickTitle} (Alt+P)`}
            aria-label={t.focusQuickTitle}
          >
            <Timer className="w-3.5 h-3.5 stroke-[1.3]" />
          </button>
        )}

        {showCalculator && (
          <button
            onClick={onToggleCalculator}
            className="w-8 h-[30px] flex items-center justify-center hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
            style={{
              color: calculatorOpen ? "var(--accent)" : "var(--ink-muted)",
            }}
            title={`${t.calcQuickTitle} (Alt+C)`}
            aria-label={t.calcQuickTitle}
          >
            <Calculator className="w-3.5 h-3.5 stroke-[1.3]" />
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
            onClick={() => runWindowOp((w) => w.toggleMaximize())}
            className="w-8 h-[30px] flex items-center justify-center hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
            style={{ color: "var(--ink-muted)" }}
            aria-label="Maximize"
          >
            <Square className="w-2.5 h-2.5 stroke-[1.25]" />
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
