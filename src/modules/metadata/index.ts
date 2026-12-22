import type { AtelierModule } from "../../core/types";

export const metadataModule: AtelierModule = {
  id: "metadata",
  code: "PLG.03",
  order: 3,
  category: "workspace",
  name: "Metadata DB",
  jpName: "台帳管理",
  enabled: true,
  docs: {
    summary: "Attach persistent tags, notes, and media telemetry specs to any workspace file in SQLite.",
    capabilities: [
      "Inspector dossier with editable tags & per-file notes",
      "Quick-tag presets via right-click context menu",
      "Editable media specs (codec, bitrate, resolution, FPS, duration)",
    ],
    shortcuts: ["E"],
    aiContext: "Stores per-file tags, notes, and media specs in local SQLite, editable from the right Inspector pane (E).",
  },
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
          id: "ai-auto-tag",
          moduleId: "metadata",
          label: "AI Auto-Tag & Note",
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
    } else if (action.id === "ai-auto-tag") {
      const targets =
        ctx.selectedIds.includes(item.id) && ctx.selectedIds.length > 1
          ? ctx.items.filter((i) => ctx.selectedIds.includes(i.id))
          : [item];
      void ctx.aiAutoTagItems(targets);
    } else if (action.id.startsWith("tag:")) {
      ctx.addTag(item.id, action.id.slice(4));
    }
  },
};
