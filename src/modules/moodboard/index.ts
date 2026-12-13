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
    summary: "Infinite spatial canvas for pinning images, text cards, links, audio, video, and reference files.",
    capabilities: [
      "Multiple named moodboards per workspace with pan & zoom",
      "Drop or paste images, links, notes, and media onto freeform canvas",
      "Discard items safely to Ashtray or retrieve back to board",
    ],
    aiContext: "Infinite pan/zoom visual moodboard canvas per workspace for organizing reference images, text cards, links, and media.",
  },
  contextActions: [],
};
