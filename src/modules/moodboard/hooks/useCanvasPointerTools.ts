import {
  useCallback,
  useState,
  type Dispatch,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  type SetStateAction,
} from "react";
import type { MoodboardItem } from "../../../core/types";
import type { MultiSelectController } from "../../../core/hooks/useMultiSelect";
import { setLastNoteColor } from "../../notes/colors";
import { deleteMoodboardItemPermanent } from "../api";
import {
  snapValue,
  type ActiveShapePreview,
  type ActiveStrokePreview,
  type MarqueeBox,
} from "../canvasHelpers";
import { computeStrokeGeometry, pointHitsDrawItem, type WorldPoint } from "../drawing";
import {
  getRotatedItemBounds,
  parseItemMeta,
  type MoodboardItemMeta,
  type MoodboardTool,
  type ShapeKind,
} from "../types";

interface UseCanvasPointerToolsOptions {
  canvasRef: RefObject<HTMLDivElement | null>;
  effectiveTool: MoodboardTool;
  setTool: Dispatch<SetStateAction<MoodboardTool>>;
  snapToGrid: boolean;
  penColor: string;
  penSize: number;
  markerColor: string;
  markerSize: number;
  noteColor: string;
  textColor: string;
  textSize: number;
  shapeKind: ShapeKind;
  shapeColor: string;
  shapeFilled: boolean;
  shapeStrokeWidth: number;
  itemsRef: RefObject<MoodboardItem[]>;
  setItems: Dispatch<SetStateAction<MoodboardItem[]>>;
  selectedIdsRef: RefObject<string[]>;
  itemSelection: MultiSelectController<string>;
  zoomRef: RefObject<number>;
  clientToCanvas: (cx: number, cy: number) => { x: number; y: number };
  startPanDrag: (e: ReactPointerEvent<HTMLDivElement>) => void;
  setEditingItemId: Dispatch<SetStateAction<string | null>>;
  onDismissContextMenu: () => void;
  createCanvasItem: (
    kind: "text" | "note" | "link" | "draw" | "shape",
    params: { x: number; y: number; width?: number; height?: number; title?: string; content?: string; meta?: MoodboardItemMeta },
    options?: { selectAfter?: boolean; editAfter?: boolean; historyLabel?: string }
  ) => Promise<MoodboardItem | null>;
  restoreVectorOrTextItem: (snapshot: MoodboardItem) => Promise<void>;
  removeItemPermanent: (itemId: string) => Promise<void>;
  onItemsChanged: () => void;
  history: { push: (entry: { label: string; undo: () => void | Promise<void>; redo: () => void | Promise<void> }) => void };
}

