import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Crop,
  Download,
  ExternalLink,
  FlipHorizontal2,
  FlipVertical2,
  Grid2x2,
  Info,
  Maximize2,
  Palette,
  RotateCcw,
  RotateCw,
  Scissors,
  ShieldOff,
  Sparkles,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import { isTauriRuntime } from "../../core/ipc";
import type { WorkspaceItem } from "../../core/types";
import { Checkbox, Slider } from "../../core/ui";
import {
  inspectImageExif,
  type CropRect,
  type ImageEditRequest,
  type ImageExifInfo,
  type SplitImageRequest,
} from "./api";
import {
  copyImageToClipboard,
  extractPaletteFromImage,
  type PaletteSwatch,
} from "./palette";
import { getHostEventBus } from "../../core/pluginSdk";
import { isModuleEnabled } from "../../core/registry";
import { detectAutoTrim } from "./autoTrim";

type ToolTab = "export" | "crop" | "split" | "color" | "exif";
type ImageFormat = "webp" | "jpg" | "png" | "avif";
type CropDragMode =
  | "move"
  | "n"
  | "s"
  | "e"
  | "w"
  | "nw"
  | "ne"
  | "sw"
  | "se"
  | "draw";

interface ImageEditorPaneProps {
  t: Dictionary;
  item: WorkspaceItem;
  siblingImages?: WorkspaceItem[];
  onSelectImage?: (item: WorkspaceItem) => void;
  isActive?: boolean;
  onClose: () => void;
  onOpenExternal: (path: string) => void;
  onExport: (request: ImageEditRequest) => void;
  onSplit: (request: SplitImageRequest) => void;
  onOpenWaifu2x?: () => void;
  workspaceId?: string;
  onOpenSwatches?: () => void;
}

function stemOf(filename: string): string {
  const dot = filename.lastIndexOf(".");
  return dot > 0 ? filename.slice(0, dot) : filename;
}

