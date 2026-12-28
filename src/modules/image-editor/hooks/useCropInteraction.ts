import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CropRect } from "../api";
import { detectAutoTrim } from "../autoTrim";
import {
  applyCropHandleDrag,
  computeAspectPresetCrop,
  computeCropDrawRect,
  computeCropPercent,
  cropToTrimEdges,
  trimEdgesToCrop,
  type CropDragMode,
  type ToolTab,
  type TrimEdges,
} from "../cropMath";

interface UseCropInteractionOptions {
  tool: ToolTab;
  itemPath: string;
  natSize: { w: number; h: number };
  imgRef: React.RefObject<HTMLImageElement | null>;
}

export function useCropInteraction({
  tool,
  itemPath,
  natSize,
  imgRef,
}: UseCropInteractionOptions) {
  const [crop, setCrop] = useState<CropRect | null>(null);
  const [aspectLock, setAspectLock] = useState<number | null>(null);
  const [trimTolerance, setTrimTolerance] = useState(22);
  const [manualTrim, setManualTrim] = useState<TrimEdges>({ t: 0, r: 0, b: 0, l: 0 });
  const [activeCropDrag, setActiveCropDrag] = useState<CropDragMode | null>(null);

  const cropDragRef = useRef<{
    mode: CropDragMode;
    startClientX: number;
    startClientY: number;
    startCrop: CropRect;
    imgRect: DOMRect;
    originNat?: { x: number; y: number };
  } | null>(null);

  useEffect(() => {
    setCrop(null);
    setManualTrim({ t: 0, r: 0, b: 0, l: 0 });
  }, [itemPath]);

  useEffect(() => {
    if (tool === "crop" && !crop && natSize.w > 0 && natSize.h > 0) {
      setCrop({ x: 0, y: 0, w: natSize.w, h: natSize.h });
    }
  }, [tool, crop, natSize.w, natSize.h]);

  const effectiveCrop = useMemo(() => {
    if (!crop || !natSize.w || !natSize.h) return null;
    if (crop.x === 0 && crop.y === 0 && crop.w === natSize.w && crop.h === natSize.h) {
      return null;
    }
    return crop;
  }, [crop, natSize.w, natSize.h]);

  const syncCropAndTrim = useCallback(
    (next: CropRect) => {
      setCrop(next);
      if (natSize.w > 0 && natSize.h > 0) {
        setManualTrim(cropToTrimEdges(next, natSize.w, natSize.h));
      }
    },
    [natSize.w, natSize.h]
  );

  const handleAutoTrim = () => {
    const el = imgRef.current;
    if (!el) return;
    const rect = detectAutoTrim(el, trimTolerance);
    if (rect) syncCropAndTrim(rect);
  };

  const applyManualTrim = (next: TrimEdges) => {
    setManualTrim(next);
    setCrop(trimEdgesToCrop(next, natSize.w, natSize.h));
  };

  const applyAspectPreset = (ratio: number | null) => {
    setAspectLock(ratio);
    if (!ratio || !natSize.w || !natSize.h) return;
    setCrop(computeAspectPresetCrop(ratio, natSize.w, natSize.h));
  };

  const resetCrop = () => {
    setCrop(null);
    setManualTrim({ t: 0, r: 0, b: 0, l: 0 });
  };

  const startCropDrag = (mode: CropDragMode, e: React.PointerEvent) => {
    if (tool !== "crop" || e.button !== 0) return;
    const el = imgRef.current;
    if (!el || !natSize.w || !natSize.h) return;
    e.stopPropagation();
    e.preventDefault();

    const imgRect = el.getBoundingClientRect();
    const baseCrop = crop ?? { x: 0, y: 0, w: natSize.w, h: natSize.h };
    const nx = Math.round(
      Math.max(0, Math.min(1, (e.clientX - imgRect.left) / imgRect.width)) * natSize.w
    );
    const ny = Math.round(
      Math.max(0, Math.min(1, (e.clientY - imgRect.top) / imgRect.height)) * natSize.h
    );

    cropDragRef.current = {
      mode,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startCrop: baseCrop,
      imgRect,
      originNat: { x: nx, y: ny },
    };
    setActiveCropDrag(mode);
    if (mode === "draw") {
      syncCropAndTrim({ x: nx, y: ny, w: 1, h: 1 });
    }
  };

  useEffect(() => {
    if (!activeCropDrag) return;
    const onMove = (e: PointerEvent) => {
      const drag = cropDragRef.current;
      if (!drag || !natSize.w || !natSize.h) return;

      if (drag.mode === "draw" && drag.originNat) {
        const px = Math.round(
          Math.max(0, Math.min(1, (e.clientX - drag.imgRect.left) / drag.imgRect.width)) * natSize.w
        );
        const py = Math.round(
          Math.max(0, Math.min(1, (e.clientY - drag.imgRect.top) / drag.imgRect.height)) * natSize.h
        );
        syncCropAndTrim(
          computeCropDrawRect({
            origin: drag.originNat,
            current: { x: px, y: py },
            natW: natSize.w,
            natH: natSize.h,
            aspectLock,
          })
        );
        return;
      }

      const dx = Math.round((e.clientX - drag.startClientX) * (natSize.w / drag.imgRect.width));
      const dy = Math.round((e.clientY - drag.startClientY) * (natSize.h / drag.imgRect.height));
      syncCropAndTrim(
        applyCropHandleDrag({
          mode: drag.mode,
          startCrop: drag.startCrop,
          dx,
          dy,
          natW: natSize.w,
          natH: natSize.h,
          aspectLock,
        })
      );
    };

    const onUp = () => {
      cropDragRef.current = null;
      setActiveCropDrag(null);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [activeCropDrag, aspectLock, natSize.w, natSize.h, syncCropAndTrim]);

  const cropPct = useMemo(
    () => computeCropPercent(crop, natSize.w, natSize.h),
    [crop, natSize.w, natSize.h]
  );

  return {
    crop,
    setCrop,
    effectiveCrop,
    cropPct,
    aspectLock,
    setAspectLock,
    trimTolerance,
    setTrimTolerance,
    manualTrim,
    syncCropAndTrim,
    handleAutoTrim,
    applyManualTrim,
    applyAspectPreset,
    resetCrop,
    startCropDrag,
  };
}
