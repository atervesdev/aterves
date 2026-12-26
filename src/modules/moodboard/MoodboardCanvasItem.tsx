import { useEffect, useMemo, useRef, type PointerEvent as ReactPointerEvent } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { GripHorizontal, Lock, RotateCw } from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import { isTauriRuntime } from "../../core/ipc";
import type { MoodboardItem } from "../../core/types";
import { openInBrowser, openWithDefault } from "../explorer/api";
import { getNoteColor } from "../notes/colors";
import { extractYoutubeVideoId, getYoutubeEmbedUrl } from "../../core/youtubeUtils";
import { buildSmoothSvgPath, denormalizeStrokePoints } from "./drawing";
import {
  parseItemMeta,
  resolveFontFamily,
  resolveStrokeColor,
  type MoodboardTool,
} from "./types";

export type ResizeCorner = "nw" | "ne" | "sw" | "se";

interface MoodboardCanvasItemProps {
  item: MoodboardItem;
  t: Dictionary;
  isSelected: boolean;
  isMultiSelected: boolean;
  isEditing: boolean;
  activeTool: MoodboardTool;
  isPanning: boolean;
  isInteracting: boolean;
  zoom: number;
  onItemPointerDown: (item: MoodboardItem, e: ReactPointerEvent) => void;
  onStartResize: (
    item: MoodboardItem,
    corner: ResizeCorner,
    e: ReactPointerEvent
  ) => void;
  onStartRotate: (item: MoodboardItem, e: ReactPointerEvent) => void;
  onResetRotate: (item: MoodboardItem) => void;
  onStartEdit: (itemId: string) => void;
  onEndEdit: (itemId: string) => void;
  onTextChange: (
    itemId: string,
    patch: { title?: string; content?: string }
  ) => void;
  onAutoFitHeight: (itemId: string, height: number) => void;
  onContextMenu: (item: MoodboardItem, e: React.MouseEvent) => void;
}

function toAssetUrl(assetPath: string): string {
  if (!assetPath) return "";
  if (
    assetPath.startsWith("blob:") ||
    assetPath.startsWith("data:") ||
    assetPath.startsWith("http")
  ) {
    return assetPath;
  }
  return isTauriRuntime() ? convertFileSrc(assetPath) : assetPath;
}

