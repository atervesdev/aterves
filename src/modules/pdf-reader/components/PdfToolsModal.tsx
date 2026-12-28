import { Check, Copy, Search, X } from "lucide-react";
import type { WorkspaceItem } from "../../../core/types";
import { Button, Input } from "../../../core/ui";

interface PdfToolsModalProps {
  extractOpen: boolean;
  mergeOpen: boolean;
  toolMessage: string | null;
  toolBusy: boolean;
  pagesSpec: string;
  extractName: string;
  mergeName: string;
  workspacePdfs: WorkspaceItem[];
  selectedMergePaths: string[];
  onPagesSpecChange: (val: string) => void;
  onExtractNameChange: (val: string) => void;
  onMergeNameChange: (val: string) => void;
  onToggleMergePath: (path: string) => void;
  onExtractSubmit: () => void;
  onMergeSubmit: () => void;
  onCloseExtract: () => void;
  onCloseMerge: () => void;
  onClearMessage: () => void;
}

export function PdfToolsModal({
  extractOpen,
  mergeOpen,
  toolMessage,
  toolBusy,
  pagesSpec,
  extractName,
  mergeName,
  workspacePdfs,
  selectedMergePaths,
  onPagesSpecChange,
  onExtractNameChange,
  onMergeNameChange,
  onToggleMergePath,
  onExtractSubmit,
  onMergeSubmit,
  onCloseExtract,
  onCloseMerge,
  onClearMessage,
}: PdfToolsModalProps) {
  if (!extractOpen && !mergeOpen && !toolMessage) return null;

  return (
    <div
      className="px-4 py-2.5 border-b flex flex-wrap items-center gap-3 text-[11.5px]"
      style={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--rule)" }}
    >
      {extractOpen && (
        <>
          <span
            className="font-mono-tech text-[10px] uppercase tracking-[0.14em]"
            style={{ color: "var(--ink-muted)" }}
          >
            Extract Pages
          </span>
          <Input
            value={pagesSpec}
            onChange={(e) => onPagesSpecChange(e.target.value)}
            placeholder="e.g. 1-3, 5"
            mono
            className="w-32 h-7"
          />
          <Input
            value={extractName}
            onChange={(e) => onExtractNameChange(e.target.value)}
            placeholder="output name (optional)"
            mono
            className="w-48 h-7"
          />
          <Button variant="accent" size="sm" disabled={toolBusy} onClick={onExtractSubmit}>
            {toolBusy ? "Working…" : "Save Extracted PDF"}
          </Button>
          <Button variant="icon" size="sm" onClick={onCloseExtract}>
            <X className="w-3 h-3" />
          </Button>
        </>
      )}

      {mergeOpen && (
        <div className="w-full flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span
              className="font-mono-tech text-[10px] uppercase tracking-[0.14em]"
              style={{ color: "var(--ink-muted)" }}
            >
              Merge Workspace PDFs ({selectedMergePaths.length} selected)
            </span>
            <div className="flex items-center gap-2">
              <Input
                value={mergeName}
                onChange={(e) => onMergeNameChange(e.target.value)}
                placeholder="merged.pdf"
                mono
                className="w-44 h-7"
              />
              <Button
                variant="accent"
                size="sm"
                disabled={toolBusy || selectedMergePaths.length < 2}
                onClick={onMergeSubmit}
              >
                {toolBusy ? "Merging…" : "Merge PDFs"}
              </Button>
              <Button variant="icon" size="sm" onClick={onCloseMerge}>
                <X className="w-3 h-3" />
              </Button>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {workspacePdfs.map((pdf) => {
              const active = selectedMergePaths.includes(pdf.path);
              return (
                <button
                  key={pdf.path}
                  type="button"
                  onClick={() => onToggleMergePath(pdf.path)}
                  className="px-2 py-1 rounded-[2px] border font-mono-tech text-[10.5px] cursor-pointer"
                  style={{
                    borderColor: active ? "var(--accent)" : "var(--rule)",
                    backgroundColor: active ? "var(--accent-soft)" : "transparent",
                    color: active ? "var(--accent)" : "var(--ink-secondary)",
                  }}
                >
                  {active ? `#${selectedMergePaths.indexOf(pdf.path) + 1} ` : ""}
                  {pdf.name}
                </button>
              );
            })}
            {workspacePdfs.length < 2 && (
              <span className="text-[11px]" style={{ color: "var(--ink-muted)" }}>
                Add another .pdf in this folder to merge.
              </span>
            )}
          </div>
        </div>
      )}

      {toolMessage && !extractOpen && !mergeOpen && (
        <div className="w-full flex items-center justify-between font-mono-tech text-[11px]">
          <span style={{ color: "var(--accent)" }}>{toolMessage}</span>
          <button
            type="button"
            onClick={onClearMessage}
            className="cursor-pointer"
            style={{ color: "var(--ink-muted)" }}
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}
    </div>
  );
}

interface PdfTextDrawerProps {
  pageNum: number;
  copied: boolean;
  searchQuery: string;
  searchMatches: { page: number; snippet: string }[];
  currentPageText: string;
  onCopyText: () => void;
  onSearchQueryChange: (val: string) => void;
  onSelectPage: (page: number) => void;
}

export function PdfTextDrawer({
  pageNum,
  copied,
  searchQuery,
  searchMatches,
  currentPageText,
  onCopyText,
  onSearchQueryChange,
  onSelectPage,
}: PdfTextDrawerProps) {
  return (
    <div
      className="w-[300px] shrink-0 border-l flex flex-col min-h-0"
      style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
    >
      <div className="p-3 border-b space-y-2" style={{ borderColor: "var(--rule)" }}>
        <div className="flex items-center justify-between">
          <span
            className="font-mono-tech text-[10px] uppercase tracking-[0.14em]"
            style={{ color: "var(--ink-muted)" }}
          >
            TEXT &amp; SEARCH · P.{pageNum}
          </span>
          <Button variant="ghost" size="sm" onClick={onCopyText}>
            {copied ? <Check className="w-3 h-3 mr-1" /> : <Copy className="w-3 h-3 mr-1" />}
            <span>{copied ? "Copied" : "Copy"}</span>
          </Button>
        </div>
        <div className="relative">
          <Search
            className="w-3 h-3 absolute left-2 top-1/2 -translate-y-1/2"
            style={{ color: "var(--ink-faint)" }}
          />
          <input
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            placeholder="Search inside PDF…"
            className="w-full h-7 pl-7 pr-2 text-[11.5px] rounded-[2px] border bg-transparent outline-none"
            style={{ borderColor: "var(--rule-strong)", color: "var(--ink-primary)" }}
          />
        </div>
      </div>

      {searchQuery.trim() ? (
        <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
          <div className="font-mono-tech text-[9.5px] px-1" style={{ color: "var(--ink-muted)" }}>
            {searchMatches.length} PAGE MATCH(ES)
          </div>
          {searchMatches.map((m) => (
            <button
              key={m.page}
              type="button"
              onClick={() => onSelectPage(m.page)}
              className="w-full text-left p-2 rounded-[2px] border hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{
                borderColor: m.page === pageNum ? "var(--accent)" : "var(--rule)",
              }}
            >
              <div className="font-mono-tech text-[9.5px]" style={{ color: "var(--accent)" }}>
                PAGE {m.page}
              </div>
              <div
                className="text-[11px] font-light line-clamp-3 mt-0.5"
                style={{ color: "var(--ink-secondary)" }}
              >
                {m.snippet}
              </div>
            </button>
          ))}
        </div>
      ) : (
        <div
          className="flex-1 overflow-y-auto p-3 font-mono-tech text-[11px] leading-relaxed whitespace-pre-wrap select-text"
          style={{ color: "var(--ink-secondary)" }}
        >
          {currentPageText || "No selectable text extracted on this page (may be a scanned image)."}
        </div>
      )}
    </div>
  );
}