export function useCanvasPointerTools(opts: UseCanvasPointerToolsOptions) {
  const [marqueeBox, setMarqueeBox] = useState<MarqueeBox | null>(null);
  const [activeStroke, setActiveStroke] = useState<ActiveStrokePreview | null>(null);
  const [activeShape, setActiveShape] = useState<ActiveShapePreview | null>(null);

  const handleCanvasPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      opts.onDismissContextMenu();
      if (e.button === 1 || (e.button === 0 && opts.effectiveTool === "hand")) {
        opts.startPanDrag(e);
        return;
      }
      if (e.button !== 0) return;

      const worldStart = opts.clientToCanvas(e.clientX, e.clientY);

      if (opts.effectiveTool === "text") {
        e.preventDefault();
        void opts.createCanvasItem(
          "text",
          {
            x: snapValue(worldStart.x - 10, opts.snapToGrid),
            y: snapValue(worldStart.y - 16, opts.snapToGrid),
            width: 240,
            height: Math.max(40, Math.round(opts.textSize * 1.8)),
            content: "",
            meta: { textColor: opts.textColor, fontSize: opts.textSize },
          },
          { selectAfter: true, editAfter: true, historyLabel: "Add text" }
        );
        opts.setTool("select");
        return;
      }

      if (opts.effectiveTool === "note") {
        e.preventDefault();
        setLastNoteColor(opts.noteColor);
        void opts.createCanvasItem(
          "note",
          {
            x: snapValue(worldStart.x - 120, opts.snapToGrid),
            y: snapValue(worldStart.y - 90, opts.snapToGrid),
            width: 240,
            height: 180,
            title: "",
            content: "",
            meta: { noteColor: opts.noteColor },
          },
          { selectAfter: true, historyLabel: "Add sticky note" }
        );
        opts.setTool("select");
        return;
      }

      if (opts.effectiveTool === "pen" || opts.effectiveTool === "marker") {
        e.preventDefault();
        opts.setEditingItemId(null);
        opts.itemSelection.clearSelection();
        const isMarker = opts.effectiveTool === "marker";
        const strokeColor = isMarker ? opts.markerColor : opts.penColor;
        const strokeWidth = isMarker ? opts.markerSize : opts.penSize;
        const strokeOpacity = isMarker ? 0.42 : 1;
        const pts: WorldPoint[] = [worldStart];
        setActiveStroke({ points: pts, color: strokeColor, width: strokeWidth, opacity: strokeOpacity });

        const onMove = (ev: PointerEvent) => {
          const pt = opts.clientToCanvas(ev.clientX, ev.clientY);
          const last = pts[pts.length - 1];
          if (Math.hypot(pt.x - last.x, pt.y - last.y) >= 1.5 / opts.zoomRef.current) {
            pts.push(pt);
            setActiveStroke({ points: [...pts], color: strokeColor, width: strokeWidth, opacity: strokeOpacity });
          }
        };
        const onUp = () => {
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
          setActiveStroke(null);
          if (pts.length === 0) return;
          const geom = computeStrokeGeometry(pts, strokeWidth);
          void opts.createCanvasItem(
            "draw",
            {
              x: geom.x,
              y: geom.y,
              width: geom.width,
              height: geom.height,
              meta: { drawTool: isMarker ? "marker" : "pen", strokeColor, strokeWidth, strokeOpacity, pad: geom.pad, points: geom.normalizedPoints },
            },
            { selectAfter: false, historyLabel: isMarker ? "Marker stroke" : "Pen stroke" }
          );
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
        return;
      }

      if (opts.effectiveTool === "eraser") {
        e.preventDefault();
        opts.setEditingItemId(null);
        const erasedSnapshots: MoodboardItem[] = [];
        const erasedIds = new Set<string>();
        const sweepAt = (wx: number, wy: number) => {
          const hitRadius = 12 / opts.zoomRef.current;
          for (const it of opts.itemsRef.current) {
            if (it.kind !== "draw" || erasedIds.has(it.id)) continue;
            const meta = parseItemMeta(it.metaJson);
            if (meta.locked) continue;
            if (pointHitsDrawItem(wx, wy, it, meta, hitRadius)) {
              erasedIds.add(it.id);
              erasedSnapshots.push({ ...it });
            }
          }
          if (erasedIds.size > 0) opts.setItems((prev) => prev.filter((it) => !erasedIds.has(it.id)));
        };
        sweepAt(worldStart.x, worldStart.y);
        const onMove = (ev: PointerEvent) => {
          const pt = opts.clientToCanvas(ev.clientX, ev.clientY);
          sweepAt(pt.x, pt.y);
        };
        const onUp = () => {
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
          if (erasedSnapshots.length === 0) return;
          for (const snap of erasedSnapshots) void deleteMoodboardItemPermanent(snap.id).catch(console.error);
          opts.onItemsChanged();
          opts.history.push({
            label: erasedSnapshots.length > 1 ? `Erase ${erasedSnapshots.length} strokes` : "Erase stroke",
            undo: async () => { for (const snap of erasedSnapshots) await opts.restoreVectorOrTextItem(snap); },
            redo: async () => {
              const ids = new Set(erasedSnapshots.map((s) => s.id));
              opts.setItems((prev) => prev.filter((it) => !ids.has(it.id)));
              for (const snap of erasedSnapshots) await opts.removeItemPermanent(snap.id);
            },
          });
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
        return;
      }

      if (opts.effectiveTool === "shape") {
        e.preventDefault();
        opts.setEditingItemId(null);
        opts.itemSelection.clearSelection();
        const sx = snapValue(worldStart.x, opts.snapToGrid);
        const sy = snapValue(worldStart.y, opts.snapToGrid);
        let cx = sx; let cy = sy;
        setActiveShape({ startX: sx, startY: sy, curX: cx, curY: cy, kind: opts.shapeKind, color: opts.shapeColor, strokeWidth: opts.shapeStrokeWidth, filled: opts.shapeFilled });
        const onMove = (ev: PointerEvent) => {
          const pt = opts.clientToCanvas(ev.clientX, ev.clientY);
          cx = snapValue(pt.x, opts.snapToGrid);
          cy = snapValue(pt.y, opts.snapToGrid);
          setActiveShape({ startX: sx, startY: sy, curX: cx, curY: cy, kind: opts.shapeKind, color: opts.shapeColor, strokeWidth: opts.shapeStrokeWidth, filled: opts.shapeFilled });
        };
        const onUp = () => {
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
          setActiveShape(null);
          const dragDist = Math.hypot(cx - sx, cy - sy);
          void opts.createCanvasItem(
            "shape",
            {
              x: dragDist < 8 ? sx - 80 : Math.min(sx, cx),
              y: dragDist < 8 ? sy - 50 : Math.min(sy, cy),
              width: dragDist < 8 ? 160 : Math.max(24, Math.abs(cx - sx)),
              height: dragDist < 8 ? 100 : Math.max(24, Math.abs(cy - sy)),
              meta: {
                shapeKind: opts.shapeKind,
                strokeColor: opts.shapeColor,
                strokeWidth: opts.shapeStrokeWidth,
                fillColor: opts.shapeFilled ? (opts.shapeColor === "auto" ? "var(--accent)" : opts.shapeColor) : "transparent",
                flipX: dragDist >= 8 && cx < sx,
                flipY: dragDist >= 8 && cy < sy,
              },
            },
            { selectAfter: true, historyLabel: "Add shape" }
          );
          opts.setTool("select");
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
        return;
      }

      // Select mode marquee drag-select on empty canvas
      const targetEl = e.target as HTMLElement | null;
      if (e.target !== opts.canvasRef.current && targetEl?.dataset.canvasBg !== "true") return;
      e.preventDefault();
      opts.setEditingItemId(null);
      const additive = e.ctrlKey || e.metaKey || e.shiftKey;
      const initialIds = [...opts.selectedIdsRef.current];
      const startClientX = e.clientX;
      const startClientY = e.clientY;
      let marqueeActive = false;
      if (!additive) opts.itemSelection.clearSelection();

      const onMove = (ev: PointerEvent) => {
        if (!marqueeActive && Math.hypot(ev.clientX - startClientX, ev.clientY - startClientY) < 4) return;
        marqueeActive = true;
        const curW = opts.clientToCanvas(ev.clientX, ev.clientY);
        const box: MarqueeBox = {
          x: Math.min(worldStart.x, curW.x),
          y: Math.min(worldStart.y, curW.y),
          width: Math.abs(curW.x - worldStart.x),
          height: Math.abs(curW.y - worldStart.y),
        };
        setMarqueeBox(box);
        const hits: string[] = [];
        for (const it of opts.itemsRef.current) {
          if (parseItemMeta(it.metaJson).locked) continue;
          const b = getRotatedItemBounds(it);
          if (!(b.maxX < box.x || b.minX > box.x + box.width || b.maxY < box.y || b.minY > box.y + box.height)) hits.push(it.id);
        }
        opts.itemSelection.setSelection(additive ? [...initialIds, ...hits] : hits);
      };
      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        setMarqueeBox(null);
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },
    [opts]
  );

  return { marqueeBox, activeStroke, activeShape, handleCanvasPointerDown };
}