export function MoodboardCanvasItem({
  item,
  t,
  isSelected,
  isMultiSelected,
  isEditing,
  activeTool,
  isPanning,
  isInteracting,
  zoom,
  onItemPointerDown,
  onStartResize,
  onStartRotate,
  onResetRotate,
  onStartEdit,
  onEndEdit,
  onTextChange,
  onAutoFitHeight,
  onContextMenu,
}: MoodboardCanvasItemProps) {
  const textInputRef = useRef<HTMLTextAreaElement | null>(null);
  const meta = useMemo(() => parseItemMeta(item.metaJson), [item.metaJson]);
  const isLocked = Boolean(meta.locked);
  const rotation = meta.rotation ?? 0;
  const passThroughPointer = activeTool !== "select";

  useEffect(() => {
    if (isEditing && item.kind === "text" && textInputRef.current) {
      const el = textInputRef.current;
      el.focus();
      const len = el.value.length;
      el.setSelectionRange(len, len);
    }
  }, [isEditing, item.kind]);

  const assetUrl = toAssetUrl(item.assetPath);
  const ytVideoId =
    item.kind === "link" ? extractYoutubeVideoId(item.content) : null;

  const isTransparentBg =
    item.kind === "image" ||
    item.kind === "video" ||
    item.kind === "text" ||
    item.kind === "draw" ||
    item.kind === "shape" ||
    Boolean(ytVideoId);

  const needsHoverDragHandle =
    !isLocked && (item.kind === "video" || Boolean(ytVideoId));

  const drawPathD = useMemo(() => {
    if (item.kind !== "draw" || !meta.points || meta.points.length === 0) {
      return "";
    }
    const sw = meta.strokeWidth ?? 4;
    const pad = meta.pad ?? Math.max(8, Math.ceil(sw * 0.75 + 4));
    const localPts = denormalizeStrokePoints(
      meta.points,
      item.width,
      item.height,
      pad
    );
    return buildSmoothSvgPath(localPts);
  }, [item.kind, item.width, item.height, meta.points, meta.strokeWidth, meta.pad]);

  const noteTheme =
    item.kind === "note" ? getNoteColor(meta.noteColor ?? "butter") : null;

  const isVectorPassThrough = item.kind === "draw" && !isSelected;

  const handleRootPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (passThroughPointer) return;
    if (isVectorPassThrough) return;
    onItemPointerDown(item, e);
  };

  const renderResizeHandles = () => {
    if (!isSelected || isLocked || isMultiSelected || passThroughPointer) {
      return null;
    }
    const corners: { corner: ResizeCorner; className: string }[] = [
      { corner: "nw", className: "-top-1 -left-1 cursor-nwse-resize" },
      { corner: "ne", className: "-top-1 -right-1 cursor-nesw-resize" },
      { corner: "sw", className: "-bottom-1 -left-1 cursor-nesw-resize" },
      { corner: "se", className: "-bottom-1 -right-1 cursor-nwse-resize" },
    ];
    return (
      <>
        {corners.map(({ corner, className }) => (
          <div
            key={corner}
            onPointerDown={(e) => onStartResize(item, corner, e)}
            className={`absolute w-2.5 h-2.5 rounded-[1.5px] border z-30 ${className}`}
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--accent)",
              pointerEvents: "auto",
            }}
            title="Resize"
          />
        ))}

        {/* Top-center Rotate Handle */}
        <div
          className="absolute left-1/2 -translate-x-1/2 flex flex-col items-center z-30 pointer-events-none"
          style={{
            bottom: "100%",
          }}
        >
          <button
            type="button"
            onPointerDown={(e) => onStartRotate(item, e)}
            onDoubleClick={(e) => {
              e.stopPropagation();
              onResetRotate(item);
            }}
            title={
              rotation
                ? `Rotate (${Math.round(rotation)}° · Shift to snap 15° · Double-click to reset)`
                : "Rotate (Shift to snap 15°)"
            }
            className="rounded-full flex items-center justify-center cursor-grab active:cursor-grabbing shadow-md hover:scale-110 transition-transform"
            style={{
              width: 24 / zoom,
              height: 24 / zoom,
              border: `${1.5 / zoom}px solid var(--accent)`,
              backgroundColor: "var(--bg-elevated)",
              color: "var(--accent)",
              pointerEvents: "auto",
            }}
          >
            <RotateCw
              style={{
                width: 12 / zoom,
                height: 12 / zoom,
                strokeWidth: 1.8,
              }}
            />
          </button>
          <div
            style={{
              width: 1.25 / zoom,
              height: 14 / zoom,
              backgroundColor: "var(--accent)",
            }}
          />
        </div>
      </>
    );
  };

  const renderShape = () => {
    const kind = meta.shapeKind ?? "rect";
    const stroke = resolveStrokeColor(meta.strokeColor);
    const sw = meta.strokeWidth ?? 2.5;
    const fill =
      meta.fillColor && meta.fillColor !== "transparent"
        ? meta.fillColor
        : "none";
    const fillOpacity = fill === "none" ? 0 : 0.16;
    const w = Math.max(16, item.width);
    const h = Math.max(16, item.height);
    const inset = Math.max(4, sw);

    if (kind === "ellipse") {
      return (
        <svg
          width="100%"
          height="100%"
          viewBox={`0 0 ${w} ${h}`}
          className="overflow-visible block"
        >
          <ellipse
            cx={w / 2}
            cy={h / 2}
            rx={Math.max(2, w / 2 - inset)}
            ry={Math.max(2, h / 2 - inset)}
            stroke={stroke}
            strokeWidth={sw}
            fill={fill}
            fillOpacity={fillOpacity}
          />
        </svg>
      );
    }

    if (kind === "line" || kind === "arrow") {
      const x1 = meta.flipX ? w - inset : inset;
      const y1 = meta.flipY ? h - inset : inset;
      const x2 = meta.flipX ? inset : w - inset;
      const y2 = meta.flipY ? inset : h - inset;

      const angle = Math.atan2(y2 - y1, x2 - x1);
      const headLen = Math.max(10, sw * 4.2);
      const a1 = angle - Math.PI / 6.5;
      const a2 = angle + Math.PI / 6.5;
      const ax1 = x2 - headLen * Math.cos(a1);
      const ay1 = y2 - headLen * Math.sin(a1);
      const ax2 = x2 - headLen * Math.cos(a2);
      const ay2 = y2 - headLen * Math.sin(a2);

      return (
        <svg
          width="100%"
          height="100%"
          viewBox={`0 0 ${w} ${h}`}
          className="overflow-visible block"
        >
          <line
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke="transparent"
            strokeWidth={Math.max(14, sw + 12)}
            strokeLinecap="round"
          />
          <line
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke={stroke}
            strokeWidth={sw}
            strokeLinecap="round"
          />
          {kind === "arrow" && (
            <path
              d={`M ${ax1.toFixed(2)} ${ay1.toFixed(2)} L ${x2.toFixed(2)} ${y2.toFixed(2)} L ${ax2.toFixed(2)} ${ay2.toFixed(2)}`}
              fill="none"
              stroke={stroke}
              strokeWidth={sw}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
        </svg>
      );
    }

    // Default rectangle
    return (
      <svg
        width="100%"
        height="100%"
        viewBox={`0 0 ${w} ${h}`}
        className="overflow-visible block"
      >
        <rect
          x={inset}
          y={inset}
          width={Math.max(4, w - inset * 2)}
          height={Math.max(4, h - inset * 2)}
          rx={3}
          stroke={stroke}
          strokeWidth={sw}
          fill={fill}
          fillOpacity={fillOpacity}
        />
      </svg>
    );
  };

  return (
    <div
      data-mb-item-id={item.id}
      onPointerDown={handleRootPointerDown}
      onContextMenu={(e) => {
        if (passThroughPointer) return;
        e.preventDefault();
        e.stopPropagation();
        onContextMenu(item, e);
      }}
      style={{
        position: "absolute",
        left: item.x,
        top: item.y,
        width: item.width,
        height: item.height,
        zIndex: item.zIndex,
        transform: rotation ? `rotate(${rotation}deg)` : undefined,
        transformOrigin: "center center",
        backgroundColor:
          item.kind === "note" && noteTheme
            ? noteTheme.bodyBg
            : isTransparentBg
            ? "transparent"
            : "var(--bg-elevated)",
        border:
          item.kind === "note" && noteTheme
            ? `1px solid ${noteTheme.border}`
            : undefined,
        boxShadow:
          item.kind === "note"
            ? "0 4px 16px rgba(0, 0, 0, 0.08)"
            : undefined,
        outline: isSelected
          ? isLocked
            ? "1.5px dashed var(--ink-muted)"
            : "1.5px solid var(--accent)"
          : undefined,
        outlineOffset: item.kind === "text" || item.kind === "draw" ? "2px" : "0px",
        pointerEvents: passThroughPointer || isVectorPassThrough ? "none" : "auto",
      }}
      className={`group rounded-[2px] flex flex-col ${
        item.kind === "draw" || item.kind === "shape" || isSelected
          ? "overflow-visible"
          : "overflow-hidden"
      }`}
    >
      {/* Lock badge */}
      {isLocked && (
        <div
          className="absolute -top-2.5 right-1 h-4 px-1 rounded-[2px] border flex items-center gap-0.5 z-30 opacity-80 pointer-events-none"
          style={{
            backgroundColor: "var(--bg-elevated)",
            borderColor: "var(--rule-strong)",
            color: "var(--ink-muted)",
          }}
        >
          <Lock className="w-2.5 h-2.5 stroke-[1.6]" />
        </div>
      )}

      {/* Hover drag handle for video / YouTube iframes */}
      {needsHoverDragHandle && !passThroughPointer && (
        <div
          onPointerDown={(e) => onItemPointerDown(item, e)}
          className="absolute top-1.5 left-1.5 h-5 px-1.5 rounded-[2px] flex items-center cursor-grab active:cursor-grabbing opacity-0 group-hover:opacity-100 transition-opacity z-20 backdrop-blur-sm"
          style={{
            backgroundColor:
              "color-mix(in srgb, var(--bg-canvas) 82%, transparent)",
            color: "var(--ink-secondary)",
          }}
          title="Drag"
        >
          <GripHorizontal className="w-3 h-3 stroke-[1.5]" />
        </div>
      )}

      {/* Body */}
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
                onChange={(e) =>
                  onTextChange(item.id, { title: e.target.value })
                }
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
              onChange={(e) =>
                onTextChange(item.id, { content: e.target.value })
              }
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
            {/* Generous transparent hit area so thin strokes are effortless to select */}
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
                  onContextMenu(item, e as unknown as React.MouseEvent);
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
            {renderShape()}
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
              onClick={() =>
                void openInBrowser(item.content).catch(console.error)
              }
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

      {/* 4-corner resize handles when single item is selected */}
      {renderResizeHandles()}
    </div>
  );
}
