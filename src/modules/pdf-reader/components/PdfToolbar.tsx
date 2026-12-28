import {
  ChevronLeft,
  ChevronRight,
  FileText,
  Layers,
  PanelLeft,
  PanelRight,
  RotateCw,
  Scissors,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { WorkspaceItem } from "../../../core/types";
import { Button } from "../../../core/ui";

interface PdfToolbarProps {
  item: WorkspaceItem;
  numPages: number;
  pageNum: number;
  zoom: number;
  inspectorOpen: boolean;
  textDrawerOpen: boolean;
  extractOpen: boolean;
  mergeOpen: boolean;
  onToggleThumbs: () => void;
  onSetPageNum: (page: number) => void;
  onZoomChange: (nextZoom: number) => void;
  onRotate: () => void;
  onToggleTextDrawer: () => void;
  onToggleExtract: () => void;
  onToggleMerge: () => void;
  onToggleInspector: () => void;
}

export function PdfToolbar({
  item,
  numPages,
  pageNum,
  zoom,
  inspectorOpen,
  textDrawerOpen,
  extractOpen,
  mergeOpen,
  onToggleThumbs,
  onSetPageNum,
  onZoomChange,
  onRotate,
  onToggleTextDrawer,
  onToggleExtract,
  onToggleMerge,
  onToggleInspector,
}: PdfToolbarProps) {
  return (
    <div
      className="h-[46px] shrink-0 px-3 border-b flex items-center justify-between gap-2 select-none"
      style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
    >
      <div className="flex items-center gap-1.5 min-w-0">
        <Button
          variant="icon"
          size="sm"
          onClick={onToggleThumbs}
          title="Toggle Thumbnails"
        >
          <PanelLeft className="w-3.5 h-3.5 stroke-[1.4]" />
        </Button>
        <span
          className="text-[12.5px] font-light truncate max-w-[240px]"
          style={{ color: "var(--ink-primary)" }}
          title={item.relPath}
        >
          {item.name}
        </span>
        <span
          className="font-mono-tech text-[9.5px] px-1.5 py-0.5 rounded-[2px] border"
          style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
        >
          PDF · {numPages || "—"}p
        </span>
      </div>

      {/* Page & Zoom controls */}
      <div className="flex items-center gap-1">
        <Button
          variant="icon"
          size="sm"
          disabled={pageNum <= 1}
          onClick={() => onSetPageNum(Math.max(1, pageNum - 1))}
          title="Previous Page"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </Button>
        <div className="flex items-center gap-1 font-mono-tech text-[11px] px-1">
          <input
            type="number"
            min={1}
            max={Math.max(1, numPages)}
            value={pageNum}
            onChange={(e) => {
              const n = Number(e.target.value);
              if (!Number.isNaN(n) && n >= 1 && n <= numPages) onSetPageNum(n);
            }}
            className="w-11 h-6 text-center rounded-[2px] border bg-transparent outline-none"
            style={{ borderColor: "var(--rule-strong)", color: "var(--ink-primary)" }}
          />
          <span style={{ color: "var(--ink-muted)" }}>/ {numPages || 0}</span>
        </div>
        <Button
          variant="icon"
          size="sm"
          disabled={pageNum >= numPages}
          onClick={() => onSetPageNum(Math.min(numPages, pageNum + 1))}
          title="Next Page"
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </Button>

        <span className="w-[1px] h-4 mx-1" style={{ backgroundColor: "var(--rule)" }} />

        <Button
          variant="icon"
          size="sm"
          onClick={() => onZoomChange(Math.max(0.5, Number((zoom - 0.15).toFixed(2))))}
          title="Zoom Out"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </Button>
        <span
          className="font-mono-tech text-[10.5px] w-11 text-center"
          style={{ color: "var(--ink-secondary)" }}
        >
          {Math.round(zoom * 100)}%
        </span>
        <Button
          variant="icon"
          size="sm"
          onClick={() => onZoomChange(Math.min(2.6, Number((zoom + 0.15).toFixed(2))))}
          title="Zoom In"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </Button>
        <Button
          variant="icon"
          size="sm"
          onClick={onRotate}
          title="Rotate 90°"
        >
          <RotateCw className="w-3.5 h-3.5" />
        </Button>
      </div>

      {/* Tools */}
      <div className="flex items-center gap-1">
        <Button
          variant={textDrawerOpen ? "primary" : "ghost"}
          size="sm"
          onClick={onToggleTextDrawer}
          title="Extracted Text & Search"
        >
          <FileText className="w-3.5 h-3.5 mr-1" />
          <span>Text</span>
        </Button>
        <Button
          variant={extractOpen ? "primary" : "ghost"}
          size="sm"
          onClick={onToggleExtract}
          title="Extract Pages"
        >
          <Scissors className="w-3.5 h-3.5 mr-1" />
          <span>Extract</span>
        </Button>
        <Button
          variant={mergeOpen ? "primary" : "ghost"}
          size="sm"
          onClick={onToggleMerge}
          title="Merge PDFs"
        >
          <Layers className="w-3.5 h-3.5 mr-1" />
          <span>Merge</span>
        </Button>
        <Button
          variant={inspectorOpen ? "primary" : "icon"}
          size="sm"
          onClick={onToggleInspector}
          title="Toggle Inspector"
        >
          <PanelRight className="w-3.5 h-3.5 stroke-[1.4]" />
        </Button>
      </div>
    </div>
  );
}
