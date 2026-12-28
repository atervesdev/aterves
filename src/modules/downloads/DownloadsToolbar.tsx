import { Download, FolderOpen, RefreshCw, Search, X } from "lucide-react";
import type { FileCategory } from "../../core/types";
import { revealInExplorer } from "../explorer/api";

const CATEGORY_OPTIONS: { id: "all" | FileCategory; label: string }[] = [
  { id: "all", label: "ALL" },
  { id: "image", label: "IMAGE" },
  { id: "video", label: "VIDEO" },
  { id: "audio", label: "AUDIO" },
  { id: "text", label: "DOC" },
  { id: "code", label: "CODE" },
  { id: "folder", label: "FOLDER" },
];

export interface DownloadsToolbarProps {
  bilingual: boolean;
  downloadsDir: string;
  targetLabel: string;
  itemCount: number;
  statusNotice: string | null;
  refreshing: boolean;
  categoryFilter: "all" | FileCategory;
  query: string;
  onCategoryFilterChange: (value: "all" | FileCategory) => void;
  onQueryChange: (value: string) => void;
  onRefresh: () => void;
}

export function DownloadsToolbar({
  bilingual,
  downloadsDir,
  targetLabel,
  itemCount,
  statusNotice,
  refreshing,
  categoryFilter,
  query,
  onCategoryFilterChange,
  onQueryChange,
  onRefresh,
}: DownloadsToolbarProps) {
  return (
    <>
      {/* Header */}
      <header
        className="px-6 py-4 border-b flex items-center justify-between gap-4 shrink-0"
        style={{
          borderColor: "var(--rule)",
          backgroundColor: "var(--bg-surface)",
        }}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <Download
              className="w-4 h-4 stroke-[1.4] shrink-0"
              style={{ color: "var(--accent)" }}
            />
            <h1
              className="text-[15px] font-normal tracking-tight truncate"
              style={{ color: "var(--ink-primary)" }}
            >
              Downloads
            </h1>
            {bilingual && (
              <span
                className="font-jp text-[11px] font-light"
                style={{ color: "var(--ink-faint)" }}
              >
                受信箱
              </span>
            )}
            <span
              className="font-mono-tech text-[10px] px-1.5 py-[1px] rounded-[2px]"
              style={{
                backgroundColor: "var(--bg-elevated)",
                color: "var(--ink-muted)",
              }}
            >
              {itemCount}
            </span>
          </div>
          <div
            className="font-mono-tech text-[10.5px] truncate mt-1"
            style={{ color: "var(--ink-faint)" }}
          >
            {downloadsDir || "OS Downloads"} · target: {targetLabel}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {statusNotice && (
            <span
              className="font-mono-tech text-[10px] px-2 py-1 rounded-[2px]"
              style={{
                backgroundColor: "var(--accent-soft)",
                color: "var(--accent)",
              }}
            >
              {statusNotice}
            </span>
          )}

          {downloadsDir && (
            <button
              type="button"
              onClick={() => void revealInExplorer(downloadsDir)}
              className="h-7 px-2.5 rounded-[2px] border flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{
                borderColor: "var(--rule-strong)",
                color: "var(--ink-secondary)",
              }}
              title="Open OS Downloads in Windows Explorer"
            >
              <FolderOpen className="w-3.5 h-3.5 stroke-[1.3]" />
              <span>Explorer</span>
            </button>
          )}

          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            className="h-7 px-2.5 rounded-[2px] border flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-50"
            style={{
              borderColor: "var(--rule-strong)",
              color: "var(--ink-secondary)",
            }}
            title="Refresh Downloads"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 stroke-[1.3] ${refreshing ? "animate-spin" : ""}`}
            />
            <span>Refresh</span>
          </button>
        </div>
      </header>

      {/* Filter & Search Bar */}
      <div
        className="px-6 py-2.5 border-b flex items-center justify-between gap-3 flex-wrap shrink-0"
        style={{
          borderColor: "var(--rule)",
          backgroundColor: "var(--bg-canvas)",
        }}
      >
        <div className="flex items-center gap-1 flex-wrap">
          {CATEGORY_OPTIONS.map((opt) => {
            const active = categoryFilter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onCategoryFilterChange(opt.id)}
                className="h-6 px-2 rounded-[2px] font-mono-tech text-[9.5px] tracking-[0.06em] cursor-pointer transition-colors"
                style={{
                  backgroundColor: active ? "var(--bg-active)" : "transparent",
                  color: active ? "var(--ink-primary)" : "var(--ink-faint)",
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div
          className="h-7 px-2 rounded-[2px] border flex items-center gap-1.5 w-60 max-w-full"
          style={{
            borderColor: "var(--rule)",
            backgroundColor: "var(--bg-surface)",
          }}
        >
          <Search
            className="w-3 h-3 stroke-[1.4] shrink-0"
            style={{ color: "var(--ink-faint)" }}
          />
          <input
            type="text"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Filter downloads..."
            className="flex-1 min-w-0 bg-transparent text-[11.5px] font-light outline-none"
            style={{ color: "var(--ink-primary)" }}
          />
          {query && (
            <button
              type="button"
              onClick={() => onQueryChange("")}
              className="cursor-pointer"
              style={{ color: "var(--ink-faint)" }}
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>
    </>
  );
}
