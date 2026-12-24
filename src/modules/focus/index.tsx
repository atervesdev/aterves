import { useSyncExternalStore } from "react";
import { Timer } from "lucide-react";
import type { AtelierModule } from "../../core/types";
import { FloatingFocusTimer, FocusStatusPill } from "./FloatingFocusTimer";
import { FocusPane } from "./FocusPane";
import {
  closeFloatingFocus,
  getFocusState,
  openFloatingFocus,
  subscribeFocus,
  toggleFloatingFocus,
} from "./store";

function FocusTitleBarButton({ title }: { title: string }) {
  const open = useSyncExternalStore(subscribeFocus, getFocusState).floatingOpen;
  return (
    <button
      onClick={toggleFloatingFocus}
      className="w-8 h-[30px] flex items-center justify-center hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
      style={{ color: open ? "var(--accent)" : "var(--ink-muted)" }}
      title={`${title} (Alt+P)`}
      aria-label={title}
    >
      <Timer className="w-3.5 h-3.5 stroke-[1.3]" />
    </button>
  );
}

export { FocusPane } from "./FocusPane";
export { FocusStatusPill } from "./FloatingFocusTimer";
export {
  closeFloatingFocus,
  getFocusState,
  openFloatingFocus,
  setFocusWorkspaceContext,
  subscribeFocus,
  toggleFloatingFocus,
} from "./store";

export const focusModule: AtelierModule = {
  id: "focus",
  code: "PLG.19",
  order: 19,
  category: "studio",
  name: "Focus Timer",
  jpName: "集中",
  enabled: true,
  tab: {
    title: "Focus Timer",
    jpTitle: "集中",
    titleKey: "focusTitle",
    icon: "timer",
    singleton: true,
  },
  sidebar: {
    section: "workspace",
    label: "Focus Timer",
    jpLabel: "集中",
    labelKey: "focusTitle",
    icon: "timer",
    order: 20,
  },
  titleBarActions: [
    {
      id: "focus:toggle-floating",
      order: 10,
      render: (ctx) => <FocusTitleBarButton title={ctx.t.focusQuickTitle} />,
    },
  ],
  statusBarItems: [
    {
      id: "focus:status-pill",
      align: "right",
      order: 30,
      render: (ctx) => (
        <div className="flex items-center h-full scale-[0.9] origin-right">
          <FocusStatusPill
            hideWhenActive={Boolean(ctx.isPluginOpen?.("focus") ?? ctx.focusOpen)}
            onOpenFocus={ctx.openFocus}
          />
        </div>
      ),
    },
  ],
  renderPane: ({ ctx }) => (
    <FocusPane
      t={ctx.t}
      bilingual={ctx.bilingual}
      workspaces={ctx.workspaces}
      activeWorkspaceId={ctx.activeWorkspaceId}
    />
  ),
  docs: {
    summary:
      "Dual-mode Pomodoro & stopwatch focus timer with floating Alt+P mini-timer, StatusBar live pill, zen chime, and SQLite session log.",
    capabilities: [
      "Floating Alt+P Pomodoro & stopwatch timer that stays running across tabs",
      "Full Focus Studio tab with geometric dial, daily goal tracker, and 14-day focus rhythm chart",
      "Per-workspace and studio-wide SQLite session logging",
    ],
    shortcuts: ["Alt+P", "Alt+Shift+P"],
    aiContext:
      "Pomodoro and stopwatch focus timer with floating Alt+P drawer, StatusBar live badge, daily goal, and SQLite session history.",
  },
  quickActions: [
    {
      id: "open-quick-focus",
      moduleId: "focus",
      labelKey: "focusQuickTitle",
      descriptionKey: "focusQuickDesc",
      shortcut: "alt+p",
      icon: "timer",
      order: 26,
    },
  ],
  onQuickAction: (action) => {
    if (action.id === "open-quick-focus") {
      openFloatingFocus();
    }
  },
  onKeyDown: (e, inInput, ctx) => {
    const targetEl = e.target as HTMLElement | null;
    const inFloatingFocus = Boolean(targetEl?.closest('[data-floating-focus="true"]'));

    if (
      (!inInput || inFloatingFocus) &&
      e.altKey &&
      !e.ctrlKey &&
      !e.metaKey &&
      !ctx.activeModal &&
      (e.code === "KeyP" || e.key.toLowerCase() === "p")
    ) {
      e.preventDefault();
      if (e.shiftKey) {
        closeFloatingFocus();
        ctx.openFocus();
      } else {
        toggleFloatingFocus();
      }
      return true;
    }
    return false;
  },
  renderModal: (ctx) => (
    <FloatingFocusTimer
      t={ctx.t}
      bilingual={ctx.bilingual}
      onOpenFullPage={() => ctx.openFocus()}
    />
  ),
};
