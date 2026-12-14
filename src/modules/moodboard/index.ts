import type { AtelierModule } from "../../core/types";

export const moodboardModule: AtelierModule = {
  id: "moodboard",
  code: "MOD.11",
  order: 11,
  category: "studio",
  name: "Moodboard",
  jpName: "画廊",
  enabled: true,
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
