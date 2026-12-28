import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from "react";
import type { WorkspaceItem } from "../../../core/types";
import { readTextFile, writeTextFile } from "../../text-editor/api";
import {
  columnIndexToLetter,
  DELIMITER_OPTIONS,
  detectDelimiter,
  normalizeGrid,
  parseCsv,
  serializeCsv,
  type CsvDelimiter,
} from "../csvParser";
import {
  adjustSortAfterColumnDelete,
  clampColumnWidth,
  computeVisibleRowIndices,
  createDefaultGrid,
  cycleSortState,
  DEFAULT_COL_WIDTH,
  deleteGridColumn,
  deleteGridRow,
  filterAndSortRows,
  insertGridColumn,
  insertGridRow,
  MAX_HISTORY,
  updateGridCell,
  type CellCoord,
  type CsvViewMode,
  type EditingCellState,
  type SortState,
} from "../csvGridHelpers";

interface UseCsvGridStateOptions {
  item: WorkspaceItem;
  onSaved: () => void;
  isActive: boolean;
  onDirtyChange?: (dirty: boolean) => void;
}

export function useCsvGridState({
  item,
  onSaved,
  isActive,
  onDirtyChange,
}: UseCsvGridStateOptions) {
  const ext = item.ext.toLowerCase();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

  const [viewMode, setViewMode] = useState<CsvViewMode>("table");
  const [delimiter, setDelimiter] = useState<CsvDelimiter>(ext === "tsv" ? "\t" : ",");
  const [hasHeader, setHasHeader] = useState(true);

  const [rows, setRows] = useState<string[][]>([]);
  const [rawSource, setRawSource] = useState("");
  const [dirty, setDirty] = useState(false);

  const [past, setPast] = useState<string[][][]>([]);
  const [future, setFuture] = useState<string[][][]>([]);

  const [searchQuery, setSearchQuery] = useState("");
  const [sortState, setSortState] = useState<SortState | null>(null);
  const [selectedCell, setSelectedCell] = useState<CellCoord | null>(null);
  const [editingCell, setEditingCell] = useState<EditingCellState | null>(null);
  const [colWidths, setColWidths] = useState<Record<number, number>>({});

  const savedTextRef = useRef<string>("");
  const rowsRef = useRef<string[][]>(rows);
  const rawSourceRef = useRef<string>(rawSource);
  const viewModeRef = useRef(viewMode);
  const delimiterRef = useRef(delimiter);
  const editInputRef = useRef<HTMLInputElement>(null);

  rowsRef.current = rows;
  rawSourceRef.current = rawSource;
  viewModeRef.current = viewMode;
  delimiterRef.current = delimiter;

  const colCount = rows.length > 0 ? rows[0].length : 0;

  const getCurrentSerialized = useCallback(() => {
    if (viewModeRef.current === "source") {
      return rawSourceRef.current;
    }
    return serializeCsv(rowsRef.current, delimiterRef.current);
  }, []);

  const syncDirty = useCallback((nextText: string) => {
    setDirty(nextText !== savedTextRef.current);
  }, []);

  const commitGridChange = useCallback(
    (updater: (prev: string[][]) => string[][]) => {
      setRows((prev) => {
        const next = normalizeGrid(updater(prev));
        setPast((h) => [...h.slice(-(MAX_HISTORY - 1)), prev]);
        setFuture([]);
        const serialized = serializeCsv(next, delimiterRef.current);
        setRawSource(serialized);
        syncDirty(serialized);
        return next;
      });
    },
    [syncDirty]
  );

  // Load file from disk whenever item.path changes
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setDirty(false);
    setJustSaved(false);
    setPast([]);
    setFuture([]);
    setSearchQuery("");
    setSortState(null);
    setSelectedCell(null);
    setEditingCell(null);
    setColWidths({});
    setViewMode("table");

    void readTextFile(item.path, item.name)
      .then((payload) => {
        if (cancelled) return;
        const normalized = payload.content.replace(/\r\n/g, "\n");
        const detected = detectDelimiter(normalized, payload.ext || ext);
        const parsed = parseCsv(normalized, detected);
        const initialRows = parsed.length === 0 ? createDefaultGrid() : parsed;

        savedTextRef.current = normalized;
        setDelimiter(detected);
        setRows(initialRows);
        setRawSource(normalized);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(typeof err === "string" ? err : String(err));
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [item.path, item.name, ext]);

  const handleSave = useCallback(async () => {
    if (saving || error || loading) return;

    let textToSave = getCurrentSerialized();
    if (editingCell && viewModeRef.current === "table") {
      const nextRows = updateGridCell(
        rowsRef.current,
        editingCell.rowIdx,
        editingCell.colIdx,
        editingCell.draft
      );
      setRows(nextRows);
      setEditingCell(null);
      textToSave = serializeCsv(nextRows, delimiterRef.current);
      setRawSource(textToSave);
    }

    setSaving(true);
    try {
      await writeTextFile(item.path, textToSave);
      savedTextRef.current = textToSave;
      setDirty(false);
      setJustSaved(true);
      onSaved();
      window.setTimeout(() => setJustSaved(false), 1500);
    } catch (err) {
      setError(typeof err === "string" ? err : String(err));
    } finally {
      setSaving(false);
    }
  }, [saving, error, loading, editingCell, getCurrentSerialized, item.path, onSaved]);

  const saveFnRef = useRef(handleSave);
  saveFnRef.current = handleSave;

  const handleUndo = useCallback(() => {
    if (viewModeRef.current !== "table") return;
    setPast((prevPast) => {
      if (prevPast.length === 0) return prevPast;
      const previous = prevPast[prevPast.length - 1];
      setFuture((f) => [rowsRef.current, ...f.slice(0, MAX_HISTORY - 1)]);
      setRows(previous);
      const serialized = serializeCsv(previous, delimiterRef.current);
      setRawSource(serialized);
      syncDirty(serialized);
      setEditingCell(null);
      return prevPast.slice(0, -1);
    });
  }, [syncDirty]);

  const handleRedo = useCallback(() => {
    if (viewModeRef.current !== "table") return;
    setFuture((prevFuture) => {
      if (prevFuture.length === 0) return prevFuture;
      const next = prevFuture[0];
      setPast((p) => [...p.slice(-(MAX_HISTORY - 1)), rowsRef.current]);
      setRows(next);
      const serialized = serializeCsv(next, delimiterRef.current);
      setRawSource(serialized);
      syncDirty(serialized);
      setEditingCell(null);
      return prevFuture.slice(1);
    });
  }, [syncDirty]);

  const handleSelectViewMode = useCallback(
    (nextMode: CsvViewMode) => {
      if (nextMode === viewMode) return;
      if (nextMode === "source") {
        if (editingCell) {
          const currentRows = updateGridCell(
            rows,
            editingCell.rowIdx,
            editingCell.colIdx,
            editingCell.draft
          );
          setRows(currentRows);
          setEditingCell(null);
          const serialized = serializeCsv(currentRows, delimiter);
          setRawSource(serialized);
          syncDirty(serialized);
        } else if (dirty) {
          setRawSource(serializeCsv(rows, delimiter));
        }
        setViewMode("source");
      } else {
        const parsed = parseCsv(rawSource, delimiter);
        setRows(parsed.length === 0 ? createDefaultGrid() : parsed);
        setSortState(null);
        setSelectedCell(null);
        setEditingCell(null);
        setViewMode("table");
      }
    },
    [viewMode, rows, editingCell, delimiter, dirty, rawSource, syncDirty]
  );

  const handleDelimiterChange = useCallback(
    (nextDelim: CsvDelimiter) => {
      setDelimiter(nextDelim);
      if (viewMode === "source" || !dirty) {
        const parsed = parseCsv(rawSource, nextDelim);
        setRows(parsed.length === 0 ? createDefaultGrid() : parsed);
        setSortState(null);
        setSelectedCell(null);
        setEditingCell(null);
      } else {
        const serialized = serializeCsv(rows, nextDelim);
        setRawSource(serialized);
        syncDirty(serialized);
      }
    },
    [viewMode, dirty, rawSource, rows, syncDirty]
  );

  const handleRawSourceChange = useCallback(
    (next: string) => {
      setRawSource(next);
      syncDirty(next);
    },
    [syncDirty]
  );

  const handleToggleHeader = useCallback(() => {
    setHasHeader((v) => !v);
    setSortState(null);
  }, []);

  const headerRow = hasHeader && rows.length > 0 ? rows[0] : null;

  const dataRowEntries = useMemo(
    () => filterAndSortRows(rows, hasHeader, searchQuery, sortState),
    [rows, hasHeader, searchQuery, sortState]
  );

  const visibleRowIndices = useMemo(
    () => computeVisibleRowIndices(rows.length, hasHeader, dataRowEntries),
    [rows.length, hasHeader, dataRowEntries]
  );

  useEffect(() => {
    if (editingCell) {
      editInputRef.current?.focus();
    }
  }, [editingCell?.rowIdx, editingCell?.colIdx]);

  const commitCellEdit = useCallback(
    (move?: { dRow?: number; dCol?: number }) => {
      if (!editingCell) return;
      const { rowIdx, colIdx, draft } = editingCell;
      const currentVal = rowsRef.current[rowIdx]?.[colIdx] ?? "";
      if (draft !== currentVal) {
        commitGridChange((prev) => updateGridCell(prev, rowIdx, colIdx, draft));
      }
      setEditingCell(null);

      if (move) {
        const visPos = visibleRowIndices.indexOf(rowIdx);
        const nextVisPos = Math.max(
          0,
          Math.min(visibleRowIndices.length - 1, visPos + (move.dRow ?? 0))
        );
        const nextRowIdx = visibleRowIndices[nextVisPos] ?? rowIdx;
        const nextColIdx = Math.max(
          0,
          Math.min(colCount - 1, colIdx + (move.dCol ?? 0))
        );
        setSelectedCell({ rowIdx: nextRowIdx, colIdx: nextColIdx });
      }
    },
    [editingCell, commitGridChange, visibleRowIndices, colCount]
  );

  const cancelCellEdit = useCallback(() => {
    setEditingCell(null);
  }, []);

  const updateEditingDraft = useCallback((draft: string) => {
    setEditingCell((prev) => (prev ? { ...prev, draft } : null));
  }, []);

  const startEditingCell = useCallback(
    (rowIdx: number, colIdx: number, initialDraft?: string) => {
      const current = rowsRef.current[rowIdx]?.[colIdx] ?? "";
      setSelectedCell({ rowIdx, colIdx });
      setEditingCell({
        rowIdx,
        colIdx,
        draft: initialDraft !== undefined ? initialDraft : current,
      });
    },
    []
  );

  const handleInitTable = useCallback(() => {
    commitGridChange(() => createDefaultGrid());
    setHasHeader(true);
    setSelectedCell({ rowIdx: 1, colIdx: 0 });
  }, [commitGridChange]);

  const handleAddRow = useCallback(
    (atIndex?: number) => {
      commitGridChange((prev) => insertGridRow(prev, atIndex));
    },
    [commitGridChange]
  );

  const handleDeleteRow = useCallback(
    (rowIdx: number) => {
      commitGridChange((prev) => deleteGridRow(prev, rowIdx));
      if (selectedCell?.rowIdx === rowIdx) setSelectedCell(null);
      if (editingCell?.rowIdx === rowIdx) setEditingCell(null);
    },
    [commitGridChange, selectedCell, editingCell]
  );

  const handleAddColumn = useCallback(
    (atIndex?: number) => {
      commitGridChange((prev) => insertGridColumn(prev, hasHeader, atIndex));
    },
    [commitGridChange, hasHeader]
  );

  const handleDeleteColumn = useCallback(
    (colIdx: number) => {
      if (colCount <= 1) return;
      commitGridChange((prev) => deleteGridColumn(prev, colIdx));
      setSortState((s) => adjustSortAfterColumnDelete(s, colIdx));
      if (selectedCell?.colIdx === colIdx) setSelectedCell(null);
      if (editingCell?.colIdx === colIdx) setEditingCell(null);
    },
    [colCount, commitGridChange, selectedCell, editingCell]
  );

  const handleToggleSort = useCallback((colIdx: number) => {
    setSortState((prev) => cycleSortState(prev, colIdx));
  }, []);

  const handleStartColResize = useCallback(
    (colIdx: number, e: ReactMouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const startX = e.clientX;
      const startWidth = colWidths[colIdx] ?? DEFAULT_COL_WIDTH;

      const onMove = (ev: MouseEvent) => {
        const nextWidth = clampColumnWidth(startWidth + (ev.clientX - startX));
        setColWidths((prev) => ({ ...prev, [colIdx]: nextWidth }));
      };
      const onUp = () => {
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
      };
      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
    },
    [colWidths]
  );

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  // Global keyboard shortcuts (Ctrl+S, Undo/Redo, Table grid navigation)
  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;

      if (mod && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void saveFnRef.current();
        return;
      }

      const targetEl = e.target as HTMLElement | null;
      const tag = targetEl?.tagName;
      const inInput =
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        Boolean(targetEl?.isContentEditable);

      if (viewModeRef.current !== "table" || inInput) return;

      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }

      if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        handleRedo();
        return;
      }

      if (!selectedCell || visibleRowIndices.length === 0 || colCount === 0) return;

      if (mod && e.key.toLowerCase() === "c") {
        const val = rowsRef.current[selectedCell.rowIdx]?.[selectedCell.colIdx] ?? "";
        void navigator.clipboard?.writeText(val).catch(() => {});
        return;
      }

      const visPos = visibleRowIndices.indexOf(selectedCell.rowIdx);

      if (e.key === "ArrowDown") {
        e.preventDefault();
        const nextPos = Math.min(visibleRowIndices.length - 1, Math.max(0, visPos) + 1);
        setSelectedCell({ rowIdx: visibleRowIndices[nextPos], colIdx: selectedCell.colIdx });
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        const nextPos = Math.max(0, visPos - 1);
        setSelectedCell({ rowIdx: visibleRowIndices[nextPos], colIdx: selectedCell.colIdx });
      } else if (e.key === "ArrowRight" || (e.key === "Tab" && !e.shiftKey)) {
        e.preventDefault();
        setSelectedCell({
          rowIdx: selectedCell.rowIdx,
          colIdx: Math.min(colCount - 1, selectedCell.colIdx + 1),
        });
      } else if (e.key === "ArrowLeft" || (e.key === "Tab" && e.shiftKey)) {
        e.preventDefault();
        setSelectedCell({
          rowIdx: selectedCell.rowIdx,
          colIdx: Math.max(0, selectedCell.colIdx - 1),
        });
      } else if (e.key === "Enter" || e.key === "F2") {
        e.preventDefault();
        startEditingCell(selectedCell.rowIdx, selectedCell.colIdx);
      } else if (e.key === "Backspace" || e.key === "Delete") {
        e.preventDefault();
        const current = rowsRef.current[selectedCell.rowIdx]?.[selectedCell.colIdx] ?? "";
        if (current !== "") {
          commitGridChange((prev) =>
            updateGridCell(prev, selectedCell.rowIdx, selectedCell.colIdx, "")
          );
        }
      } else if (!mod && !e.altKey && e.key.length === 1 && e.key !== " ") {
        e.preventDefault();
        startEditingCell(selectedCell.rowIdx, selectedCell.colIdx, e.key);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    isActive,
    selectedCell,
    visibleRowIndices,
    colCount,
    handleUndo,
    handleRedo,
    startEditingCell,
    commitGridChange,
  ]);

  const totalDataRows = hasHeader ? Math.max(0, rows.length - 1) : rows.length;
  const activeDelimOption =
    DELIMITER_OPTIONS.find((d) => d.value === delimiter) ?? DELIMITER_OPTIONS[0];
  const selectedColName = selectedCell
    ? headerRow?.[selectedCell.colIdx]?.trim() ||
      columnIndexToLetter(selectedCell.colIdx)
    : null;

  return {
    ext,
    loading,
    error,
    saving,
    justSaved,
    viewMode,
    delimiter,
    hasHeader,
    rows,
    rawSource,
    dirty,
    canUndo: past.length > 0,
    canRedo: future.length > 0,
    searchQuery,
    setSearchQuery,
    sortState,
    selectedCell,
    setSelectedCell,
    editingCell,
    colWidths,
    colCount,
    headerRow,
    dataRowEntries,
    totalDataRows,
    activeDelimOption,
    selectedColName,
    editInputRef,
    handleSave,
    handleUndo,
    handleRedo,
    handleSelectViewMode,
    handleDelimiterChange,
    handleRawSourceChange,
    handleToggleHeader,
    commitCellEdit,
    cancelCellEdit,
    updateEditingDraft,
    startEditingCell,
    handleInitTable,
    handleAddRow,
    handleDeleteRow,
    handleAddColumn,
    handleDeleteColumn,
    handleToggleSort,
    handleStartColResize,
  };
}
