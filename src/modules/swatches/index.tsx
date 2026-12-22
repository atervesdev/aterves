import type { AtelierModule } from "../../core/types";
import { SwatchesPane } from "./SwatchesPane";

export const swatchesModule: AtelierModule = {
  id: "swatches",
  code: "PLG.27",
  name: "Swatch Vault",
  jpName: "色彩",
  category: "studio",
  order: 22,
  enabled: true,
  tab: {
    title: "Swatches",
    jpTitle: "色彩",
    titleKey: "swatchesTitle",
    icon: "palette",
    singleton: true,
  },
  sidebar: {
    section: "tools",
    label: "Swatches",
    jpLabel: "色彩",
    labelKey: "swatchesTitle",
    icon: "palette",
    order: 20,
  },
  renderPane: ({ ctx }) =>
    ctx.activeWorkspace ? (
      <SwatchesPane
        t={ctx.t}
        workspaceId={ctx.activeWorkspace.id}
        workspaceName={ctx.activeWorkspace.name}
        onOpenMoodboard={ctx.openMoodboard}
      />
    ) : null,
  docs: {
    summary: "Save extracted color palettes per workspace, inspect HEX/RGB/OKLCH, check WCAG contrast, and export CSS/Tailwind tokens.",
    capabilities: [
      "Store color palettes per workspace (including saved palettes from Image Editor)",
      "Inspect & copy HEX, RGB, and OKLCH values plus CSS & Tailwind @theme blocks",
      "Built-in WCAG AA/AAA contrast checker and one-click drop onto Moodboard",
    ],
    aiContext: "PLG.27 Swatch Vault stores color palettes with HEX/RGB/OKLCH values, WCAG contrast checks, and CSS/Tailwind token export.",
  },
};

export { SwatchesPane };
export { createColorPalette } from "./api";
