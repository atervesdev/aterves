import {
  Columns3,
  Plus,
  Redo2,
  Rows3,
  Search,
  Undo2,
  X,
} from "lucide-react";
import type { Dictionary } from "../../../core/i18n";
import { DELIMITER_OPTIONS, type CsvDelimiter } from "../csvParser";

interface CsvFindBarProps {
  t: Dictionary;
  searchQuery: string;
  hasHeader: boolean;
  delimiter: CsvDelimiter;
  canUndo: boolean;
  canRedo: boolean;
  onSearchChange: (value: string) => void;
  onToggleHeader: () => void;
  onDelimiterChange: (delimiter: CsvDelimiter) => void;
  onAddRow: () => void;
  onAddColumn: () => void;
  onUndo: () => void;
  onRedo: () => void;
}

export function CsvFindBar({
  t,
  searchQuery,
  hasHeader,
  delimiter,
  canUndo,
  canRedo,
  onSearchChange,
  onToggleHeader,
  onDelimiterChange,
  onAddRow,
  onAddColumn,
  onUndo,
  onRedo,
}: CsvFindBarProps) {
  return (
    <div
      className="h-[36px] shrink-0 border-b px-4 flex items-center justify-between gap-3"
      style={{
        borderColor: "var(--rule)",
        backgroundColor: "var(--bg-surface)",
      }}
    >
      {/* Search / Filter */}
      <div className="flex items-center gap-2 min-w-0 flex-1 max-w-[300px]">
        <Search
          className="w-3.5 h-3.5 stroke-[1.3] shrink-0"
          style={{ color: "var(--ink-muted)" }}
        />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder={t.csvFilterPlaceholder}
          className="w-full bg-transparent text-[11.5px] font-light outline-none placeholder:text-[var(--ink-faint)]"
          style={{ color: "var(--ink-primary)" }}
        />
        {searchQuery && (
          <button
            onClick={() => onSearchChange("")}
            className="w-5 h-5 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
            style={{ color: "var(--ink-muted)" }}
          >
            <X className="w-3 h-3 stroke-[1.4]" />
          </button>
        )}
      </div>

      {/* Controls: Header Toggle, Delimiter, Row/Col Actions, Undo/Redo */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          onClick={onToggleHeader}
          className="h-6 px-2 rounded-[2px] border text-[10.5px] font-mono-tech transition-colors cursor-pointer"
          style={{
            borderColor: hasHeader ? "var(--rule-strong)" : "var(--rule)",
            backgroundColor: hasHeader ? "var(--bg-active)" : "transparent",
            color: hasHeader ? "var(--ink-primary)" : "var(--ink-muted)",
          }}
          title={t.csvHeaderRow}
        >
          HDR
        </button>

        {/* Delimiter Selector */}
        <div
          className="h-6 flex items-center border rounded-[2px] overflow-hidden"
          style={{ borderColor: "var(--rule)" }}
          title={t.csvDelimiter}
        >
          {DELIMITER_OPTIONS.map((opt) => {
            const active = opt.value === delimiter;
            return (
              <button
                key={opt.shortLabel}
                onClick={() => onDelimiterChange(opt.value)}
                className="h-full px-1.5 font-mono-tech text-[10px] transition-colors cursor-pointer"
                style={{
                  backgroundColor: active ? "var(--bg-active)" : "transparent",
                  color: active ? "var(--ink-primary)" : "var(--ink-faint)",
                }}
                title={opt.label}
              >
                {opt.shortLabel}
              </button>
            );
          })}
        </div>

        <span
          className="h-3.5 w-[1px] mx-0.5"
          style={{ backgroundColor: "var(--rule-strong)" }}
        />

        <button
          onClick={onAddRow}
          className="h-6 px-2 rounded-[2px] flex items-center gap-1 text-[11px] font-light hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
          style={{ color: "var(--ink-secondary)" }}
          title={t.csvAddRow}
        >
          <Plus className="w-3 h-3 stroke-[1.4]" />
          <Rows3 className="w-3 h-3 stroke-[1.3]" />
          <span>{t.csvRow}</span>
        </button>

        <button
          onClick={onAddColumn}
          className="h-6 px-2 rounded-[2px] flex items-center gap-1 text-[11px] font-light hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
          style={{ color: "var(--ink-secondary)" }}
          title={t.csvAddCol}
        >
          <Plus className="w-3 h-3 stroke-[1.4]" />
          <Columns3 className="w-3 h-3 stroke-[1.3]" />
          <span>{t.csvCol}</span>
        </button>

        <span
          className="h-3.5 w-[1px] mx-0.5"
          style={{ backgroundColor: "var(--rule-strong)" }}
        />

        <button
          onClick={onUndo}
          disabled={!canUndo}
          className="w-6 h-6 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-default"
          style={{ color: "var(--ink-secondary)" }}
          title="Undo (Ctrl+Z)"
        >
          <Undo2 className="w-3.5 h-3.5 stroke-[1.3]" />
        </button>
        <button
          onClick={onRedo}
          disabled={!canRedo}
          className="w-6 h-6 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-default"
          style={{ color: "var(--ink-secondary)" }}
          title="Redo (Ctrl+Y)"
        >
          <Redo2 className="w-3.5 h-3.5 stroke-[1.3]" />
        </button>
      </div>
    </div>
  );
}
