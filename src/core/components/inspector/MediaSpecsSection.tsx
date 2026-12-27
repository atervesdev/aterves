import type { VideoSubtitleStream } from "../../mediaApi";
import type { MediaSpecs, WorkspaceItem } from "../../types";
import { collectVideoSubtitles } from "./inspectorHelpers";

interface MediaSpecsSectionProps {
  item: WorkspaceItem;
  editingMeta: boolean;
  readOnly: boolean;
  workspaceItems: WorkspaceItem[];
  probedSubs: VideoSubtitleStream[];
  onUpdateMedia: (id: string, patch: Partial<MediaSpecs>) => void;
}

export function MediaSpecsSection({
  item,
  editingMeta,
  readOnly,
  workspaceItems,
  probedSubs,
  onUpdateMedia,
}: MediaSpecsSectionProps) {
  const canEdit = editingMeta && !readOnly;
  const videoSubtitles =
    item.category === "video"
      ? collectVideoSubtitles(item, workspaceItems, probedSubs)
      : [];

  return (
    <>
      {item.media && (
        <div
          className="pt-4 border-t grid grid-cols-2 gap-y-3 gap-x-3"
          style={{ borderColor: "var(--rule)" }}
        >
          {/* Codec */}
          <div>
            <div
              className="text-[9.5px] tracking-[0.12em] mb-1"
              style={{ color: "var(--ink-faint)" }}
            >
              CODEC
            </div>
            {canEdit ? (
              <input
                value={item.media.codec}
                onChange={(e) =>
                  onUpdateMedia(item.id, { codec: e.target.value })
                }
                className="w-full h-7 px-2 rounded-[2px] border font-mono-tech text-[11px] font-light outline-none"
                style={{
                  borderColor: "var(--rule-strong)",
                  backgroundColor: "var(--bg-elevated)",
                  color: "var(--ink-primary)",
                }}
              />
            ) : (
              <div
                className="font-mono-tech text-[11px] font-light"
                style={{ color: "var(--ink-primary)" }}
              >
                {item.media.codec || "—"}
              </div>
            )}
          </div>

          {/* Bitrate */}
          <div>
            <div
              className="text-[9.5px] tracking-[0.12em] mb-1"
              style={{ color: "var(--ink-faint)" }}
            >
              BITRATE
            </div>
            {canEdit ? (
              <input
                value={item.media.bitrate}
                onChange={(e) =>
                  onUpdateMedia(item.id, { bitrate: e.target.value })
                }
                className="w-full h-7 px-2 rounded-[2px] border font-mono-tech text-[11px] font-light outline-none"
                style={{
                  borderColor: "var(--rule-strong)",
                  backgroundColor: "var(--bg-elevated)",
                  color: "var(--ink-primary)",
                }}
              />
            ) : (
              <div
                className="font-mono-tech text-[11px] font-light"
                style={{ color: "var(--ink-primary)" }}
              >
                {item.media.bitrate || "—"}
              </div>
            )}
          </div>

          {/* Resolution (video / image, or always shown while editing media) */}
          {(item.media.resolution !== undefined ||
            editingMeta ||
            item.category === "video" ||
            item.category === "image") && (
            <div>
              <div
                className="text-[9.5px] tracking-[0.12em] mb-1"
                style={{ color: "var(--ink-faint)" }}
              >
                RESOLUTION
              </div>
              {canEdit ? (
                <input
                  value={item.media.resolution ?? ""}
                  onChange={(e) =>
                    onUpdateMedia(item.id, { resolution: e.target.value })
                  }
                  placeholder="1920 × 1080"
                  className="w-full h-7 px-2 rounded-[2px] border font-mono-tech text-[11px] font-light outline-none placeholder:text-[var(--ink-faint)]"
                  style={{
                    borderColor: "var(--rule-strong)",
                    backgroundColor: "var(--bg-elevated)",
                    color: "var(--ink-primary)",
                  }}
                />
              ) : (
                <div
                  className="font-mono-tech text-[11px] font-light"
                  style={{ color: "var(--ink-primary)" }}
                >
                  {item.media.resolution || "—"}
                </div>
              )}
            </div>
          )}

          {/* Frame Rate (video) */}
          {(item.media.fps !== undefined ||
            item.category === "video" ||
            (editingMeta && item.category !== "audio")) && (
            <div>
              <div
                className="text-[9.5px] tracking-[0.12em] mb-1"
                style={{ color: "var(--ink-faint)" }}
              >
                FRAME RATE
              </div>
              {canEdit ? (
                <input
                  value={item.media.fps ?? ""}
                  onChange={(e) =>
                    onUpdateMedia(item.id, { fps: e.target.value })
                  }
                  placeholder="24.000 FPS"
                  className="w-full h-7 px-2 rounded-[2px] border font-mono-tech text-[11px] font-light outline-none placeholder:text-[var(--ink-faint)]"
                  style={{
                    borderColor: "var(--rule-strong)",
                    backgroundColor: "var(--bg-elevated)",
                    color: "var(--ink-primary)",
                  }}
                />
              ) : (
                <div
                  className="font-mono-tech text-[11px] font-light"
                  style={{ color: "var(--ink-primary)" }}
                >
                  {item.media.fps || "—"}
                </div>
              )}
            </div>
          )}

          {/* Sample Rate (audio) */}
          {(item.media.sampleRate !== undefined ||
            item.category === "audio") && (
            <div>
              <div
                className="text-[9.5px] tracking-[0.12em] mb-1"
                style={{ color: "var(--ink-faint)" }}
              >
                SAMPLE RATE
              </div>
              {canEdit ? (
                <input
                  value={item.media.sampleRate ?? ""}
                  onChange={(e) =>
                    onUpdateMedia(item.id, { sampleRate: e.target.value })
                  }
                  placeholder="48.0 kHz"
                  className="w-full h-7 px-2 rounded-[2px] border font-mono-tech text-[11px] font-light outline-none placeholder:text-[var(--ink-faint)]"
                  style={{
                    borderColor: "var(--rule-strong)",
                    backgroundColor: "var(--bg-elevated)",
                    color: "var(--ink-primary)",
                  }}
                />
              ) : (
                <div
                  className="font-mono-tech text-[11px] font-light"
                  style={{ color: "var(--ink-primary)" }}
                >
                  {item.media.sampleRate || "—"}
                </div>
              )}
            </div>
          )}

          {/* Duration (video / audio) */}
          {(item.media.duration !== undefined ||
            item.category === "video" ||
            item.category === "audio") && (
            <div>
              <div
                className="text-[9.5px] tracking-[0.12em] mb-1"
                style={{ color: "var(--ink-faint)" }}
              >
                DURATION
              </div>
              {canEdit ? (
                <input
                  value={item.media.duration ?? ""}
                  onChange={(e) =>
                    onUpdateMedia(item.id, { duration: e.target.value })
                  }
                  placeholder="00:00.0"
                  className="w-full h-7 px-2 rounded-[2px] border font-mono-tech text-[11px] font-light outline-none placeholder:text-[var(--ink-faint)]"
                  style={{
                    borderColor: "var(--rule-strong)",
                    backgroundColor: "var(--bg-elevated)",
                    color: "var(--ink-primary)",
                  }}
                />
              ) : (
                <div
                  className="font-mono-tech text-[11px] font-light"
                  style={{ color: "var(--ink-primary)" }}
                >
                  {item.media.duration || "—"}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {item.category === "video" && (
        <div
          className="pt-3 border-t grid grid-cols-2 gap-3"
          style={{ borderColor: "var(--rule)" }}
        >
          <div>
            <div
              className="text-[9.5px] tracking-[0.12em] mb-1"
              style={{ color: "var(--ink-faint)" }}
            >
              CONTAINER
            </div>
            <div
              className="font-mono-tech text-[11px]"
              style={{ color: "var(--ink-primary)" }}
            >
              {item.media?.format || item.ext.toUpperCase()}
            </div>
          </div>
          <div>
            <div
              className="text-[9.5px] tracking-[0.12em] mb-1"
              style={{ color: "var(--ink-faint)" }}
            >
              FILE SIZE
            </div>
            <div
              className="font-mono-tech text-[11px]"
              style={{ color: "var(--ink-primary)" }}
            >
              {item.sizeLabel}
            </div>
          </div>
          <div>
            <div
              className="text-[9.5px] tracking-[0.12em] mb-1"
              style={{ color: "var(--ink-faint)" }}
            >
              AUDIO
            </div>
            <div
              className="font-mono-tech text-[11px]"
              style={{ color: "var(--ink-primary)" }}
            >
              {item.media?.audio || item.media?.codec || "—"}
            </div>
          </div>
          <div>
            <div
              className="text-[9.5px] tracking-[0.12em] mb-1"
              style={{ color: "var(--ink-faint)" }}
            >
              SUBTITLES
            </div>
            <div
              className="font-mono-tech text-[11px]"
              style={{ color: "var(--ink-primary)" }}
            >
              {videoSubtitles.length > 0
                ? videoSubtitles.join(", ")
                : "None detected"}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