export function ImageEditorPane({
  t,
  item,
  siblingImages = [],
  onSelectImage,
  isActive = true,
  onClose,
  onOpenExternal,
  onExport,
  onSplit,
  onOpenWaifu2x,
  workspaceId = "",
  onOpenSwatches,
}: ImageEditorPaneProps) {
  const [tool, setTool] = useState<ToolTab>("export");

  // Image loading & dimensions
  const stageRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const [natSize, setNatSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [copiedImg, setCopiedImg] = useState(false);

  // Viewport zoom & pan
  const MIN_ZOOM = 0.1;
  const MAX_ZOOM = 16;
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [panDragging, setPanDragging] = useState(false);
  const panDragRef = useRef<{
    startX: number;
    startY: number;
    startPanX: number;
    startPanY: number;
  } | null>(null);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const panRef = useRef(pan);
  panRef.current = pan;

  // Transform state (Mirror, Rotate, Crop / Trim)
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [rotateDeg, setRotateDeg] = useState(0);
  const [crop, setCrop] = useState<CropRect | null>(null);
  const [aspectLock, setAspectLock] = useState<number | null>(null);
  const [trimTolerance, setTrimTolerance] = useState(22);
  const [manualTrim, setManualTrim] = useState({ t: 0, r: 0, b: 0, l: 0 });

  // Interactive crop drag (move, 8 resize handles, or draw new)
  const cropDragRef = useRef<{
    mode: CropDragMode;
    startClientX: number;
    startClientY: number;
    startCrop: CropRect;
    imgRect: DOMRect;
    originNat?: { x: number; y: number };
  } | null>(null);
  const [activeCropDrag, setActiveCropDrag] = useState<CropDragMode | null>(null);

  // Export / Convert / Compress / Resize / Strip state
  const [format, setFormat] = useState<ImageFormat>("webp");
  const [quality, setQuality] = useState(84);
  const [lossless, setLossless] = useState(false);
  const [resizeW, setResizeW] = useState("");
  const [resizeH, setResizeH] = useState("");
  const [keepAspect, setKeepAspect] = useState(true);
  const [stripMetadata, setStripMetadata] = useState(true);
  const [grayscale, setGrayscale] = useState(false);

  // Split state
  const [splitCols, setSplitCols] = useState(2);
  const [splitRows, setSplitRows] = useState(1);
  const [splitFormat, setSplitFormat] = useState<"png" | "webp" | "jpg">("png");

  // Color palette & EXIF state
  const [palette, setPalette] = useState<PaletteSwatch[]>([]);
  const [savedToVault, setSavedToVault] = useState(false);
  const [copiedHex, setCopiedHex] = useState<string | null>(null);
  const [exif, setExif] = useState<ImageExifInfo | null>(null);
  const [exifLoading, setExifLoading] = useState(false);

  const imgSrc = useMemo(
    () => (isTauriRuntime() ? convertFileSrc(item.path) : ""),
    [item.path]
  );

  // Reset per-image state when switching files
  useEffect(() => {
    setFlipH(false);
    setFlipV(false);
    setRotateDeg(0);
    setCrop(null);
    setManualTrim({ t: 0, r: 0, b: 0, l: 0 });
    setPalette([]);
    setExif(null);
    setResizeW("");
    setResizeH("");
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [item.path]);

  const clampZoom = (val: number) =>
    Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(val * 1000) / 1000));

  const resetZoom = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const zoomAt = useCallback(
    (rawNextZoom: number, clientX?: number, clientY?: number) => {
      const prevZoom = zoomRef.current;
      const nextZoom = clampZoom(rawNextZoom);
      if (nextZoom === prevZoom) return;

      if (Math.abs(nextZoom - 1) < 0.015 && ((prevZoom > 1 && nextZoom < 1) || (prevZoom < 1 && nextZoom > 1))) {
        setZoom(1);
        setPan({ x: 0, y: 0 });
        return;
      }

      if (nextZoom <= 1) {
        setZoom(nextZoom);
        setPan({ x: 0, y: 0 });
        return;
      }

      const stage = stageRef.current;
      if (stage && clientX !== undefined && clientY !== undefined) {
        const rect = stage.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const dx = clientX - cx;
        const dy = clientY - cy;
        const ratio = nextZoom / prevZoom;
        const prevPan = panRef.current;
        setPan({
          x: dx - (dx - prevPan.x) * ratio,
          y: dy - (dy - prevPan.y) * ratio,
        });
      } else {
        const ratio = nextZoom / prevZoom;
        const prevPan = panRef.current;
        setPan({ x: prevPan.x * ratio, y: prevPan.y * ratio });
      }
      setZoom(nextZoom);
    },
    []
  );

  const stepZoom = useCallback(
    (factor: number) => {
      zoomAt(zoomRef.current * factor);
    },
    [zoomAt]
  );

  // Ctrl + Scroll zoom (non-passive so WebView2 page zoom is prevented)
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        e.stopPropagation();
        const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
        zoomAt(zoomRef.current * factor, e.clientX, e.clientY);
        return;
      }

      if (zoomRef.current > 1) {
        e.preventDefault();
        e.stopPropagation();
        const dx = e.shiftKey && e.deltaX === 0 ? e.deltaY : e.deltaX;
        const dy = e.shiftKey && e.deltaX === 0 ? 0 : e.deltaY;
        setPan((prev) => ({ x: prev.x - dx, y: prev.y - dy }));
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  // Ctrl + "+" / Ctrl + "-" / Ctrl + 0 keyboard shortcuts
  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !e.shiftKey &&
        (e.key === "ArrowLeft" || e.key === "ArrowRight") &&
        siblingImages.length > 1 &&
        onSelectImage
      ) {
        const target = e.target as HTMLElement | null;
        if (
          target &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.tagName === "SELECT" ||
            target.isContentEditable)
        ) {
          return;
        }
        const idx = siblingImages.findIndex((s) => s.path === item.path || s.id === item.id);
        const currentIdx = idx >= 0 ? idx : 0;
        const delta = e.key === "ArrowRight" ? 1 : -1;
        const nextIdx = (currentIdx + delta + siblingImages.length) % siblingImages.length;
        const next = siblingImages[nextIdx];
        if (next) {
          e.preventDefault();
          e.stopPropagation();
          onSelectImage(next);
        }
        return;
      }

      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const isZoomIn =
        e.key === "+" ||
        e.key === "=" ||
        e.code === "Equal" ||
        e.code === "NumpadAdd";
      const isZoomOut =
        e.key === "-" ||
        e.key === "_" ||
        e.code === "Minus" ||
        e.code === "NumpadSubtract";
      const isReset =
        e.key === "0" || e.code === "Digit0" || e.code === "Numpad0";

      if (isZoomIn) {
        e.preventDefault();
        e.stopPropagation();
        stepZoom(1.25);
      } else if (isZoomOut) {
        e.preventDefault();
        e.stopPropagation();
        stepZoom(1 / 1.25);
      } else if (isReset) {
        e.preventDefault();
        e.stopPropagation();
        resetZoom();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [isActive, item.id, item.path, onSelectImage, resetZoom, siblingImages, stepZoom]);

  // Pointer drag panning
  useEffect(() => {
    if (!panDragging) return;
    const onMove = (e: PointerEvent) => {
      const drag = panDragRef.current;
      if (!drag) return;
      setPan({
        x: drag.startPanX + (e.clientX - drag.startX),
        y: drag.startPanY + (e.clientY - drag.startY),
      });
    };
    const onUp = () => {
      panDragRef.current = null;
      setPanDragging(false);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [panDragging]);

  // Load EXIF via Rust ffprobe
  useEffect(() => {
    let cancelled = false;
    setExifLoading(true);
    void inspectImageExif(item.path)
      .then((info) => {
        if (!cancelled) {
          setExif(info);
          setExifLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setExifLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [item.path]);

  // Auto-initialize grabbable crop box when entering Crop tab
  useEffect(() => {
    if (tool === "crop" && !crop && natSize.w > 0 && natSize.h > 0) {
      setCrop({ x: 0, y: 0, w: natSize.w, h: natSize.h });
    }
  }, [tool, crop, natSize.w, natSize.h]);

  const effectiveCrop = useMemo(() => {
    if (!crop || !natSize.w || !natSize.h) return null;
    if (
      crop.x === 0 &&
      crop.y === 0 &&
      crop.w === natSize.w &&
      crop.h === natSize.h
    ) {
      return null;
    }
    return crop;
  }, [crop, natSize.w, natSize.h]);

  const suggestedName = useMemo(() => {
    const stem = stemOf(item.name);
    const sameExt = item.ext.toLowerCase() === format;
    const suffix =
      effectiveCrop || flipH || flipV || rotateDeg % 360 !== 0
        ? "_edit"
        : sameExt
        ? "_opt"
        : "";
    return `${stem}${suffix}.${format}`;
  }, [item.name, item.ext, format, effectiveCrop, flipH, flipV, rotateDeg]);

  const [outputName, setOutputName] = useState(suggestedName);
  const [manualOutName, setManualOutName] = useState(false);

  useEffect(() => {
    if (!manualOutName) setOutputName(suggestedName);
  }, [suggestedName, manualOutName]);

  const handleImageLoad = () => {
    const el = imgRef.current;
    if (!el) return;
    setNatSize({ w: el.naturalWidth, h: el.naturalHeight });
    try {
      setPalette(extractPaletteFromImage(el, 8));
    } catch {
      // ignore cross-origin issues in browser preview
    }
  };

  const hasTransforms = Boolean(
    effectiveCrop || flipH || flipV || rotateDeg % 360 !== 0 || grayscale
  );

  const resetTransforms = () => {
    setFlipH(false);
    setFlipV(false);
    setRotateDeg(0);
    setCrop(null);
    setManualTrim({ t: 0, r: 0, b: 0, l: 0 });
    setGrayscale(false);
  };

  const handleCopyImage = async () => {
    const el = imgRef.current;
    if (!el) return;
    try {
      await copyImageToClipboard(el, flipH, flipV, rotateDeg);
      setCopiedImg(true);
      window.setTimeout(() => setCopiedImg(false), 1500);
    } catch (err) {
      console.error("Copy image failed:", err);
    }
  };

  const handleAutoTrim = () => {
    const el = imgRef.current;
    if (!el) return;
    const rect = detectAutoTrim(el, trimTolerance);
    if (rect) {
      setCrop(rect);
      setManualTrim({
        t: rect.y,
        l: rect.x,
        b: Math.max(0, natSize.h - (rect.y + rect.h)),
        r: Math.max(0, natSize.w - (rect.x + rect.w)),
      });
    }
  };

  const applyManualTrim = (next: { t: number; r: number; b: number; l: number }) => {
    setManualTrim(next);
    if (!natSize.w || !natSize.h) return;
    const x = Math.max(0, Math.min(natSize.w - 1, next.l));
    const y = Math.max(0, Math.min(natSize.h - 1, next.t));
    const w = Math.max(1, natSize.w - x - Math.max(0, next.r));
    const h = Math.max(1, natSize.h - y - Math.max(0, next.b));
    if (x === 0 && y === 0 && w === natSize.w && h === natSize.h) {
      setCrop(null);
    } else {
      setCrop({ x, y, w, h });
    }
  };

  const applyAspectPreset = (ratio: number | null) => {
    setAspectLock(ratio);
    if (!ratio || !natSize.w || !natSize.h) return;
    const currentRatio = natSize.w / natSize.h;
    let w = natSize.w;
    let h = natSize.h;
    if (currentRatio > ratio) {
      w = Math.round(natSize.h * ratio);
    } else {
      h = Math.round(natSize.w / ratio);
    }
    const x = Math.round((natSize.w - w) / 2);
    const y = Math.round((natSize.h - h) / 2);
    setCrop({ x, y, w, h });
  };

  // Interactive pointer drag for crop box (move, 8 edge/corner handles, or draw new)
  const syncCropAndTrim = (next: CropRect) => {
    setCrop(next);
    if (natSize.w > 0 && natSize.h > 0) {
      setManualTrim({
        t: next.y,
        l: next.x,
        b: Math.max(0, natSize.h - (next.y + next.h)),
        r: Math.max(0, natSize.w - (next.x + next.w)),
      });
    }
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
      Math.max(0, Math.min(1, (e.clientX - imgRect.left) / imgRect.width)) *
        natSize.w
    );
    const ny = Math.round(
      Math.max(0, Math.min(1, (e.clientY - imgRect.top) / imgRect.height)) *
        natSize.h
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
    const MIN_PX = 16;

    const onMove = (e: PointerEvent) => {
      const drag = cropDragRef.current;
      if (!drag || !natSize.w || !natSize.h) return;

      const scaleX = natSize.w / drag.imgRect.width;
      const scaleY = natSize.h / drag.imgRect.height;
      const dx = Math.round((e.clientX - drag.startClientX) * scaleX);
      const dy = Math.round((e.clientY - drag.startClientY) * scaleY);
      const sc = drag.startCrop;

      if (drag.mode === "move") {
        const nx = Math.max(0, Math.min(natSize.w - sc.w, sc.x + dx));
        const ny = Math.max(0, Math.min(natSize.h - sc.h, sc.y + dy));
        syncCropAndTrim({ x: nx, y: ny, w: sc.w, h: sc.h });
        return;
      }

      if (drag.mode === "draw" && drag.originNat) {
        const px = Math.round(
          Math.max(0, Math.min(1, (e.clientX - drag.imgRect.left) / drag.imgRect.width)) *
            natSize.w
        );
        const py = Math.round(
          Math.max(0, Math.min(1, (e.clientY - drag.imgRect.top) / drag.imgRect.height)) *
            natSize.h
        );
        let x = Math.min(drag.originNat.x, px);
        let y = Math.min(drag.originNat.y, py);
        let w = Math.max(MIN_PX, Math.abs(px - drag.originNat.x));
        let h = Math.max(MIN_PX, Math.abs(py - drag.originNat.y));
        if (aspectLock) {
          h = Math.max(MIN_PX, Math.round(w / aspectLock));
          if (y + h > natSize.h) {
            h = natSize.h - y;
            w = Math.max(MIN_PX, Math.round(h * aspectLock));
          }
          if (px < drag.originNat.x) x = Math.max(0, drag.originNat.x - w);
          if (py < drag.originNat.y) y = Math.max(0, drag.originNat.y - h);
        }
        syncCropAndTrim({
          x: Math.min(x, natSize.w - MIN_PX),
          y: Math.min(y, natSize.h - MIN_PX),
          w: Math.min(w, natSize.w - x),
          h: Math.min(h, natSize.h - y),
        });
        return;
      }

      let left = sc.x;
      let top = sc.y;
      let right = sc.x + sc.w;
      let bottom = sc.y + sc.h;

      if (drag.mode.includes("w")) {
        left = Math.max(0, Math.min(right - MIN_PX, sc.x + dx));
      }
      if (drag.mode.includes("e")) {
        right = Math.min(natSize.w, Math.max(left + MIN_PX, sc.x + sc.w + dx));
      }
      if (drag.mode.includes("n")) {
        top = Math.max(0, Math.min(bottom - MIN_PX, sc.y + dy));
      }
      if (drag.mode.includes("s")) {
        bottom = Math.min(natSize.h, Math.max(top + MIN_PX, sc.y + sc.h + dy));
      }

      let w = right - left;
      let h = bottom - top;

      if (aspectLock) {
        if (drag.mode === "n" || drag.mode === "s") {
          w = Math.max(MIN_PX, Math.round(h * aspectLock));
          const cx = sc.x + sc.w / 2;
          left = Math.max(0, Math.min(natSize.w - w, Math.round(cx - w / 2)));
          w = Math.min(w, natSize.w - left);
          h = Math.max(MIN_PX, Math.round(w / aspectLock));
          if (drag.mode === "n") top = Math.max(0, bottom - h);
          else bottom = Math.min(natSize.h, top + h);
        } else {
          h = Math.max(MIN_PX, Math.round(w / aspectLock));
          if (drag.mode.includes("n")) {
            top = Math.max(0, bottom - h);
            h = bottom - top;
            w = Math.max(MIN_PX, Math.round(h * aspectLock));
            if (drag.mode.includes("w")) left = Math.max(0, right - w);
          } else {
            bottom = Math.min(natSize.h, top + h);
            h = bottom - top;
            w = Math.max(MIN_PX, Math.round(h * aspectLock));
            if (drag.mode.includes("w")) left = Math.max(0, right - w);
          }
        }
      }

      syncCropAndTrim({
        x: Math.round(left),
        y: Math.round(top),
        w: Math.max(MIN_PX, Math.round(w)),
        h: Math.max(MIN_PX, Math.round(h)),
      });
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
  }, [activeCropDrag, aspectLock, natSize.w, natSize.h]);

  const triggerExport = (override?: Partial<ImageEditRequest>) => {
    const out = (override?.outputFilename ?? outputName).trim();
    if (!out || out === item.name) return;
    onExport({
      inputPath: item.path,
      outputFilename: out,
      format,
      quality,
      lossless,
      crop: effectiveCrop,
      flipH,
      flipV,
      rotateDeg,
      resizeWidth: Number(resizeW) > 0 ? Number(resizeW) : null,
      resizeHeight: Number(resizeH) > 0 ? Number(resizeH) : null,
      keepAspect,
      stripMetadata,
      grayscale,
      ...override,
    });
  };

  const triggerStripOnly = () => {
    const extLower = item.ext.toLowerCase();
    const safeFmt: ImageFormat =
      extLower === "webp" || extLower === "jpg" || extLower === "png" || extLower === "avif"
        ? extLower
        : extLower === "jpeg"
        ? "jpg"
        : "png";
    triggerExport({
      outputFilename: `${stemOf(item.name)}_clean.${safeFmt}`,
      format: safeFmt,
      quality: 92,
      lossless: safeFmt === "png",
      crop: null,
      flipH: false,
      flipV: false,
      rotateDeg: 0,
      resizeWidth: null,
      resizeHeight: null,
      stripMetadata: true,
      grayscale: false,
    });
  };

  const copyHex = (hex: string) => {
    void navigator.clipboard?.writeText(hex);
    setCopiedHex(hex);
    window.setTimeout(() => setCopiedHex(null), 1200);
  };

  const tabs: { id: ToolTab; label: string; icon: typeof Download }[] = [
    { id: "export", label: "Export", icon: Download },
    { id: "crop", label: "Crop", icon: Crop },
    { id: "split", label: "Split", icon: Grid2x2 },
    { id: "color", label: "Color", icon: Palette },
    { id: "exif", label: "EXIF", icon: Info },
  ];

  // Crop overlay percentages relative to natural image
  const cropPct =
    crop && natSize.w > 0 && natSize.h > 0
      ? {
          left: (crop.x / natSize.w) * 100,
          top: (crop.y / natSize.h) * 100,
          width: (crop.w / natSize.w) * 100,
          height: (crop.h / natSize.h) * 100,
        }
      : null;

  return (
    <section
      className="flex-1 flex flex-col min-w-0"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      {/* Top Bar (46px matching Explorer & TextEditor) */}
      <div
        className="h-[46px] shrink-0 border-b px-4 flex items-center justify-between gap-3"
        style={{ borderColor: "var(--rule)" }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            onClick={onClose}
            className="h-7 px-2 flex items-center gap-1.5 rounded-[2px] text-[11.5px] font-light hover:bg-[var(--bg-hover)] transition-colors cursor-pointer shrink-0"
            style={{ color: "var(--ink-secondary)" }}
          >
            <ArrowLeft className="w-3.5 h-3.5 stroke-[1.35]" />
            <span>{t.settingsBack}</span>
          </button>

          <span className="text-[11px]" style={{ color: "var(--ink-faint)" }}>
            /
          </span>

          <span
            className="text-[13px] font-normal truncate"
            style={{ color: "var(--ink-primary)" }}
          >
            {item.name}
          </span>

          {natSize.w > 0 && (
            <span
              className="font-mono-tech text-[10.5px] shrink-0 hidden sm:inline"
              style={{ color: "var(--ink-muted)" }}
            >
              {natSize.w} × {natSize.h}
            </span>
          )}

          {siblingImages.length > 1 && onSelectImage && (() => {
            const idx = siblingImages.findIndex((s) => s.path === item.path || s.id === item.id);
            const currentIdx = idx >= 0 ? idx : 0;
            const step = (delta: -1 | 1) => {
              const nextIdx = (currentIdx + delta + siblingImages.length) % siblingImages.length;
              const next = siblingImages[nextIdx];
              if (next) onSelectImage(next);
            };
            return (
              <div className="flex items-center gap-0.5 ml-1 shrink-0">
                <button
                  type="button"
                  onClick={() => step(-1)}
                  className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                  style={{ color: "var(--ink-secondary)" }}
                  title="Previous image"
                >
                  <ChevronLeft className="w-3.5 h-3.5 stroke-[1.4]" />
                </button>
                <span
                  className="font-mono-tech text-[10px] px-1"
                  style={{ color: "var(--ink-faint)" }}
                >
                  {currentIdx + 1}/{siblingImages.length}
                </span>
                <button
                  type="button"
                  onClick={() => step(1)}
                  className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                  style={{ color: "var(--ink-secondary)" }}
                  title="Next image"
                >
                  <ChevronRight className="w-3.5 h-3.5 stroke-[1.4]" />
                </button>
              </div>
            );
          })()}
        </div>

        {/* Quick Top Actions: Enlarge, Copy Image, Mirror H/V, Rotate, Reset, External */}
        <div className="flex items-center gap-1 shrink-0">
          {onOpenWaifu2x && (
            <button
              onClick={onOpenWaifu2x}
              className="h-7 px-2.5 rounded-[2px] flex items-center gap-1.5 text-[11.5px] font-light hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
              style={{ color: "var(--accent)" }}
              title="Enlarge with Waifu2x"
            >
              <Sparkles className="w-3.5 h-3.5 stroke-[1.35]" />
              <span>Enlarge</span>
            </button>
          )}

          <button
            onClick={() => void handleCopyImage()}
            className="h-7 px-2.5 rounded-[2px] flex items-center gap-1.5 text-[11.5px] font-light hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
            style={{
              color: copiedImg ? "var(--accent)" : "var(--ink-secondary)",
            }}
            title="Copy image to clipboard"
          >
            {copiedImg ? (
              <Check className="w-3.5 h-3.5 stroke-[1.4]" />
            ) : (
              <Copy className="w-3.5 h-3.5 stroke-[1.3]" />
            )}
            <span>{copiedImg ? t.copied : "Copy image"}</span>
          </button>

          <span className="w-[1px] h-3.5 mx-1" style={{ backgroundColor: "var(--rule)" }} />

          <button
            onClick={() => setFlipH((v) => !v)}
            className="w-7 h-7 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{
              backgroundColor: flipH ? "var(--bg-active)" : "transparent",
              color: flipH ? "var(--accent)" : "var(--ink-muted)",
            }}
            title="Mirror Horizontal"
          >
            <FlipHorizontal2 className="w-3.5 h-3.5 stroke-[1.35]" />
          </button>

          <button
            onClick={() => setFlipV((v) => !v)}
            className="w-7 h-7 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{
              backgroundColor: flipV ? "var(--bg-active)" : "transparent",
              color: flipV ? "var(--accent)" : "var(--ink-muted)",
            }}
            title="Mirror Vertical"
          >
            <FlipVertical2 className="w-3.5 h-3.5 stroke-[1.35]" />
          </button>

          <button
            onClick={() => setRotateDeg((d) => (d + 90) % 360)}
            className="w-7 h-7 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{
              backgroundColor:
                rotateDeg % 360 !== 0 ? "var(--bg-active)" : "transparent",
              color: rotateDeg % 360 !== 0 ? "var(--accent)" : "var(--ink-muted)",
            }}
            title="Rotate 90°"
          >
            <RotateCw className="w-3.5 h-3.5 stroke-[1.35]" />
          </button>

          {hasTransforms && (
            <button
              onClick={resetTransforms}
              className="w-7 h-7 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ color: "var(--ink-muted)" }}
              title="Reset transforms"
            >
              <RotateCcw className="w-3.5 h-3.5 stroke-[1.35]" />
            </button>
          )}

          <span className="w-[1px] h-3.5 mx-1" style={{ backgroundColor: "var(--rule)" }} />

          {/* Zoom Controls */}
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => stepZoom(1 / 1.25)}
              disabled={zoom <= MIN_ZOOM}
              className="w-7 h-7 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-35 disabled:pointer-events-none"
              style={{ color: "var(--ink-muted)" }}
              title="Zoom out (Ctrl + -)"
            >
              <ZoomOut className="w-3.5 h-3.5 stroke-[1.35]" />
            </button>

            <button
              type="button"
              onClick={resetZoom}
              className="h-7 min-w-[46px] px-1.5 flex items-center justify-center rounded-[2px] font-mono-tech text-[10.5px] hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{
                color: zoom !== 1 ? "var(--accent)" : "var(--ink-secondary)",
                backgroundColor: zoom !== 1 ? "var(--bg-active)" : "transparent",
              }}
              title="Reset zoom to Fit (Ctrl + 0)"
            >
              {zoom === 1 ? "Fit" : `${Math.round(zoom * 100)}%`}
            </button>

            <button
              type="button"
              onClick={() => stepZoom(1.25)}
              disabled={zoom >= MAX_ZOOM}
              className="w-7 h-7 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-35 disabled:pointer-events-none"
              style={{ color: "var(--ink-muted)" }}
              title="Zoom in (Ctrl + +)"
            >
              <ZoomIn className="w-3.5 h-3.5 stroke-[1.35]" />
            </button>

            {zoom !== 1 && (
              <button
                type="button"
                onClick={resetZoom}
                className="w-7 h-7 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{ color: "var(--ink-muted)" }}
                title="Fit to view (Ctrl + 0)"
              >
                <Maximize2 className="w-3 h-3 stroke-[1.4]" />
              </button>
            )}
          </div>

          <span className="w-[1px] h-3.5 mx-1" style={{ backgroundColor: "var(--rule)" }} />

          <button
            onClick={() => onOpenExternal(item.path)}
            className="w-7 h-7 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ color: "var(--ink-muted)" }}
            title={t.ctxOpenDefault}
          >
            <ExternalLink className="w-3.5 h-3.5 stroke-[1.3]" />
          </button>
        </div>
      </div>

      {/* Main Split: Interactive Canvas Stage | Right Tool Rail */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Interactive Canvas Stage */}
        <div
          ref={stageRef}
          onPointerDown={(e) => {
            if (e.button === 1 || (e.button === 0 && tool !== "crop" && zoom > 1)) {
              e.preventDefault();
              panDragRef.current = {
                startX: e.clientX,
                startY: e.clientY,
                startPanX: pan.x,
                startPanY: pan.y,
              };
              setPanDragging(true);
            }
          }}
          onDoubleClick={(e) => {
            if (tool === "crop") return;
            if (zoom !== 1) {
              resetZoom();
            } else {
              zoomAt(2, e.clientX, e.clientY);
            }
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
                startCropDrag("draw", e);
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
                key={item.path}
                ref={imgRef}
                src={imgSrc}
                alt={item.name}
                crossOrigin="anonymous"
                onLoad={handleImageLoad}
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
                style={{
                  borderColor: "var(--rule)",
                  color: "var(--ink-muted)",
                }}
              >
                {item.name}
              </div>
            )}

            {/* Interactive Grabbable Crop Selection Box (edges + corners + drag to move) */}
            {cropPct && (tool === "crop" || (tool === "export" && effectiveCrop)) && (
              <div className="absolute inset-0 pointer-events-none">
                {/* 4 Dimmed Outside Masks (clean, never clips handles) */}
                <div
                  className="absolute left-0 right-0 top-0"
                  style={{
                    height: `${cropPct.top}%`,
                    backgroundColor: "rgba(0, 0, 0, 0.48)",
                  }}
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
                  onPointerDown={(e) => startCropDrag("move", e)}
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
                  {/* Subtle rule-of-thirds hairlines */}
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

                  {/* 4 Grabbable Edges + 4 Corner Handles (when in Crop tool) */}
                  {tool === "crop" && (
                    <>
                      {/* Top edge */}
                      <div
                        onPointerDown={(e) => startCropDrag("n", e)}
                        className="absolute -top-1.5 left-3 right-3 h-3 flex items-center justify-center cursor-ns-resize"
                      >
                        <span
                          className="w-7 h-[3px] rounded-[1px]"
                          style={{ backgroundColor: "var(--accent)" }}
                        />
                      </div>
                      {/* Bottom edge */}
                      <div
                        onPointerDown={(e) => startCropDrag("s", e)}
                        className="absolute -bottom-1.5 left-3 right-3 h-3 flex items-center justify-center cursor-ns-resize"
                      >
                        <span
                          className="w-7 h-[3px] rounded-[1px]"
                          style={{ backgroundColor: "var(--accent)" }}
                        />
                      </div>
                      {/* Left edge */}
                      <div
                        onPointerDown={(e) => startCropDrag("w", e)}
                        className="absolute -left-1.5 top-3 bottom-3 w-3 flex items-center justify-center cursor-ew-resize"
                      >
                        <span
                          className="h-7 w-[3px] rounded-[1px]"
                          style={{ backgroundColor: "var(--accent)" }}
                        />
                      </div>
                      {/* Right edge */}
                      <div
                        onPointerDown={(e) => startCropDrag("e", e)}
                        className="absolute -right-1.5 top-3 bottom-3 w-3 flex items-center justify-center cursor-ew-resize"
                      >
                        <span
                          className="h-7 w-[3px] rounded-[1px]"
                          style={{ backgroundColor: "var(--accent)" }}
                        />
                      </div>

                      {/* Corner handles: NW, NE, SW, SE */}
                      <div
                        onPointerDown={(e) => startCropDrag("nw", e)}
                        className="absolute -top-1.5 -left-1.5 w-3 h-3 border cursor-nwse-resize"
                        style={{
                          backgroundColor: "var(--bg-elevated)",
                          borderColor: "var(--accent)",
                        }}
                      />
                      <div
                        onPointerDown={(e) => startCropDrag("ne", e)}
                        className="absolute -top-1.5 -right-1.5 w-3 h-3 border cursor-nesw-resize"
                        style={{
                          backgroundColor: "var(--bg-elevated)",
                          borderColor: "var(--accent)",
                        }}
                      />
                      <div
                        onPointerDown={(e) => startCropDrag("sw", e)}
                        className="absolute -bottom-1.5 -left-1.5 w-3 h-3 border cursor-nesw-resize"
                        style={{
                          backgroundColor: "var(--bg-elevated)",
                          borderColor: "var(--accent)",
                        }}
                      />
                      <div
                        onPointerDown={(e) => startCropDrag("se", e)}
                        className="absolute -bottom-1.5 -right-1.5 w-3 h-3 border cursor-nwse-resize"
                        style={{
                          backgroundColor: "var(--bg-elevated)",
                          borderColor: "var(--accent)",
                        }}
                      />
                    </>
                  )}

                  {crop && (
                    <span
                      className="absolute top-2 left-2 px-1.5 py-0.5 font-mono-tech text-[9.5px] rounded-[2px] whitespace-nowrap pointer-events-none"
                      style={{
                        backgroundColor: "rgba(0,0,0,0.65)",
                        color: "#fff",
                      }}
                    >
                      {crop.w} × {crop.h}
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Live Split Grid Overlay */}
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
                      style={{
                        backgroundColor: "rgba(0,0,0,0.55)",
                        color: "#fff",
                      }}
                    >
                      {idx + 1}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Image Tool Rail */}
        <aside
          className="w-[292px] shrink-0 border-l flex flex-col overflow-hidden"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--rule)",
          }}
        >
          {/* 5-Tab Minimalist Tool Switcher */}
          <div
            className="grid grid-cols-5 border-b shrink-0"
            style={{ borderColor: "var(--rule)" }}
          >
            {tabs.map(({ id, label, icon: Icon }) => {
              const active = tool === id;
              return (
                <button
                  key={id}
                  onClick={() => setTool(id)}
                  className="py-2.5 flex flex-col items-center gap-1 border-b-2 transition-colors cursor-pointer hover:bg-[var(--bg-hover)]"
                  style={{
                    borderColor: active ? "var(--accent)" : "transparent",
                    color: active ? "var(--ink-primary)" : "var(--ink-muted)",
                  }}
                >
                  <Icon className="w-3.5 h-3.5 stroke-[1.3]" />
                  <span className="text-[9.5px] tracking-[0.06em] font-light">
                    {label}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Active Tool Panel */}
          <div className="flex-1 overflow-y-auto p-4 space-y-5">
            {tool === "export" && (
              <>
                {/* Convert Format */}
                <div>
                  <div
                    className="text-[9.5px] tracking-[0.16em] mb-2"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    CONVERT
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {(["webp", "jpg", "png", "avif"] as const).map((fmt) => (
                      <button
                        key={fmt}
                        onClick={() => setFormat(fmt)}
                        className="h-7 rounded-[2px] text-[11px] uppercase transition-colors cursor-pointer"
                        style={{
                          backgroundColor:
                            format === fmt
                              ? "var(--ink-primary)"
                              : "var(--bg-elevated)",
                          color:
                            format === fmt
                              ? "var(--bg-canvas)"
                              : "var(--ink-secondary)",
                          fontWeight: format === fmt ? 400 : 300,
                        }}
                      >
                        {fmt}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Compress Quality */}
                <div className="pt-4 border-t space-y-2" style={{ borderColor: "var(--rule)" }}>
                  <div className="flex items-center justify-between">
                    <span
                      className="text-[9.5px] tracking-[0.16em]"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      COMPRESS
                    </span>
                    {(format === "webp" || format === "png") && (
                      <Checkbox
                        checked={lossless}
                        onChange={(e) => setLossless(e.target.checked)}
                        className="text-[11px] font-light gap-1.5"
                        label={<span style={{ color: "var(--ink-secondary)" }}>Lossless</span>}
                      />
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <Slider
                      min={10}
                      max={100}
                      disabled={lossless && (format === "webp" || format === "png")}
                      value={quality}
                      onChange={(e) => setQuality(Number(e.target.value))}
                      className="flex-1"
                    />
                    <span
                      className="font-mono-tech text-[11px] w-9 text-right"
                      style={{ color: "var(--ink-primary)" }}
                    >
                      {lossless && (format === "webp" || format === "png")
                        ? "100%"
                        : `${quality}%`}
                    </span>
                  </div>
                </div>

                {/* Resize */}
                <div className="pt-4 border-t space-y-2.5" style={{ borderColor: "var(--rule)" }}>
                  <div className="flex items-center justify-between">
                    <span
                      className="text-[9.5px] tracking-[0.16em]"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      RESIZE
                    </span>
                    <div className="flex gap-1">
                      {["", "1920", "1280", "800"].map((w) => (
                        <button
                          key={w || "orig"}
                          onClick={() => {
                            setResizeW(w);
                            setResizeH("");
                          }}
                          className="h-5 px-1.5 rounded-[2px] font-mono-tech text-[9.5px] cursor-pointer"
                          style={{
                            backgroundColor:
                              resizeW === w && resizeH === ""
                                ? "var(--accent-soft)"
                                : "var(--bg-elevated)",
                            color:
                              resizeW === w && resizeH === ""
                                ? "var(--accent)"
                                : "var(--ink-muted)",
                          }}
                        >
                          {w || "Orig"}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      min={16}
                      value={resizeW}
                      onChange={(e) => setResizeW(e.target.value)}
                      placeholder="Width"
                      className="h-8 px-2.5 rounded-[2px] border font-mono-tech text-[11px] font-light outline-none placeholder:text-[var(--ink-faint)]"
                      style={{
                        borderColor: "var(--rule-strong)",
                        backgroundColor: "var(--bg-elevated)",
                        color: "var(--ink-primary)",
                      }}
                    />
                    <input
                      type="number"
                      min={16}
                      value={resizeH}
                      onChange={(e) => setResizeH(e.target.value)}
                      placeholder="Height"
                      className="h-8 px-2.5 rounded-[2px] border font-mono-tech text-[11px] font-light outline-none placeholder:text-[var(--ink-faint)]"
                      style={{
                        borderColor: "var(--rule-strong)",
                        backgroundColor: "var(--bg-elevated)",
                        color: "var(--ink-primary)",
                      }}
                    />
                  </div>
                  <Checkbox
                    checked={keepAspect}
                    onChange={(e) => setKeepAspect(e.target.checked)}
                    className="text-[11.5px] font-light"
                    label={<span style={{ color: "var(--ink-secondary)" }}>Keep aspect ratio</span>}
                  />
                </div>

                {/* Strip & Grayscale */}
                <div className="pt-4 border-t space-y-2 flex flex-col" style={{ borderColor: "var(--rule)" }}>
                  <Checkbox
                    checked={stripMetadata}
                    onChange={(e) => setStripMetadata(e.target.checked)}
                    className="text-[11.5px] font-light"
                    label={
                      <span style={{ color: "var(--ink-secondary)" }}>
                        Strip EXIF metadata
                      </span>
                    }
                  />
                  <Checkbox
                    checked={grayscale}
                    onChange={(e) => setGrayscale(e.target.checked)}
                    className="text-[11.5px] font-light"
                    label={<span style={{ color: "var(--ink-secondary)" }}>Grayscale</span>}
                  />
                </div>

                {/* Output filename + Export */}
                <div className="pt-4 border-t space-y-2.5" style={{ borderColor: "var(--rule)" }}>
                  <div
                    className="text-[9.5px] tracking-[0.16em]"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    OUTPUT
                  </div>
                  <input
                    type="text"
                    value={outputName}
                    onChange={(e) => {
                      setOutputName(e.target.value);
                      setManualOutName(true);
                    }}
                    className="w-full h-8 px-2.5 rounded-[2px] border font-mono-tech text-[11px] font-light outline-none"
                    style={{
                      borderColor: "var(--rule-strong)",
                      backgroundColor: "var(--bg-elevated)",
                      color: "var(--ink-primary)",
                    }}
                  />
                  <button
                    onClick={() => triggerExport()}
                    disabled={!outputName.trim() || outputName.trim() === item.name}
                    className="w-full h-8 rounded-[2px] text-[11.5px] font-normal transition-opacity hover:opacity-90 cursor-pointer disabled:opacity-35"
                    style={{
                      backgroundColor: "var(--accent)",
                      color: "var(--accent-ink)",
                    }}
                  >
                    Export Image
                  </button>
                </div>
              </>
            )}

            {tool === "crop" && (
              <>
                {/* Crop Aspect Presets */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span
                      className="text-[9.5px] tracking-[0.16em]"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      CROP (GRAB EDGES OR MOVE)
                    </span>
                    {effectiveCrop && (
                      <button
                        onClick={() => {
                          setAspectLock(null);
                          if (natSize.w && natSize.h) {
                            syncCropAndTrim({ x: 0, y: 0, w: natSize.w, h: natSize.h });
                          }
                        }}
                        className="text-[10.5px] hover:underline cursor-pointer"
                        style={{ color: "var(--accent)" }}
                      >
                        Reset
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-5 gap-1">
                    {(
                      [
                        { label: "Free", r: null },
                        { label: "1:1", r: 1 },
                        { label: "16:9", r: 16 / 9 },
                        { label: "4:3", r: 4 / 3 },
                        { label: "9:16", r: 9 / 16 },
                      ] as const
                    ).map((p) => (
                      <button
                        key={p.label}
                        onClick={() => applyAspectPreset(p.r)}
                        className="h-7 rounded-[2px] font-mono-tech text-[10px] cursor-pointer"
                        style={{
                          backgroundColor:
                            aspectLock === p.r
                              ? "var(--ink-primary)"
                              : "var(--bg-elevated)",
                          color:
                            aspectLock === p.r
                              ? "var(--bg-canvas)"
                              : "var(--ink-secondary)",
                        }}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>

                  {crop && (
                    <div className="grid grid-cols-2 gap-2 pt-1 font-mono-tech text-[10.5px]">
                      {(
                        [
                          { k: "x", label: "X", v: crop.x },
                          { k: "y", label: "Y", v: crop.y },
                          { k: "w", label: "W", v: crop.w },
                          { k: "h", label: "H", v: crop.h },
                        ] as const
                      ).map((field) => (
                        <div key={field.k} className="flex items-center gap-1.5">
                          <span className="w-3" style={{ color: "var(--ink-faint)" }}>
                            {field.label}
                          </span>
                          <input
                            type="number"
                            min={field.k === "w" || field.k === "h" ? 1 : 0}
                            value={field.v}
                            onChange={(e) => {
                              const val = Math.max(0, Number(e.target.value) || 0);
                              setCrop((prev) =>
                                prev ? { ...prev, [field.k]: val } : null
                              );
                            }}
                            className="flex-1 h-7 px-2 rounded-[2px] border outline-none"
                            style={{
                              borderColor: "var(--rule-strong)",
                              backgroundColor: "var(--bg-elevated)",
                              color: "var(--ink-primary)",
                            }}
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Trim Section (Auto-Trim Borders + Manual Edge Trim) */}
                <div className="pt-4 border-t space-y-2.5" style={{ borderColor: "var(--rule)" }}>
                  <div
                    className="text-[9.5px] tracking-[0.16em]"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    TRIM BORDERS
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-[10.5px] font-light" style={{ color: "var(--ink-muted)" }}>
                      Tolerance
                    </span>
                    <Slider
                      min={2}
                      max={64}
                      value={trimTolerance}
                      onChange={(e) => setTrimTolerance(Number(e.target.value))}
                      className="flex-1"
                    />
                    <span className="font-mono-tech text-[10px] w-6 text-right" style={{ color: "var(--ink-secondary)" }}>
                      {trimTolerance}
                    </span>
                  </div>

                  <button
                    onClick={handleAutoTrim}
                    className="w-full h-8 px-3 rounded-[2px] border flex items-center justify-center gap-2 text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
                    style={{
                      borderColor: "var(--rule-strong)",
                      color: "var(--ink-primary)",
                    }}
                  >
                    <Scissors className="w-3.5 h-3.5 stroke-[1.35]" />
                    <span>Auto-trim edges</span>
                  </button>

                  {/* Manual T / R / B / L trim px */}
                  <div className="grid grid-cols-4 gap-1.5 font-mono-tech text-[10px]">
                    {(["t", "r", "b", "l"] as const).map((side) => (
                      <div key={side}>
                        <div className="text-[9px] uppercase mb-0.5" style={{ color: "var(--ink-faint)" }}>
                          {side}
                        </div>
                        <input
                          type="number"
                          min={0}
                          value={manualTrim[side]}
                          onChange={(e) =>
                            applyManualTrim({
                              ...manualTrim,
                              [side]: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-full h-7 px-1.5 rounded-[2px] border outline-none"
                          style={{
                            borderColor: "var(--rule-strong)",
                            backgroundColor: "var(--bg-elevated)",
                            color: "var(--ink-primary)",
                          }}
                        />
                      </div>
                    ))}
                  </div>
                </div>

                {/* Mirror & Rotate */}
                <div className="pt-4 border-t space-y-2" style={{ borderColor: "var(--rule)" }}>
                  <div
                    className="text-[9.5px] tracking-[0.16em]"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    MIRROR &amp; ROTATE
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      onClick={() => setFlipH((v) => !v)}
                      className="h-8 rounded-[2px] flex items-center justify-center gap-1.5 text-[11px] cursor-pointer"
                      style={{
                        backgroundColor: flipH
                          ? "var(--ink-primary)"
                          : "var(--bg-elevated)",
                        color: flipH ? "var(--bg-canvas)" : "var(--ink-secondary)",
                      }}
                    >
                      <FlipHorizontal2 className="w-3.5 h-3.5 stroke-[1.3]" />
                      <span>H</span>
                    </button>
                    <button
                      onClick={() => setFlipV((v) => !v)}
                      className="h-8 rounded-[2px] flex items-center justify-center gap-1.5 text-[11px] cursor-pointer"
                      style={{
                        backgroundColor: flipV
                          ? "var(--ink-primary)"
                          : "var(--bg-elevated)",
                        color: flipV ? "var(--bg-canvas)" : "var(--ink-secondary)",
                      }}
                    >
                      <FlipVertical2 className="w-3.5 h-3.5 stroke-[1.3]" />
                      <span>V</span>
                    </button>
                    <button
                      onClick={() => setRotateDeg((d) => (d + 90) % 360)}
                      className="h-8 rounded-[2px] flex items-center justify-center gap-1.5 text-[11px] cursor-pointer"
                      style={{
                        backgroundColor:
                          rotateDeg % 360 !== 0
                            ? "var(--ink-primary)"
                            : "var(--bg-elevated)",
                        color:
                          rotateDeg % 360 !== 0
                            ? "var(--bg-canvas)"
                            : "var(--ink-secondary)",
                      }}
                    >
                      <RotateCw className="w-3.5 h-3.5 stroke-[1.3]" />
                      <span>{rotateDeg}°</span>
                    </button>
                  </div>
                </div>

                {/* Direct Apply & Export */}
                <div className="pt-4 border-t" style={{ borderColor: "var(--rule)" }}>
                  <button
                    onClick={() => triggerExport()}
                    className="w-full h-8 rounded-[2px] text-[11.5px] font-normal transition-opacity hover:opacity-90 cursor-pointer"
                    style={{
                      backgroundColor: "var(--accent)",
                      color: "var(--accent-ink)",
                    }}
                  >
                    Save Edited Copy ({outputName})
                  </button>
                </div>
              </>
            )}

            {tool === "split" && (
              <>
                <div className="space-y-2.5">
                  <div
                    className="text-[9.5px] tracking-[0.16em]"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    SPLIT GRID PRESETS
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {[
                      { c: 2, r: 1, label: "2 × 1" },
                      { c: 1, r: 2, label: "1 × 2" },
                      { c: 2, r: 2, label: "2 × 2" },
                      { c: 3, r: 3, label: "3 × 3" },
                    ].map((p) => {
                      const active = splitCols === p.c && splitRows === p.r;
                      return (
                        <button
                          key={p.label}
                          onClick={() => {
                            setSplitCols(p.c);
                            setSplitRows(p.r);
                          }}
                          className="h-7 rounded-[2px] font-mono-tech text-[10.5px] cursor-pointer"
                          style={{
                            backgroundColor: active
                              ? "var(--ink-primary)"
                              : "var(--bg-elevated)",
                            color: active
                              ? "var(--bg-canvas)"
                              : "var(--ink-secondary)",
                          }}
                        >
                          {p.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <div className="text-[9.5px] tracking-[0.14em] mb-1" style={{ color: "var(--ink-muted)" }}>
                      COLUMNS
                    </div>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={splitCols}
                      onChange={(e) =>
                        setSplitCols(Math.max(1, Math.min(10, Number(e.target.value) || 1)))
                      }
                      className="w-full h-8 px-2.5 rounded-[2px] border font-mono-tech text-[11.5px] outline-none"
                      style={{
                        borderColor: "var(--rule-strong)",
                        backgroundColor: "var(--bg-elevated)",
                        color: "var(--ink-primary)",
                      }}
                    />
                  </div>
                  <div>
                    <div className="text-[9.5px] tracking-[0.14em] mb-1" style={{ color: "var(--ink-muted)" }}>
                      ROWS
                    </div>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={splitRows}
                      onChange={(e) =>
                        setSplitRows(Math.max(1, Math.min(10, Number(e.target.value) || 1)))
                      }
                      className="w-full h-8 px-2.5 rounded-[2px] border font-mono-tech text-[11.5px] outline-none"
                      style={{
                        borderColor: "var(--rule-strong)",
                        backgroundColor: "var(--bg-elevated)",
                        color: "var(--ink-primary)",
                      }}
                    />
                  </div>
                </div>

                <div className="pt-3 border-t space-y-2" style={{ borderColor: "var(--rule)" }}>
                  <div className="text-[9.5px] tracking-[0.16em]" style={{ color: "var(--ink-muted)" }}>
                    TILE FORMAT
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(["png", "webp", "jpg"] as const).map((fmt) => (
                      <button
                        key={fmt}
                        onClick={() => setSplitFormat(fmt)}
                        className="h-7 rounded-[2px] text-[11px] uppercase cursor-pointer"
                        style={{
                          backgroundColor:
                            splitFormat === fmt
                              ? "var(--ink-primary)"
                              : "var(--bg-elevated)",
                          color:
                            splitFormat === fmt
                              ? "var(--bg-canvas)"
                              : "var(--ink-secondary)",
                        }}
                      >
                        {fmt}
                      </button>
                    ))}
                  </div>
                  {natSize.w > 0 && (
                    <div className="font-mono-tech text-[10.5px] pt-1" style={{ color: "var(--ink-muted)" }}>
                      {Math.floor(natSize.w / splitCols)} ×{" "}
                      {Math.floor(natSize.h / splitRows)} px each ·{" "}
                      {splitCols * splitRows} tiles
                    </div>
                  )}
                </div>

                <button
                  disabled={splitCols === 1 && splitRows === 1}
                  onClick={() =>
                    onSplit({
                      inputPath: item.path,
                      cols: splitCols,
                      rows: splitRows,
                      format: splitFormat,
                      quality: 90,
                    })
                  }
                  className="w-full h-8 rounded-[2px] text-[11.5px] font-normal transition-opacity hover:opacity-90 cursor-pointer disabled:opacity-35"
                  style={{
                    backgroundColor: "var(--accent)",
                    color: "var(--accent-ink)",
                  }}
                >
                  Split into {splitCols * splitRows} Files
                </button>
              </>
            )}

            {tool === "color" && (
              <>
                <div className="flex items-center justify-between">
                  <span
                    className="text-[9.5px] tracking-[0.16em]"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    EXTRACTED PALETTE
                  </span>
                  {palette.length > 0 && (
                    <div className="flex items-center gap-2.5">
                      {isModuleEnabled("aterves.swatches") && (
                        <button
                          onClick={() => {
                            getHostEventBus().emit("swatches:save-palette", {
                              workspaceId,
                              name: stemOf(item.name),
                              sourceFile: item.relPath || item.name,
                              swatches: palette.map((p, idx) => ({
                                hex: p.hex,
                                name: `swatch-${idx + 1}`,
                              })),
                            });
                            setSavedToVault(true);
                            window.setTimeout(() => setSavedToVault(false), 1800);
                            onOpenSwatches?.();
                          }}
                          className="text-[10.5px] hover:underline cursor-pointer"
                          style={{ color: "var(--ink-secondary)" }}
                        >
                          {savedToVault ? "Saved!" : "Save to Vault"}
                        </button>
                      )}
                      <button
                        onClick={() =>
                          copyHex(palette.map((p) => p.hex).join(", "))
                        }
                        className="text-[10.5px] hover:underline cursor-pointer"
                        style={{ color: "var(--accent)" }}
                      >
                        Copy all
                      </button>
                    </div>
                  )}
                </div>

                {palette.length === 0 ? (
                  <p className="text-[12px] font-light" style={{ color: "var(--ink-muted)" }}>
                    Loading palette...
                  </p>
                ) : (
                  <div className="space-y-2">
                    {palette.map((sw) => {
                      const isCopied = copiedHex === sw.hex;
                      return (
                        <button
                          key={sw.hex}
                          onClick={() => copyHex(sw.hex)}
                          className="w-full p-2 rounded-[2px] border flex items-center justify-between gap-2.5 hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                          style={{
                            borderColor: "var(--rule)",
                            backgroundColor: "var(--bg-elevated)",
                          }}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className="w-6 h-6 rounded-[2px] border shrink-0"
                              style={{
                                backgroundColor: sw.hex,
                                borderColor: "var(--rule-strong)",
                              }}
                            />
                            <div className="text-left min-w-0">
                              <div
                                className="font-mono-tech text-[11.5px]"
                                style={{ color: "var(--ink-primary)" }}
                              >
                                {sw.hex}
                              </div>
                              <div
                                className="font-mono-tech text-[9.5px]"
                                style={{ color: "var(--ink-faint)" }}
                              >
                                rgb({sw.r}, {sw.g}, {sw.b})
                              </div>
                            </div>
                          </div>
                          <span
                            className="font-mono-tech text-[10px] shrink-0"
                            style={{
                              color: isCopied ? "var(--accent)" : "var(--ink-muted)",
                            }}
                          >
                            {isCopied ? t.copied : `${sw.sharePct}%`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </>
            )}

            {tool === "exif" && (
              <>
                <div className="flex items-center justify-between">
                  <span
                    className="text-[9.5px] tracking-[0.16em]"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    EXIF &amp; METADATA
                  </span>
                  <span
                    className="font-mono-tech text-[10px]"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    {exif?.tags.length ?? 0} tags
                  </span>
                </div>

                {exifLoading ? (
                  <p className="font-mono-tech text-[11px]" style={{ color: "var(--ink-faint)" }}>
                    Probing...
                  </p>
                ) : exif ? (
                  <>
                    {/* Technical summary */}
                    <div
                      className="grid grid-cols-2 gap-y-2.5 gap-x-3 pb-4 border-b font-mono-tech text-[10.5px]"
                      style={{ borderColor: "var(--rule)" }}
                    >
                      <div>
                        <div className="text-[9px]" style={{ color: "var(--ink-faint)" }}>
                          DIMENSIONS
                        </div>
                        <div style={{ color: "var(--ink-primary)" }}>
                          {exif.width} × {exif.height}
                        </div>
                      </div>
                      <div>
                        <div className="text-[9px]" style={{ color: "var(--ink-faint)" }}>
                          SIZE
                        </div>
                        <div style={{ color: "var(--ink-primary)" }}>
                          {exif.fileSizeLabel}
                        </div>
                      </div>
                      <div>
                        <div className="text-[9px]" style={{ color: "var(--ink-faint)" }}>
                          PIXEL FMT
                        </div>
                        <div style={{ color: "var(--ink-primary)" }}>
                          {exif.pixFmt}
                        </div>
                      </div>
                      <div>
                        <div className="text-[9px]" style={{ color: "var(--ink-faint)" }}>
                          COLOR SPACE
                        </div>
                        <div style={{ color: "var(--ink-primary)" }}>
                          {exif.colorSpace}
                        </div>
                      </div>
                    </div>

                    {/* Embedded EXIF Tags */}
                    {exif.tags.length === 0 ? (
                      <p
                        className="text-[12px] font-light"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        No embedded EXIF / metadata tags found.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {exif.tags.map((tag) => (
                          <div key={tag.key} className="text-[11px]">
                            <div
                              className="font-mono-tech text-[9.5px] uppercase"
                              style={{ color: "var(--ink-faint)" }}
                            >
                              {tag.key}
                            </div>
                            <div
                              className="font-light break-all"
                              style={{ color: "var(--ink-primary)" }}
                            >
                              {tag.value}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <p className="text-[12px] font-light" style={{ color: "var(--ink-muted)" }}>
                    Metadata unavailable.
                  </p>
                )}

                {/* One-click Strip Metadata */}
                <div className="pt-4 border-t" style={{ borderColor: "var(--rule)" }}>
                  <button
                    onClick={triggerStripOnly}
                    className="w-full h-8 px-3 rounded-[2px] border flex items-center justify-center gap-2 text-[11.5px] font-light hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                    style={{
                      borderColor: "var(--accent)",
                      color: "var(--accent)",
                    }}
                  >
                    <ShieldOff className="w-3.5 h-3.5 stroke-[1.35]" />
                    <span>Strip metadata (save clean copy)</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </aside>
      </div>
    </section>
  );
}
