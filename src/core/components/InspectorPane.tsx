import { useEffect, useState } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import {
  X,
  Scissors,
  Sliders,
  Film,
  Music,
  Image as ImageIcon,
  Copy,
  Check,
  Pencil,
  FilePenLine,
  Globe,
} from "lucide-react";
import type { Dictionary, Locale } from "../i18n";
import { getSubLabel } from "../i18n";
import { isTauriRuntime } from "../ipc";
import type { MediaSpecs, WorkspaceEntry, WorkspaceItem } from "../types";
import { DossierEmptyArt } from "./ZineArt";

interface InspectorPaneProps {
  t: Dictionary;
  locale: Locale;
  bilingual: boolean;
  workspace: WorkspaceEntry;
  itemCount: number;
  workspaceMemo: string;
  onChangeWorkspaceMemo: (value: string) => void;
  item: WorkspaceItem | null;
  onClose: () => void;
  onOpenInEditor: (item: WorkspaceItem) => void;
  onOpenInBrowser: (path: string) => void;
  onOpenMediaStudio: (item: WorkspaceItem) => void;
  onOpenImageStudio: (item: WorkspaceItem) => void;
  onUpdateMedia: (id: string, patch: Partial<MediaSpecs>) => void;
  onUpdateNote: (id: string, note: string) => void;
  onAddTag: (id: string, tag: string) => void;
  onRemoveTag: (id: string, tag: string) => void;
  onTriggerMediaJob: (item: WorkspaceItem, actionLabel: string) => void;
}

