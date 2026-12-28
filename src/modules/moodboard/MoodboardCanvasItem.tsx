import {
  useEffect,
  useMemo,
  useRef,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import type { Dictionary } from "../../core/i18n";
import { isTauriRuntime } from "../../core/ipc";
import type { MoodboardItem } from "../../core/types";
import { extractYoutubeVideoId } from "../../core/youtubeUtils";
import { getNoteColor } from "../notes/colors";
import { CanvasItemBody } from "./canvas-item/CanvasItemBody";
import {
  CanvasItemDragHandle,
  CanvasItemHandles,
  CanvasItemLockBadge,
} from "./canvas-item/CanvasItemHandles";
import { buildSmoothSvgPath, denormalizeStrokePoints } from "./drawing";
import type { ResizeCorner } from "./geometry";
import { parseItemMeta, type MoodboardTool } from "./types";

export type { ResizeCorner };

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
  onContextMenu: (item: MoodboardItem, e: ReactMouseEvent) => void;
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
  const showHandles =
    isSelected && !isLocked && !isMultiSelected && !passThroughPointer;

  const handleRootPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (passThroughPointer || isVectorPassThrough) return;
    onItemPointerDown(item, e);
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
          item.kind === "note" ? "0 4px 16px rgba(0, 0, 0, 0.08)" : undefined,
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
      {isLocked && <CanvasItemLockBadge />}

      {needsHoverDragHandle && !passThroughPointer && (
        <CanvasItemDragHandle
          item={item}
          onItemPointerDown={onItemPointerDown}
        />
      )}

      <CanvasItemBody
        item={item}
        t={t}
        meta={meta}
        isLocked={isLocked}
        isEditing={isEditing}
        passThroughPointer={passThroughPointer}
        isPanning={isPanning}
        isInteracting={isInteracting}
        assetUrl={assetUrl}
        ytVideoId={ytVideoId}
        drawPathD={drawPathD}
        noteTheme={noteTheme}
        textInputRef={textInputRef}
        onItemPointerDown={onItemPointerDown}
        onStartEdit={onStartEdit}
        onEndEdit={onEndEdit}
        onTextChange={onTextChange}
        onAutoFitHeight={onAutoFitHeight}
        onContextMenu={onContextMenu}
      />

      {showHandles && (
        <CanvasItemHandles
          item={item}
          rotation={rotation}
          zoom={zoom}
          onStartResize={onStartResize}
          onStartRotate={onStartRotate}
          onResetRotate={onResetRotate}
        />
      )}
    </div>
  );
}
