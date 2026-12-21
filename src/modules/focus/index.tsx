import type { AtelierModule } from "../../core/types";
import { FloatingFocusTimer } from "./FloatingFocusTimer";
import { FocusPane } from "./FocusPane";
import {
  closeFloatingFocus,
  openFloatingFocus,
  toggleFloatingFocus,
} from "./store";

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
  code: "MOD.19",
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