export function InspectorPane({
  t,
  locale,
  bilingual,
  workspace,
  itemCount,
  workspaceMemo,
  onChangeWorkspaceMemo,
  item,
  onClose,
  onOpenInEditor,
  onOpenInBrowser,
  onOpenMediaStudio,
  onOpenImageStudio,
  onUpdateMedia,
  onUpdateNote,
  onAddTag,
  onRemoveTag,
  onTriggerMediaJob,
}: InspectorPaneProps) {
  const [editingMeta, setEditingMeta] = useState(false);
  const [newTag, setNewTag] = useState("");
  const [copiedPath, setCopiedPath] = useState(false);
  const [thumbFailed, setThumbFailed] = useState(false);

  // Reset edit mode & thumbnail error state when switching selected file
  useEffect(() => {
    setEditingMeta(false);
    setNewTag("");
    setThumbFailed(false);
  }, [item?.id, item?.path]);

  const subTitle = getSubLabel("inspectorTitle", locale, bilingual);

  const handleCopyPath = () => {
    if (!item) return;
    void navigator.clipboard?.writeText(item.path);
    setCopiedPath(true);
    window.setTimeout(() => setCopiedPath(false), 1400);
  };

  return (
    <aside
      className="w-[296px] shrink-0 border-l flex flex-col overflow-y-auto"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--rule)",
      }}
    >
      {/* Header with Edit Metadata + Collapse Button */}
      <div
        className="h-[46px] shrink-0 px-5 border-b flex items-center justify-between"
        style={{ borderColor: "var(--rule)" }}
      >
        <div className="flex items-baseline gap-2">
          <span
            className="text-[10px] tracking-[0.18em] font-normal"
            style={{ color: "var(--ink-muted)" }}
          >
            {t.inspectorTitle}
          </span>
          {subTitle && (
            <span
              className="text-[9.5px] font-extralight"
              style={{ color: "var(--ink-faint)" }}
            >
              {subTitle}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          {item && (
            <button
              onClick={() => setEditingMeta((v) => !v)}
              className="h-6 px-2 flex items-center gap-1 text-[11px] font-light rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
              style={{
                color: editingMeta ? "var(--accent)" : "var(--ink-muted)",
              }}
              title={editingMeta ? t.metaDone : t.metaEdit}
            >
              {!editingMeta && <Pencil className="w-3 h-3 stroke-[1.3]" />}
              <span>{editingMeta ? t.metaDone : t.metaEdit}</span>
            </button>
          )}
          <button
            onClick={onClose}
            className="w-6 h-6 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
            style={{ color: "var(--ink-muted)" }}
            aria-label="Hide Dossier"
          >
            <X className="w-3.5 h-3.5 stroke-[1.3]" />
          </button>
        </div>
      </div>

      {!item ? (
        <DossierEmptyArt
          workspaceName={workspace.name}
          jpLabel={workspace.jpLabel}
          itemCount={itemCount}
          memo={workspaceMemo}
          onChangeMemo={onChangeWorkspaceMemo}
        />
      ) : (
        <div className="flex-1 flex flex-col p-5 space-y-5">
          {/* Media Preview Stage: real scaled thumbnail for images, dark stage for video/audio */}
          {item.category === "image" && isTauriRuntime() && !thumbFailed ? (
            <button
              type="button"
              onClick={() => onOpenInEditor(item)}
              className="w-full rounded-[3px] border overflow-hidden flex items-center justify-center cursor-pointer hover:opacity-95 transition-opacity"
              style={{
                borderColor: "var(--rule)",
                backgroundColor: "var(--bg-elevated)",
              }}
              title={t.ctxEditInAtelier}
            >
              <img
                src={convertFileSrc(item.path)}
                alt={item.name}
                onError={() => setThumbFailed(true)}
                className="w-full h-auto max-h-[260px] object-contain block"
                draggable={false}
              />
            </button>
          ) : (
            item.media && (
              <div
                className="h-[116px] rounded-[3px] flex flex-col items-center justify-center relative overflow-hidden"
                style={{
                  backgroundColor: "var(--ink-primary)",
                  color: "var(--bg-canvas)",
                }}
              >
                <div className="opacity-35">
                  {item.category === "video" ? (
                    <Film className="w-6 h-6 stroke-[1.1]" />
                  ) : item.category === "audio" ? (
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
            )
          )}

          {/* Title, File ID & Copy Path */}
          <div>
            <h2
              className="text-[16px] font-light tracking-[-0.01em] break-all leading-snug mb-1.5"
              style={{ color: "var(--ink-primary)" }}
            >
              {item.name}
            </h2>
            <div
              className="font-mono-tech text-[11px] font-light flex items-center gap-2 mb-3"
              style={{ color: "var(--ink-muted)" }}
            >
              <span>{item.sizeLabel}</span>
              <span style={{ color: "var(--ink-faint)" }}>·</span>
              <span>{item.modified}</span>
            </div>

            {/* File ID + Copy Path Row */}
            <div
              className="flex items-center justify-between gap-2 pt-2.5 border-t"
              style={{ borderColor: "var(--rule)" }}
            >
              <div className="flex items-center gap-1.5 font-mono-tech text-[10.5px]">
                <span style={{ color: "var(--ink-faint)" }}>{t.metaFileId}</span>
                <span style={{ color: "var(--ink-secondary)" }}>
                  {item.id.toUpperCase()}
                </span>
              </div>
              <button
                onClick={handleCopyPath}
                className="h-6 px-2 flex items-center gap-1.5 text-[11px] font-light rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                style={{
                  color: copiedPath ? "var(--accent)" : "var(--ink-muted)",
                }}
                title={item.path}
              >
                {copiedPath ? (
                  <Check className="w-3 h-3 stroke-[1.4]" />
                ) : (
                  <Copy className="w-3 h-3 stroke-[1.3]" />
                )}
                <span>{copiedPath ? t.copied : t.copyPath}</span>
              </button>
            </div>
          </div>

          {/* Media Telemetry Metadata (Editable in Edit Metadata mode) */}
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
                {editingMeta ? (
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
                {editingMeta ? (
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
                  {editingMeta ? (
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

              {/* Frame Rate (video) or Sample Rate (audio) */}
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
                  {editingMeta ? (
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
              {(item.media.sampleRate !== undefined || item.category === "audio") && (
                <div>
                  <div
                    className="text-[9.5px] tracking-[0.12em] mb-1"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    SAMPLE RATE
                  </div>
                  {editingMeta ? (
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
                  {editingMeta ? (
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

          {/* Text / Code Quick Open in Atelier Editor (+ Browser for HTML) */}
          {!editingMeta &&
            (item.category === "code" || item.category === "text") && (
              <div className="space-y-2">
                <button
                  onClick={() => onOpenInEditor(item)}
                  className="w-full h-8 px-3 rounded-[2px] flex items-center justify-between text-[11.5px] font-normal transition-opacity duration-100 hover:opacity-90 cursor-pointer"
                  style={{
                    backgroundColor: "var(--ink-primary)",
                    color: "var(--bg-canvas)",
                  }}
                >
                  <span className="flex items-center gap-2">
                    <FilePenLine className="w-3.5 h-3.5 stroke-[1.4]" />
                    {t.ctxEditInAtelier}
                  </span>
                  <span className="font-mono-tech text-[9.5px] opacity-70">
                    ENTER
                  </span>
                </button>

                {(item.ext.toLowerCase() === "html" ||
                  item.ext.toLowerCase() === "htm") && (
                  <button
                    onClick={() => onOpenInBrowser(item.path)}
                    className="w-full h-8 px-3 rounded-[2px] border flex items-center justify-between text-[11.5px] font-light hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
                    style={{
                      borderColor: "var(--rule-strong)",
                      color: "var(--ink-primary)",
                    }}
                  >
                    <span className="flex items-center gap-2">
                      <Globe className="w-3.5 h-3.5 stroke-[1.3]" />
                      {t.ctxOpenInBrowser}
                    </span>
                  </button>
                )}
              </div>
            )}

          {/* Media Actions */}
          {!editingMeta &&
            (item.category === "video" || item.category === "audio") && (
              <div className="space-y-2">
                <button
                  onClick={() => onOpenMediaStudio(item)}
                  className="w-full h-8 px-3 rounded-[2px] flex items-center justify-between text-[11.5px] font-normal transition-opacity duration-100 hover:opacity-90 cursor-pointer"
                  style={{
                    backgroundColor: "var(--accent)",
                    color: "var(--accent-ink)",
                  }}
                >
                  <span className="flex items-center gap-2">
                    <Sliders className="w-3.5 h-3.5 stroke-[1.4]" />
                    {t.ctxOpenFfmpegStudio}
                  </span>
                  <span className="font-mono-tech text-[9.5px] opacity-80">
                    FFMPEG
                  </span>
                </button>

                <button
                  onClick={() => onTriggerMediaJob(item, "AUTO-COMPRESS → 8MB")}
                  className="w-full h-8 px-3 rounded-[2px] border flex items-center justify-between text-[11.5px] font-light hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
                  style={{
                    borderColor: "var(--rule-strong)",
                    color: "var(--ink-primary)",
                  }}
                >
                  <span className="flex items-center gap-2">
                    <Scissors className="w-3.5 h-3.5 stroke-[1.3]" />
                    {t.ctxCompressTarget8mb}
                  </span>
                </button>
              </div>
            )}

          {!editingMeta && item.category === "image" && (
            <div className="space-y-2">
              <button
                onClick={() => onOpenInEditor(item)}
                className="w-full h-8 px-3 rounded-[2px] flex items-center justify-between text-[11.5px] font-normal transition-opacity duration-100 hover:opacity-90 cursor-pointer"
                style={{
                  backgroundColor: "var(--ink-primary)",
                  color: "var(--bg-canvas)",
                }}
              >
                <span className="flex items-center gap-2">
                  <FilePenLine className="w-3.5 h-3.5 stroke-[1.4]" />
                  {t.ctxEditInAtelier}
                </span>
                <span className="font-mono-tech text-[9.5px] opacity-70">
                  ENTER
                </span>
              </button>

              <button
                onClick={() => onOpenImageStudio(item)}
                className="w-full h-8 px-3 rounded-[2px] border flex items-center justify-between text-[11.5px] font-light hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
                style={{
                  borderColor: "var(--rule-strong)",
                  color: "var(--ink-primary)",
                }}
              >
                <span className="flex items-center gap-2">
                  <Sliders className="w-3.5 h-3.5 stroke-[1.3]" />
                  {t.ctxOpenImageStudio}
                </span>
              </button>
            </div>
          )}

          {/* Tags & Notes */}
          <div
            className="pt-4 border-t space-y-4"
            style={{ borderColor: "var(--rule)" }}
          >
            <div>
              <div
                className="text-[10px] tracking-[0.16em] mb-2"
                style={{ color: "var(--ink-muted)" }}
              >
                {t.metaTags}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {item.tags.length === 0 ? (
                  <span
                    className="text-[11px] font-light"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    —
                  </span>
                ) : (
                  item.tags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 text-[11px] font-light px-2 py-0.5 rounded-[2px]"
                      style={{
                        backgroundColor: "var(--bg-elevated)",
                        color: "var(--ink-secondary)",
                      }}
                    >
                      {tag.toLowerCase()}
                      {editingMeta && (
                        <button
                          onClick={() => onRemoveTag(item.id, tag)}
                          className="hover:text-[var(--accent)] cursor-pointer"
                          aria-label={`Remove ${tag}`}
                        >
                          <X className="w-2.5 h-2.5" />
                        </button>
                      )}
                    </span>
                  ))
                )}
              </div>

              {editingMeta && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const clean = newTag.trim().toUpperCase();
                    if (clean) {
                      onAddTag(item.id, clean);
                      setNewTag("");
                    }
                  }}
                  className="mt-2 flex gap-1.5"
                >
                  <input
                    value={newTag}
                    onChange={(e) => setNewTag(e.target.value)}
                    placeholder="add tag..."
                    className="flex-1 h-7 px-2.5 rounded-[2px] border bg-transparent text-[11.5px] font-light outline-none"
                    style={{
                      borderColor: "var(--rule-strong)",
                      color: "var(--ink-primary)",
                    }}
                  />
                  <button
                    type="submit"
                    className="h-7 px-2.5 rounded-[2px] text-[10.5px] cursor-pointer"
                    style={{
                      backgroundColor: "var(--ink-primary)",
                      color: "var(--bg-canvas)",
                    }}
                  >
                    +
                  </button>
                </form>
              )}
            </div>

            {/* Notes */}
            <div className="flex flex-col">
              <span
                className="text-[10px] tracking-[0.16em] mb-1.5"
                style={{ color: "var(--ink-muted)" }}
              >
                {t.metaNotes}
              </span>
              {editingMeta ? (
                <textarea
                  value={item.note}
                  onChange={(e) => onUpdateNote(item.id, e.target.value)}
                  placeholder={t.metaNotesPlaceholder}
                  rows={4}
                  className="w-full p-2.5 rounded-[2px] border text-[12.5px] font-light leading-relaxed outline-none resize-none placeholder:text-[var(--ink-faint)]"
                  style={{
                    borderColor: "var(--rule-strong)",
                    backgroundColor: "var(--bg-elevated)",
                    color: "var(--ink-primary)",
                  }}
                />
              ) : (
                <p
                  className="text-[12.5px] font-light leading-relaxed whitespace-pre-wrap"
                  style={{
                    color: item.note
                      ? "var(--ink-secondary)"
                      : "var(--ink-faint)",
                  }}
                >
                  {item.note || "—"}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
