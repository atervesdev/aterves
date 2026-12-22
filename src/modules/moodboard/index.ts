import { createElement } from "react";
import type { AtelierModule } from "../../core/types";
import { MoodboardPane } from "./MoodboardPane";

export const moodboardModule: AtelierModule = {
  id: "moodboard",
  code: "PLG.11",
  order: 11,
  category: "studio",
  name: "Moodboard",
  jpName: "画廊",
  enabled: true,
  tab: {
    title: "Moodboard",
    jpTitle: "画廊",
    titleKey: "moodboardTitle",
    icon: "layout-dashboard",
    singleton: true,
  },
  sidebar: {
    section: "pillars",
    label: "Moodboard",
    jpLabel: "画廊",
    labelKey: "moodboardTitle",
    icon: "layout-dashboard",
    order: 30,
  },
  renderPane: ({ ctx, isActive }) => {
    const s = ctx.shell;
    if (!s) return null;
    return createElement(MoodboardPane, {
      t: ctx.t,
      locale: ctx.locale,
      bilingual: ctx.bilingual,
      boards: s.moodboards,
      board: s.activeMoodboard,
      onSelectBoard: (id: string) => s.setActiveMoodboardId(id),
      onBackToList: () => s.setActiveMoodboardId(null),
      onCreateBoard: (name?: string) => s.createNewMoodboard(name),
      onRenameBoard: (id: string, name: string) => s.renameActiveMoodboard(id, name),
      onDeleteBoard: (id: string) => s.deleteActiveMoodboard(id),
      onItemsChanged: () => void ctx.refreshWorkspace(),
      isActive,
    });
  },
  docs: {
    summary: "Infinite spatial canvas for pinning images, sticky notes, pure text, freehand pen/marker sketches, shapes, links, and media.",
    capabilities: [
      "Bottom floating dock with Select, Pan, Text, Sticky Note, Pen, Marker, Eraser, and Shape tools",
      "Marquee drag-select, Ctrl/Shift multi-select, Ctrl+A select all, group drag, alignment & distribution",
      "Full Undo/Redo history, Copy/Paste/Duplicate, layer ordering, lock/unlock, grid snap, and Ashtray recovery",
    ],
    shortcuts: [
      "V / H / T / N / P / M / E / S",
      "Ctrl+A / Ctrl+Z / Ctrl+Y",
      "Ctrl+C / Ctrl+V / Ctrl+D / Ctrl+L",
      "Space+Drag / [ / ] / G",
    ],
    aiContext: "Infinite pan/zoom visual moodboard canvas with floating bottom toolbar, marquee/multi-select, undo/redo, pen/marker drawing with color picker, distinct pure text vs colored sticky notes, shapes, alignment, and media pinning.",
  },
  contextActions: [],
};
