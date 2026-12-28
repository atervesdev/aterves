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
import { updateMoodboardItem } from "../api";
import { snapValue } from "../canvasHelpers";
import type { ResizeCorner } from "../MoodboardCanvasItem";
import {
  getRotatedItemBounds,
  normalizeDegrees,
  parseItemMeta,
  patchItemMeta,
  type MoodboardTool,
} from "../types";

interface HistoryController {
  push: (entry: {
    label: string;
    undo: () => void | Promise<void>;
    redo: () => void | Promise<void>;
  }) => void;
}

interface UseCanvasTransformsOptions {
  effectiveTool: MoodboardTool;
  snapToGrid: boolean;
  editingItemId: string | null;
  setEditingItemId: Dispatch<SetStateAction<string | null>>;
  itemsRef: RefObject<MoodboardItem[]>;
  setItems: Dispatch<SetStateAction<MoodboardItem[]>>;
  selectedIdsRef: RefObject<string[]>;
  itemSelection: MultiSelectController<string>;
  zoomRef: RefObject<number>;
  clientToCanvas: (cx: number, cy: number) => { x: number; y: number };
  onDismissContextMenu: () => void;
  history: HistoryController;
}

export function useCanvasTransforms({
  effectiveTool,
  snapToGrid,
  editingItemId,
  setEditingItemId,
  itemsRef,
  setItems,
  selectedIdsRef,
  itemSelection,
  zoomRef,
  clientToCanvas,
  onDismissContextMenu,
  history,
}: UseCanvasTransformsOptions) {
  const [isInteractingItem, setIsInteractingItem] = useState(false);
  const [rotatingAngleHud, setRotatingAngleHud] = useState<{
    deg: number;
    x: number;
    y: number;
  } | null>(null);

  const handleItemPointerDown = useCallback(
    (item: MoodboardItem, e: ReactPointerEvent) => {
      if (e.button !== 0 || effectiveTool !== "select") return;
      e.stopPropagation();
      onDismissContextMenu();
      if (editingItemId && editingItemId !== item.id) setEditingItemId(null);

      if (e.ctrlKey || e.metaKey || e.shiftKey) {
        itemSelection.toggleKey(item.id);
        return;
      }

      const alreadySelected = itemSelection.isSelected(item.id);
      const activeSelectionIds =
        alreadySelected && selectedIdsRef.current.length > 1
          ? [...selectedIdsRef.current]
          : (itemSelection.selectOne(item.id), [item.id]);

      const activeSet = new Set(activeSelectionIds);
      const movableItems = itemsRef.current.filter(
        (it) => activeSet.has(it.id) && !parseItemMeta(it.metaJson).locked
      );
      if (movableItems.length === 0) return;

      const startX = e.clientX;
      const startY = e.clientY;
      const origins = new Map<string, { x: number; y: number }>();
      for (const it of movableItems) origins.set(it.id, { x: it.x, y: it.y });
      const primaryOrigin = origins.get(item.id) ?? { x: item.x, y: item.y };

      let moved = false;
      setIsInteractingItem(true);

      const onMove = (ev: PointerEvent) => {
        if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 3) return;
        moved = true;
        const z = zoomRef.current;
        const rawDx = (ev.clientX - startX) / z;
        const rawDy = (ev.clientY - startY) / z;
        const dx = snapToGrid ? snapValue(primaryOrigin.x + rawDx, true) - primaryOrigin.x : rawDx;
        const dy = snapToGrid ? snapValue(primaryOrigin.y + rawDy, true) - primaryOrigin.y : rawDy;
        setItems((prev) =>
          prev.map((it) => {
            const orig = origins.get(it.id);
            return orig ? { ...it, x: orig.x + dx, y: orig.y + dy } : it;
          })
        );
      };

      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        setIsInteractingItem(false);
        if (!moved) {
          if (alreadySelected && activeSelectionIds.length > 1) itemSelection.selectOne(item.id);
          return;
        }
        const finals = new Map<string, { x: number; y: number }>();
        for (const id of origins.keys()) {
          const cur = itemsRef.current.find((it) => it.id === id);
          if (cur) {
            finals.set(id, { x: cur.x, y: cur.y });
            void updateMoodboardItem(id, { x: cur.x, y: cur.y }).catch(console.error);
          }
        }
        const applyPositions = (map: Map<string, { x: number; y: number }>) => {
          setItems((prev) => prev.map((it) => (map.has(it.id) ? { ...it, ...map.get(it.id)! } : it)));
          for (const [id, p] of map.entries()) void updateMoodboardItem(id, { x: p.x, y: p.y }).catch(console.error);
        };
        history.push({
          label: finals.size > 1 ? `Move ${finals.size} items` : "Move item",
          undo: () => applyPositions(origins),
          redo: () => applyPositions(finals),
        });
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },
    [effectiveTool, editingItemId, history, itemSelection, itemsRef, onDismissContextMenu, selectedIdsRef, setEditingItemId, setItems, snapToGrid, zoomRef]
  );

  const startItemResize = useCallback(
    (item: MoodboardItem, corner: ResizeCorner, e: ReactPointerEvent) => {
      if (e.button !== 0 || effectiveTool !== "select") return;
      if (parseItemMeta(item.metaJson).locked) return;
      e.stopPropagation();
      e.preventDefault();
      itemSelection.selectOne(item.id);
      setIsInteractingItem(true);

      const startX = e.clientX;
      const startY = e.clientY;
      const orig = { x: item.x, y: item.y, width: item.width, height: item.height };
      const minW = item.kind === "draw" || item.kind === "shape" || item.kind === "text" ? 24 : 80;
      const minH = item.kind === "draw" || item.kind === "shape" || item.kind === "text" ? 24 : 60;
      const naturalAspect = orig.height > 0 ? orig.width / orig.height : 1;
      const rotation = parseItemMeta(item.metaJson).rotation ?? 0;
      const rad = (rotation * Math.PI) / 180;
      const cosR = Math.cos(rad);
      const sinR = Math.sin(rad);
      const sx = corner === "nw" || corner === "sw" ? -1 : 1;
      const sy = corner === "nw" || corner === "ne" ? -1 : 1;
      const origCx = orig.x + orig.width / 2;
      const origCy = orig.y + orig.height / 2;
      let latest = { ...orig };

      const onMove = (ev: PointerEvent) => {
        const z = zoomRef.current;
        const dx = (ev.clientX - startX) / z;
        const dy = (ev.clientY - startY) / z;
        const lockAspect = item.kind === "image" || ev.shiftKey;
        const localDx = dx * cosR + dy * sinR;
        const localDy = -dx * sinR + dy * cosR;
        let nw = Math.max(minW, orig.width + sx * localDx);
        let nh = lockAspect ? Math.max(minH, nw / naturalAspect) : Math.max(minH, orig.height + sy * localDy);
        if (snapToGrid && !lockAspect && !rotation) {
          nw = Math.max(minW, snapValue(nw, true));
          nh = Math.max(minH, snapValue(nh, true));
        }
        const lcx = (sx * (nw - orig.width)) / 2;
        const lcy = (sy * (nh - orig.height)) / 2;
        const nx = origCx + (lcx * cosR - lcy * sinR) - nw / 2;
        const ny = origCy + (lcx * sinR + lcy * cosR) - nh / 2;
        latest = { x: nx, y: ny, width: nw, height: nh };
        setItems((prev) => prev.map((it) => (it.id === item.id ? { ...it, ...latest } : it)));
      };

      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        setIsInteractingItem(false);
        if (latest.x === orig.x && latest.y === orig.y && latest.width === orig.width && latest.height === orig.height) return;
        const finalBounds = { ...latest };
        void updateMoodboardItem(item.id, finalBounds).catch(console.error);
        history.push({
          label: "Resize item",
          undo: () => {
            setItems((prev) => prev.map((it) => (it.id === item.id ? { ...it, ...orig } : it)));
            void updateMoodboardItem(item.id, orig).catch(console.error);
          },
          redo: () => {
            setItems((prev) => prev.map((it) => (it.id === item.id ? { ...it, ...finalBounds } : it)));
            void updateMoodboardItem(item.id, finalBounds).catch(console.error);
          },
        });
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },
    [effectiveTool, history, itemSelection, setItems, snapToGrid, zoomRef]
  );

  const startGroupResize = useCallback(
    (corner: ResizeCorner, e: ReactPointerEvent) => {
      if (e.button !== 0 || effectiveTool !== "select") return;
      const idSet = new Set(selectedIdsRef.current);
      const targets = itemsRef.current.filter((it) => idSet.has(it.id) && !parseItemMeta(it.metaJson).locked);
      if (targets.length < 2) return;
      e.stopPropagation();
      e.preventDefault();
      setIsInteractingItem(true);

      let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
      let minItemDim = Infinity;
      const origins = new Map<string, { x: number; y: number; width: number; height: number; metaJson: string; kind: MoodboardItem["kind"]; origFontSize?: number; origStrokeWidth?: number }>();
      for (const it of targets) {
        minX = Math.min(minX, it.x); minY = Math.min(minY, it.y);
        maxX = Math.max(maxX, it.x + it.width); maxY = Math.max(maxY, it.y + it.height);
        minItemDim = Math.min(minItemDim, it.width, it.height);
        const meta = parseItemMeta(it.metaJson);
        origins.set(it.id, {
          x: it.x, y: it.y, width: it.width, height: it.height, metaJson: it.metaJson, kind: it.kind,
          origFontSize: it.kind === "text" ? (meta.fontSize ?? 18) : undefined,
          origStrokeWidth: it.kind === "draw" || it.kind === "shape" ? (meta.strokeWidth ?? (it.kind === "draw" ? 4 : 2.5)) : undefined,
        });
      }
      const origBoxW = Math.max(1, maxX - minX);
      const origBoxH = Math.max(1, maxY - minY);
      const anchorX = corner === "nw" || corner === "sw" ? maxX : minX;
      const anchorY = corner === "nw" || corner === "ne" ? maxY : minY;
      const signX = corner === "nw" || corner === "sw" ? -1 : 1;
      const signY = corner === "nw" || corner === "ne" ? -1 : 1;
      const minScale = Math.max(0.08, Math.min(0.5, 16 / Math.max(16, minItemDim)));
      const startClientX = e.clientX;
      const startClientY = e.clientY;
      let changed = false;

      const onMove = (ev: PointerEvent) => {
        const z = zoomRef.current;
        const rawScaleX = Math.max(minScale, Math.min(12, (origBoxW + signX * ((ev.clientX - startClientX) / z)) / origBoxW));
        const rawScaleY = Math.max(minScale, Math.min(12, (origBoxH + signY * ((ev.clientY - startClientY) / z)) / origBoxH));
        const uniform = Math.abs(rawScaleX - 1) >= Math.abs(rawScaleY - 1) ? rawScaleX : rawScaleY;
        const scaleX = ev.shiftKey ? rawScaleX : uniform;
        const scaleY = ev.shiftKey ? rawScaleY : uniform;
        const avgScale = (scaleX + scaleY) / 2;
        changed = true;
        setItems((prev) =>
          prev.map((it) => {
            const orig = origins.get(it.id);
            if (!orig) return it;
            let nextMeta = orig.metaJson;
            if (orig.kind === "text" && orig.origFontSize !== undefined) {
              nextMeta = patchItemMeta(orig.metaJson, { fontSize: Math.max(8, Math.min(160, Math.round(orig.origFontSize * avgScale))) });
            } else if ((orig.kind === "draw" || orig.kind === "shape") && orig.origStrokeWidth !== undefined) {
              nextMeta = patchItemMeta(orig.metaJson, { strokeWidth: Math.max(1, Math.min(72, Number((orig.origStrokeWidth * avgScale).toFixed(2)))) });
            }
            return {
              ...it,
              x: anchorX + (orig.x - anchorX) * scaleX,
              y: anchorY + (orig.y - anchorY) * scaleY,
              width: Math.max(16, orig.width * scaleX),
              height: Math.max(16, orig.height * scaleY),
              metaJson: nextMeta,
            };
          })
        );
      };

      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        setIsInteractingItem(false);
        if (!changed) return;
        const beforeMap = new Map<string, { x: number; y: number; width: number; height: number; metaJson: string }>();
        const afterMap = new Map<string, { x: number; y: number; width: number; height: number; metaJson: string }>();
        for (const [id, orig] of origins.entries()) {
          const cur = itemsRef.current.find((it) => it.id === id);
          if (!cur) continue;
          beforeMap.set(id, { x: orig.x, y: orig.y, width: orig.width, height: orig.height, metaJson: orig.metaJson });
          afterMap.set(id, { x: cur.x, y: cur.y, width: cur.width, height: cur.height, metaJson: cur.metaJson });
          void updateMoodboardItem(id, afterMap.get(id)!).catch(console.error);
        }
        const applyGroupMap = (map: typeof beforeMap) => {
          setItems((prev) => prev.map((it) => (map.has(it.id) ? { ...it, ...map.get(it.id)! } : it)));
          for (const [id, s] of map.entries()) void updateMoodboardItem(id, s).catch(console.error);
        };
        history.push({ label: `Scale ${afterMap.size} items`, undo: () => applyGroupMap(beforeMap), redo: () => applyGroupMap(afterMap) });
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },
    [effectiveTool, history, itemsRef, selectedIdsRef, setItems, zoomRef]
  );

  const startItemRotate = useCallback(
    (item: MoodboardItem, e: ReactPointerEvent) => {
      if (e.button !== 0 || effectiveTool !== "select") return;
      const origMeta = parseItemMeta(item.metaJson);
      if (origMeta.locked) return;
      e.stopPropagation();
      e.preventDefault();
      itemSelection.selectOne(item.id);
      setIsInteractingItem(true);

      const cx = item.x + item.width / 2;
      const cy = item.y + item.height / 2;
      const startW = clientToCanvas(e.clientX, e.clientY);
      const startAngle = (Math.atan2(startW.y - cy, startW.x - cx) * 180) / Math.PI;
      const origRot = origMeta.rotation ?? 0;
      const origMetaJson = item.metaJson;
      let latestRot = origRot;
      let latestMetaJson = origMetaJson;
      setRotatingAngleHud({ deg: Math.round(origRot), x: e.clientX, y: e.clientY });

      const onMove = (ev: PointerEvent) => {
        const curW = clientToCanvas(ev.clientX, ev.clientY);
        let nextRot = normalizeDegrees(origRot + ((Math.atan2(curW.y - cy, curW.x - cx) * 180) / Math.PI - startAngle));
        if (ev.shiftKey) nextRot = normalizeDegrees(Math.round(nextRot / 15) * 15);
        else {
          for (const c of [0, 90, -90, 180, -180]) if (Math.abs(nextRot - c) <= 2.5) { nextRot = c === -180 ? 180 : c; break; }
          nextRot = Number(nextRot.toFixed(1));
        }
        latestRot = nextRot;
        latestMetaJson = patchItemMeta(origMetaJson, { rotation: nextRot });
        setRotatingAngleHud({ deg: Math.round(nextRot), x: ev.clientX, y: ev.clientY });
        setItems((prev) => prev.map((it) => (it.id === item.id ? { ...it, metaJson: latestMetaJson } : it)));
      };

      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        setIsInteractingItem(false);
        setRotatingAngleHud(null);
        if (latestRot === origRot) return;
        const finalMeta = latestMetaJson;
        void updateMoodboardItem(item.id, { metaJson: finalMeta }).catch(console.error);
        history.push({
          label: "Rotate item",
          undo: () => {
            setItems((prev) => prev.map((it) => (it.id === item.id ? { ...it, metaJson: origMetaJson } : it)));
            void updateMoodboardItem(item.id, { metaJson: origMetaJson }).catch(console.error);
          },
          redo: () => {
            setItems((prev) => prev.map((it) => (it.id === item.id ? { ...it, metaJson: finalMeta } : it)));
            void updateMoodboardItem(item.id, { metaJson: finalMeta }).catch(console.error);
          },
        });
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },
    [clientToCanvas, effectiveTool, history, itemSelection, setItems]
  );

  const startGroupRotate = useCallback(
    (e: ReactPointerEvent) => {
      if (e.button !== 0 || effectiveTool !== "select") return;
      const idSet = new Set(selectedIdsRef.current);
      const targets = itemsRef.current.filter((it) => idSet.has(it.id) && !parseItemMeta(it.metaJson).locked);
      if (targets.length < 2) return;
      e.stopPropagation();
      e.preventDefault();
      setIsInteractingItem(true);

      let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
      for (const it of targets) {
        const b = getRotatedItemBounds(it);
        minX = Math.min(minX, b.minX); minY = Math.min(minY, b.minY);
        maxX = Math.max(maxX, b.maxX); maxY = Math.max(maxY, b.maxY);
      }
      const groupCx = (minX + maxX) / 2;
      const groupCy = (minY + maxY) / 2;
      const startW = clientToCanvas(e.clientX, e.clientY);
      const startAngle = (Math.atan2(startW.y - groupCy, startW.x - groupCx) * 180) / Math.PI;
      const origins = new Map(targets.map((it) => [it.id, { x: it.x, y: it.y, width: it.width, height: it.height, rot: parseItemMeta(it.metaJson).rotation ?? 0, metaJson: it.metaJson }]));
      let latestDelta = 0;
      setRotatingAngleHud({ deg: 0, x: e.clientX, y: e.clientY });

      const onMove = (ev: PointerEvent) => {
        const curW = clientToCanvas(ev.clientX, ev.clientY);
        let deltaDeg = normalizeDegrees((Math.atan2(curW.y - groupCy, curW.x - groupCx) * 180) / Math.PI - startAngle);
        if (ev.shiftKey) deltaDeg = Math.round(deltaDeg / 15) * 15;
        else {
          for (const c of [0, 90, -90, 180, -180]) if (Math.abs(deltaDeg - c) <= 2.5) { deltaDeg = c === -180 ? 180 : c; break; }
          deltaDeg = Number(deltaDeg.toFixed(1));
        }
        latestDelta = deltaDeg;
        const rad = (deltaDeg * Math.PI) / 180;
        const cosA = Math.cos(rad); const sinA = Math.sin(rad);
        setRotatingAngleHud({ deg: Math.round(deltaDeg), x: ev.clientX, y: ev.clientY });
        setItems((prev) =>
          prev.map((it) => {
            const orig = origins.get(it.id);
            if (!orig) return it;
            const rx = orig.x + orig.width / 2 - groupCx;
            const ry = orig.y + orig.height / 2 - groupCy;
            return {
              ...it,
              x: groupCx + rx * cosA - ry * sinA - orig.width / 2,
              y: groupCy + rx * sinA + ry * cosA - orig.height / 2,
              metaJson: patchItemMeta(orig.metaJson, { rotation: normalizeDegrees(orig.rot + deltaDeg) }),
            };
          })
        );
      };

      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        setIsInteractingItem(false);
        setRotatingAngleHud(null);
        if (latestDelta === 0) return;
        const beforeMap = new Map<string, { x: number; y: number; metaJson: string }>();
        const afterMap = new Map<string, { x: number; y: number; metaJson: string }>();
        for (const [id, orig] of origins.entries()) {
          const cur = itemsRef.current.find((it) => it.id === id);
          if (!cur) continue;
          beforeMap.set(id, { x: orig.x, y: orig.y, metaJson: orig.metaJson });
          afterMap.set(id, { x: cur.x, y: cur.y, metaJson: cur.metaJson });
          void updateMoodboardItem(id, afterMap.get(id)!).catch(console.error);
        }
        const applyMap = (map: typeof beforeMap) => {
          setItems((prev) => prev.map((it) => (map.has(it.id) ? { ...it, ...map.get(it.id)! } : it)));
          for (const [id, s] of map.entries()) void updateMoodboardItem(id, s).catch(console.error);
        };
        history.push({ label: `Rotate ${afterMap.size} items`, undo: () => applyMap(beforeMap), redo: () => applyMap(afterMap) });
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },
    [clientToCanvas, effectiveTool, history, itemsRef, selectedIdsRef, setItems]
  );

  const rotateSelectedBy = useCallback(
    (deltaDeg: number) => {
      const idSet = new Set(selectedIdsRef.current);
      const targets = itemsRef.current.filter((it) => idSet.has(it.id) && !parseItemMeta(it.metaJson).locked);
      if (targets.length === 0) return;
      const beforeMap = new Map<string, { x: number; y: number; metaJson: string }>();
      const afterMap = new Map<string, { x: number; y: number; metaJson: string }>();
      if (targets.length === 1) {
        const it = targets[0];
        beforeMap.set(it.id, { x: it.x, y: it.y, metaJson: it.metaJson });
        afterMap.set(it.id, { x: it.x, y: it.y, metaJson: patchItemMeta(it.metaJson, { rotation: normalizeDegrees((parseItemMeta(it.metaJson).rotation ?? 0) + deltaDeg) }) });
      } else {
        let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
        for (const it of targets) { const b = getRotatedItemBounds(it); minX = Math.min(minX, b.minX); minY = Math.min(minY, b.minY); maxX = Math.max(maxX, b.maxX); maxY = Math.max(maxY, b.maxY); }
        const gcx = (minX + maxX) / 2; const gcy = (minY + maxY) / 2;
        const rad = (deltaDeg * Math.PI) / 180; const cosA = Math.cos(rad); const sinA = Math.sin(rad);
        for (const it of targets) {
          const rx = it.x + it.width / 2 - gcx; const ry = it.y + it.height / 2 - gcy;
          beforeMap.set(it.id, { x: it.x, y: it.y, metaJson: it.metaJson });
          afterMap.set(it.id, {
            x: gcx + rx * cosA - ry * sinA - it.width / 2,
            y: gcy + rx * sinA + ry * cosA - it.height / 2,
            metaJson: patchItemMeta(it.metaJson, { rotation: normalizeDegrees((parseItemMeta(it.metaJson).rotation ?? 0) + deltaDeg) }),
          });
        }
      }
      const applyMap = (map: typeof beforeMap) => {
        setItems((prev) => prev.map((it) => (map.has(it.id) ? { ...it, ...map.get(it.id)! } : it)));
        for (const [id, s] of map.entries()) void updateMoodboardItem(id, s).catch(console.error);
      };
      applyMap(afterMap);
      history.push({ label: `Rotate ${deltaDeg > 0 ? "+" : ""}${deltaDeg}°`, undo: () => applyMap(beforeMap), redo: () => applyMap(afterMap) });
    },
    [history, itemsRef, selectedIdsRef, setItems]
  );

  const resetRotationForItems = useCallback(
    (targetIds: string[]) => {
      const idSet = new Set(targetIds);
      const targets = itemsRef.current.filter((it) => idSet.has(it.id) && !parseItemMeta(it.metaJson).locked && Math.abs(parseItemMeta(it.metaJson).rotation ?? 0) > 0.01);
      if (targets.length === 0) return;
      const beforeMap = new Map(targets.map((it) => [it.id, it.metaJson]));
      const afterMap = new Map(targets.map((it) => [it.id, patchItemMeta(it.metaJson, { rotation: 0 })]));
      const applyMeta = (map: Map<string, string>) => {
        setItems((prev) => prev.map((it) => (map.has(it.id) ? { ...it, metaJson: map.get(it.id)! } : it)));
        for (const [id, metaJson] of map.entries()) void updateMoodboardItem(id, { metaJson }).catch(console.error);
      };
      applyMeta(afterMap);
      history.push({ label: "Reset rotation", undo: () => applyMeta(beforeMap), redo: () => applyMeta(afterMap) });
    },
    [history, itemsRef, setItems]
  );

  return {
    isInteractingItem,
    rotatingAngleHud,
    handleItemPointerDown,
    startItemResize,
    startGroupResize,
    startItemRotate,
    startGroupRotate,
    rotateSelectedBy,
    resetRotationForItems,
  };
}
