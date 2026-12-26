import type { AtervesModule } from "../../core/types";
import type { GlobalSearchHit } from "./api";
import { GlobalSearchModal } from "./GlobalSearchModal";

export const GLOBAL_SEARCH_MODAL_ID = "global-search:modal";

export const globalSearchModule: AtervesModule = {
  id: "global-search",
  code: "PLG.18",
  order: 18,
  category: "workspace",
  name: "Global Search",
  jpName: "横断検索",
  enabled: true,
  docs: {
    summary:
      "Unified Ctrl+Shift+F search across workspace files, text contents, tags, Notes, Moodboard cards, YouTube shelf, Bookmarks, and installed plugins.",
    capabilities: [
      "Search across active workspace or all watched workspaces simultaneously",
      "Filter by Files, Notes, Moodboard, YouTube, Bookmarks, or Plugins",
      "Jump directly to any matched file, note, board, video, bookmark, or plugin item",
    ],
    shortcuts: ["Ctrl+Shift+F"],
    aiContext:
      "Unified cross-workspace full-text and metadata search modal (Ctrl+Shift+F) spanning Files, Notes, Moodboard, YouTube, Bookmarks, and installed plugins.",
  },
  quickActions: [
    {
      id: "open-global-search",
      moduleId: "global-search",
      labelKey: "globalSearchTitle",
      descriptionKey: "globalSearchDesc",
      shortcut: "ctrl+shift+f",
      icon: "search",
      order: 12,
    },
  ],
  onQuickAction: (action, ctx) => {
    if (action.id === "open-global-search") {
      ctx.openModal(GLOBAL_SEARCH_MODAL_ID);
    }
  },
  onKeyDown: (e, _inInput, ctx) => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.shiftKey && !e.altKey && e.key.toLowerCase() === "f") {
      e.preventDefault();
      if (ctx.activeModal?.id === GLOBAL_SEARCH_MODAL_ID) {
        ctx.closeModal();
      } else {
        ctx.openModal(GLOBAL_SEARCH_MODAL_ID);
      }
      return true;
    }
    return false;
  },
  renderModal: (ctx) => {
    if (ctx.activeModal?.id !== GLOBAL_SEARCH_MODAL_ID) return null;

    const handleSelectHit = (hit: GlobalSearchHit) => {
      if (hit.kind === "plugin") {
        if (hit.onPluginOpen) {
          hit.onPluginOpen();
        } else if (hit.pluginId) {
          ctx.openPluginTab(hit.pluginId);
        }
        return;
      }
      if (hit.workspaceId && ctx.activeWorkspace?.id !== hit.workspaceId) {
        ctx.selectWorkspace(hit.workspaceId);
      }
      if (hit.kind === "file" && hit.relPath) {
        ctx.openWorkspaceRelPath(hit.relPath);
      } else if (hit.kind === "note") {
        ctx.openNotes(hit.id);
      } else if (hit.kind === "moodboard") {
        ctx.openMoodboard();
      }
    };

    return (
      <GlobalSearchModal
        t={ctx.t}
        ctx={ctx}
        onClose={ctx.closeModal}
        onSelectHit={handleSelectHit}
      />
    );
  },
};
