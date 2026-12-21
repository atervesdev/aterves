import { createElement } from "react";
import type { AtelierModule } from "../../core/types";
import { EmbeddedYoutubePane } from "./EmbeddedYoutubePane";
import { downloadYoutubeVideo } from "./api";

export const youtubeModule: AtelierModule = {
  id: "youtube",
  code: "MOD.12",
  order: 12,
  category: "studio",
  name: "Embedded YouTube",
  jpName: "映像書庫",
  enabled: true,
  tab: {
    title: "YouTube",
    jpTitle: "映像書庫",
    titleKey: "youtubeTitle",
    icon: "play-square",
    singleton: true,
  },
  sidebar: {
    section: "pillars",
    label: "YouTube",
    jpLabel: "映像書庫",
    labelKey: "youtubeTitle",
    icon: "play-square",
    order: 40,
  },
  renderPane: ({ ctx }) => {
    const s = ctx.shell;
    if (!s) return null;
    return createElement(EmbeddedYoutubePane, {
      t: ctx.t,
      locale: ctx.locale,
      bilingual: ctx.bilingual,
      items: s.youtubeItems,
      onAdd: (vid: string, url: string, title: string) => void s.addYoutubeItem(vid, url, title),
      onUpdate: (id: string, title: string, note: string) => void s.updateYoutubeItem(id, title, note),
      onRemove: (id: string) => void s.removeYoutubeItem(id),
      onDownload: (url: string, format: "mp4" | "mp3") => {
        if (!ctx.activeWorkspace) return;
        const downloadDir = format === "mp3" ? "Library/Audio" : ctx.activeRelDir;
        void downloadYoutubeVideo(ctx.activeWorkspace.id, downloadDir, url, format).catch((err) => {
          ctx.reportJob({
            id: `yt-err-${Date.now()}`,
            moduleId: "youtube",
            label: "error",
            targetFile: `yt-dlp (${format})`,
            progress: 0,
            status: "error",
            detail: typeof err === "string" ? err : String(err),
          });
        });
        if (format === "mp3") window.setTimeout(() => s.bumpLibrary(), 3000);
      },
      onOpenExternal: (url: string) => void s.openInBrowser(url).catch(console.error),
    });
  },
  docs: {
    summary: "Curated YouTube video library with inline playback, notes, and yt-dlp video/audio downloading.",
    capabilities: [
      "Embed and organize YouTube videos with custom titles and notes",
      "Download videos or audio directly into the workspace via yt-dlp",
    ],
    aiContext: "Workspace YouTube reference shelf with embedded playback, notes, and yt-dlp download to local files.",
  },
  contextActions: [],
};
