import { useEffect, useMemo, useRef, useState } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { Crop, Download, Grid2x2, Info, Palette } from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import { isTauriRuntime } from "../../core/ipc";
import type { WorkspaceItem } from "../../core/types";
import {
  inspectImageExif,
  type ImageEditRequest,
  type ImageExifInfo,
  type SplitImageRequest,
} from "./api";
import {
  copyImageToClipboard,
  extractPaletteFromImage,
  type PaletteSwatch,
} from "./palette";
import { stemOf, type ImageFormat, type ToolTab } from "./cropMath";
import { useImageViewport } from "./hooks/useImageViewport";
import { useCropInteraction } from "./hooks/useCropInteraction";
import { ImageTopBar } from "./components/ImageTopBar";
import { ImageCanvasStage } from "./components/ImageCanvasStage";
import { ExportTab } from "./components/tabs/ExportTab";
import { CropTransformTab } from "./components/tabs/CropTransformTab";
import { SplitTab } from "./components/tabs/SplitTab";
import { PaletteTab } from "./components/tabs/PaletteTab";
import { ExifTab } from "./components/tabs/ExifTab";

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
  const imgRef = useRef<HTMLImageElement>(null);
  const [natSize, setNatSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [copiedImg, setCopiedImg] = useState(false);

  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [rotateDeg, setRotateDeg] = useState(0);

  const [format, setFormat] = useState<ImageFormat>("webp");
  const [quality, setQuality] = useState(84);
  const [lossless, setLossless] = useState(false);
  const [resizeW, setResizeW] = useState("");
  const [resizeH, setResizeH] = useState("");
  const [keepAspect, setKeepAspect] = useState(true);
  const [stripMetadata, setStripMetadata] = useState(true);
  const [grayscale, setGrayscale] = useState(false);

  const [splitCols, setSplitCols] = useState(2);
  const [splitRows, setSplitRows] = useState(1);
  const [splitFormat, setSplitFormat] = useState<"png" | "webp" | "jpg">("png");

  const [palette, setPalette] = useState<PaletteSwatch[]>([]);
  const [savedToVault, setSavedToVault] = useState(false);
  const [copiedHex, setCopiedHex] = useState<string | null>(null);
  const [exif, setExif] = useState<ImageExifInfo | null>(null);
  const [exifLoading, setExifLoading] = useState(false);

  const imgSrc = useMemo(
    () => (isTauriRuntime() ? convertFileSrc(item.path) : ""),
    [item.path]
  );

  const viewport = useImageViewport({ item, siblingImages, onSelectImage, isActive });
  const cropCtrl = useCropInteraction({ tool, itemPath: item.path, natSize, imgRef });

  useEffect(() => {
    setFlipH(false);
    setFlipV(false);
    setRotateDeg(0);
    setPalette([]);
    setExif(null);
    setResizeW("");
    setResizeH("");
  }, [item.path]);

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

  const suggestedName = useMemo(() => {
    const stem = stemOf(item.name);
    const sameExt = item.ext.toLowerCase() === format;
    const suffix =
      cropCtrl.effectiveCrop || flipH || flipV || rotateDeg % 360 !== 0
        ? "_edit"
        : sameExt
        ? "_opt"
        : "";
    return `${stem}${suffix}.${format}`;
  }, [item.name, item.ext, format, cropCtrl.effectiveCrop, flipH, flipV, rotateDeg]);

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
    cropCtrl.effectiveCrop || flipH || flipV || rotateDeg % 360 !== 0 || grayscale
  );

  const resetTransforms = () => {
    setFlipH(false);
    setFlipV(false);
    setRotateDeg(0);
    cropCtrl.resetCrop();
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

  const triggerExport = (override?: Partial<ImageEditRequest>) => {
    const out = (override?.outputFilename ?? outputName).trim();
    if (!out || out === item.name) return;
    onExport({
      inputPath: item.path,
      outputFilename: out,
      format,
      quality,
      lossless,
      crop: cropCtrl.effectiveCrop,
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

  return (
    <section
      className="flex-1 flex flex-col min-w-0"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      <ImageTopBar
        t={t}
        item={item}
        natSize={natSize}
        siblingImages={siblingImages}
        onSelectImage={onSelectImage}
        onClose={onClose}
        onOpenExternal={onOpenExternal}
        onOpenWaifu2x={onOpenWaifu2x}
        copiedImg={copiedImg}
        onCopyImage={() => void handleCopyImage()}
        flipH={flipH}
        flipV={flipV}
        rotateDeg={rotateDeg}
        hasTransforms={hasTransforms}
        onToggleFlipH={() => setFlipH((v) => !v)}
        onToggleFlipV={() => setFlipV((v) => !v)}
        onRotate90={() => setRotateDeg((d) => (d + 90) % 360)}
        onResetTransforms={resetTransforms}
        zoom={viewport.zoom}
        onStepZoom={viewport.stepZoom}
        onResetZoom={viewport.resetZoom}
      />

      <div className="flex-1 flex min-h-0 overflow-hidden">
        <ImageCanvasStage
          stageRef={viewport.stageRef}
          imgRef={imgRef}
          itemPath={item.path}
          itemName={item.name}
          imgSrc={imgSrc}
          tool={tool}
          zoom={viewport.zoom}
          pan={viewport.pan}
          panDragging={viewport.panDragging}
          rotateDeg={rotateDeg}
          flipH={flipH}
          flipV={flipV}
          grayscale={grayscale}
          crop={cropCtrl.crop}
          effectiveCrop={cropCtrl.effectiveCrop}
          cropPct={cropCtrl.cropPct}
          splitCols={splitCols}
          splitRows={splitRows}
          onImageLoad={handleImageLoad}
          onStartPanDrag={viewport.startPanDrag}
          onResetZoom={viewport.resetZoom}
          onZoomAt={viewport.zoomAt}
          onStartCropDrag={cropCtrl.startCropDrag}
        />

        <aside
          className="w-[292px] shrink-0 border-l flex flex-col overflow-hidden"
          style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
        >
          <div className="grid grid-cols-5 border-b shrink-0" style={{ borderColor: "var(--rule)" }}>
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
                  <span className="text-[9.5px] tracking-[0.06em] font-light">{label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-5">
            {tool === "export" && (
              <ExportTab
                itemName={item.name}
                format={format}
                onFormatChange={setFormat}
                quality={quality}
                onQualityChange={setQuality}
                lossless={lossless}
                onLosslessChange={setLossless}
                resizeW={resizeW}
                onResizeWChange={setResizeW}
                resizeH={resizeH}
                onResizeHChange={setResizeH}
                keepAspect={keepAspect}
                onKeepAspectChange={setKeepAspect}
                stripMetadata={stripMetadata}
                onStripMetadataChange={setStripMetadata}
                grayscale={grayscale}
                onGrayscaleChange={setGrayscale}
                outputName={outputName}
                onOutputNameChange={(v) => {
                  setOutputName(v);
                  setManualOutName(true);
                }}
                onExport={() => triggerExport()}
              />
            )}

            {tool === "crop" && (
              <CropTransformTab
                crop={cropCtrl.crop}
                effectiveCrop={cropCtrl.effectiveCrop}
                natSize={natSize}
                aspectLock={cropCtrl.aspectLock}
                trimTolerance={cropCtrl.trimTolerance}
                manualTrim={cropCtrl.manualTrim}
                flipH={flipH}
                flipV={flipV}
                rotateDeg={rotateDeg}
                outputName={outputName}
                onResetCrop={() => {
                  cropCtrl.setAspectLock(null);
                  if (natSize.w && natSize.h) {
                    cropCtrl.syncCropAndTrim({ x: 0, y: 0, w: natSize.w, h: natSize.h });
                  }
                }}
                onApplyAspectPreset={cropCtrl.applyAspectPreset}
                onCropFieldChange={(field, val) =>
                  cropCtrl.setCrop((prev) => (prev ? { ...prev, [field]: val } : null))
                }
                onTrimToleranceChange={cropCtrl.setTrimTolerance}
                onAutoTrim={cropCtrl.handleAutoTrim}
                onManualTrimChange={cropCtrl.applyManualTrim}
                onToggleFlipH={() => setFlipH((v) => !v)}
                onToggleFlipV={() => setFlipV((v) => !v)}
                onRotate90={() => setRotateDeg((d) => (d + 90) % 360)}
                onSaveCopy={() => triggerExport()}
              />
            )}

            {tool === "split" && (
              <SplitTab
                natSize={natSize}
                splitCols={splitCols}
                splitRows={splitRows}
                splitFormat={splitFormat}
                onColsChange={setSplitCols}
                onRowsChange={setSplitRows}
                onFormatChange={setSplitFormat}
                onSplit={() =>
                  onSplit({
                    inputPath: item.path,
                    cols: splitCols,
                    rows: splitRows,
                    format: splitFormat,
                    quality: 90,
                  })
                }
              />
            )}

            {tool === "color" && (
              <PaletteTab
                t={t}
                item={item}
                workspaceId={workspaceId}
                palette={palette}
                copiedHex={copiedHex}
                savedToVault={savedToVault}
                onCopyHex={copyHex}
                onSavedToVault={() => {
                  setSavedToVault(true);
                  window.setTimeout(() => setSavedToVault(false), 1800);
                }}
                onOpenSwatches={onOpenSwatches}
              />
            )}

            {tool === "exif" && (
              <ExifTab exif={exif} exifLoading={exifLoading} onStripOnly={triggerStripOnly} />
            )}
          </div>
        </aside>
      </div>
    </section>
  );
}
