import type { AtelierModule } from "../../core/types";

export const ashtrayModule: AtelierModule = {
  id: "ashtray",
  code: "MOD.05",
  order: 5,
  category: "workspace",
  name: "Ashtray",
  jpName: "灰皿",
  enabled: true,
  docs: {
    summary: "Soft-delete staging bin where discarded workspace or moodboard items can be restored or permanently burned.",
    capabilities: [
      "Flick files or drag-and-drop items to Ashtray instead of immediate deletion",
      "Restore items back to workspace or moodboard, or permanently burn",
    ],
    shortcuts: ["Delete"],
    aiContext: "Reversible trash bin (Delete key or drag-drop) supporting restore to workspace/moodboard or permanent burn.",
  },
  contextActions: [
    {
      id: "flick-to-ash",
      moduleId: "ashtray",
      labelKey: "ctxFlickToAsh",
      shortcut: "del",
      accent: true,
      target: "item",
      group: "danger",
    },
  ],
  onAction: (action, item, ctx) => {
    if (action.id === "flick-to-ash" && item) {
      if (ctx.selectedIds.includes(item.id) && ctx.selectedIds.length > 1) {
        const set = new Set(ctx.selectedIds);
        const targets = ctx.items.filter((i) => set.has(i.id));
        void ctx.flickManyToAsh(targets);
      } else {
        void ctx.flickToAsh(item);
      }
    }
  },
  onKeyDown: (e, inInput, ctx) => {
    if (
      e.key === "Delete" &&
      !inInput &&
      ctx.screen === "workspace" &&
      !ctx.editingItemId &&
      !ctx.ashtrayOpen &&
      !ctx.youtubeOpen &&
      !ctx.moodboardOpen &&
      !ctx.notesOpen &&
      !ctx.aiOpen &&
      !ctx.downloadsOpen &&
      !ctx.activeModal &&
      ctx.selectedIds.length > 0
    ) {
      const set = new Set(ctx.selectedIds);
      const targets = ctx.items.filter((i) => set.has(i.id));
      if (targets.length > 0) {
        e.preventDefault();
        void ctx.flickManyToAsh(targets);
        return true;
      }
    }
    return false;
  },
};
