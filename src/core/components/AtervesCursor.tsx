import { createPortal } from "react-dom";
import type { CursorMode } from "../theme";
import { AtervesCursorGlyph } from "./cursor/CursorGlyph";
import {
  computeCursorScale,
  getCursorHotspot,
  type CursorKind,
} from "./cursor/cursorResolution";
import { usePointerTracking } from "./cursor/usePointerTracking";

export type { CursorKind };
export { AtervesCursorGlyph };

interface AtervesCursorProps {
  mode: CursorMode;
  overrideCursor?: CursorKind | null;
}

export function AtervesCursor({
  mode,
  overrideCursor = null,
}: AtervesCursorProps) {
  const enabled = mode !== "system";
  const { rootRef, portalTarget, kind, pressed } = usePointerTracking(enabled);

  if (!enabled) return null;

  const effectiveKind = overrideCursor ?? kind;
  const hot = getCursorHotspot(effectiveKind);
  const totalScale = computeCursorScale(mode, effectiveKind, pressed);

  return createPortal(
    <div ref={rootRef} aria-hidden="true" className="aterves-cursor-root">
      <div
        className="aterves-cursor-glyph"
        style={{
          transform: `scale(${totalScale}) translate(${-hot.x}px, ${-hot.y}px)`,
        }}
      >
        <AtervesCursorGlyph kind={effectiveKind} />
      </div>
    </div>,
    portalTarget
  );
}
