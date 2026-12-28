import type { PointerEvent as ReactPointerEvent } from "react";
import { RotateCw } from "lucide-react";
import type { ResizeCorner } from "../MoodboardCanvasItem";
import type { MoodboardTool } from "../types";

interface GroupSelectionOverlayProps {
  bounds: { x: number; y: number; width: number; height: number; canResize: boolean };
  zoom: number;
  effectiveTool: MoodboardTool;
  onStartGroupResize: (corner: ResizeCorner, e: ReactPointerEvent) => void;
  onStartGroupRotate: (e: ReactPointerEvent) => void;
  onResetGroupRotation: () => void;
}

export function GroupSelectionOverlay({
  bounds,
  zoom,
  effectiveTool,
  onStartGroupResize,
  onStartGroupRotate,
  onResetGroupRotation,
}: GroupSelectionOverlayProps) {
  return (
    <div
      className="pointer-events-none rounded-[2px]"
      style={{
        position: "absolute",
        left: bounds.x,
        top: bounds.y,
        width: bounds.width,
        height: bounds.height,
        border: `${1.25 / zoom}px dashed var(--accent)`,
        zIndex: 999990,
      }}
    >
      {bounds.canResize &&
        effectiveTool === "select" &&
        (
          [
            {
              corner: "nw" as ResizeCorner,
              cursor: "nwse-resize",
              pos: { top: -5.5 / zoom, left: -5.5 / zoom },
            },
            {
              corner: "ne" as ResizeCorner,
              cursor: "nesw-resize",
              pos: { top: -5.5 / zoom, right: -5.5 / zoom },
            },
            {
              corner: "sw" as ResizeCorner,
              cursor: "nesw-resize",
              pos: { bottom: -5.5 / zoom, left: -5.5 / zoom },
            },
            {
              corner: "se" as ResizeCorner,
              cursor: "nwse-resize",
              pos: { bottom: -5.5 / zoom, right: -5.5 / zoom },
            },
          ]
        ).map(({ corner, cursor, pos }) => (
          <div
            key={corner}
            onPointerDown={(e) => onStartGroupResize(corner, e)}
            title="Scale selection (hold Shift to stretch freely)"
            style={{
              position: "absolute",
              ...pos,
              width: 11 / zoom,
              height: 11 / zoom,
              borderRadius: 2 / zoom,
              backgroundColor: "var(--bg-elevated)",
              border: `${1.75 / zoom}px solid var(--accent)`,
              cursor,
              pointerEvents: "auto",
              boxShadow: "0 1px 4px rgba(0,0,0,0.22)",
            }}
          />
        ))}

      {bounds.canResize && effectiveTool === "select" && (
        <div
          className="absolute left-1/2 -translate-x-1/2 flex flex-col items-center pointer-events-none"
          style={{ bottom: "100%" }}
        >
          <button
            type="button"
            onPointerDown={onStartGroupRotate}
            onDoubleClick={(e) => {
              e.stopPropagation();
              onResetGroupRotation();
            }}
            title="Rotate selection (Shift to snap 15° · Double-click to reset)"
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
      )}
    </div>
  );
}
