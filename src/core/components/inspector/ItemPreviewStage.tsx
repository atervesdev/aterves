import { useEffect, useState } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { Film, Image as ImageIcon, Music, Play } from "lucide-react";
import type { Dictionary } from "../../i18n";
import { isTauriRuntime } from "../../ipc";
import type { WorkspaceItem } from "../../types";
import { useVideoThumbnail } from "../../../modules/video-player/thumbnails";

interface ItemPreviewStageProps {
  item: WorkspaceItem;
  open: boolean;
  t: Dictionary;
  onOpenInEditor: (item: WorkspaceItem) => void;
}

export function ItemPreviewStage({
  item,
  open,
  t,
  onOpenInEditor,
}: ItemPreviewStageProps) {
  const [thumbFailed, setThumbFailed] = useState(false);
  const videoThumbUrl = useVideoThumbnail(
    item,
    Boolean(open && item.category === "video")
  );

  useEffect(() => {
    setThumbFailed(false);
  }, [item.id, item.path]);

  if (item.category === "image" && isTauriRuntime() && !thumbFailed) {
    return (
      <button
        type="button"
        onClick={() => onOpenInEditor(item)}
        className="w-full rounded-[3px] border overflow-hidden flex items-center justify-center cursor-pointer hover:opacity-95 transition-opacity"
        style={{
          borderColor: "var(--rule)",
          backgroundColor: "var(--bg-elevated)",
        }}
        title={t.ctxEditInAterves}
      >
        <img
          src={convertFileSrc(item.path)}
          alt={item.name}
          onError={() => setThumbFailed(true)}
          className="w-full h-auto max-h-[260px] object-contain block"
          draggable={false}
        />
      </button>
    );
  }

  if (item.category === "video") {
    return (
      <button
        type="button"
        onClick={() => onOpenInEditor(item)}
        className="w-full h-[140px] rounded-[3px] border flex flex-col items-center justify-center relative overflow-hidden cursor-pointer group"
        style={{
          borderColor: "var(--rule)",
          backgroundColor: "var(--ink-primary)",
          color: "var(--bg-canvas)",
        }}
        title={t.ctxPlayInAterves}
      >
        {videoThumbUrl ? (
          <img
            src={videoThumbUrl}
            alt={item.name}
            className="w-full h-full object-cover block group-hover:scale-[1.02] transition-transform duration-200"
            draggable={false}
          />
        ) : (
          <div className="opacity-35">
            <Film className="w-6 h-6 stroke-[1.1]" />
          </div>
        )}

        <div
          className="absolute inset-0 flex items-center justify-center transition-colors"
          style={{
            backgroundColor: videoThumbUrl
              ? "rgba(10, 10, 12, 0.28)"
              : "transparent",
          }}
        >
          <span
            className="w-9 h-9 rounded-full flex items-center justify-center border backdrop-blur-sm group-hover:scale-105 transition-transform"
            style={{
              backgroundColor: "rgba(10, 10, 12, 0.65)",
              borderColor: "rgba(255, 255, 255, 0.25)",
              color: "#ffffff",
            }}
          >
            <Play className="w-4 h-4 ml-0.5 fill-current stroke-[1.4]" />
          </span>
        </div>

        {item.media && (
          <div
            className="absolute bottom-0 inset-x-0 px-2.5 py-1.5 flex items-center justify-between font-mono-tech text-[9.5px]"
            style={{
              background:
                "linear-gradient(to top, rgba(10, 10, 12, 0.78), transparent)",
              color: "rgba(255, 255, 255, 0.88)",
            }}
          >
            <span>{item.media.resolution || item.ext}</span>
            <span>{item.media.duration || item.media.codec}</span>
          </div>
        )}
      </button>
    );
  }

  if (!item.media) return null;

  return (
    <div
      className="h-[116px] rounded-[3px] flex flex-col items-center justify-center relative overflow-hidden"
      style={{
        backgroundColor: "var(--ink-primary)",
        color: "var(--bg-canvas)",
      }}
    >
      <div className="opacity-35">
        {item.category === "audio" ? (
          <Music className="w-6 h-6 stroke-[1.1]" />
        ) : (
          <ImageIcon className="w-6 h-6 stroke-[1.1]" />
        )}
      </div>
      <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between font-mono-tech text-[10px] opacity-70">
        <span>
          {item.media.resolution || item.media.sampleRate || item.ext}
        </span>
        <span>{item.media.duration || item.media.codec}</span>
      </div>
    </div>
  );
}
