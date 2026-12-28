import { compareCellValues } from "./csvParser";

export type CsvViewMode = "table" | "source";

export interface CellCoord {
  rowIdx: number;
  colIdx: number;
}

export interface EditingCellState extends CellCoord {
  draft: string;
}

export interface SortState {
  col: number;
  dir: "asc" | "desc";
}

export interface DataRowEntry {
  origIdx: number;
  cells: string[];
}

export const MAX_HISTORY = 100;
export const DEFAULT_COL_WIDTH = 160;
export const MIN_COL_WIDTH = 72;
export const MAX_COL_WIDTH = 560;

export function createDefaultGrid(): string[][] {
  return [
    ["Column 1", "Column 2", "Column 3"],
    ["", "", ""],
    ["", "", ""],
  ];
}

export function updateGridCell(
  rows: string[][],
  rowIdx: number,
  colIdx: number,
  value: string
): string[][] {
  return rows.map((row, rIdx) =>
    rIdx === rowIdx
      ? row.map((cell, cIdx) => (cIdx === colIdx ? value : cell))
      : row
  );
}

export function insertGridRow(rows: string[][], atIndex?: number): string[][] {
  const cols = rows.length > 0 ? rows[0].length : 3;
  const blank = Array<string>(cols).fill("");
  if (rows.length === 0) {
    return [
      Array.from({ length: cols }, (_, i) => `Column ${i + 1}`),
      blank,
    ];
  }
  const insertAt =
    atIndex !== undefined
      ? Math.max(0, Math.min(rows.length, atIndex))
      : rows.length;
  const next = [...rows];
  next.splice(insertAt, 0, blank);
  return next;
}

export function deleteGridRow(rows: string[][], rowIdx: number): string[][] {
  return rows.filter((_, idx) => idx !== rowIdx);
}

export function insertGridColumn(
  rows: string[][],
  hasHeader: boolean,
  atIndex?: number
): string[][] {
  if (rows.length === 0) {
    return [["Column 1"], [""]];
  }
  const cols = rows[0].length;
  const insertAt =
    atIndex !== undefined ? Math.max(0, Math.min(cols, atIndex)) : cols;
  return rows.map((row, rIdx) => {
    const nextRow = [...row];
    const val = hasHeader && rIdx === 0 ? `Column ${cols + 1}` : "";
    nextRow.splice(insertAt, 0, val);
    return nextRow;
  });
}

export function deleteGridColumn(rows: string[][], colIdx: number): string[][] {
  if (rows.length === 0 || rows[0].length <= 1) return rows;
  return rows.map((row) => row.filter((_, idx) => idx !== colIdx));
}

export function filterAndSortRows(
  rows: string[][],
  hasHeader: boolean,
  searchQuery: string,
  sortState: SortState | null
): DataRowEntry[] {
  const startIdx = hasHeader && rows.length > 0 ? 1 : 0;
  const entries: DataRowEntry[] = [];
  for (let i = startIdx; i < rows.length; i++) {
    entries.push({ origIdx: i, cells: rows[i] });
  }

  const q = searchQuery.trim().toLowerCase();
  const filtered = q
    ? entries.filter((entry) =>
        entry.cells.some((cell) => cell.toLowerCase().includes(q))
      )
    : entries;

  if (!sortState) return filtered;

  const { col, dir } = sortState;
  const mul = dir === "asc" ? 1 : -1;
  return [...filtered].sort(
    (a, b) => compareCellValues(a.cells[col] ?? "", b.cells[col] ?? "") * mul
  );
}

export function computeVisibleRowIndices(
  rowsLength: number,
  hasHeader: boolean,
  dataRowEntries: DataRowEntry[]
): number[] {
  const list: number[] = [];
  if (hasHeader && rowsLength > 0) {
    list.push(0);
  }
  for (const entry of dataRowEntries) {
    list.push(entry.origIdx);
  }
  return list;
}

export function cycleSortState(
  prev: SortState | null,
  colIdx: number
): SortState | null {
  if (!prev || prev.col !== colIdx) return { col: colIdx, dir: "asc" };
  if (prev.dir === "asc") return { col: colIdx, dir: "desc" };
  return null;
}

export function adjustSortAfterColumnDelete(
  prev: SortState | null,
  deletedColIdx: number
): SortState | null {
  if (!prev) return null;
  if (prev.col === deletedColIdx) return null;
  if (prev.col > deletedColIdx) return { ...prev, col: prev.col - 1 };
  return prev;
}

export function clampColumnWidth(width: number): number {
  return Math.max(MIN_COL_WIDTH, Math.min(MAX_COL_WIDTH, width));
}
