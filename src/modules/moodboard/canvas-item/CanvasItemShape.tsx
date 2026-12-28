import { resolveStrokeColor, type MoodboardItemMeta } from "../types";

interface CanvasItemShapeProps {
  width: number;
  height: number;
  meta: MoodboardItemMeta;
}

export function CanvasItemShape({ width, height, meta }: CanvasItemShapeProps) {
  const kind = meta.shapeKind ?? "rect";
  const stroke = resolveStrokeColor(meta.strokeColor);
  const sw = meta.strokeWidth ?? 2.5;
  const fill =
    meta.fillColor && meta.fillColor !== "transparent" ? meta.fillColor : "none";
  const fillOpacity = fill === "none" ? 0 : 0.16;
  const w = Math.max(16, width);
  const h = Math.max(16, height);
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
}
