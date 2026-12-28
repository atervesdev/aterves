import type { PointerEvent as ReactPointerEvent } from "react";
import { GripHorizontal, Lock, RotateCw } from "lucide-react";
import type { MoodboardItem } from "../../../core/types";
import type { ResizeCorner } from "../geometry";

interface CanvasItemHandlesProps {
  item: MoodboardItem;
  rotation: number;
  zoom: number;
  onStartResize: (
    item: MoodboardItem,
    corner: ResizeCorner,
    e: ReactPointerEvent
  ) => void;
  onStartRotate: (item: MoodboardItem, e: ReactPointerEvent) => void;
  onResetRotate: (item: MoodboardItem) => void;
}

const RESIZE_CORNERS: { corner: ResizeCorner; className: string }[] = [
  { corner: "nw", className: "-top-1 -left-1 cursor-nwse-resize" },
  { corner: "ne", className: "-top-1 -right-1 cursor-nesw-resize" },
  { corner: "sw", className: "-bottom-1 -left-1 cursor-nesw-resize" },
  { corner: "se", className: "-bottom-1 -right-1 cursor-nwse-resize" },
];

export function CanvasItemHandles({
  item,
  rotation,
  zoom,
  onStartResize,
  onStartRotate,
  onResetRotate,
}: CanvasItemHandlesProps) {
  return (
    <>
      {RESIZE_CORNERS.map(({ corner, className }) => (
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
        style={{ bottom: "100%" }}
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
}

export function CanvasItemLockBadge() {
  return (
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
  );
}

export function CanvasItemDragHandle({
  item,
  onItemPointerDown,
}: {
  item: MoodboardItem;
  onItemPointerDown: (item: MoodboardItem, e: ReactPointerEvent) => void;
}) {
  return (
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
  );
}
