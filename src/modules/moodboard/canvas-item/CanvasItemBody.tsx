import type {
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  RefObject,
} from "react";
import type { Dictionary } from "../../../core/i18n";
import type { MoodboardItem } from "../../../core/types";
import { getYoutubeEmbedUrl } from "../../../core/youtubeUtils";
import { openInBrowser, openWithDefault } from "../../explorer/api";
import type { NoteColorTheme } from "../../notes/colors";
import {
  resolveFontFamily,
  resolveStrokeColor,
  type MoodboardItemMeta,
} from "../types";
import { CanvasItemShape } from "./CanvasItemShape";

interface CanvasItemBodyProps {
  item: MoodboardItem;
  t: Dictionary;
  meta: MoodboardItemMeta;
  isLocked: boolean;
  isEditing: boolean;
  passThroughPointer: boolean;
  isPanning: boolean;
  isInteracting: boolean;
  assetUrl: string;
  ytVideoId: string | null;
  drawPathD: string;
  noteTheme: NoteColorTheme | null;
  textInputRef: RefObject<HTMLTextAreaElement | null>;
  onItemPointerDown: (item: MoodboardItem, e: ReactPointerEvent) => void;
  onStartEdit: (itemId: string) => void;
  onEndEdit: (itemId: string) => void;
  onTextChange: (
    itemId: string,
    patch: { title?: string; content?: string }
  ) => void;
  onAutoFitHeight: (itemId: string, height: number) => void;
  onContextMenu: (item: MoodboardItem, e: ReactMouseEvent) => void;
}

