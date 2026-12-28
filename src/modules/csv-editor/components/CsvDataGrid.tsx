import type { MouseEvent as ReactMouseEvent, RefObject } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Plus,
  Trash2,
} from "lucide-react";
import type { Dictionary } from "../../../core/i18n";
import { columnIndexToLetter } from "../csvParser";
import {
  DEFAULT_COL_WIDTH,
  type CellCoord,
  type DataRowEntry,
  type EditingCellState,
  type SortState,
} from "../csvGridHelpers";

interface CsvDataGridProps {
  t: Dictionary;
  rowsLength: number;
  colCount: number;
  hasHeader: boolean;
  headerRow: string[] | null;
  dataRowEntries: DataRowEntry[];
  searchQuery: string;
  sortState: SortState | null;
  selectedCell: CellCoord | null;
  editingCell: EditingCellState | null;
  colWidths: Record<number, number>;
  editInputRef: RefObject<HTMLInputElement | null>;
  onInitTable: () => void;
  onSelectCell: (coord: CellCoord) => void;
  onStartEdit: (rowIdx: number, colIdx: number) => void;
  onUpdateDraft: (draft: string) => void;
  onCommitEdit: (move?: { dRow?: number; dCol?: number }) => void;
  onCancelEdit: () => void;
  onToggleSort: (colIdx: number) => void;
  onDeleteColumn: (colIdx: number) => void;
  onDeleteRow: (rowIdx: number) => void;
  onStartColResize: (colIdx: number, e: ReactMouseEvent) => void;
}

