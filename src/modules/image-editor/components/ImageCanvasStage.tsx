import type { CropRect } from "../api";
import type { CropDragMode, ToolTab } from "../cropMath";

interface ImageCanvasStageProps {
  stageRef: React.RefObject<HTMLDivElement | null>;
  imgRef: React.RefObject<HTMLImageElement | null>;
  itemPath: string;
  itemName: string;
  imgSrc: string;
  tool: ToolTab;
  zoom: number;
  pan: { x: number; y: number };
  panDragging: boolean;
  rotateDeg: number;
  flipH: boolean;
  flipV: boolean;
  grayscale: boolean;
  crop: CropRect | null;
  effectiveCrop: CropRect | null;
  cropPct: { left: number; top: number; width: number; height: number } | null;
  splitCols: number;
  splitRows: number;
  onImageLoad: () => void;
  onStartPanDrag: (clientX: number, clientY: number) => void;
  onResetZoom: () => void;
  onZoomAt: (nextZoom: number, clientX?: number, clientY?: number) => void;
  onStartCropDrag: (mode: CropDragMode, e: React.PointerEvent) => void;
}

export function ImageCanvasStage({
  stageRef,
  imgRef,
  itemPath,
  itemName,
  imgSrc,
  tool,
  zoom,
  pan,
  panDragging,
  rotateDeg,
  flipH,
  flipV,
  grayscale,
  crop,
  effectiveCrop,
  cropPct,
  splitCols,
  splitRows,
  onImageLoad,
  onStartPanDrag,
  onResetZoom,
  onZoomAt,
  onStartCropDrag,
}: ImageCanvasStageProps) {
  return (
    <div
      ref={stageRef}
      onPointerDown={(e) => {
        if (e.button === 1 || (e.button === 0 && tool !== "crop" && zoom > 1)) {
          e.preventDefault();
          onStartPanDrag(e.clientX, e.clientY);
        }
      }}
      onDoubleClick={(e) => {
        if (tool === "crop") return;
        if (zoom !== 1) onResetZoom();
        else onZoomAt(2, e.clientX, e.clientY);
      }}
      className="flex-1 flex items-center justify-center p-8 overflow-hidden relative select-none"
      style={{
        cursor: panDragging
          ? "grabbing"
          : tool !== "crop" && zoom > 1
          ? "grab"
          : "default",
      }}
    >
      <div
        onPointerDown={(e) => {
          if (e.button === 0 && tool === "crop") {
            onStartCropDrag("draw", e);
          }
        }}
        className="relative inline-flex items-center justify-center max-w-full max-h-full"
        style={{
          cursor:
            tool === "crop"
              ? "crosshair"
              : panDragging
              ? "grabbing"
              : zoom > 1
              ? "grab"
              : "default",
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          transformOrigin: "center center",
          transition: panDragging ? "none" : "transform 110ms ease-out",
        }}
      >
        {imgSrc ? (
          <img
            key={itemPath}
            ref={imgRef}
            src={imgSrc}
            alt={itemName}
            crossOrigin="anonymous"
            onLoad={onImageLoad}
            draggable={false}
            className="max-w-full max-h-[calc(100vh-140px)] w-auto h-auto block border"
            style={{
              borderColor: "var(--rule)",
              transform: `rotate(${rotateDeg}deg) scaleX(${flipH ? -1 : 1}) scaleY(${flipV ? -1 : 1})`,
              filter: grayscale ? "grayscale(1)" : "none",
              transition: "transform 140ms ease-out",
            }}
          />
        ) : (
          <div
            className="w-[360px] h-[240px] border flex items-center justify-center font-mono-tech text-[11px]"
            style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
          >
            {itemName}
          </div>
        )}

        {cropPct && (tool === "crop" || (tool === "export" && effectiveCrop)) && (
          <div className="absolute inset-0 pointer-events-none">
            <div
              className="absolute left-0 right-0 top-0"
              style={{ height: `${cropPct.top}%`, backgroundColor: "rgba(0, 0, 0, 0.48)" }}
            />
            <div
              className="absolute left-0 right-0 bottom-0"
              style={{
                top: `${cropPct.top + cropPct.height}%`,
                backgroundColor: "rgba(0, 0, 0, 0.48)",
              }}
            />
            <div
              className="absolute left-0"
              style={{
                top: `${cropPct.top}%`,
                height: `${cropPct.height}%`,
                width: `${cropPct.left}%`,
                backgroundColor: "rgba(0, 0, 0, 0.48)",
              }}
            />
            <div
              className="absolute right-0"
              style={{
                top: `${cropPct.top}%`,
                height: `${cropPct.height}%`,
                left: `${cropPct.left + cropPct.width}%`,
                backgroundColor: "rgba(0, 0, 0, 0.48)",
              }}
            />

            <div
              onPointerDown={(e) => onStartCropDrag("move", e)}
              className="absolute border"
              style={{
                left: `${cropPct.left}%`,
                top: `${cropPct.top}%`,
                width: `${cropPct.width}%`,
                height: `${cropPct.height}%`,
                borderColor: "var(--accent)",
                pointerEvents: tool === "crop" ? "auto" : "none",
                cursor: tool === "crop" ? "move" : "default",
              }}
            >
              <span
                className="absolute top-1/3 left-0 right-0 h-[1px] pointer-events-none"
                style={{ backgroundColor: "rgba(255,255,255,0.22)" }}
              />
              <span
                className="absolute top-2/3 left-0 right-0 h-[1px] pointer-events-none"
                style={{ backgroundColor: "rgba(255,255,255,0.22)" }}
              />
              <span
                className="absolute left-1/3 top-0 bottom-0 w-[1px] pointer-events-none"
                style={{ backgroundColor: "rgba(255,255,255,0.22)" }}
              />
              <span
                className="absolute left-2/3 top-0 bottom-0 w-[1px] pointer-events-none"
                style={{ backgroundColor: "rgba(255,255,255,0.22)" }}
              />

              {tool === "crop" && (
                <>
                  <div
                    onPointerDown={(e) => onStartCropDrag("n", e)}
                    className="absolute -top-1.5 left-3 right-3 h-3 flex items-center justify-center cursor-ns-resize"
                  >
                    <span className="w-7 h-[3px] rounded-[1px]" style={{ backgroundColor: "var(--accent)" }} />
                  </div>
                  <div
                    onPointerDown={(e) => onStartCropDrag("s", e)}
                    className="absolute -bottom-1.5 left-3 right-3 h-3 flex items-center justify-center cursor-ns-resize"
                  >
                    <span className="w-7 h-[3px] rounded-[1px]" style={{ backgroundColor: "var(--accent)" }} />
                  </div>
                  <div
                    onPointerDown={(e) => onStartCropDrag("w", e)}
                    className="absolute -left-1.5 top-3 bottom-3 w-3 flex items-center justify-center cursor-ew-resize"
                  >
                    <span className="h-7 w-[3px] rounded-[1px]" style={{ backgroundColor: "var(--accent)" }} />
                  </div>
                  <div
                    onPointerDown={(e) => onStartCropDrag("e", e)}
                    className="absolute -right-1.5 top-3 bottom-3 w-3 flex items-center justify-center cursor-ew-resize"
                  >
                    <span className="h-7 w-[3px] rounded-[1px]" style={{ backgroundColor: "var(--accent)" }} />
                  </div>
                  {(
                    [
                      ["nw", "-top-1.5 -left-1.5 cursor-nwse-resize"],
                      ["ne", "-top-1.5 -right-1.5 cursor-nesw-resize"],
                      ["sw", "-bottom-1.5 -left-1.5 cursor-nesw-resize"],
                      ["se", "-bottom-1.5 -right-1.5 cursor-nwse-resize"],
                    ] as const
                  ).map(([mode, cls]) => (
                    <div
                      key={mode}
                      onPointerDown={(e) => onStartCropDrag(mode, e)}
                      className={`absolute w-3 h-3 border ${cls}`}
                      style={{
                        backgroundColor: "var(--bg-elevated)",
                        borderColor: "var(--accent)",
                      }}
                    />
                  ))}
                </>
              )}

              {crop && (
                <span
                  className="absolute top-2 left-2 px-1.5 py-0.5 font-mono-tech text-[9.5px] rounded-[2px] whitespace-nowrap pointer-events-none"
                  style={{ backgroundColor: "rgba(0,0,0,0.65)", color: "#fff" }}
                >
                  {crop.w} × {crop.h}
                </span>
              )}
            </div>
          </div>
        )}

        {tool === "split" && (
          <div
            className="absolute inset-0 pointer-events-none grid"
            style={{
              gridTemplateColumns: `repeat(${splitCols}, 1fr)`,
              gridTemplateRows: `repeat(${splitRows}, 1fr)`,
            }}
          >
            {Array.from({ length: splitCols * splitRows }, (_, idx) => (
              <div
                key={idx}
                className="border border-dashed flex items-start justify-start p-1.5"
                style={{ borderColor: "var(--accent)" }}
              >
                <span
                  className="font-mono-tech text-[9px] px-1 rounded-[1px]"
                  style={{ backgroundColor: "rgba(0,0,0,0.55)", color: "#fff" }}
                >
                  {idx + 1}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
