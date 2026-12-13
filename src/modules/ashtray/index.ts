import type { AtelierModule } from "../../core/types";

export const ashtrayModule: AtelierModule = {
  id: "ashtray",
  code: "MOD.06",
  name: "Ashtray",
  jpName: "灰皿",
  enabled: true,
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
      !ctx.editingItemId &&
      !ctx.ashtrayOpen &&
      !ctx.youtubeOpen &&
      !ctx.moodboardOpen &&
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
