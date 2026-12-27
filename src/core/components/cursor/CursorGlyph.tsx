import type { CursorKind } from "./cursorResolution";

export function AtervesCursorGlyph({
  kind,
  size,
}: {
  kind: CursorKind;
  size?: number;
}) {
  switch (kind) {
    case "default":
      return (
        <svg
          width={size ?? 22}
          height={size ?? 22}
          viewBox="0 0 22 22"
          fill="none"
          shapeRendering="geometricPrecision"
        >
          <path
            d="M 2.5 2 L 2.5 17.6 L 6.5 14 L 9.4 20 L 11.6 19 L 8.7 13 L 14.3 13 Z"
            fill="var(--cursor-fill)"
            stroke="var(--cursor-stroke)"
            strokeWidth="2.7"
            strokeLinejoin="round"
            paintOrder="stroke fill"
          />
        </svg>
      );

    case "copy":
      return (
        <svg
          width={size ?? 24}
          height={size ?? 24}
          viewBox="0 0 24 24"
          fill="none"
          shapeRendering="geometricPrecision"
        >
          <path
            d="M 2.5 2 L 2.5 17.6 L 6.5 14 L 9.4 20 L 11.6 19 L 8.7 13 L 14.3 13 Z"
            fill="var(--cursor-fill)"
            stroke="var(--cursor-stroke)"
            strokeWidth="2.7"
            strokeLinejoin="round"
            paintOrder="stroke fill"
          />
          <rect
            x="13"
            y="13"
            width="9.5"
            height="9.5"
            rx="1.5"
            fill="var(--accent)"
            stroke="var(--cursor-stroke)"
            strokeWidth="1.4"
          />
          <path
            d="M 17.75 15.4 V 20.1 M 15.4 17.75 H 20.1"
            stroke="var(--accent-ink)"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      );

    case "wait":
      return (
        <svg
          width={size ?? 24}
          height={size ?? 24}
          viewBox="0 0 24 24"
          fill="none"
          shapeRendering="geometricPrecision"
        >
          <path
            d="M 2.5 2 L 2.5 16.4 L 6.1 13.1 L 8.7 18.5 L 10.7 17.6 L 8.1 12.2 L 13.1 12.2 Z"
            fill="var(--cursor-fill)"
            stroke="var(--cursor-stroke)"
            strokeWidth="2.6"
            strokeLinejoin="round"
            paintOrder="stroke fill"
          />
          <circle
            cx="16.5"
            cy="16.5"
            r="4.5"
            fill="var(--cursor-stroke)"
            opacity="0.88"
          />
          <g className="aterves-cursor-spin">
            <circle
              cx="16.5"
              cy="16.5"
              r="3.2"
              stroke="var(--accent)"
              strokeWidth="1.6"
              strokeDasharray="12 8"
              strokeLinecap="round"
            />
          </g>
        </svg>
      );

    case "pointer":
      return (
        <svg
          width={size ?? 24}
          height={size ?? 24}
          viewBox="0 0 24 24"
          fill="none"
          shapeRendering="geometricPrecision"
        >
          <path
            d="M 7.1 11.4 V 3.5 C 7.1 2.4 7.7 1.8 8.5 1.8 C 9.3 1.8 9.9 2.4 9.9 3.5 V 9.1 C 9.9 8.1 10.5 7.5 11.3 7.5 C 12.1 7.5 12.7 8.1 12.7 9.1 V 9.4 C 12.7 8.5 13.3 8 14.1 8 C 14.9 8 15.5 8.6 15.5 9.5 V 10 C 15.5 9.2 16 8.8 16.7 8.8 C 17.4 8.8 18 9.4 18 10.3 V 14.6 C 18 17.5 16.4 19.6 14.2 19.6 H 10.1 C 8.4 19.6 7.3 18.7 6.3 17.2 L 4.1 14 C 3.5 13.1 3.7 12.1 4.5 11.6 C 5.2 11.2 6.1 11.4 6.7 12.1 L 7.1 12.6 Z"
            fill="var(--cursor-fill)"
            stroke="var(--cursor-stroke)"
            strokeWidth="2.6"
            strokeLinejoin="round"
            paintOrder="stroke fill"
          />
          {/* Subtle Aterves accent cuff bar */}
          <rect
            x="9.4"
            y="20.4"
            width="5.6"
            height="1.7"
            rx="0.85"
            fill="var(--accent)"
            stroke="var(--cursor-stroke)"
            strokeWidth="1.2"
            paintOrder="stroke fill"
          />
        </svg>
      );

    case "text":
      return (
        <svg
          width={size ?? 20}
          height={size ?? 22}
          viewBox="0 0 20 22"
          fill="none"
          shapeRendering="geometricPrecision"
        >
          {/* High-contrast outer halo so I-beam NEVER vanishes on light or dark backgrounds */}
          <path
            d="M 6.2 3 H 13.8 M 10 3 V 19 M 6.2 19 H 13.8"
            stroke="var(--cursor-stroke)"
            strokeWidth="4.2"
            strokeLinecap="square"
          />
          <path
            d="M 6.5 3 H 13.5 M 10 3 V 19 M 6.5 19 H 13.5"
            stroke="var(--cursor-fill)"
            strokeWidth="1.65"
            strokeLinecap="square"
          />
          {/* Tiny center reference mark in accent for instant eye tracking */}
          <rect
            x="8.6"
            y="10.25"
            width="2.8"
            height="1.5"
            rx="0.4"
            fill="var(--accent)"
          />
        </svg>
      );

    case "crosshair":
      return (
        <svg
          width={size ?? 24}
          height={size ?? 24}
          viewBox="0 0 24 24"
          fill="none"
          shapeRendering="geometricPrecision"
        >
          <path
            d="M 12 2.5 V 9 M 12 15 V 21.5 M 2.5 12 H 9 M 15 12 H 21.5"
            stroke="var(--cursor-stroke)"
            strokeWidth="3.6"
            strokeLinecap="square"
          />
          <path
            d="M 12 2.8 V 8.8 M 12 15.2 V 21.2 M 2.8 12 H 8.8 M 15.2 12 H 21.2"
            stroke="var(--cursor-fill)"
            strokeWidth="1.4"
            strokeLinecap="square"
          />
          <circle
            cx="12"
            cy="12"
            r="1.4"
            fill="var(--accent)"
            stroke="var(--cursor-stroke)"
            strokeWidth="1"
            paintOrder="stroke fill"
          />
        </svg>
      );

    case "cell":
      return (
        <svg
          width={size ?? 20}
          height={size ?? 20}
          viewBox="0 0 20 20"
          fill="none"
          shapeRendering="geometricPrecision"
        >
          <path
            d="M 8.5 3 H 11.5 V 8.5 H 17 V 11.5 H 11.5 V 17 H 8.5 V 11.5 H 3 V 8.5 H 8.5 Z"
            fill="var(--cursor-fill)"
            stroke="var(--cursor-stroke)"
            strokeWidth="2.4"
            strokeLinejoin="miter"
            paintOrder="stroke fill"
          />
        </svg>
      );

    case "grab":
      return (
        <svg
          width={size ?? 22}
          height={size ?? 22}
          viewBox="0 0 22 22"
          fill="none"
          shapeRendering="geometricPrecision"
        >
          <path
            d="M 6.5 11.2 V 6.4 C 6.5 5.6 7.1 5.1 7.8 5.1 C 8.5 5.1 9.1 5.6 9.1 6.4 V 9.4 V 4.8 C 9.1 4 9.7 3.5 10.4 3.5 C 11.1 3.5 11.7 4 11.7 4.8 V 9.4 V 5.4 C 11.7 4.6 12.3 4.1 13 4.1 C 13.7 4.1 14.3 4.6 14.3 5.4 V 9.8 V 7.2 C 14.3 6.5 14.8 6 15.5 6 C 16.2 6 16.8 6.5 16.8 7.3 V 13.2 C 16.8 16.1 15.1 18.2 12.8 18.2 H 9.5 C 7.7 18.2 6.6 17.2 5.6 15.5 L 3.8 12.4 C 3.3 11.6 3.6 10.7 4.3 10.3 C 5 9.9 5.8 10.2 6.2 10.9 Z"
            fill="var(--cursor-fill)"
            stroke="var(--cursor-stroke)"
            strokeWidth="2.5"
            strokeLinejoin="round"
            paintOrder="stroke fill"
          />
        </svg>
      );

    case "grabbing":
      return (
        <svg
          width={size ?? 22}
          height={size ?? 22}
          viewBox="0 0 22 22"
          fill="none"
          shapeRendering="geometricPrecision"
        >
          <path
            d="M 6.3 10.5 C 6.3 9.2 7 8.4 8 8.4 C 8.7 8.4 9.2 8.8 9.4 9.2 C 9.6 8.3 10.3 7.8 11.1 7.8 C 11.9 7.8 12.5 8.3 12.7 9 C 13 8.3 13.6 8 14.3 8 C 15.2 8 15.8 8.6 15.9 9.5 C 16.5 9.3 17.2 9.8 17.2 10.8 V 13.4 C 17.2 16.1 15.4 18 13.1 18 H 9.5 C 7.5 18 6.2 16.9 5.3 15.2 L 4.1 12.8 C 3.7 11.9 4.1 11 4.9 10.7 C 5.5 10.5 6 10.7 6.3 11.1 Z"
            fill="var(--cursor-fill)"
            stroke="var(--cursor-stroke)"
            strokeWidth="2.5"
            strokeLinejoin="round"
            paintOrder="stroke fill"
          />
        </svg>
      );

    case "move":
      return (
        <svg
          width={size ?? 22}
          height={size ?? 22}
          viewBox="0 0 22 22"
          fill="none"
          shapeRendering="geometricPrecision"
        >
          <path
            d="M 11 2 L 8.2 5.2 H 10.1 V 10.1 H 5.2 V 8.2 L 2 11 L 5.2 13.8 V 11.9 H 10.1 V 16.8 H 8.2 L 11 20 L 13.8 16.8 H 11.9 V 11.9 H 16.8 V 13.8 L 20 11 L 16.8 8.2 V 10.1 H 11.9 V 5.2 H 13.8 Z"
            fill="var(--cursor-fill)"
            stroke="var(--cursor-stroke)"
            strokeWidth="2.3"
            strokeLinejoin="round"
            paintOrder="stroke fill"
          />
        </svg>
      );

    case "ew-resize":
    case "ns-resize":
    case "nwse-resize":
    case "nesw-resize": {
      const rot =
        kind === "ns-resize"
          ? 90
          : kind === "nwse-resize"
          ? 45
          : kind === "nesw-resize"
          ? -45
          : 0;
      return (
        <svg
          width={size ?? 24}
          height={size ?? 24}
          viewBox="0 0 24 24"
          fill="none"
          shapeRendering="geometricPrecision"
        >
          <g transform={rot ? `rotate(${rot} 12 12)` : undefined}>
            <path
              d="M 3 12 L 7.4 8.3 V 10.8 H 16.6 V 8.3 L 21 12 L 16.6 15.7 V 13.2 H 7.4 V 15.7 Z"
              fill="var(--cursor-fill)"
              stroke="var(--cursor-stroke)"
              strokeWidth="2.5"
              strokeLinejoin="round"
              paintOrder="stroke fill"
            />
          </g>
        </svg>
      );
    }

    case "not-allowed":
      return (
        <svg
          width={size ?? 20}
          height={size ?? 20}
          viewBox="0 0 20 20"
          fill="none"
          shapeRendering="geometricPrecision"
        >
          <circle
            cx="10"
            cy="10"
            r="6.5"
            stroke="var(--cursor-stroke)"
            strokeWidth="4"
          />
          <path
            d="M 5.6 5.6 L 14.4 14.4"
            stroke="var(--cursor-stroke)"
            strokeWidth="4"
            strokeLinecap="round"
          />
          <circle
            cx="10"
            cy="10"
            r="6.5"
            stroke="var(--accent)"
            strokeWidth="1.8"
          />
          <path
            d="M 5.6 5.6 L 14.4 14.4"
            stroke="var(--accent)"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      );

    case "zoom-in":
    case "zoom-out":
      return (
        <svg
          width={size ?? 22}
          height={size ?? 22}
          viewBox="0 0 22 22"
          fill="none"
          shapeRendering="geometricPrecision"
        >
          <circle
            cx="9.5"
            cy="9.5"
            r="6"
            fill="var(--cursor-stroke)"
            fillOpacity="0.88"
            stroke="var(--cursor-fill)"
            strokeWidth="1.8"
          />
          <path
            d="M 14 14 L 19 19"
            stroke="var(--cursor-stroke)"
            strokeWidth="4"
            strokeLinecap="round"
          />
          <path
            d="M 14 14 L 19 19"
            stroke="var(--cursor-fill)"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d={
              kind === "zoom-in"
                ? "M 7 9.5 H 12 M 9.5 7 V 12"
                : "M 7 9.5 H 12"
            }
            stroke="var(--cursor-fill)"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      );
  }
}