export function CanvasItemBody({
  item,
  t,
  meta,
  isLocked,
  isEditing,
  passThroughPointer,
  isPanning,
  isInteracting,
  assetUrl,
  ytVideoId,
  drawPathD,
  noteTheme,
  textInputRef,
  onItemPointerDown,
  onStartEdit,
  onEndEdit,
  onTextChange,
  onAutoFitHeight,
  onContextMenu,
}: CanvasItemBodyProps) {
  return (
    <div
      className={`flex-1 min-h-0 flex flex-col relative ${
        item.kind === "draw" || item.kind === "shape"
          ? "overflow-visible"
          : "overflow-hidden rounded-[2px]"
      }`}
    >
      {/* PURE TEXT — no note background, no card border */}
      {item.kind === "text" && (
        <div
          onDoubleClick={(e) => {
            if (passThroughPointer || isLocked) return;
            e.stopPropagation();
            onStartEdit(item.id);
          }}
          className={`flex-1 w-full h-full ${
            isEditing ? "cursor-text" : isLocked ? "cursor-default" : "cursor-move"
          }`}
        >
          {isEditing ? (
            <textarea
              ref={textInputRef}
              value={item.content}
              placeholder={t.moodboardTextPlaceholder}
              onPointerDown={(e) => e.stopPropagation()}
              onBlur={() => onEndEdit(item.id)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.stopPropagation();
                  onEndEdit(item.id);
                }
              }}
              onChange={(e) => {
                onTextChange(item.id, { content: e.target.value });
                const needed = e.currentTarget.scrollHeight + 4;
                if (needed > item.height) {
                  onAutoFitHeight(item.id, needed);
                }
              }}
              className="w-full h-full px-1 py-0.5 bg-transparent resize-none outline-none select-text leading-snug overflow-hidden"
              style={{
                color: resolveStrokeColor(meta.textColor),
                fontSize: `${meta.fontSize ?? 18}px`,
                fontWeight: meta.fontWeight === "bold" ? 600 : 300,
                fontStyle: meta.fontStyle ?? "normal",
                textAlign: meta.textAlign ?? "left",
                fontFamily: resolveFontFamily(meta.fontFamily),
              }}
            />
          ) : (
            <div
              className="w-full h-full px-1 py-0.5 leading-snug whitespace-pre-wrap break-words"
              style={{
                color: item.content
                  ? resolveStrokeColor(meta.textColor)
                  : "var(--ink-faint)",
                fontSize: `${meta.fontSize ?? 18}px`,
                fontWeight: meta.fontWeight === "bold" ? 600 : 300,
                fontStyle: meta.fontStyle ?? "normal",
                textAlign: meta.textAlign ?? "left",
                fontFamily: resolveFontFamily(meta.fontFamily),
              }}
            >
              {item.content || t.moodboardTextPlaceholder}
            </div>
          )}
        </div>
      )}

      {/* STICKY NOTE — distinct colored card background & header reusing NOTE_COLORS */}
      {item.kind === "note" && noteTheme && (
        <div className="flex-1 w-full h-full flex flex-col">
          <div
            onPointerDown={(e) => {
              if (passThroughPointer) return;
              onItemPointerDown(item, e);
            }}
            className={`h-7 shrink-0 px-2.5 flex items-center gap-1.5 border-b ${
              isLocked ? "cursor-default" : "cursor-grab active:cursor-grabbing"
            }`}
            style={{
              backgroundColor: noteTheme.headerBg,
              borderColor: noteTheme.border,
            }}
          >
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: noteTheme.swatch }}
            />
            <input
              value={item.title}
              placeholder={t.moodboardNoteTitlePlaceholder}
              disabled={isLocked}
              onPointerDown={(e) => {
                if (e.ctrlKey || e.metaKey || e.shiftKey) return;
                e.stopPropagation();
              }}
              onFocus={() => onStartEdit(item.id)}
              onBlur={() => onEndEdit(item.id)}
              onChange={(e) => onTextChange(item.id, { title: e.target.value })}
              className="flex-1 min-w-0 text-[11px] font-medium bg-transparent outline-none truncate select-text"
              style={{ color: "var(--ink-primary)" }}
            />
          </div>
          <textarea
            value={item.content}
            placeholder={t.moodboardNotePlaceholder}
            disabled={isLocked}
            onPointerDown={(e) => {
              if (e.ctrlKey || e.metaKey || e.shiftKey || isLocked) return;
              e.stopPropagation();
            }}
            onFocus={() => onStartEdit(item.id)}
            onBlur={() => onEndEdit(item.id)}
            onChange={(e) => onTextChange(item.id, { content: e.target.value })}
            className="flex-1 w-full p-2.5 text-[12.5px] leading-relaxed font-light bg-transparent resize-none outline-none select-text"
            style={{ color: "var(--ink-primary)" }}
          />
        </div>
      )}

      {/* FREEHAND PEN / MARKER STROKE */}
      {item.kind === "draw" && (
        <svg
          width="100%"
          height="100%"
          viewBox={`0 0 ${Math.max(1, item.width)} ${Math.max(1, item.height)}`}
          className="overflow-visible block"
          style={{ pointerEvents: "none" }}
        >
          {!passThroughPointer && (
            <path
              d={drawPathD}
              fill="none"
              stroke="transparent"
              strokeWidth={Math.max(16, (meta.strokeWidth ?? 4) + 14)}
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{
                pointerEvents: "stroke",
                cursor: isLocked ? "default" : "move",
              }}
              onPointerDown={(e) => {
                if (passThroughPointer) return;
                onItemPointerDown(item, e as unknown as ReactPointerEvent);
              }}
              onContextMenu={(e) => {
                if (passThroughPointer) return;
                e.preventDefault();
                e.stopPropagation();
                onContextMenu(item, e as unknown as ReactMouseEvent);
              }}
            />
          )}
          <path
            d={drawPathD}
            fill="none"
            stroke={resolveStrokeColor(meta.strokeColor)}
            strokeWidth={meta.strokeWidth ?? 4}
            strokeOpacity={
              meta.strokeOpacity ?? (meta.drawTool === "marker" ? 0.42 : 1)
            }
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{ pointerEvents: "none" }}
          />
        </svg>
      )}

      {/* VECTOR SHAPE */}
      {item.kind === "shape" && (
        <div
          className={`w-full h-full ${
            isLocked ? "cursor-default" : "cursor-move"
          }`}
        >
          <CanvasItemShape
            width={item.width}
            height={item.height}
            meta={meta}
          />
        </div>
      )}

      {/* IMAGE */}
      {item.kind === "image" && (
        <div
          className={`flex-1 w-full h-full overflow-hidden ${
            isLocked ? "cursor-default" : "cursor-grab active:cursor-grabbing"
          }`}
        >
          <img
            src={assetUrl}
            alt={item.title}
            draggable={false}
            onLoad={(e) => {
              const img = e.currentTarget;
              if (!img.naturalWidth || !img.naturalHeight) return;
              const naturalRatio = img.naturalWidth / img.naturalHeight;
              const currentRatio = item.width / Math.max(1, item.height);
              if (Math.abs(naturalRatio - currentRatio) > 0.03) {
                const fittedH = Math.max(
                  60,
                  Math.round(item.width / naturalRatio)
                );
                onAutoFitHeight(item.id, fittedH);
              }
            }}
            className="w-full h-full object-cover pointer-events-none block"
          />
        </div>
      )}

      {/* VIDEO */}
      {item.kind === "video" && (
        <div className="flex-1 w-full h-full flex items-center justify-center overflow-hidden">
          <video
            src={assetUrl}
            controls
            preload="metadata"
            onPointerDown={(e) => {
              if (e.ctrlKey || e.metaKey || e.shiftKey) return;
              e.stopPropagation();
            }}
            onLoadedMetadata={(e) => {
              const vid = e.currentTarget;
              if (!vid.videoWidth || !vid.videoHeight) return;
              const naturalRatio = vid.videoWidth / vid.videoHeight;
              const currentRatio = item.width / Math.max(1, item.height);
              if (Math.abs(naturalRatio - currentRatio) > 0.03) {
                const fittedH = Math.max(
                  80,
                  Math.round(item.width / naturalRatio)
                );
                onAutoFitHeight(item.id, fittedH);
              }
            }}
            className="w-full h-full object-contain"
          />
        </div>
      )}

      {/* AUDIO */}
      {item.kind === "audio" && (
        <div
          className={`flex-1 p-3 flex flex-col justify-center gap-2 ${
            isLocked ? "cursor-default" : "cursor-grab active:cursor-grabbing"
          }`}
        >
          <div
            className="text-[11.5px] font-light truncate"
            style={{ color: "var(--ink-primary)" }}
          >
            {item.title}
          </div>
          <audio
            src={assetUrl}
            controls
            preload="metadata"
            onPointerDown={(e) => {
              if (e.ctrlKey || e.metaKey || e.shiftKey) return;
              e.stopPropagation();
            }}
            className="w-full h-8"
          />
        </div>
      )}

      {/* YOUTUBE EMBED */}
      {item.kind === "link" && ytVideoId && (
        <div className="flex-1 w-full h-full relative overflow-hidden">
          <iframe
            src={getYoutubeEmbedUrl(ytVideoId)}
            title={item.title || `YouTube (${ytVideoId})`}
            className="w-full h-full border-0"
            style={{
              pointerEvents:
                isPanning || isInteracting || passThroughPointer
                  ? "none"
                  : "auto",
            }}
            loading="lazy"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
          />
        </div>
      )}

      {/* LINK CARD */}
      {item.kind === "link" && !ytVideoId && (
        <div
          className={`flex-1 p-2.5 flex flex-col justify-between gap-1.5 overflow-hidden ${
            isLocked ? "cursor-default" : "cursor-grab active:cursor-grabbing"
          }`}
        >
          <input
            value={item.title}
            placeholder="Label..."
            disabled={isLocked}
            onPointerDown={(e) => {
              if (e.ctrlKey || e.metaKey || e.shiftKey || isLocked) return;
              e.stopPropagation();
            }}
            onFocus={() => onStartEdit(item.id)}
            onBlur={() => onEndEdit(item.id)}
            onChange={(e) => onTextChange(item.id, { title: e.target.value })}
            className="text-[12px] font-normal bg-transparent outline-none truncate select-text"
            style={{ color: "var(--ink-primary)" }}
          />
          <button
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => void openInBrowser(item.content).catch(console.error)}
            className="text-left font-mono-tech text-[10.5px] truncate hover:underline cursor-pointer"
            style={{ color: "var(--accent)" }}
            title={item.content}
          >
            {item.content}
          </button>
        </div>
      )}

      {/* FILE CARD */}
      {item.kind === "file" && (
        <div
          onDoubleClick={() => {
            if (item.assetPath) {
              void openWithDefault(item.assetPath).catch(console.error);
            }
          }}
          className={`flex-1 p-3 flex items-center gap-3 ${
            isLocked ? "cursor-default" : "cursor-grab active:cursor-grabbing"
          }`}
        >
          <div
            className="w-9 h-9 rounded-[2px] border flex items-center justify-center font-mono-tech text-[9.5px] shrink-0"
            style={{
              borderColor: "var(--rule-strong)",
              color: "var(--accent)",
              backgroundColor: "var(--bg-canvas)",
            }}
          >
            {item.ext.slice(0, 4)}
          </div>
          <div className="min-w-0 flex-1">
            <div
              className="text-[12px] font-light truncate"
              style={{ color: "var(--ink-primary)" }}
            >
              {item.title}
            </div>
            <div
              className="font-mono-tech text-[10px]"
              style={{ color: "var(--ink-faint)" }}
            >
              {item.sizeLabel}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
