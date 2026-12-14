import type { AtelierModule } from "../../core/types";
import { moveWorkspaceItemToLibrary } from "./api";

export const libraryModule: AtelierModule = {
  id: "library",
  code: "MOD.30",
  order: 30,
  category: "workspace",
  name: "Shared Library",
  jpName: "書庫",
  enabled: true,
  docs: {
    summary:
      "Shared cross-workspace Library buckets (Documents, Pictures, Audio, Videos) inside the Atelier Root with per-workspace Auto-Sort and opt-in System Drive OS Intake.",
    capabilities: [
      "Always-visible Documents, Pictures, Audio, and Videos pages in the sidebar",
      "Drag-and-drop or context-menu move/copy from any workspace or This PC into Library buckets",
      "Optional per-workspace Auto-Sort plus opt-in OS Intake (Downloads, Screenshots, Pictures, Captures, Videos, Music, Desktop — never auto for Documents)",
    ],
    aiContext:
      "Shared Library stores cross-workspace Documents, Pictures, Audio, and Videos inside <AtelierRoot>/Library, with optional OS Intake rules for moving loose files off the system drive.",
  },
  contextActions: [
    {
      id: "library:send-auto",
      moduleId: "library",
      label: "Send to Shared Library",
      target: "item",
      categories: ["image", "video", "audio", "text"],
      group: "core",
    },
  ],
  async onAction(action, item, ctx) {
    if (action.id === "library:send-auto" && item && ctx.activeWorkspaceId) {
      try {
        await moveWorkspaceItemToLibrary(ctx.activeWorkspaceId, item.relPath, null, false);
        await ctx.refreshWorkspace();
      } catch (err) {
        console.error("Failed to send item to Library:", err);
      }
    }
  },
};
