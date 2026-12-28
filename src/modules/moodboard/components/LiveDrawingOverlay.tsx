import { buildSmoothSvgPath } from "../drawing";
import { resolveStrokeColor } from "../types";
import type {
  ActiveShapePreview,
  ActiveStrokePreview,
  MarqueeBox,
} from "../canvasHelpers";

interface LiveDrawingOverlayProps {
  zoom: number;
  marqueeBox: MarqueeBox | null;
  activeStroke: ActiveStrokePreview | null;
  activeShape: ActiveShapePreview | null;
}

export function LiveDrawingOverlay({
  zoom,
  marqueeBox,
  activeStroke,
  activeShape,
}: LiveDrawingOverlayProps) {
  const liveStrokeD = activeStroke
    ? buildSmoothSvgPath(
        activeStroke.points.map((p) => (Array.isArray(p) ? p : [p.x, p.y]))
      )
    : "";

  return (
    <>
      {marqueeBox && (
        <div
          className="pointer-events-none rounded-[1px]"
          style={{
            position: "absolute",
            left: marqueeBox.x,
            top: marqueeBox.y,
            width: marqueeBox.width,
            height: marqueeBox.height,
            border: `${1.25 / zoom}px solid var(--accent)`,
            backgroundColor: "var(--accent-soft)",
            zIndex: 999995,
          }}
        />
      )}

      {activeStroke && liveStrokeD && (
        <svg
          className="overflow-visible pointer-events-none"
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: 1,
            height: 1,
            zIndex: 999998,
          }}
        >
          <path
            d={liveStrokeD}
            fill="none"
            stroke={resolveStrokeColor(activeStroke.color)}
            strokeWidth={activeStroke.width}
            strokeOpacity={activeStroke.opacity}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}

      {activeShape && (() => {
        const x = Math.min(activeShape.startX, activeShape.curX);
        const y = Math.min(activeShape.startY, activeShape.curY);
        const w = Math.max(2, Math.abs(activeShape.curX - activeShape.startX));
        const h = Math.max(2, Math.abs(activeShape.curY - activeShape.startY));
        const stroke = resolveStrokeColor(activeShape.color);
        const fill = activeShape.filled
          ? activeShape.color === "auto"
            ? "var(--accent)"
            : activeShape.color
          : "none";
        return (
          <svg
            className="overflow-visible pointer-events-none"
            style={{
              position: "absolute",
              left: x,
              top: y,
              width: w,
              height: h,
              zIndex: 999998,
            }}
            viewBox={`0 0 ${w} ${h}`}
          >
            {activeShape.kind === "rect" && (
              <rect
                x={0}
                y={0}
                width={w}
                height={h}
                rx={3}
                stroke={stroke}
                strokeWidth={activeShape.strokeWidth}
                fill={fill}
                fillOpacity={0.16}
              />
            )}
            {activeShape.kind === "ellipse" && (
              <ellipse
                cx={w / 2}
                cy={h / 2}
                rx={w / 2}
                ry={h / 2}
                stroke={stroke}
                strokeWidth={activeShape.strokeWidth}
                fill={fill}
                fillOpacity={0.16}
              />
            )}
            {(activeShape.kind === "line" || activeShape.kind === "arrow") && (
              <line
                x1={activeShape.startX - x}
                y1={activeShape.startY - y}
                x2={activeShape.curX - x}
                y2={activeShape.curY - y}
                stroke={stroke}
                strokeWidth={activeShape.strokeWidth}
                strokeLinecap="round"
              />
            )}
          </svg>
        );
      })()}
    </>
  );
}
