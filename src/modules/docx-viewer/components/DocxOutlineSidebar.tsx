import { ListTree } from "lucide-react";
import type { DocxInfo } from "../api";
import type { OutlineHeading } from "../docxHelpers";

interface DocxOutlineSidebarProps {
  outlineTab: "outline" | "pages";
  headings: OutlineHeading[];
  renderedPageCount: number;
  activeHeadingId: string | null;
  docInfo: DocxInfo | null;
  onSetOutlineTab: (tab: "outline" | "pages") => void;
  onSelectHeading: (heading: OutlineHeading) => void;
  onScrollToPage: (pageIdx: number) => void;
}

export function DocxOutlineSidebar({
  outlineTab,
  headings,
  renderedPageCount,
  activeHeadingId,
  docInfo,
  onSetOutlineTab,
  onSelectHeading,
  onScrollToPage,
}: DocxOutlineSidebarProps) {
  return (
    <div
      className="w-[210px] shrink-0 border-r flex flex-col min-h-0 select-none"
      style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
    >
      <div
        className="px-2.5 py-2 border-b flex items-center justify-between gap-1"
        style={{ borderColor: "var(--rule)" }}
      >
        <div className="flex items-center gap-1">
          <ListTree className="w-3 h-3" style={{ color: "var(--ink-muted)" }} />
          <span
            className="font-mono-tech text-[9.5px] uppercase tracking-[0.14em]"
            style={{ color: "var(--ink-muted)" }}
          >
            {outlineTab === "outline" ? "Outline" : "Pages"}
          </span>
        </div>
        {renderedPageCount > 1 && (
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => onSetOutlineTab("outline")}
              className="px-1.5 py-0.5 rounded-[2px] font-mono-tech text-[9px] uppercase cursor-pointer"
              style={{
                backgroundColor:
                  outlineTab === "outline" ? "var(--bg-active)" : "transparent",
                color:
                  outlineTab === "outline" ? "var(--ink-primary)" : "var(--ink-muted)",
              }}
            >
              TOC
            </button>
            <button
              type="button"
              onClick={() => onSetOutlineTab("pages")}
              className="px-1.5 py-0.5 rounded-[2px] font-mono-tech text-[9px] uppercase cursor-pointer"
              style={{
                backgroundColor:
                  outlineTab === "pages" ? "var(--bg-active)" : "transparent",
                color:
                  outlineTab === "pages" ? "var(--ink-primary)" : "var(--ink-muted)",
              }}
            >
              {renderedPageCount}p
            </button>
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
        {outlineTab === "outline" ? (
          headings.length > 0 ? (
            headings.map((h) => {
              const active = activeHeadingId === h.id;
              return (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => onSelectHeading(h)}
                  className="w-full text-left py-1.5 pr-2 rounded-[2px] text-[11px] leading-snug hover:bg-[var(--bg-hover)] transition-colors cursor-pointer truncate block"
                  style={{
                    paddingLeft: `${8 + (h.level - 1) * 10}px`,
                    color: active ? "var(--accent)" : "var(--ink-secondary)",
                    backgroundColor: active ? "var(--bg-active)" : "transparent",
                    fontWeight: h.level === 1 ? 500 : 300,
                  }}
                  title={h.text}
                >
                  {h.text}
                </button>
              );
            })
          ) : (
            <div
              className="p-2 text-[11px] font-light leading-relaxed"
              style={{ color: "var(--ink-muted)" }}
            >
              No heading styles detected in this document.
            </div>
          )
        ) : (
          Array.from({ length: renderedPageCount }, (_, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => onScrollToPage(idx)}
              className="w-full text-left px-2.5 py-1.5 rounded-[2px] border flex items-center justify-between hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
              style={{ borderColor: "var(--rule)" }}
            >
              <span className="text-[11px]" style={{ color: "var(--ink-secondary)" }}>
                Section / Page
              </span>
              <span className="font-mono-tech text-[10px]" style={{ color: "var(--ink-muted)" }}>
                {String(idx + 1).padStart(2, "0")}
              </span>
            </button>
          ))
        )}
      </div>

      {docInfo && (
        <div
          className="px-3 py-2 border-t font-mono-tech text-[9.5px] space-y-0.5"
          style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
        >
          <div className="flex justify-between">
            <span>WORDS</span>
            <span style={{ color: "var(--ink-secondary)" }}>
              {docInfo.wordCount.toLocaleString()}
            </span>
          </div>
          <div className="flex justify-between">
            <span>PARAGRAPHS</span>
            <span style={{ color: "var(--ink-secondary)" }}>
              {docInfo.paragraphCount.toLocaleString()}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
