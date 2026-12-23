import type { AtelierModule } from "../../core/types";
import { openWithDefault } from "../explorer/api";
import {
  executeFfmpegJob,
  MEDIA_STUDIO_MODAL_ID,
  type MediaStudioPayload,
} from "../media";
import { AudioPlayerPane } from "./AudioPlayerPane";

export { MiniAudioDeck } from "./MiniAudioDeck";

export const audioPlayerModule: AtelierModule = {
  id: "audio-player",
  code: "PLG.17",
  order: 17,
  category: "editors",
  editorPriority: 10,
  name: "Audio Player",
  jpName: "音声再生",
  enabled: true,
  docs: {
    summary:
      "Inline audio deck with live spectrum visualizer, A-B looping, speed control, folder queue, and persistent StatusBar mini-deck.",
    capabilities: [
      "Play MP3, WAV, FLAC, OGG, OPUS, M4A, and AAC directly inside Atelier",
      "Real-time Web Audio spectrum visualizer, A-B loop points, and FFmpeg A-B segment export",
      "Persistent mini-deck in StatusBar keeps audio playing while browsing other tabs",
    ],
    shortcuts: ["Space / K", "Left / Right", "[ / ]", "L", "M"],
    aiContext:
      "Inline audio deck with spectrum visualizer, A-B loop markers, speed control, folder playlist, and persistent StatusBar mini-deck.",
  },
  hideInspectorWhenEditing: false,
  contextActions: [
    {
      id: "play-audio-in-atelier",
      moduleId: "audio-player",
      labelKey: "ctxPlayInAtelier",
      shortcut: "enter",
      accent: true,
      target: "item",
      categories: ["audio"],
      group: "core",
    },
  ],
  canEdit: (item) => item.category === "audio",
  onAction: (action, item, ctx) => {
    if (action.id === "play-audio-in-atelier" && item) {
      ctx.openInEditor(item);
    }
  },
  renderEditor: ({ item, t, inspectorOpen, onToggleInspector, onClose, ctx, siblings, isActive }) => {
    const sourceItems = siblings ?? ctx.items;
    const siblingAudios = sourceItems.filter((i) => i.category === "audio");
    return (
      <AudioPlayerPane
        t={t}
        item={item}
        siblingAudios={siblingAudios}
        inspectorOpen={inspectorOpen}
        onToggleInspector={onToggleInspector}
        onSelectAudio={(next) => ctx.openInEditor(next, siblings, true)}
        onClose={onClose}
        isActive={isActive}
        onOpenExternal={(p) => void openWithDefault(p).catch(console.error)}
        onOpenMediaStudio={(it) =>
          ctx.openModal(MEDIA_STUDIO_MODAL_ID, { item: it } satisfies MediaStudioPayload)
        }
        onTrimSegment={(it, startSec, endSec) => {
          const stem = it.name.replace(/\.[^.]+$/, "");
          const ext = (it.ext || "mp3").toLowerCase();
          void executeFfmpegJob(
            {
              inputPath: it.path,
              outputFilename: `${stem}_clip.${ext}`,
              mode: "raw",
              rawArgs: `-ss ${startSec.toFixed(2)} -to ${endSec.toFixed(2)} -c copy`,
            },
            ctx
          );
        }}
      />
    );
  },
};
