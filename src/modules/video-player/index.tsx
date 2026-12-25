import type { AtervesModule } from "../../core/types";
import { openWithDefault } from "../explorer/api";
import {
  executeFfmpegJob,
  MEDIA_STUDIO_MODAL_ID,
  runQuickCompress,
  type MediaStudioPayload,
} from "../media";
import { VideoPlayerPane } from "./VideoPlayerPane";

export const videoPlayerModule: AtervesModule = {
  id: "video-player",
  code: "PLG.14",
  order: 14,
  category: "editors",
  editorPriority: 10,
  name: "Video Player",
  jpName: "映像再生",
  enabled: true,
  docs: {
    summary:
      "Inline HTML5 video player with frame-stepping, speed control, frame capture, and FFmpeg fallback.",
    capabilities: [
      "Play MP4, WebM, MOV, and M4V directly inside Aterves without launching an external app",
      "Frame-by-frame stepping, speed control (0.25x–2x), loop, and PNG frame capture",
      "Disk-cached FFmpeg video thumbnails with canvas fallback in Explorer and Inspector",
    ],
    shortcuts: ["Space / K", "Left / Right", ", / .", "M", "F", "Esc"],
    aiContext:
      "Inline video player for workspace clips with frame-stepping, PNG frame capture, and direct FFmpeg Studio integration.",
  },
  hideInspectorWhenEditing: true,
  contextActions: [
    {
      id: "play-video-in-aterves",
      moduleId: "video-player",
      labelKey: "ctxPlayInAterves",
      shortcut: "enter",
      accent: true,
      target: "item",
      categories: ["video"],
      group: "core",
    },
  ],
  canEdit: (item) => item.category === "video",
  onAction: (action, item, ctx) => {
    if (action.id === "play-video-in-aterves" && item) {
      ctx.openInEditor(item);
    }
  },
  renderEditor: ({ item, t, inspectorOpen, onToggleInspector, onClose, ctx, siblings, isActive }) => {
    const sourceItems = siblings ?? ctx.items;
    const siblingVideos = sourceItems.filter((i) => i.category === "video");
    return (
      <VideoPlayerPane
        t={t}
        item={item}
        siblingVideos={siblingVideos}
        subtitleFiles={sourceItems.filter((i) => ["srt", "vtt", "ass"].includes(i.ext.toLowerCase()))}
        inspectorOpen={inspectorOpen}
        onToggleInspector={onToggleInspector}
        onSelectVideo={(next) => ctx.openInEditor(next, siblings, true)}
        onClose={onClose}
        isActive={isActive}
        onOpenExternal={(p) => void openWithDefault(p).catch(console.error)}
        onOpenMediaStudio={(it) =>
          ctx.openModal(MEDIA_STUDIO_MODAL_ID, { item: it } satisfies MediaStudioPayload)
        }
        onQuickCompress={(it) => runQuickCompress(it, 8, ctx)}
        onConvertMp4={(it) => {
          const stem = it.name.replace(/\.[^.]+$/, "");
          void executeFfmpegJob(
            {
              inputPath: it.path,
              outputFilename: `${stem}_h264.mp4`,
              mode: "ui",
              format: "mp4_h264",
              crf: 23,
              audioBitrateKbps: 128,
            },
            ctx
          );
        }}
        onFrameCaptured={() => void ctx.refreshWorkspace()}
      />
    );
  },
};
