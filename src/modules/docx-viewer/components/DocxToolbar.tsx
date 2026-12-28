import type { RefObject } from "react";
import {
  AlignJustify,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileText,
  Maximize2,
  PanelLeft,
  PanelRight,
  RefreshCw,
  Search,
  StickyNote,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { WorkspaceItem } from "../../../core/types";
import { Button } from "../../../core/ui";
import type { ViewMode } from "../docxHelpers";

interface DocxToolbarProps {
  item: WorkspaceItem;
  displayPageCount: number;
  wordCount: number;
  viewMode: ViewMode;
  zoom: number;
  outlineOpen: boolean;
  textDrawerOpen: boolean;
  inspectorOpen: boolean;
  findOpen: boolean;
  findQuery: string;
  findHitCount: number;
  findIndex: number;
  findInputRef: RefObject<HTMLInputElement | null>;
  onToggleOutline: () => void;
  onSetViewMode: (mode: ViewMode) => void;
  onZoomChange: (nextZoom: number) => void;
  onFitWidth: () => void;
  onToggleFind: () => void;
  onFindQueryChange: (val: string) => void;
  onJumpToFindHit: (nextIdx: number) => void;
  onCloseFind: () => void;
  onToggleTextDrawer: () => void;
  onReload: () => void;
  onOpenExternal: () => void;
  onToggleInspector: () => void;
}

export function DocxToolbar({
  item,
  displayPageCount,
  wordCount,
  viewMode,
  zoom,
  outlineOpen,
  textDrawerOpen,
  inspectorOpen,
  findOpen,
  findQuery,
  findHitCount,
  findIndex,
  findInputRef,
  onToggleOutline,
  onSetViewMode,
  onZoomChange,
  onFitWidth,
  onToggleFind,
  onFindQueryChange,
  onJumpToFindHit,
  onCloseFind,
  onToggleTextDrawer,
  onReload,
  onOpenExternal,
  onToggleInspector,
}: DocxToolbarProps) {
  return (
    <>
      <div
        className="h-[46px] shrink-0 px-3 border-b flex items-center justify-between gap-2 select-none"
        style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
      >
        {/* Left: Outline toggle, filename & badge */}
        <div className="flex items-center gap-1.5 min-w-0">
          <Button
            variant={outlineOpen ? "primary" : "icon"}
            size="sm"
            onClick={onToggleOutline}
            title="Toggle Document Outline"
          >
            <PanelLeft className="w-3.5 h-3.5 stroke-[1.4]" />
          </Button>
          <span
            className="text-[12.5px] font-light truncate max-w-[230px]"
            style={{ color: "var(--ink-primary)" }}
            title={item.relPath}
          >
            {item.name}
          </span>
          <span
            className="font-mono-tech text-[9.5px] px-1.5 py-0.5 rounded-[2px] border shrink-0"
            style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
          >
            DOCX
            {displayPageCount > 0 ? ` · ${displayPageCount}p` : ""}
            {wordCount > 0 ? ` · ${wordCount.toLocaleString()}w` : ""}
          </span>
          <span
            className="font-mono-tech text-[9px] uppercase tracking-[0.12em] px-1.5 py-0.5 rounded-[2px] border shrink-0"
            style={{ borderColor: "var(--rule)", color: "var(--ink-faint)" }}
          >
            READ-ONLY
          </span>
        </div>

        {/* Center: View Mode & Zoom */}
        <div className="flex items-center gap-1">
          <div
            className="flex items-center rounded-[2px] border p-0.5"
            style={{ borderColor: "var(--rule-strong)", backgroundColor: "var(--bg-canvas)" }}
          >
            <button
              type="button"
              onClick={() => onSetViewMode("page")}
              className="px-2 h-5 rounded-[1px] flex items-center gap-1 font-mono-tech text-[9.5px] uppercase tracking-[0.08em] cursor-pointer transition-colors"
              style={{
                backgroundColor: viewMode === "page" ? "var(--ink-primary)" : "transparent",
                color: viewMode === "page" ? "var(--bg-canvas)" : "var(--ink-muted)",
              }}
              title="Word Page Layout"
            >
              <StickyNote className="w-2.5 h-2.5" />
              <span>Page</span>
            </button>
            <button
              type="button"
              onClick={() => onSetViewMode("flow")}
              className="px-2 h-5 rounded-[1px] flex items-center gap-1 font-mono-tech text-[9.5px] uppercase tracking-[0.08em] cursor-pointer transition-colors"
              style={{
                backgroundColor: viewMode === "flow" ? "var(--ink-primary)" : "transparent",
                color: viewMode === "flow" ? "var(--bg-canvas)" : "var(--ink-muted)",
              }}
              title="Responsive Flow Width"
            >
              <AlignJustify className="w-2.5 h-2.5" />
              <span>Flow</span>
            </button>
          </div>

          <span className="w-[1px] h-4 mx-1" style={{ backgroundColor: "var(--rule)" }} />

          <Button
            variant="icon"
            size="sm"
            onClick={() => onZoomChange(Math.max(0.5, Number((zoom - 0.1).toFixed(2))))}
            title="Zoom Out (Ctrl+-)"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </Button>
          <button
            type="button"
            onClick={() => onZoomChange(1)}
            className="font-mono-tech text-[10.5px] w-11 text-center cursor-pointer hover:underline"
            style={{ color: "var(--ink-secondary)" }}
            title="Reset Zoom to 100% (Ctrl+0)"
          >
            {Math.round(zoom * 100)}%
          </button>
          <Button
            variant="icon"
            size="sm"
            onClick={() => onZoomChange(Math.min(2.2, Number((zoom + 0.1).toFixed(2))))}
            title="Zoom In (Ctrl++)"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </Button>
          <Button variant="icon" size="sm" onClick={onFitWidth} title="Fit Page Width">
            <Maximize2 className="w-3 h-3" />
          </Button>
        </div>

        {/* Right: Find, Text/Info, Reload, External App, Inspector */}
        <div className="flex items-center gap-1">
          <Button
            variant={findOpen ? "primary" : "ghost"}
            size="sm"
            onClick={onToggleFind}
            title="Find in Document (Ctrl+F)"
          >
            <Search className="w-3.5 h-3.5 mr-1" />
            <span>Find</span>
          </Button>
          <Button
            variant={textDrawerOpen ? "primary" : "ghost"}
            size="sm"
            onClick={onToggleTextDrawer}
            title="Document Info & Extracted Text"
          >
            <FileText className="w-3.5 h-3.5 mr-1" />
            <span>Text</span>
          </Button>
          <Button variant="icon" size="sm" onClick={onReload} title="Reload from Disk">
            <RefreshCw className="w-3.5 h-3.5 stroke-[1.4]" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={onOpenExternal}
            title="Open in Default App (Word / LibreOffice)"
          >
            <ExternalLink className="w-3.5 h-3.5 mr-1" />
            <span>Open App</span>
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

      {findOpen && (
        <div
          className="px-3 py-1.5 border-b flex items-center justify-end gap-2 select-none"
          style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--rule)" }}
        >
          <div className="relative flex items-center">
            <Search
              className="w-3 h-3 absolute left-2 pointer-events-none"
              style={{ color: "var(--ink-faint)" }}
            />
            <input
              ref={findInputRef}
              value={findQuery}
              onChange={(e) => onFindQueryChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  onJumpToFindHit(e.shiftKey ? findIndex - 1 : findIndex + 1);
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  onCloseFind();
                }
              }}
              placeholder="Find in document…"
              className="w-60 h-7 pl-7 pr-2 text-[11.5px] rounded-[2px] border bg-transparent outline-none"
              style={{ borderColor: "var(--rule-strong)", color: "var(--ink-primary)" }}
            />
          </div>
          <span
            className="font-mono-tech text-[10px] min-w-[54px] text-center"
            style={{ color: "var(--ink-muted)" }}
          >
            {findQuery.trim()
              ? findHitCount > 0
                ? `${findIndex + 1} / ${findHitCount}`
                : "0 / 0"
              : "—"}
          </span>
          <Button
            variant="icon"
            size="sm"
            disabled={findHitCount === 0}
            onClick={() => onJumpToFindHit(findIndex - 1)}
            title="Previous Match (Shift+Enter)"
          >
            <ChevronUp className="w-3.5 h-3.5" />
          </Button>
          <Button
            variant="icon"
            size="sm"
            disabled={findHitCount === 0}
            onClick={() => onJumpToFindHit(findIndex + 1)}
            title="Next Match (Enter)"
          >
            <ChevronDown className="w-3.5 h-3.5" />
          </Button>
          <Button variant="icon" size="sm" onClick={onCloseFind} title="Close Find (Esc)">
            <X className="w-3.5 h-3.5" />
          </Button>
        </div>
      )}
    </>
  );
}
