import type { AtelierModule } from "../../core/types";

export const metadataModule: AtelierModule = {
  id: "metadata",
  code: "MOD.03",
  name: "Metadata DB",
  jpName: "台帳管理",
  enabled: true,
  contextActions: [
    {
      id: "cat-metadata",
      moduleId: "metadata",
      labelKey: "ctxMetadata",
      target: "item",
      group: "metadata",
      children: [
        {
          id: "meta-edit",
          moduleId: "metadata",
          labelKey: "metaEdit",
          shortcut: "e",
          group: "metadata",
        },
        {
          id: "cat-quick-tag",
          moduleId: "metadata",
          labelKey: "ctxQuickTag",
          group: "metadata",
          children: [
            { id: "tag:RAW", moduleId: "metadata", label: "raw", group: "metadata" },
            { id: "tag:ZINE", moduleId: "metadata", label: "zine", group: "metadata" },
            { id: "tag:MASTER", moduleId: "metadata", label: "master", group: "metadata" },
            { id: "tag:ARCHIVE", moduleId: "metadata", label: "archive", group: "metadata" },
            { id: "tag:NEEDS-CMP", moduleId: "metadata", label: "needs-cmp", group: "metadata" },
          ],
        },
      ],
    },
  ],
  onAction: (action, item, ctx) => {
    if (!item) return;
    if (action.id === "meta-edit") {
      ctx.setSelectedId(item.id);
      ctx.openInspector();
    } else if (action.id.startsWith("tag:")) {
      ctx.addTag(item.id, action.id.slice(4));
    }
  },
};
