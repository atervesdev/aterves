import {
  ArrowLeft,
  Check,
  Code2,
  ExternalLink,
  PanelRight,
  Save,
  Table2,
} from "lucide-react";
import type { Dictionary } from "../../../core/i18n";
import type { CsvViewMode } from "../csvGridHelpers";

interface CsvToolbarProps {
  t: Dictionary;
  fileName: string;
  filePath: string;
  dirty: boolean;
  saving: boolean;
  justSaved: boolean;
  viewMode: CsvViewMode;
  inspectorOpen: boolean;
  onClose: () => void;
  onSelectViewMode: (mode: CsvViewMode) => void;
  onSave: () => void;
  onOpenExternal: (path: string) => void;
  onToggleInspector: () => void;
}

export function CsvToolbar({
  t,
  fileName,
  filePath,
  dirty,
  saving,
  justSaved,
  viewMode,
  inspectorOpen,
  onClose,
  onSelectViewMode,
  onSave,
  onOpenExternal,
  onToggleInspector,
}: CsvToolbarProps) {
  return (
    <div
      className="h-[46px] shrink-0 border-b px-4 flex items-center justify-between gap-3"
      style={{ borderColor: "var(--rule)" }}
    >
      {/* Left: Back + Filename + Dirty Dot */}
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

        <div className="flex items-center gap-2 min-w-0">
          <span
            className="text-[13px] font-normal truncate"
            style={{ color: "var(--ink-primary)" }}
          >
            {fileName}
          </span>
          {dirty && (
            <span
              className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{ backgroundColor: "var(--accent)" }}
              title={t.editorUnsaved}
            />
          )}
        </div>
      </div>

      {/* Right: Table / Raw Mode Toggle + Save + External + Inspector */}
      <div className="flex items-center gap-1.5 shrink-0">
        <div
          className="h-7 flex items-center border rounded-[2px] overflow-hidden"
          style={{ borderColor: "var(--rule-strong)" }}
          title={t.csvToggleView}
        >
          <button
            type="button"
            onClick={() => onSelectViewMode("table")}
            className="h-full px-2.5 flex items-center gap-1.5 text-[11px] font-light transition-colors cursor-pointer"
            style={{
              backgroundColor:
                viewMode === "table" ? "var(--bg-active)" : "transparent",
              color:
                viewMode === "table"
                  ? "var(--ink-primary)"
                  : "var(--ink-muted)",
            }}
          >
            <Table2 className="w-3.5 h-3.5 stroke-[1.3]" />
            <span>{t.csvViewTable}</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectViewMode("source")}
            className="h-full px-2.5 flex items-center gap-1.5 text-[11px] font-light border-l transition-colors cursor-pointer"
            style={{
              borderColor: "var(--rule)",
              backgroundColor:
                viewMode === "source" ? "var(--bg-active)" : "transparent",
              color:
                viewMode === "source"
                  ? "var(--ink-primary)"
                  : "var(--ink-muted)",
            }}
          >
            <Code2 className="w-3.5 h-3.5 stroke-[1.3]" />
            <span>{t.csvViewSource}</span>
          </button>
        </div>

        <button
          onClick={onSave}
          disabled={!dirty && !saving}
          className="h-7 px-3 rounded-[2px] flex items-center gap-1.5 text-[11.5px] font-light transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-default"
          style={{
            backgroundColor: dirty ? "var(--ink-primary)" : "transparent",
            color: dirty
              ? "var(--bg-canvas)"
              : justSaved
              ? "var(--accent)"
              : "var(--ink-muted)",
          }}
          title="Ctrl+S"
        >
          {justSaved ? (
            <Check className="w-3.5 h-3.5 stroke-[1.4]" />
          ) : (
            <Save className="w-3.5 h-3.5 stroke-[1.3]" />
          )}
          <span>{justSaved ? t.editorSaved : t.editorSave}</span>
        </button>

        <button
          onClick={() => onOpenExternal(filePath)}
          className="w-7 h-7 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
          style={{ color: "var(--ink-muted)" }}
          title={t.ctxOpenDefault}
        >
          <ExternalLink className="w-3.5 h-3.5 stroke-[1.3]" />
        </button>

        <button
          onClick={onToggleInspector}
          className="w-7 h-7 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
          style={{
            backgroundColor: inspectorOpen
              ? "var(--bg-active)"
              : "transparent",
            color: inspectorOpen ? "var(--ink-primary)" : "var(--ink-muted)",
          }}
          title={t.inspectorTitle}
        >
          <PanelRight className="w-3.5 h-3.5 stroke-[1.35]" />
        </button>
      </div>
    </div>
  );
}
