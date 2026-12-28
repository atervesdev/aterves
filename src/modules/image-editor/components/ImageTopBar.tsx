import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  FlipHorizontal2,
  FlipVertical2,
  Maximize2,
  RotateCcw,
  RotateCw,
  Sparkles,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { Dictionary } from "../../../core/i18n";
import type { WorkspaceItem } from "../../../core/types";
import { MAX_IMAGE_ZOOM, MIN_IMAGE_ZOOM } from "../hooks/useImageViewport";

interface ImageTopBarProps {
  t: Dictionary;
  item: WorkspaceItem;
  natSize: { w: number; h: number };
  siblingImages: WorkspaceItem[];
  onSelectImage?: (item: WorkspaceItem) => void;
  onClose: () => void;
  onOpenExternal: (path: string) => void;
  onOpenWaifu2x?: () => void;
  copiedImg: boolean;
  onCopyImage: () => void;
  flipH: boolean;
  flipV: boolean;
  rotateDeg: number;
  hasTransforms: boolean;
  onToggleFlipH: () => void;
  onToggleFlipV: () => void;
  onRotate90: () => void;
  onResetTransforms: () => void;
  zoom: number;
  onStepZoom: (factor: number) => void;
  onResetZoom: () => void;
}

export function ImageTopBar({
  t,
  item,
  natSize,
  siblingImages,
  onSelectImage,
  onClose,
  onOpenExternal,
  onOpenWaifu2x,
  copiedImg,
  onCopyImage,
  flipH,
  flipV,
  rotateDeg,
  hasTransforms,
  onToggleFlipH,
  onToggleFlipV,
  onRotate90,
  onResetTransforms,
  zoom,
  onStepZoom,
  onResetZoom,
}: ImageTopBarProps) {
  return (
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
            const next = siblingImages[(currentIdx + delta + siblingImages.length) % siblingImages.length];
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
              <span className="font-mono-tech text-[10px] px-1" style={{ color: "var(--ink-faint)" }}>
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
          onClick={onCopyImage}
          className="h-7 px-2.5 rounded-[2px] flex items-center gap-1.5 text-[11.5px] font-light hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
          style={{ color: copiedImg ? "var(--accent)" : "var(--ink-secondary)" }}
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
          onClick={onToggleFlipH}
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
          onClick={onToggleFlipV}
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
          onClick={onRotate90}
          className="w-7 h-7 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer"
          style={{
            backgroundColor: rotateDeg % 360 !== 0 ? "var(--bg-active)" : "transparent",
            color: rotateDeg % 360 !== 0 ? "var(--accent)" : "var(--ink-muted)",
          }}
          title="Rotate 90°"
        >
          <RotateCw className="w-3.5 h-3.5 stroke-[1.35]" />
        </button>

        {hasTransforms && (
          <button
            onClick={onResetTransforms}
            className="w-7 h-7 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ color: "var(--ink-muted)" }}
            title="Reset transforms"
          >
            <RotateCcw className="w-3.5 h-3.5 stroke-[1.35]" />
          </button>
        )}

        <span className="w-[1px] h-3.5 mx-1" style={{ backgroundColor: "var(--rule)" }} />

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => onStepZoom(1 / 1.25)}
            disabled={zoom <= MIN_IMAGE_ZOOM}
            className="w-7 h-7 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-35 disabled:pointer-events-none"
            style={{ color: "var(--ink-muted)" }}
            title="Zoom out (Ctrl + -)"
          >
            <ZoomOut className="w-3.5 h-3.5 stroke-[1.35]" />
          </button>

          <button
            type="button"
            onClick={onResetZoom}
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
            onClick={() => onStepZoom(1.25)}
            disabled={zoom >= MAX_IMAGE_ZOOM}
            className="w-7 h-7 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-35 disabled:pointer-events-none"
            style={{ color: "var(--ink-muted)" }}
            title="Zoom in (Ctrl + +)"
          >
            <ZoomIn className="w-3.5 h-3.5 stroke-[1.35]" />
          </button>

          {zoom !== 1 && (
            <button
              type="button"
              onClick={onResetZoom}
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
  );
}
