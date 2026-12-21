import type { AtelierModule } from "../../core/types";
import { BookmarksPane } from "./BookmarksPane";

export const bookmarksModule: AtelierModule = {
  id: "bookmarks",
  code: "MOD.28",
  name: "Bookmarks & Clippings",
  jpName: "栞",
  category: "studio",
  order: 23,
  enabled: true,
  tab: {
    title: "Bookmarks",
    jpTitle: "栞",
    titleKey: "bookmarksTitle",
    icon: "bookmark",
    singleton: true,
  },
  sidebar: {
    section: "workspace",
    label: "Bookmarks",
    jpLabel: "栞",
    labelKey: "bookmarksTitle",
    icon: "bookmark",
    order: 40,
  },
  renderPane: ({ ctx }) =>
    ctx.activeWorkspace ? (
      <BookmarksPane
        t={ctx.t}
        workspaceId={ctx.activeWorkspace.id}
        workspaceName={ctx.activeWorkspace.name}
        onRefreshWorkspace={ctx.refreshWorkspace}
      />
    ) : null,
  docs: {
    summary: "Save articles, GitHub repos, docs, and design links with auto-fetched metadata, tags, notes, and Markdown snapshots.",
    capabilities: [
      "Auto-fetch page title, OpenGraph description, site name, and category",
      "Optional offline Markdown snapshot capture and one-click .md export to workspace",
      "Searchable across workspace and integrated with Global Search (Ctrl+Shift+F)",
    ],
    aiContext: "MOD.28 Bookmarks & Clippings stores web references with metadata, notes, and Markdown snapshots.",
  },
};

export { BookmarksPane };
export { createBookmark, fetchBookmarkMetadata } from "./api";
