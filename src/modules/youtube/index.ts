import type { AtelierModule } from "../../core/types";

export const youtubeModule: AtelierModule = {
  id: "youtube",
  code: "MOD.12",
  order: 12,
  category: "studio",
  name: "Embedded YouTube",
  jpName: "映像書庫",
  enabled: true,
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
