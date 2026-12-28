import type { Dictionary } from "../../core/i18n";
import type { WorkspaceItem } from "../../core/types";
import { CsvDataGrid } from "./components/CsvDataGrid";
import { CsvFindBar } from "./components/CsvFindBar";
import { CsvToolbar } from "./components/CsvToolbar";
import { useCsvGridState } from "./hooks/useCsvGridState";

interface CsvEditorPaneProps {
  t: Dictionary;
  item: WorkspaceItem;
  onClose: () => void;
  onOpenExternal: (path: string) => void;
  onSaved: () => void;
  inspectorOpen: boolean;
  onToggleInspector: () => void;
  isActive?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
}

export function CsvEditorPane({
  t,
  item,
  onClose,
  onOpenExternal,
  onSaved,
  inspectorOpen,
  onToggleInspector,
  isActive = true,
  onDirtyChange,
}: CsvEditorPaneProps) {
  const grid = useCsvGridState({
    item,
    onSaved,
    isActive,
    onDirtyChange,
  });

  return (
    <section
      className="flex-1 flex flex-col min-w-0"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      <CsvToolbar
        t={t}
        fileName={item.name}
        filePath={item.path}
        dirty={grid.dirty}
        saving={grid.saving}
        justSaved={grid.justSaved}
        viewMode={grid.viewMode}
        inspectorOpen={inspectorOpen}
        onClose={onClose}
        onSelectViewMode={grid.handleSelectViewMode}
        onSave={() => void grid.handleSave()}
        onOpenExternal={onOpenExternal}
        onToggleInspector={onToggleInspector}
      />

      {grid.loading ? (
        <div
          className="flex-1 flex items-center justify-center font-mono-tech text-[11px]"
          style={{ color: "var(--ink-faint)" }}
        >
          ...
        </div>
      ) : grid.error ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-4 p-8 text-center">
          <p
            className="text-[12.5px] font-light"
            style={{ color: "var(--ink-secondary)" }}
          >
            {grid.error}
          </p>
          <button
            onClick={() => onOpenExternal(item.path)}
            className="h-8 px-4 rounded-[2px] border text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{
              borderColor: "var(--rule-strong)",
              color: "var(--ink-primary)",
            }}
          >
            {t.ctxOpenDefault}
          </button>
        </div>
      ) : (
        <>
          {grid.viewMode === "table" && (
            <CsvFindBar
              t={t}
              searchQuery={grid.searchQuery}
              hasHeader={grid.hasHeader}
              delimiter={grid.delimiter}
              canUndo={grid.canUndo}
              canRedo={grid.canRedo}
              onSearchChange={grid.setSearchQuery}
              onToggleHeader={grid.handleToggleHeader}
              onDelimiterChange={grid.handleDelimiterChange}
              onAddRow={() =>
                grid.handleAddRow(
                  grid.selectedCell ? grid.selectedCell.rowIdx + 1 : undefined
                )
              }
              onAddColumn={() =>
                grid.handleAddColumn(
                  grid.selectedCell ? grid.selectedCell.colIdx + 1 : undefined
                )
              }
              onUndo={grid.handleUndo}
              onRedo={grid.handleRedo}
            />
          )}

          {grid.viewMode === "source" ? (
            <div className="flex-1 min-h-0 flex flex-col">
              <textarea
                value={grid.rawSource}
                onChange={(e) => grid.handleRawSourceChange(e.target.value)}
                spellCheck={false}
                wrap="off"
                placeholder="col1,col2,col3"
                className="flex-1 w-full resize-none p-4 font-mono-tech text-[12.5px] leading-[1.65] outline-none overflow-auto whitespace-pre"
                style={{
                  backgroundColor: "var(--bg-canvas)",
                  color: "var(--ink-primary)",
                }}
                onContextMenu={(e) => e.stopPropagation()}
              />
            </div>
          ) : (
            <CsvDataGrid
              t={t}
              rowsLength={grid.rows.length}
              colCount={grid.colCount}
              hasHeader={grid.hasHeader}
              headerRow={grid.headerRow}
              dataRowEntries={grid.dataRowEntries}
              searchQuery={grid.searchQuery}
              sortState={grid.sortState}
              selectedCell={grid.selectedCell}
              editingCell={grid.editingCell}
              colWidths={grid.colWidths}
              editInputRef={grid.editInputRef}
              onInitTable={grid.handleInitTable}
              onSelectCell={grid.setSelectedCell}
              onStartEdit={grid.startEditingCell}
              onUpdateDraft={grid.updateEditingDraft}
              onCommitEdit={grid.commitCellEdit}
              onCancelEdit={grid.cancelCellEdit}
              onToggleSort={grid.handleToggleSort}
              onDeleteColumn={grid.handleDeleteColumn}
              onDeleteRow={grid.handleDeleteRow}
              onStartColResize={grid.handleStartColResize}
            />
          )}

          {/* Bottom Meta Strip (24px matching TextEditorPane) */}
          <div
            className="h-[24px] shrink-0 border-t px-4 flex items-center justify-between font-mono-tech text-[10px]"
            style={{
              borderColor: "var(--rule)",
              color: "var(--ink-faint)",
            }}
          >
            <span className="truncate">
              {grid.selectedCell && grid.viewMode === "table"
                ? `R${grid.hasHeader ? grid.selectedCell.rowIdx : grid.selectedCell.rowIdx + 1} · ${grid.selectedColName}`
                : grid.searchQuery
                ? `${grid.dataRowEntries.length} / ${grid.totalDataRows} ${t.csvRowsLabel}`
                : `${grid.totalDataRows} ${t.csvRowsLabel} × ${grid.colCount} ${t.csvColsLabel}`}
              {grid.selectedCell && grid.viewMode === "table" && grid.searchQuery
                ? ` · ${grid.dataRowEntries.length}/${grid.totalDataRows}`
                : ""}
            </span>
            <span className="shrink-0">
              UTF-8 · {grid.ext === "tsv" ? "TSV" : "CSV"} ·{" "}
              {grid.activeDelimOption.shortLabel} ·{" "}
              {grid.viewMode === "table" ? t.csvViewTable : t.csvViewSource}
            </span>
          </div>
        </>
      )}
    </section>
  );
}