export function CsvDataGrid({
  t,
  rowsLength,
  colCount,
  hasHeader,
  headerRow,
  dataRowEntries,
  searchQuery,
  sortState,
  selectedCell,
  editingCell,
  colWidths,
  editInputRef,
  onInitTable,
  onSelectCell,
  onStartEdit,
  onUpdateDraft,
  onCommitEdit,
  onCancelEdit,
  onToggleSort,
  onDeleteColumn,
  onDeleteRow,
  onStartColResize,
}: CsvDataGridProps) {
  if (rowsLength === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-3 p-8 text-center">
        <p
          className="text-[12.5px] font-light"
          style={{ color: "var(--ink-muted)" }}
        >
          {t.csvEmpty}
        </p>
        <button
          onClick={onInitTable}
          className="h-8 px-4 rounded-[2px] border text-[11.5px] font-light hover:bg-[var(--bg-hover)] transition-colors cursor-pointer flex items-center gap-1.5"
          style={{
            borderColor: "var(--rule-strong)",
            color: "var(--ink-primary)",
          }}
        >
          <Plus className="w-3.5 h-3.5 stroke-[1.4]" />
          <span>{t.csvInitTable}</span>
        </button>
      </div>
    );
  }

  return (
    <div
      className="flex-1 min-h-0 overflow-auto relative"
      onContextMenu={(e) => e.stopPropagation()}
    >
      <table
        className="border-collapse table-fixed text-left"
        style={{ minWidth: "100%" }}
      >
        <colgroup>
          <col style={{ width: 52 }} />
          {Array.from({ length: colCount }, (_, colIdx) => (
            <col
              key={colIdx}
              style={{ width: colWidths[colIdx] ?? DEFAULT_COL_WIDTH }}
            />
          ))}
        </colgroup>

        {/* Sticky Table Header */}
        <thead
          className="sticky top-0 z-20"
          style={{ backgroundColor: "var(--bg-surface)" }}
        >
          <tr>
            <th
              className="sticky left-0 z-30 h-[34px] px-2 border-b border-r font-mono-tech text-[10px] font-normal text-center select-none"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--rule-strong)",
                color: "var(--ink-faint)",
              }}
            >
              #
            </th>

            {Array.from({ length: colCount }, (_, colIdx) => {
              const isSorted = sortState?.col === colIdx;
              const isSelected =
                hasHeader &&
                selectedCell?.rowIdx === 0 &&
                selectedCell?.colIdx === colIdx;
              const isEditing =
                hasHeader &&
                editingCell?.rowIdx === 0 &&
                editingCell?.colIdx === colIdx;
              const label = hasHeader
                ? headerRow?.[colIdx] ?? ""
                : columnIndexToLetter(colIdx);

              return (
                <th
                  key={colIdx}
                  className="group relative h-[34px] border-b border-r p-0 font-normal select-none"
                  style={{
                    borderColor: "var(--rule-strong)",
                    backgroundColor: isSelected
                      ? "var(--bg-active)"
                      : "var(--bg-surface)",
                    boxShadow: isSelected
                      ? "inset 0 0 0 1px var(--accent)"
                      : undefined,
                  }}
                  onClick={() => {
                    if (hasHeader) {
                      if (
                        editingCell &&
                        (editingCell.rowIdx !== 0 ||
                          editingCell.colIdx !== colIdx)
                      ) {
                        onCommitEdit();
                      }
                      onSelectCell({ rowIdx: 0, colIdx });
                    }
                  }}
                  onDoubleClick={() => {
                    if (hasHeader) {
                      onStartEdit(0, colIdx);
                    }
                  }}
                >
                  {isEditing ? (
                    <input
                      ref={editInputRef}
                      type="text"
                      value={editingCell.draft}
                      onChange={(e) => onUpdateDraft(e.target.value)}
                      onBlur={() => onCommitEdit()}
                      onKeyDown={(e) => {
                        e.stopPropagation();
                        if (e.key === "Enter") {
                          e.preventDefault();
                          onCommitEdit({ dRow: e.shiftKey ? 0 : 1 });
                        } else if (e.key === "Tab") {
                          e.preventDefault();
                          onCommitEdit({ dCol: e.shiftKey ? -1 : 1 });
                        } else if (e.key === "Escape") {
                          e.preventDefault();
                          onCancelEdit();
                        }
                      }}
                      className="w-full h-full px-2.5 text-[11.5px] font-medium outline-none"
                      style={{
                        backgroundColor: "var(--bg-elevated)",
                        color: "var(--ink-primary)",
                      }}
                    />
                  ) : (
                    <div className="h-full px-2.5 flex items-center justify-between gap-1.5 min-w-0">
                      <span
                        className="text-[11.5px] font-medium truncate"
                        style={{
                          color: label
                            ? "var(--ink-primary)"
                            : "var(--ink-faint)",
                        }}
                        title={label || columnIndexToLetter(colIdx)}
                      >
                        {label || columnIndexToLetter(colIdx)}
                      </span>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleSort(colIdx);
                          }}
                          className={`w-5 h-5 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] transition-opacity cursor-pointer ${
                            isSorted
                              ? "opacity-100"
                              : "opacity-0 group-hover:opacity-100"
                          }`}
                          style={{
                            color: isSorted
                              ? "var(--accent)"
                              : "var(--ink-muted)",
                          }}
                          title={t.csvSortColumn}
                        >
                          {isSorted ? (
                            sortState.dir === "asc" ? (
                              <ArrowUp className="w-3 h-3 stroke-[1.6]" />
                            ) : (
                              <ArrowDown className="w-3 h-3 stroke-[1.6]" />
                            )
                          ) : (
                            <ArrowUpDown className="w-3 h-3 stroke-[1.3]" />
                          )}
                        </button>

                        {colCount > 1 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteColumn(colIdx);
                            }}
                            className="w-5 h-5 flex items-center justify-center rounded-[2px] opacity-0 group-hover:opacity-100 hover:bg-[var(--bg-hover)] transition-opacity cursor-pointer"
                            style={{ color: "var(--ink-muted)" }}
                            title={t.csvDeleteCol}
                          >
                            <Trash2 className="w-2.5 h-2.5 stroke-[1.4]" />
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Column Resize Handle */}
                  <div
                    onMouseDown={(e) => onStartColResize(colIdx, e)}
                    onClick={(e) => e.stopPropagation()}
                    className="absolute right-0 top-0 bottom-0 w-[5px] cursor-col-resize hover:bg-[var(--accent)] opacity-0 hover:opacity-50 transition-opacity"
                  />
                </th>
              );
            })}
          </tr>
        </thead>

        {/* Table Body */}
        <tbody>
          {dataRowEntries.length === 0 ? (
            <tr>
              <td
                colSpan={colCount + 1}
                className="py-10 text-center text-[12px] font-light"
                style={{ color: "var(--ink-muted)" }}
              >
                {searchQuery ? t.csvNoMatches : t.csvNoRows}
              </td>
            </tr>
          ) : (
            dataRowEntries.map((entry, displayIdx) => {
              const rowNum = hasHeader ? entry.origIdx : entry.origIdx + 1;
              const isRowSelected = selectedCell?.rowIdx === entry.origIdx;

              return (
                <tr
                  key={entry.origIdx}
                  className="group/row"
                  style={{
                    backgroundColor: isRowSelected
                      ? "var(--bg-hover)"
                      : displayIdx % 2 === 1
                      ? "var(--bg-surface)"
                      : "var(--bg-canvas)",
                  }}
                >
                  {/* Sticky Row Number Gutter */}
                  <td
                    className="sticky left-0 z-10 h-[30px] px-1.5 border-b border-r font-mono-tech text-[10px] text-center select-none"
                    style={{
                      backgroundColor: isRowSelected
                        ? "var(--bg-active)"
                        : "var(--bg-surface)",
                      borderColor: "var(--rule)",
                      color: isRowSelected
                        ? "var(--ink-primary)"
                        : "var(--ink-faint)",
                    }}
                  >
                    <div className="flex items-center justify-center relative">
                      <span className="group-hover/row:opacity-0 transition-opacity">
                        {String(rowNum).padStart(2, "0")}
                      </span>
                      <button
                        type="button"
                        onClick={() => onDeleteRow(entry.origIdx)}
                        className="absolute inset-0 flex items-center justify-center opacity-0 group-hover/row:opacity-100 hover:text-[var(--accent)] transition-opacity cursor-pointer"
                        style={{ color: "var(--ink-muted)" }}
                        title={t.csvDeleteRow}
                      >
                        <Trash2 className="w-3 h-3 stroke-[1.35]" />
                      </button>
                    </div>
                  </td>

                  {/* Data Cells */}
                  {entry.cells.map((cell, colIdx) => {
                    const isSelected =
                      selectedCell?.rowIdx === entry.origIdx &&
                      selectedCell?.colIdx === colIdx;
                    const isEditing =
                      editingCell?.rowIdx === entry.origIdx &&
                      editingCell?.colIdx === colIdx;

                    return (
                      <td
                        key={colIdx}
                        className="h-[30px] p-0 border-b border-r align-middle"
                        style={{
                          borderColor: "var(--rule)",
                          boxShadow: isSelected
                            ? "inset 0 0 0 1px var(--accent)"
                            : undefined,
                          backgroundColor: isSelected
                            ? "var(--bg-elevated)"
                            : undefined,
                        }}
                        onClick={() => {
                          if (
                            editingCell &&
                            (editingCell.rowIdx !== entry.origIdx ||
                              editingCell.colIdx !== colIdx)
                          ) {
                            onCommitEdit();
                          }
                          onSelectCell({ rowIdx: entry.origIdx, colIdx });
                        }}
                        onDoubleClick={() => onStartEdit(entry.origIdx, colIdx)}
                      >
                        {isEditing ? (
                          <input
                            ref={editInputRef}
                            type="text"
                            value={editingCell.draft}
                            onChange={(e) => onUpdateDraft(e.target.value)}
                            onBlur={() => onCommitEdit()}
                            onKeyDown={(e) => {
                              e.stopPropagation();
                              if (e.key === "Enter") {
                                e.preventDefault();
                                onCommitEdit({ dRow: e.shiftKey ? -1 : 1 });
                              } else if (e.key === "Tab") {
                                e.preventDefault();
                                onCommitEdit({ dCol: e.shiftKey ? -1 : 1 });
                              } else if (e.key === "Escape") {
                                e.preventDefault();
                                onCancelEdit();
                              }
                            }}
                            className="w-full h-full px-2.5 text-[12px] font-light outline-none"
                            style={{
                              backgroundColor: "var(--bg-elevated)",
                              color: "var(--ink-primary)",
                            }}
                          />
                        ) : (
                          <div
                            className="h-full px-2.5 flex items-center text-[12px] font-light truncate select-none cursor-cell"
                            style={{ color: "var(--ink-primary)" }}
                            title={cell}
                          >
                            {cell}
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}
