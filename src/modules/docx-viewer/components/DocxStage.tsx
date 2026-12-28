import type { RefObject } from "react";
import { Check, Copy, ExternalLink, RefreshCw, Search } from "lucide-react";
import { Button } from "../../../core/ui";
import type { DocxInfo } from "../api";
import { formatIsoDate, type ViewMode } from "../docxHelpers";

interface DocxStageProps {
  loading: boolean;
  rendering: boolean;
  error: string | null;
  viewMode: ViewMode;
  zoom: number;
  viewportRef: RefObject<HTMLDivElement | null>;
  bodyContainerRef: RefObject<HTMLDivElement | null>;
  styleContainerRef: RefObject<HTMLDivElement | null>;
  onDocumentClick: (e: React.MouseEvent<HTMLDivElement>) => void;
  onRetry: () => void;
  onOpenExternal: () => void;
  textDrawerOpen: boolean;
  docInfo: DocxInfo | null;
  copied: boolean;
  drawerQuery: string;
  drawerMatches: { index: number; text: string }[];
  onCopyText: () => void;
  onDrawerQueryChange: (val: string) => void;
}

export function DocxStage({
  loading,
  rendering,
  error,
  viewMode,
  zoom,
  viewportRef,
  bodyContainerRef,
  styleContainerRef,
  onDocumentClick,
  onRetry,
  onOpenExternal,
  textDrawerOpen,
  docInfo,
  copied,
  drawerQuery,
  drawerMatches,
  onCopyText,
  onDrawerQueryChange,
}: DocxStageProps) {
  return (
    <>
      <div
        ref={viewportRef}
        className="flex-1 overflow-auto min-w-0 min-h-0 relative"
        style={{ backgroundColor: "var(--bg-canvas)" }}
      >
        {(loading || rendering) && !error && (
          <div className="h-full flex items-center justify-center">
            <div
              className="font-mono-tech text-[11.5px] tracking-[0.14em]"
              style={{ color: "var(--ink-muted)" }}
            >
              {loading ? "LOADING DOCX…" : "RENDERING DOCUMENT…"}
            </div>
          </div>
        )}

        {error && (
          <div className="h-full flex items-center justify-center p-6">
            <div className="max-w-md text-center space-y-3">
              <div
                className="font-mono-tech text-[11px] uppercase tracking-[0.14em]"
                style={{ color: "var(--accent)" }}
              >
                DOCX LOAD ERROR
              </div>
              <p className="text-[12px] font-light" style={{ color: "var(--ink-secondary)" }}>
                {error}
              </p>
              <div className="pt-1 flex items-center justify-center gap-2">
                <Button variant="ghost" size="sm" onClick={onRetry}>
                  <RefreshCw className="w-3 h-3 mr-1.5" />
                  Retry
                </Button>
                <Button variant="accent" size="sm" onClick={onOpenExternal}>
                  <ExternalLink className="w-3 h-3 mr-1.5" />
                  Open in Default App
                </Button>
              </div>
            </div>
          </div>
        )}

        <div ref={styleContainerRef} className="hidden" />
        <div
          className={`aterves-docx-stage ${viewMode === "flow" ? "is-flow" : "is-page"} ${
            loading || rendering || error ? "hidden" : ""
          }`}
          style={{ zoom }}
          onClick={onDocumentClick}
        >
          <div ref={bodyContainerRef} />
        </div>
      </div>

      {textDrawerOpen && (
        <div
          className="w-[310px] shrink-0 border-l flex flex-col min-h-0"
          style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
        >
          <div className="p-3 border-b space-y-2.5" style={{ borderColor: "var(--rule)" }}>
            <div className="flex items-center justify-between">
              <span
                className="font-mono-tech text-[10px] uppercase tracking-[0.14em]"
                style={{ color: "var(--ink-muted)" }}
              >
                DOCUMENT TEXT &amp; INFO
              </span>
              <Button variant="ghost" size="sm" onClick={onCopyText}>
                {copied ? <Check className="w-3 h-3 mr-1" /> : <Copy className="w-3 h-3 mr-1" />}
                <span>{copied ? "Copied" : "Copy All"}</span>
              </Button>
            </div>

            {docInfo && (
              <div
                className="p-2 rounded-[2px] border space-y-1 font-mono-tech text-[10px]"
                style={{ borderColor: "var(--rule)", backgroundColor: "var(--bg-canvas)" }}
              >
                {docInfo.metadata.title && (
                  <div className="flex justify-between gap-2">
                    <span style={{ color: "var(--ink-muted)" }}>TITLE</span>
                    <span
                      className="truncate text-right"
                      style={{ color: "var(--ink-primary)" }}
                      title={docInfo.metadata.title}
                    >
                      {docInfo.metadata.title}
                    </span>
                  </div>
                )}
                {docInfo.metadata.creator && (
                  <div className="flex justify-between gap-2">
                    <span style={{ color: "var(--ink-muted)" }}>AUTHOR</span>
                    <span className="truncate text-right" style={{ color: "var(--ink-secondary)" }}>
                      {docInfo.metadata.creator}
                    </span>
                  </div>
                )}
                {docInfo.metadata.lastModifiedBy &&
                  docInfo.metadata.lastModifiedBy !== docInfo.metadata.creator && (
                    <div className="flex justify-between gap-2">
                      <span style={{ color: "var(--ink-muted)" }}>EDITED BY</span>
                      <span
                        className="truncate text-right"
                        style={{ color: "var(--ink-secondary)" }}
                      >
                        {docInfo.metadata.lastModifiedBy}
                      </span>
                    </div>
                  )}
                {formatIsoDate(docInfo.metadata.modified) && (
                  <div className="flex justify-between gap-2">
                    <span style={{ color: "var(--ink-muted)" }}>MODIFIED</span>
                    <span className="truncate text-right" style={{ color: "var(--ink-secondary)" }}>
                      {formatIsoDate(docInfo.metadata.modified)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between gap-2">
                  <span style={{ color: "var(--ink-muted)" }}>STATS</span>
                  <span style={{ color: "var(--ink-secondary)" }}>
                    {docInfo.wordCount.toLocaleString()}w · {docInfo.charCount.toLocaleString()}ch
                  </span>
                </div>
              </div>
            )}

            <div className="relative">
              <Search
                className="w-3 h-3 absolute left-2 top-1/2 -translate-y-1/2"
                style={{ color: "var(--ink-faint)" }}
              />
              <input
                value={drawerQuery}
                onChange={(e) => onDrawerQueryChange(e.target.value)}
                placeholder="Filter extracted paragraphs…"
                className="w-full h-7 pl-7 pr-2 text-[11.5px] rounded-[2px] border bg-transparent outline-none"
                style={{ borderColor: "var(--rule-strong)", color: "var(--ink-primary)" }}
              />
            </div>
          </div>

          {drawerQuery.trim() ? (
            <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
              <div className="font-mono-tech text-[9.5px] px-1" style={{ color: "var(--ink-muted)" }}>
                {drawerMatches.length} PARAGRAPH MATCH(ES)
              </div>
              {drawerMatches.map((m) => (
                <div
                  key={m.index}
                  className="p-2 rounded-[2px] border select-text"
                  style={{ borderColor: "var(--rule)", backgroundColor: "var(--bg-canvas)" }}
                >
                  <div className="font-mono-tech text-[9px]" style={{ color: "var(--accent)" }}>
                    ¶ {m.index}
                  </div>
                  <div
                    className="text-[11px] font-light mt-0.5 leading-relaxed whitespace-pre-wrap"
                    style={{ color: "var(--ink-secondary)" }}
                  >
                    {m.text}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div
              className="flex-1 overflow-y-auto p-3 font-mono-tech text-[11px] leading-relaxed whitespace-pre-wrap select-text"
              style={{ color: "var(--ink-secondary)" }}
            >
              {docInfo?.text || "No text extracted from this document."}
            </div>
          )}
        </div>
      )}
    </>
  );
}
