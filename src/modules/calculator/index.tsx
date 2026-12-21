import type { AtelierModule } from "../../core/types";
import { CalculatorPane } from "./CalculatorPane";
import { FloatingCalculator } from "./FloatingCalculator";
import {
  closeFloatingCalculator,
  openFloatingCalculator,
  toggleFloatingCalculator,
} from "./store";

export {
  closeFloatingCalculator,
  openFloatingCalculator,
  toggleFloatingCalculator,
};

export const calculatorModule: AtelierModule = {
  id: "calculator",
  code: "MOD.16",
  order: 16,
  category: "studio",
  name: "Calculator",
  jpName: "電卓",
  enabled: true,
  tab: {
    title: "Calculator",
    jpTitle: "電卓",
    titleKey: "calcTitle",
    icon: "calculator",
    singleton: true,
  },
  sidebar: {
    section: "tools",
    label: "Calculator",
    jpLabel: "電卓",
    labelKey: "calcTitle",
    icon: "calculator",
    order: 10,
  },
  renderPane: ({ ctx }) => (
    <CalculatorPane
      t={ctx.t}
      locale={ctx.locale}
      bilingual={ctx.bilingual}
      onSaveToNote={async (title, content) => {
        await ctx.addQuickNote(title, content);
      }}
    />
  ),
  docs: {
    summary:
      "Dual-mode studio calculator: floating Alt+C quick window plus a full math workspace with multi-line scratchpad, scientific mode, 2D grapher, programmer bitwise grid, and unit/media converters.",
    capabilities: [
      "Floating non-blocking quick calculator accessible over any tab via TitleBar or Alt+C",
      "Full Calculator tab with Soulver-style multi-line variable scratchpad & Notes export",
      "Scientific calculator with trig/hyperbolic/combinatorics, memory registers, and shared history tape",
      "Interactive 2D function grapher (pan, zoom, multi-curve crosshair) and programmer/unit/media converters",
    ],
    shortcuts: ["Alt+C", "Alt+Shift+C"],
    aiContext:
      "Dual-mode calculator with floating Alt+C quick window and full workspace tab (variable scratchpad, scientific math, 2D graphing, programmer bitwise, unit & media converters).",
  },
  quickActions: [
    {
      id: "open-quick-calculator",
      moduleId: "calculator",
      labelKey: "calcQuickTitle",
      descriptionKey: "calcQuickDesc",
      shortcut: "alt+c",
      icon: "calculator",
      accent: false,
      order: 25,
    },
  ],
  onQuickAction: (action) => {
    if (action.id === "open-quick-calculator") {
      openFloatingCalculator();
    }
  },
  onKeyDown: (e, inInput, ctx) => {
    const targetEl = e.target as HTMLElement | null;
    const inFloatingCalc = Boolean(targetEl?.closest('[data-floating-calc="true"]'));

    if (
      (!inInput || inFloatingCalc) &&
      e.altKey &&
      !e.ctrlKey &&
      !e.metaKey &&
      !ctx.activeModal &&
      (e.code === "KeyC" || e.key.toLowerCase() === "c")
    ) {
      e.preventDefault();
      if (e.shiftKey) {
        closeFloatingCalculator();
        ctx.openCalculator();
      } else {
        toggleFloatingCalculator();
      }
      return true;
    }
    return false;
  },
  renderModal: (ctx) => (
    <FloatingCalculator
      t={ctx.t}
      bilingual={ctx.bilingual}
      onOpenFullPage={() => ctx.openCalculator()}
    />
  ),
};
