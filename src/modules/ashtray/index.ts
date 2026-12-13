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
      void ctx.flickToAsh(item);
    }
  },
  onKeyDown: (e, inInput, ctx) => {
    if (
      e.key === "Delete" &&
      !inInput &&
      !ctx.editingItemId &&
      !ctx.ashtrayOpen &&
      ctx.selectedId
    ) {
      const target = ctx.items.find((i) => i.id === ctx.selectedId);
      if (target) {
        e.preventDefault();
        void ctx.flickToAsh(target);
        return true;
      }
    }
    return false;
  },
};
