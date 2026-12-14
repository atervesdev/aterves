import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpDown,
  Check,
  Code2,
  Columns3,
  ExternalLink,
  PanelRight,
  Plus,
  Redo2,
  Rows3,
  Save,
  Search,
  Table2,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import type { WorkspaceItem } from "../../core/types";
import { readTextFile, writeTextFile } from "../text-editor/api";
import {
  columnIndexToLetter,
  compareCellValues,
  DELIMITER_OPTIONS,
  detectDelimiter,
  normalizeGrid,
  parseCsv,
  serializeCsv,
  type CsvDelimiter,
} from "./csvParser";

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

interface CellCoord {
  rowIdx: number;
  colIdx: number;
}

interface EditingCellState extends CellCoord {
  draft: string;
}

interface SortState {
  col: number;
  dir: "asc" | "desc";
}

const MAX_HISTORY = 100;
const DEFAULT_COL_WIDTH = 160;
const MIN_COL_WIDTH = 72;
const MAX_COL_WIDTH = 560;

function createDefaultGrid(): string[][] {
  return [
    ["Column 1", "Column 2", "Column 3"],
    ["", "", ""],
    ["", "", ""],
  ];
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
  const ext = item.ext.toLowerCase();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

  const [viewMode, setViewMode] = useState<"table" | "source">("table");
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
  const tableContainerRef = useRef<HTMLDivElement>(null);

  rowsRef.current = rows;
  rawSourceRef.current = rawSource;
  viewModeRef.current = viewMode;
  delimiterRef.current = delimiter;

  const colCount = rows.length > 0 ? rows[0].length : 0;

  // Compute current serialized content for saving / dirty checking
  const getCurrentSerialized = useCallback(() => {
    if (viewModeRef.current === "source") {
      return rawSourceRef.current;
    }
    return serializeCsv(rowsRef.current, delimiterRef.current);
  }, []);

  const syncDirty = useCallback((nextText: string) => {
    setDirty(nextText !== savedTextRef.current);
  }, []);

  // Push a grid mutation onto the undo stack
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

  // Save handler
  const handleSave = useCallback(async () => {
    if (saving || error || loading) return;

    // If a cell is currently being edited, flush its draft first
    let textToSave = getCurrentSerialized();
    if (editingCell && viewModeRef.current === "table") {
      const nextRows = rowsRef.current.map((r, rIdx) =>
        rIdx === editingCell.rowIdx
          ? r.map((c, cIdx) => (cIdx === editingCell.colIdx ? editingCell.draft : c))
          : r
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

  // Undo / Redo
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

  // Switch between Table and Raw CSV mode
  const handleSelectViewMode = useCallback(
    (nextMode: "table" | "source") => {
      if (nextMode === viewMode) return;
      if (nextMode === "source") {
        // Flush active edit if any
        if (editingCell) {
          const currentRows = rows.map((r, rIdx) =>
            rIdx === editingCell.rowIdx
              ? r.map((c, cIdx) => (cIdx === editingCell.colIdx ? editingCell.draft : c))
              : r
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

  // Change delimiter: if clean (unchanged), re-parse raw source with the new delimiter;
  // if already edited in table mode, keep grid and re-serialize with new delimiter.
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

  // Header & body rows derived from `rows` + `hasHeader`
  const headerRow = hasHeader && rows.length > 0 ? rows[0] : null;

  const dataRowEntries = useMemo(() => {
    const startIdx = hasHeader && rows.length > 0 ? 1 : 0;
    const entries: Array<{ origIdx: number; cells: string[] }> = [];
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
  }, [rows, hasHeader, searchQuery, sortState]);

  // Visible row indices in display order (for keyboard arrow navigation)
  const visibleRowIndices = useMemo(() => {
    const list: number[] = [];
    if (hasHeader && rows.length > 0) {
      list.push(0);
    }
    for (const entry of dataRowEntries) {
      list.push(entry.origIdx);
    }
    return list;
  }, [hasHeader, rows.length, dataRowEntries]);

  // Focus edit input when entering edit mode
  useEffect(() => {
    if (editingCell) {
      editInputRef.current?.focus();
    }
  }, [editingCell?.rowIdx, editingCell?.colIdx]);

  // Cell edit commit / cancel
  const commitCellEdit = useCallback(
    (move?: { dRow?: number; dCol?: number }) => {
      if (!editingCell) return;
      const { rowIdx, colIdx, draft } = editingCell;
      const currentVal = rowsRef.current[rowIdx]?.[colIdx] ?? "";
      if (draft !== currentVal) {
        commitGridChange((prev) =>
          prev.map((r, rI) =>
            rI === rowIdx ? r.map((c, cI) => (cI === colIdx ? draft : c)) : r
          )
        );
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

  // Row & Column structural edits
  const handleInitTable = useCallback(() => {
    commitGridChange(() => createDefaultGrid());
    setHasHeader(true);
    setSelectedCell({ rowIdx: 1, colIdx: 0 });
  }, [commitGridChange]);

  const handleAddRow = useCallback(
    (atIndex?: number) => {
      commitGridChange((prev) => {
        const cols = prev.length > 0 ? prev[0].length : 3;
        const blank = Array<string>(cols).fill("");
        if (prev.length === 0) {
          return [
            Array.from({ length: cols }, (_, i) => `Column ${i + 1}`),
            blank,
          ];
        }
        const insertAt =
          atIndex !== undefined
            ? Math.max(0, Math.min(prev.length, atIndex))
            : prev.length;
        const next = [...prev];
        next.splice(insertAt, 0, blank);
        return next;
      });
    },
    [commitGridChange]
  );

  const handleDeleteRow = useCallback(
    (rowIdx: number) => {
      commitGridChange((prev) => prev.filter((_, idx) => idx !== rowIdx));
      if (selectedCell?.rowIdx === rowIdx) {
        setSelectedCell(null);
      }
      if (editingCell?.rowIdx === rowIdx) {
        setEditingCell(null);
      }
    },
    [commitGridChange, selectedCell, editingCell]
  );

  const handleAddColumn = useCallback(
    (atIndex?: number) => {
      commitGridChange((prev) => {
        if (prev.length === 0) {
          return [["Column 1"], [""]];
        }
        const cols = prev[0].length;
        const insertAt =
          atIndex !== undefined ? Math.max(0, Math.min(cols, atIndex)) : cols;
        return prev.map((r, rIdx) => {
          const nextRow = [...r];
          const val = hasHeader && rIdx === 0 ? `Column ${cols + 1}` : "";
          nextRow.splice(insertAt, 0, val);
          return nextRow;
        });
      });
    },
    [commitGridChange, hasHeader]
  );

  const handleDeleteColumn = useCallback(
    (colIdx: number) => {
      if (colCount <= 1) return;
      commitGridChange((prev) =>
        prev.map((r) => r.filter((_, idx) => idx !== colIdx))
      );
      setSortState((s) => {
        if (!s) return null;
        if (s.col === colIdx) return null;
        if (s.col > colIdx) return { ...s, col: s.col - 1 };
        return s;
      });
      if (selectedCell?.colIdx === colIdx) {
        setSelectedCell(null);
      }
      if (editingCell?.colIdx === colIdx) {
        setEditingCell(null);
      }
    },
    [colCount, commitGridChange, selectedCell, editingCell]
  );

  // Column sort toggle
  const handleToggleSort = useCallback((colIdx: number) => {
    setSortState((prev) => {
      if (!prev || prev.col !== colIdx) return { col: colIdx, dir: "asc" };
      if (prev.dir === "asc") return { col: colIdx, dir: "desc" };
      return null;
    });
  }, []);

  // Column resize drag
  const handleStartColResize = useCallback(
    (colIdx: number, e: ReactMouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const startX = e.clientX;
      const startWidth = colWidths[colIdx] ?? DEFAULT_COL_WIDTH;

      const onMove = (ev: MouseEvent) => {
        const nextWidth = Math.max(
          MIN_COL_WIDTH,
          Math.min(MAX_COL_WIDTH, startWidth + (ev.clientX - startX))
        );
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

  // Report dirty state up to the tab bar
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
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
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
        setSelectedCell({
          rowIdx: visibleRowIndices[nextPos],
          colIdx: selectedCell.colIdx,
        });
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        const nextPos = Math.max(0, visPos - 1);
        setSelectedCell({
          rowIdx: visibleRowIndices[nextPos],
          colIdx: selectedCell.colIdx,
        });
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
            prev.map((r, rI) =>
              rI === selectedCell.rowIdx
                ? r.map((c, cI) => (cI === selectedCell.colIdx ? "" : c))
                : r
            )
          );
        }
      } else if (
        !mod &&
        !e.altKey &&
        e.key.length === 1 &&
        e.key !== " "
      ) {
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

  return (
    <section
      className="flex-1 flex flex-col min-w-0"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      {/* Top Bar (46px matching ExplorerPane & TextEditorPane) */}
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
              {item.name}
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
              onClick={() => handleSelectViewMode("table")}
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
              onClick={() => handleSelectViewMode("source")}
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
            onClick={() => void handleSave()}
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
            onClick={() => onOpenExternal(item.path)}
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

      {/* Body */}
      {loading ? (
        <div
          className="flex-1 flex items-center justify-center font-mono-tech text-[11px]"
          style={{ color: "var(--ink-faint)" }}
        >
          ...
        </div>
      ) : error ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-4 p-8 text-center">
          <p
            className="text-[12.5px] font-light"
            style={{ color: "var(--ink-secondary)" }}
          >
            {error}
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
          {/* Table Mode Toolbar */}
          {viewMode === "table" && (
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
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t.csvFilterPlaceholder}
                  className="w-full bg-transparent text-[11.5px] font-light outline-none placeholder:text-[var(--ink-faint)]"
                  style={{ color: "var(--ink-primary)" }}
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery("")}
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
                  onClick={() => {
                    setHasHeader((v) => !v);
                    setSortState(null);
                  }}
                  className="h-6 px-2 rounded-[2px] border text-[10.5px] font-mono-tech transition-colors cursor-pointer"
                  style={{
                    borderColor: hasHeader
                      ? "var(--rule-strong)"
                      : "var(--rule)",
                    backgroundColor: hasHeader
                      ? "var(--bg-active)"
                      : "transparent",
                    color: hasHeader
                      ? "var(--ink-primary)"
                      : "var(--ink-muted)",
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
                        onClick={() => handleDelimiterChange(opt.value)}
                        className="h-full px-1.5 font-mono-tech text-[10px] transition-colors cursor-pointer"
                        style={{
                          backgroundColor: active
                            ? "var(--bg-active)"
                            : "transparent",
                          color: active
                            ? "var(--ink-primary)"
                            : "var(--ink-faint)",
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
                  onClick={() =>
                    handleAddRow(
                      selectedCell ? selectedCell.rowIdx + 1 : undefined
                    )
                  }
                  className="h-6 px-2 rounded-[2px] flex items-center gap-1 text-[11px] font-light hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                  style={{ color: "var(--ink-secondary)" }}
                  title={t.csvAddRow}
                >
                  <Plus className="w-3 h-3 stroke-[1.4]" />
                  <Rows3 className="w-3 h-3 stroke-[1.3]" />
                  <span>{t.csvRow}</span>
                </button>

                <button
                  onClick={() =>
                    handleAddColumn(
                      selectedCell ? selectedCell.colIdx + 1 : undefined
                    )
                  }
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
                  onClick={handleUndo}
                  disabled={past.length === 0}
                  className="w-6 h-6 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-default"
                  style={{ color: "var(--ink-secondary)" }}
                  title="Undo (Ctrl+Z)"
                >
                  <Undo2 className="w-3.5 h-3.5 stroke-[1.3]" />
                </button>
                <button
                  onClick={handleRedo}
                  disabled={future.length === 0}
                  className="w-6 h-6 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-default"
                  style={{ color: "var(--ink-secondary)" }}
                  title="Redo (Ctrl+Y)"
                >
                  <Redo2 className="w-3.5 h-3.5 stroke-[1.3]" />
                </button>
              </div>
            </div>
          )}

          {/* Main Content Area: Table View OR Raw CSV View */}
          {viewMode === "source" ? (
            <div className="flex-1 min-h-0 flex flex-col">
              <textarea
                value={rawSource}
                onChange={(e) => {
                  const next = e.target.value;
                  setRawSource(next);
                  syncDirty(next);
                }}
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
          ) : rows.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-3 p-8 text-center">
              <p
                className="text-[12.5px] font-light"
                style={{ color: "var(--ink-muted)" }}
              >
                {t.csvEmpty}
              </p>
              <button
                onClick={handleInitTable}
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
          ) : (
            <div
              ref={tableContainerRef}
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
                      style={{
                        width: colWidths[colIdx] ?? DEFAULT_COL_WIDTH,
                      }}
                    />
                  ))}
                </colgroup>

                {/* Sticky Table Header */}
                <thead
                  className="sticky top-0 z-20"
                  style={{ backgroundColor: "var(--bg-surface)" }}
                >
                  <tr>
                    {/* Corner Row-Number Header */}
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
                                commitCellEdit();
                              }
                              setSelectedCell({ rowIdx: 0, colIdx });
                            }
                          }}
                          onDoubleClick={() => {
                            if (hasHeader) {
                              startEditingCell(0, colIdx);
                            }
                          }}
                        >
                          {isEditing ? (
                            <input
                              ref={editInputRef}
                              type="text"
                              value={editingCell.draft}
                              onChange={(e) =>
                                setEditingCell((prev) =>
                                  prev ? { ...prev, draft: e.target.value } : null
                                )
                              }
                              onBlur={() => commitCellEdit()}
                              onKeyDown={(e) => {
                                e.stopPropagation();
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  commitCellEdit({ dRow: e.shiftKey ? 0 : 1 });
                                } else if (e.key === "Tab") {
                                  e.preventDefault();
                                  commitCellEdit({ dCol: e.shiftKey ? -1 : 1 });
                                } else if (e.key === "Escape") {
                                  e.preventDefault();
                                  cancelCellEdit();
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
                                    handleToggleSort(colIdx);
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
                                      handleDeleteColumn(colIdx);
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
                            onMouseDown={(e) => handleStartColResize(colIdx, e)}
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
                                onClick={() => handleDeleteRow(entry.origIdx)}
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
                                    commitCellEdit();
                                  }
                                  setSelectedCell({
                                    rowIdx: entry.origIdx,
                                    colIdx,
                                  });
                                }}
                                onDoubleClick={() =>
                                  startEditingCell(entry.origIdx, colIdx)
                                }
                              >
                                {isEditing ? (
                                  <input
                                    ref={editInputRef}
                                    type="text"
                                    value={editingCell.draft}
                                    onChange={(e) =>
                                      setEditingCell((prev) =>
                                        prev
                                          ? { ...prev, draft: e.target.value }
                                          : null
                                      )
                                    }
                                    onBlur={() => commitCellEdit()}
                                    onKeyDown={(e) => {
                                      e.stopPropagation();
                                      if (e.key === "Enter") {
                                        e.preventDefault();
                                        commitCellEdit({
                                          dRow: e.shiftKey ? -1 : 1,
                                        });
                                      } else if (e.key === "Tab") {
                                        e.preventDefault();
                                        commitCellEdit({
                                          dCol: e.shiftKey ? -1 : 1,
                                        });
                                      } else if (e.key === "Escape") {
                                        e.preventDefault();
                                        cancelCellEdit();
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
              {selectedCell && viewMode === "table"
                ? `R${hasHeader ? selectedCell.rowIdx : selectedCell.rowIdx + 1} · ${selectedColName}`
                : searchQuery
                ? `${dataRowEntries.length} / ${totalDataRows} ${t.csvRowsLabel}`
                : `${totalDataRows} ${t.csvRowsLabel} × ${colCount} ${t.csvColsLabel}`}
              {selectedCell && viewMode === "table" && searchQuery
                ? ` · ${dataRowEntries.length}/${totalDataRows}`
                : ""}
            </span>
            <span className="shrink-0">
              UTF-8 · {ext === "tsv" ? "TSV" : "CSV"} · {activeDelimOption.shortLabel} ·{" "}
              {viewMode === "table" ? t.csvViewTable : t.csvViewSource}
            </span>
          </div>
        </>
      )}
    </section>
  );
}
