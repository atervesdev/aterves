import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  Calculator,
  Check,
  Copy,
  Delete,
  FilePlus2,
  FunctionSquare,
  LineChart,
  NotebookPen,
  Pencil,
  PictureInPicture2,
  Plus,
  Search,
  StickyNote,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import type { Dictionary, Locale } from "../../core/i18n";
import { ZineKanjiStamp } from "../../core/components/ZineArt";
import { evaluateExpression, evaluateSheet, formatNumber } from "./engine";
import {
  clearCalculatorHistory,
  createCalcSheet,
  deleteCalcSheet,
  getCalculatorState,
  openFloatingCalculator,
  pushCalculatorHistory,
  removeHistoryItem,
  selectCalcSheet,
  setAngleMode,
  setCalculatorExpression,
  setCalculatorMemory,
  setCalculatorPageMode,
  subscribeCalculator,
  updateCalcSheet,
  type CalculatorPageMode,
} from "./store";
import { GraphCanvas } from "./GraphCanvas";
import { ToolsPanel } from "./ToolsPanel";

interface CalculatorPaneProps {
  t: Dictionary;
  locale: Locale;
  bilingual: boolean;
  onSaveToNote: (title: string, content: string) => Promise<void>;
}

const MODE_TABS: {
  id: CalculatorPageMode;
  labelKey: keyof Dictionary;
  icon: typeof NotebookPen;
}[] = [
  { id: "scratchpad", labelKey: "calcModeScratchpad", icon: NotebookPen },
  { id: "scientific", labelKey: "calcModeScientific", icon: FunctionSquare },
  { id: "graph", labelKey: "calcModeGraph", icon: LineChart },
  { id: "tools", labelKey: "calcModeTools", icon: Wrench },
];

export function CalculatorPane({
  t,
  bilingual,
  onSaveToNote,
}: CalculatorPaneProps) {
  const calc = useSyncExternalStore(subscribeCalculator, getCalculatorState);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [savedNoteFlash, setSavedNoteFlash] = useState(false);
  const [hypMode, setHypMode] = useState(false);
  const [invMode, setInvMode] = useState(false);
  const [sciError, setSciError] = useState<string | null>(null);
  const [historyQuery, setHistoryQuery] = useState("");
  const [renamingSheetId, setRenamingSheetId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");

  const sciInputRef = useRef<HTMLInputElement>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (renamingSheetId) {
      requestAnimationFrame(() => {
        renameInputRef.current?.focus();
        renameInputRef.current?.select();
      });
    }
  }, [renamingSheetId]);

  const activeSheet =
    (calc.activeSheetId
      ? calc.sheets.find((s) => s.id === calc.activeSheetId)
      : null) ??
    calc.sheets[0] ??
    null;

  const sheetEval = useMemo(
    () => evaluateSheet(activeSheet?.content ?? "", calc.angleMode),
    [activeSheet?.content, calc.angleMode]
  );

  const ansVars = useMemo(() => {
    const vars: Record<string, number> = { mem: calc.memory };
    if (calc.history.length > 0) {
      vars.ans = calc.history[0].numericValue;
      vars.prev = calc.history[0].numericValue;
    }
    return vars;
  }, [calc.history, calc.memory]);

  const sciLive = useMemo(() => {
    if (!calc.expression.trim()) return null;
    return evaluateExpression(calc.expression, calc.angleMode, ansVars);
  }, [calc.expression, calc.angleMode, ansVars]);

  const filteredHistory = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    if (!q) return calc.history;
    return calc.history.filter(
      (h) =>
        h.expression.toLowerCase().includes(q) ||
        h.result.toLowerCase().includes(q)
    );
  }, [calc.history, historyQuery]);

  const copyValue = useCallback((id: string, text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 1100);
  }, []);

  const beginRenameSheet = (id: string, currentTitle: string) => {
    setRenamingSheetId(id);
    setRenameDraft(currentTitle);
  };

  const commitRenameSheet = () => {
    if (!renamingSheetId) return;
    const trimmed = renameDraft.trim();
    if (trimmed) {
      updateCalcSheet(renamingSheetId, { title: trimmed });
    }
    setRenamingSheetId(null);
  };

  const insertSciToken = useCallback(
    (token: string) => {
      setSciError(null);
      const el = sciInputRef.current;
      const expr = calc.expression;
      if (el && document.activeElement === el) {
        const start = el.selectionStart ?? expr.length;
        const end = el.selectionEnd ?? expr.length;
        const next = expr.slice(0, start) + token + expr.slice(end);
        setCalculatorExpression(next);
        requestAnimationFrame(() => {
          el.focus();
          const pos = start + token.length;
          el.setSelectionRange(pos, pos);
        });
      } else {
        const next = expr + token;
        setCalculatorExpression(next);
        requestAnimationFrame(() => {
          el?.focus();
          el?.setSelectionRange(next.length, next.length);
        });
      }
    },
    [calc.expression]
  );

  const handleSciBackspace = useCallback(() => {
    setSciError(null);
    const el = sciInputRef.current;
    const expr = calc.expression;
    if (!expr) return;
    if (el && document.activeElement === el) {
      const start = el.selectionStart ?? expr.length;
      const end = el.selectionEnd ?? expr.length;
      if (start !== end) {
        setCalculatorExpression(expr.slice(0, start) + expr.slice(end));
        requestAnimationFrame(() => el.setSelectionRange(start, start));
        return;
      }
      if (start > 0) {
        setCalculatorExpression(expr.slice(0, start - 1) + expr.slice(end));
        requestAnimationFrame(() => el.setSelectionRange(start - 1, start - 1));
        return;
      }
    }
    setCalculatorExpression(expr.slice(0, -1));
  }, [calc.expression]);

  const handleSciNegate = useCallback(() => {
    const trimmed = calc.expression.trim();
    if (!trimmed) {
      setCalculatorExpression("-");
      return;
    }
    if (trimmed.startsWith("-(") && trimmed.endsWith(")")) {
      setCalculatorExpression(trimmed.slice(2, -1));
    } else if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
      setCalculatorExpression(
        trimmed.startsWith("-") ? trimmed.slice(1) : `-${trimmed}`
      );
    } else {
      setCalculatorExpression(`-(${trimmed})`);
    }
  }, [calc.expression]);

  const evaluateScientific = useCallback(() => {
    const raw = calc.expression.trim();
    if (!raw) return;
    const outcome = evaluateExpression(raw, calc.angleMode, ansVars);
    if (outcome.ok) {
      setSciError(null);
      pushCalculatorHistory(raw, outcome.formatted, outcome.value);
      setCalculatorExpression(formatNumber(outcome.value, { grouping: false }));
    } else {
      setSciError(outcome.error);
    }
  }, [calc.expression, calc.angleMode, ansVars]);

  const sendExpressionToSheet = useCallback(
    (expr: string) => {
      const clean = expr.trim();
      if (!clean) return;
      if (!activeSheet) {
        createCalcSheet(undefined, clean);
      } else {
        const sep = activeSheet.content.trim() ? "\n" : "";
        updateCalcSheet(activeSheet.id, {
          content: `${activeSheet.content}${sep}${clean}`,
        });
      }
      setCalculatorPageMode("scratchpad");
    },
    [activeSheet]
  );

  const handleSaveSheetToNotes = async () => {
    if (!activeSheet) return;
    const lines = sheetEval.lines.map((line) => {
      if (line.kind === "value" && line.formatted) {
        return `${line.raw}  // = ${line.formatted}`;
      }
      return line.raw;
    });
    const md = ["```txt", ...lines, "```"].join("\n");
    await onSaveToNote(`Calc — ${activeSheet.title || "Untitled"}`, md);
    setSavedNoteFlash(true);
    window.setTimeout(() => setSavedNoteFlash(false), 1500);
  };

  const definedVars = Object.entries(sheetEval.vars).filter(
    ([k]) => k !== "ans" && k !== "prev" && k !== "total"
  );

  const trigPrefix = invMode ? "a" : "";
  const trigSuffix = hypMode ? "h" : "";

  return (
    <main
      className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      {/* Editorial Top Header Bar */}
      <header
        className="h-[46px] shrink-0 px-5 border-b flex items-center justify-between gap-4 select-none"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--rule)",
        }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <Calculator
            className="w-3.5 h-3.5 stroke-[1.35] shrink-0"
            style={{ color: "var(--accent)" }}
          />
          <span
            className="aterves-title text-[12px] tracking-[0.1em] uppercase truncate"
            style={{ color: "var(--ink-primary)" }}
          >
            {t.calcTitle}
          </span>
          {bilingual && <ZineKanjiStamp kanji="算" label="電卓" />}
        </div>

        {/* Mode Switcher */}
        <div
          className="flex items-center p-0.5 rounded-[2px] border"
          style={{
            backgroundColor: "var(--bg-canvas)",
            borderColor: "var(--rule)",
          }}
        >
          {MODE_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = calc.pageMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCalculatorPageMode(tab.id)}
                className="h-6 px-2.5 rounded-[2px] flex items-center gap-1.5 font-mono-tech text-[10px] tracking-[0.06em] uppercase cursor-pointer transition-colors"
                style={{
                  backgroundColor: active ? "var(--bg-active)" : "transparent",
                  color: active ? "var(--ink-primary)" : "var(--ink-muted)",
                }}
              >
                <Icon
                  className="w-3 h-3 stroke-[1.4]"
                  style={{ color: active ? "var(--accent)" : "var(--ink-faint)" }}
                />
                <span>{t[tab.labelKey]}</span>
              </button>
            );
          })}
        </div>

        {/* Right Controls: DEG/RAD + Pop to Floating */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setAngleMode(calc.angleMode === "deg" ? "rad" : "deg")}
            className="h-6 px-2 rounded-[2px] border font-mono-tech text-[10px] tracking-[0.08em] uppercase hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
            style={{
              borderColor: "var(--rule-strong)",
              color: "var(--ink-secondary)",
            }}
            title="Switch Degrees / Radians"
          >
            {calc.angleMode.toUpperCase()}
          </button>

          <button
            type="button"
            onClick={() => openFloatingCalculator()}
            className="h-6 px-2 rounded-[2px] border flex items-center gap-1.5 font-mono-tech text-[10px] hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
            style={{
              borderColor: "var(--rule)",
              color: "var(--ink-muted)",
            }}
            title={`${t.calcQuickTitle} (Alt+C)`}
          >
            <PictureInPicture2 className="w-3 h-3 stroke-[1.4]" />
            <span>FLOAT</span>
          </button>
        </div>
      </header>

      {/* Mode 1: Multi-line Scratchpad / Math Sheet */}
      {calc.pageMode === "scratchpad" && (
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* Left Sheet List */}
          <aside
            className="w-[232px] shrink-0 border-r flex flex-col overflow-hidden select-none"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--rule)",
            }}
          >
            <div
              className="px-3.5 py-2.5 border-b flex items-center justify-between"
              style={{ borderColor: "var(--rule)" }}
            >
              <span
                className="font-mono-tech text-[9.5px] tracking-[0.16em] uppercase"
                style={{ color: "var(--ink-muted)" }}
              >
                SHEETS ({String(calc.sheets.length).padStart(2, "0")})
              </span>
              <button
                type="button"
                onClick={() => createCalcSheet()}
                className="h-6 px-2 rounded-[2px] border flex items-center gap-1 font-mono-tech text-[9.5px] hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{
                  borderColor: "var(--rule-strong)",
                  color: "var(--ink-primary)",
                }}
                title={t.calcNewSheet}
              >
                <Plus className="w-3 h-3 stroke-[1.5]" />
                <span>NEW</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
              {calc.sheets.length === 0 ? (
                <div
                  className="px-3 py-8 text-center font-mono-tech text-[10px] leading-relaxed"
                  style={{ color: "var(--ink-faint)" }}
                >
                  NO SHEETS
                </div>
              ) : (
                calc.sheets.map((sheet) => {
                  const active = activeSheet?.id === sheet.id;
                  const isRenaming = renamingSheetId === sheet.id;
                  return (
                    <div
                      key={sheet.id}
                      className="group flex items-center gap-0.5 rounded-[2px] pr-1 transition-colors"
                      style={{
                        backgroundColor: active
                          ? "var(--bg-active)"
                          : "transparent",
                      }}
                    >
                      {isRenaming ? (
                        <div className="flex-1 flex items-center gap-1 px-1.5 py-1 min-w-0">
                          <input
                            ref={renameInputRef}
                            type="text"
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onBlur={commitRenameSheet}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                commitRenameSheet();
                              } else if (e.key === "Escape") {
                                e.preventDefault();
                                setRenamingSheetId(null);
                              }
                            }}
                            className="flex-1 min-w-0 h-6 px-1.5 rounded-[2px] border text-[12px] outline-none"
                            style={{
                              backgroundColor: "var(--bg-canvas)",
                              borderColor: "var(--accent)",
                              color: "var(--ink-primary)",
                            }}
                          />
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => selectCalcSheet(sheet.id)}
                            onDoubleClick={() =>
                              beginRenameSheet(sheet.id, sheet.title)
                            }
                            className="flex-1 min-w-0 px-2 py-1.5 text-left flex items-center gap-2 cursor-pointer"
                            title="Double-click to rename"
                          >
                            <span
                              className="w-1 h-1 rounded-full shrink-0"
                              style={{
                                backgroundColor: active
                                  ? "var(--accent)"
                                  : "var(--ink-faint)",
                              }}
                            />
                            <span
                              className="text-[12px] truncate"
                              style={{
                                color: active
                                  ? "var(--ink-primary)"
                                  : "var(--ink-secondary)",
                                fontWeight: active ? 400 : 300,
                              }}
                            >
                              {sheet.title || "Untitled"}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              beginRenameSheet(sheet.id, sheet.title);
                            }}
                            className="w-5 h-5 rounded-[2px] flex items-center justify-center opacity-0 group-hover:opacity-100 hover:bg-[var(--bg-hover)] cursor-pointer shrink-0 transition-opacity"
                            style={{ color: "var(--ink-muted)" }}
                            title="Rename sheet"
                            aria-label="Rename sheet"
                          >
                            <Pencil className="w-2.5 h-2.5 stroke-[1.4]" />
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (renamingSheetId === sheet.id) {
                                setRenamingSheetId(null);
                              }
                              deleteCalcSheet(sheet.id);
                            }}
                            className="w-5 h-5 rounded-[2px] flex items-center justify-center opacity-0 group-hover:opacity-100 hover:bg-[var(--bg-hover)] cursor-pointer shrink-0 transition-opacity"
                            style={{ color: "var(--ink-muted)" }}
                            title="Delete sheet"
                            aria-label="Delete sheet"
                          >
                            <Trash2 className="w-2.5 h-2.5 stroke-[1.4]" />
                          </button>
                        </>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Active Variables Summary */}
            {activeSheet && definedVars.length > 0 && (
              <div
                className="p-3 border-t space-y-1.5 max-h-[190px] overflow-y-auto"
                style={{ borderColor: "var(--rule)" }}
              >
                <div
                  className="font-mono-tech text-[9px] tracking-[0.16em] uppercase"
                  style={{ color: "var(--ink-faint)" }}
                >
                  VARIABLES
                </div>
                <div className="space-y-1">
                  {definedVars.map(([name, val]) => (
                    <button
                      key={name}
                      type="button"
                      onClick={() =>
                        copyValue(
                          `var-${name}`,
                          formatNumber(val, { grouping: false })
                        )
                      }
                      className="w-full flex items-center justify-between gap-2 font-mono-tech text-[10.5px] px-1.5 py-0.5 rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer"
                      title="Click to copy value"
                    >
                      <span
                        className="truncate"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        {name}
                      </span>
                      <span
                        className="shrink-0"
                        style={{
                          color:
                            copiedId === `var-${name}`
                              ? "var(--accent)"
                              : "var(--ink-primary)",
                        }}
                      >
                        {formatNumber(val, { grouping: true, maxDecimals: 4 })}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </aside>

          {/* Center & Right: Active Sheet or Clean Empty State */}
          {!activeSheet ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center gap-3 select-none">
              <NotebookPen
                className="w-6 h-6 stroke-[1.2]"
                style={{ color: "var(--ink-faint)" }}
              />
              <div
                className="text-[13px] font-light"
                style={{ color: "var(--ink-secondary)" }}
              >
                No scratchpad sheets open.
              </div>
              <p
                className="text-[11.5px] font-light max-w-[300px]"
                style={{ color: "var(--ink-muted)" }}
              >
                Create a math sheet to write multi-line calculations, variables, and studio estimates.
              </p>
              <button
                type="button"
                onClick={() => createCalcSheet()}
                className="mt-1 h-8 px-3.5 rounded-[2px] border flex items-center gap-1.5 font-mono-tech text-[10.5px] tracking-[0.08em] uppercase cursor-pointer hover:brightness-95 transition-all"
                style={{
                  backgroundColor: "var(--accent)",
                  borderColor: "var(--accent)",
                  color: "var(--accent-ink)",
                }}
              >
                <Plus className="w-3.5 h-3.5 stroke-[1.5]" />
                <span>{t.calcNewSheet}</span>
              </button>
            </div>
          ) : (
            <div className="flex-1 flex flex-col min-w-0 min-h-0">
              {/* Sheet Title & Action Bar */}
              <div
                className="h-[42px] shrink-0 px-5 border-b flex items-center justify-between gap-3"
                style={{ borderColor: "var(--rule)" }}
              >
                <div className="flex items-center gap-2 flex-1 min-w-0 max-w-[360px]">
                  <Pencil
                    className="w-3 h-3 stroke-[1.35] shrink-0"
                    style={{ color: "var(--ink-faint)" }}
                  />
                  <input
                    type="text"
                    value={activeSheet.title}
                    onChange={(e) =>
                      updateCalcSheet(activeSheet.id, { title: e.target.value })
                    }
                    placeholder="Untitled sheet..."
                    className="flex-1 min-w-0 h-7 px-2 rounded-[2px] border border-transparent hover:border-[var(--rule)] focus:border-[var(--rule-strong)] bg-transparent focus:bg-[var(--bg-surface)] text-[13px] font-normal outline-none transition-colors placeholder:text-[var(--ink-faint)]"
                    style={{ color: "var(--ink-primary)" }}
                  />
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      updateCalcSheet(activeSheet.id, { content: "" })
                    }
                    className="h-6 px-2 rounded-[2px] border font-mono-tech text-[9.5px] hover:bg-[var(--bg-hover)] cursor-pointer"
                    style={{
                      borderColor: "var(--rule)",
                      color: "var(--ink-muted)",
                    }}
                  >
                    CLEAR
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSaveSheetToNotes()}
                    className="h-6 px-2.5 rounded-[2px] border flex items-center gap-1.5 font-mono-tech text-[9.5px] hover:bg-[var(--bg-hover)] cursor-pointer"
                    style={{
                      borderColor: savedNoteFlash
                        ? "var(--accent)"
                        : "var(--rule-strong)",
                      color: savedNoteFlash
                        ? "var(--accent)"
                        : "var(--ink-primary)",
                    }}
                  >
                    {savedNoteFlash ? (
                      <Check className="w-3 h-3 stroke-[1.6]" />
                    ) : (
                      <StickyNote className="w-3 h-3 stroke-[1.4]" />
                    )}
                    <span>
                      {savedNoteFlash
                        ? t.notesSaved.toUpperCase()
                        : "SAVE TO NOTES"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteCalcSheet(activeSheet.id)}
                    className="w-6 h-6 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                    style={{
                      borderColor: "var(--rule)",
                      color: "var(--ink-muted)",
                    }}
                    title="Delete sheet"
                    aria-label="Delete sheet"
                  >
                    <Trash2 className="w-3 h-3 stroke-[1.35]" />
                  </button>
                </div>
              </div>

              {/* Line-by-line Editor + Live Gutter */}
              <div className="flex-1 overflow-y-auto flex min-h-0">
                <div className="flex-1 min-w-0 flex">
                  <div
                    className="w-10 shrink-0 py-4 pr-2 text-right font-mono-tech text-[11px] leading-[28px] select-none"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    {sheetEval.lines.map((line) => (
                      <div key={line.lineNumber}>
                        {String(line.lineNumber).padStart(2, "0")}
                      </div>
                    ))}
                  </div>
                  <textarea
                    value={activeSheet.content}
                    onChange={(e) =>
                      updateCalcSheet(activeSheet.id, {
                        content: e.target.value,
                      })
                    }
                    spellCheck={false}
                    rows={Math.max(18, sheetEval.lines.length + 4)}
                    placeholder="# Type math expressions or variables (e.g. x = 1920 * 1080)"
                    className="flex-1 min-w-0 py-4 pr-4 bg-transparent font-mono-tech text-[13px] leading-[28px] outline-none resize-none overflow-hidden placeholder:text-[var(--ink-faint)]"
                    style={{ color: "var(--ink-primary)" }}
                  />
                </div>

                {/* Right-aligned Live Evaluated Results Column */}
                <div
                  className="w-[228px] shrink-0 border-l py-4 px-3 font-mono-tech text-[12.5px] leading-[28px] select-none"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--rule)",
                  }}
                >
                  {sheetEval.lines.map((line) => {
                    const id = `line-${line.lineNumber}`;
                    if (line.kind === "value" && line.formatted !== undefined) {
                      const isCopied = copiedId === id;
                      return (
                        <button
                          key={line.lineNumber}
                          type="button"
                          onClick={() =>
                            copyValue(
                              id,
                              formatNumber(line.value ?? 0, { grouping: false })
                            )
                          }
                          className="w-full h-[28px] px-1.5 rounded-[2px] flex items-center justify-end gap-1.5 hover:bg-[var(--bg-hover)] cursor-pointer transition-colors text-right"
                          title="Click to copy result"
                        >
                          {line.assignedVar && (
                            <span
                              className="text-[9.5px] truncate max-w-[72px]"
                              style={{ color: "var(--ink-faint)" }}
                            >
                              {line.assignedVar}
                            </span>
                          )}
                          <span
                            className="truncate"
                            style={{
                              color: isCopied
                                ? "var(--accent)"
                                : "var(--ink-primary)",
                            }}
                          >
                            {isCopied ? t.copied : line.formatted}
                          </span>
                        </button>
                      );
                    }
                    if (line.kind === "error") {
                      return (
                        <div
                          key={line.lineNumber}
                          className="h-[28px] px-1.5 text-right text-[10.5px] truncate"
                          style={{ color: "var(--accent)", opacity: 0.75 }}
                          title={line.error}
                        >
                          {line.error}
                        </div>
                      );
                    }
                    return <div key={line.lineNumber} className="h-[28px]" />;
                  })}
                </div>
              </div>

              {/* Bottom Summary Telemetry Strip */}
              <div
                className="h-[34px] shrink-0 px-5 border-t flex items-center justify-between gap-4 font-mono-tech text-[10px] select-none"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--rule)",
                  color: "var(--ink-muted)",
                }}
              >
                <span className="truncate">
                  FUNCTIONS: sin, cos, log, sqrt, gcd, nCr, avg, median · VARS: ans, prev, total
                </span>
                <div className="flex items-center gap-4 shrink-0">
                  <span>LINES {String(sheetEval.count).padStart(2, "0")}</span>
                  {sheetEval.count > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          copyValue(
                            "sum",
                            formatNumber(sheetEval.sum, { grouping: false })
                          )
                        }
                        className="hover:underline cursor-pointer"
                        style={{ color: "var(--accent)" }}
                        title="Click to copy sum"
                      >
                        SUM{" "}
                        {formatNumber(sheetEval.sum, {
                          grouping: true,
                          maxDecimals: 4,
                        })}
                      </button>
                      <span>
                        AVG{" "}
                        {formatNumber(sheetEval.sum / sheetEval.count, {
                          grouping: true,
                          maxDecimals: 4,
                        })}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Mode 2: Full-Bleed Scientific Split Workspace + History Tape */}
      {calc.pageMode === "scientific" && (
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* Main Stage: Top Display + Bottom Split Key Deck */}
          <div className="flex-1 flex flex-col min-w-0 min-h-0">
            {/* Full-Width Display Stage */}
            <div
              className="px-6 pt-4 pb-5 border-b shrink-0 space-y-2.5"
              style={{
                backgroundColor: "var(--bg-canvas)",
                borderColor: "var(--rule)",
              }}
            >
              <div className="flex items-center justify-between gap-3 font-mono-tech text-[10px] select-none">
                <div className="flex items-center gap-3">
                  <span
                    className="tracking-[0.14em] uppercase"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    SCIENTIFIC // {calc.angleMode.toUpperCase()}
                  </span>
                  <span
                    className="px-1.5 py-[1px] rounded-[2px] border"
                    style={{
                      borderColor:
                        calc.memory !== 0 ? "var(--accent)" : "var(--rule)",
                      color:
                        calc.memory !== 0
                          ? "var(--accent)"
                          : "var(--ink-faint)",
                    }}
                  >
                    M = {formatNumber(calc.memory, { grouping: true })}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {calc.expression.trim() && (
                    <button
                      type="button"
                      onClick={() => sendExpressionToSheet(calc.expression)}
                      className="h-6 px-2 rounded-[2px] border flex items-center gap-1 hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                      style={{
                        borderColor: "var(--rule)",
                        color: "var(--ink-muted)",
                      }}
                      title="Send expression to Scratchpad sheet"
                    >
                      <FilePlus2 className="w-3 h-3 stroke-[1.35]" />
                      <span>TO SHEET</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const val = sciLive?.ok
                        ? formatNumber(sciLive.value, { grouping: false })
                        : calc.expression;
                      if (val) copyValue("sci-res", val);
                    }}
                    className="h-6 px-2 rounded-[2px] border flex items-center gap-1 hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                    style={{
                      borderColor:
                        copiedId === "sci-res"
                          ? "var(--accent)"
                          : "var(--rule)",
                      color:
                        copiedId === "sci-res"
                          ? "var(--accent)"
                          : "var(--ink-muted)",
                    }}
                  >
                    {copiedId === "sci-res" ? (
                      <Check className="w-3 h-3 stroke-[1.6]" />
                    ) : (
                      <Copy className="w-3 h-3 stroke-[1.35]" />
                    )}
                    <span>{copiedId === "sci-res" ? t.copied : "COPY"}</span>
                  </button>
                </div>
              </div>

              <input
                ref={sciInputRef}
                type="text"
                value={calc.expression}
                onChange={(e) => {
                  setSciError(null);
                  setCalculatorExpression(e.target.value);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    evaluateScientific();
                  }
                }}
                placeholder="Type an expression, e.g. sin(45)^2 + log(1000) + 5!"
                className="w-full bg-transparent text-right font-mono-tech text-[28px] font-light tracking-[-0.02em] outline-none placeholder:text-[var(--ink-faint)] placeholder:text-[15px]"
                style={{ color: "var(--ink-primary)" }}
              />

              <div className="flex items-center justify-between gap-4 min-h-[24px]">
                <span
                  className="font-mono-tech text-[10px] truncate"
                  style={{ color: "var(--ink-faint)" }}
                >
                  {calc.history[0]
                    ? `ANS = ${calc.history[0].result}`
                    : "ENTER TO EVALUATE · ANS RECALLS LAST"}
                </span>
                <span
                  className="font-mono-tech text-[17px] font-light truncate text-right"
                  style={{
                    color: sciError
                      ? "var(--accent)"
                      : sciLive?.ok
                      ? "var(--accent)"
                      : "var(--ink-faint)",
                  }}
                >
                  {sciError
                    ? sciError
                    : sciLive?.ok
                    ? `= ${sciLive.formatted}`
                    : "0"}
                </span>
              </div>
            </div>

            {/* Bottom Split Key Deck: Left Functions | Right Classic Numpad */}
            <div className="flex-1 flex min-h-0 overflow-hidden select-none">
              {/* Left Deck: Scientific & Memory Functions */}
              <div
                className="flex-[1.05] min-w-[260px] border-r p-4 flex flex-col gap-2.5 overflow-y-auto"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--rule)",
                }}
              >
                <div className="flex items-center justify-between font-mono-tech text-[9.5px] tracking-[0.14em] uppercase">
                  <span style={{ color: "var(--ink-faint)" }}>
                    FUNCTIONS &amp; MEMORY
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setInvMode((v) => !v)}
                      className="h-5 px-2 rounded-[2px] border cursor-pointer transition-colors"
                      style={{
                        borderColor: invMode ? "var(--accent)" : "var(--rule)",
                        backgroundColor: invMode
                          ? "var(--accent-soft)"
                          : "var(--bg-elevated)",
                        color: invMode ? "var(--accent)" : "var(--ink-muted)",
                      }}
                    >
                      2ND / INV
                    </button>
                    <button
                      type="button"
                      onClick={() => setHypMode((v) => !v)}
                      className="h-5 px-2 rounded-[2px] border cursor-pointer transition-colors"
                      style={{
                        borderColor: hypMode ? "var(--accent)" : "var(--rule)",
                        backgroundColor: hypMode
                          ? "var(--accent-soft)"
                          : "var(--bg-elevated)",
                        color: hypMode ? "var(--accent)" : "var(--ink-muted)",
                      }}
                    >
                      HYP
                    </button>
                  </div>
                </div>

                {/* Memory strip */}
                <div className="grid grid-cols-5 gap-1.5 shrink-0">
                  <SciKey
                    label="MC"
                    subtle
                    compact
                    onClick={() => setCalculatorMemory(0)}
                  />
                  <SciKey
                    label="MR"
                    subtle
                    compact
                    onClick={() =>
                      insertSciToken(
                        formatNumber(calc.memory, { grouping: false })
                      )
                    }
                  />
                  <SciKey
                    label="M+"
                    subtle
                    compact
                    onClick={() => {
                      if (sciLive?.ok)
                        setCalculatorMemory(calc.memory + sciLive.value);
                    }}
                  />
                  <SciKey
                    label="M−"
                    subtle
                    compact
                    onClick={() => {
                      if (sciLive?.ok)
                        setCalculatorMemory(calc.memory - sciLive.value);
                    }}
                  />
                  <SciKey
                    label="ANS"
                    subtle
                    compact
                    onClick={() => insertSciToken("ans")}
                  />
                </div>

                {/* 4x5 Scientific Matrix filling remaining height */}
                <div className="flex-1 grid grid-cols-4 grid-rows-5 gap-1.5 min-h-[220px]">
                  <SciKey
                    label={`${trigPrefix}sin${trigSuffix}`}
                    onClick={() =>
                      insertSciToken(`${trigPrefix}sin${trigSuffix}(`)
                    }
                  />
                  <SciKey
                    label={`${trigPrefix}cos${trigSuffix}`}
                    onClick={() =>
                      insertSciToken(`${trigPrefix}cos${trigSuffix}(`)
                    }
                  />
                  <SciKey
                    label={`${trigPrefix}tan${trigSuffix}`}
                    onClick={() =>
                      insertSciToken(`${trigPrefix}tan${trigSuffix}(`)
                    }
                  />
                  <SciKey label="abs" onClick={() => insertSciToken("abs(")} />

                  <SciKey label="ln" onClick={() => insertSciToken("ln(")} />
                  <SciKey label="log₁₀" onClick={() => insertSciToken("log(")} />
                  <SciKey label="log₂" onClick={() => insertSciToken("log2(")} />
                  <SciKey label="eˣ" onClick={() => insertSciToken("exp(")} />

                  <SciKey label="x²" onClick={() => insertSciToken("^2")} />
                  <SciKey label="xʸ" onClick={() => insertSciToken("^")} />
                  <SciKey label="√x" onClick={() => insertSciToken("sqrt(")} />
                  <SciKey label="∛x" onClick={() => insertSciToken("cbrt(")} />

                  <SciKey label="n!" onClick={() => insertSciToken("!")} />
                  <SciKey label="nCr" onClick={() => insertSciToken("nCr(")} />
                  <SciKey label="nPr" onClick={() => insertSciToken("nPr(")} />
                  <SciKey label="mod" onClick={() => insertSciToken(" mod ")} />

                  <SciKey label="π" onClick={() => insertSciToken("pi")} />
                  <SciKey label="e" onClick={() => insertSciToken("e")} />
                  <SciKey label="(" onClick={() => insertSciToken("(")} />
                  <SciKey label=")" onClick={() => insertSciToken(")")} />
                </div>
              </div>

              {/* Right Deck: Spacious Classic 4x5 Numpad */}
              <div
                className="flex-1 min-w-[240px] p-4 flex flex-col gap-2.5"
                style={{ backgroundColor: "var(--bg-canvas)" }}
              >
                <div
                  className="font-mono-tech text-[9.5px] tracking-[0.14em] uppercase"
                  style={{ color: "var(--ink-faint)" }}
                >
                  KEYPAD
                </div>

                <div className="flex-1 grid grid-cols-4 grid-rows-5 gap-1.5 min-h-[250px]">
                  <SciKey
                    label="C"
                    subtle
                    onClick={() => {
                      setSciError(null);
                      setCalculatorExpression("");
                      sciInputRef.current?.focus();
                    }}
                  />
                  <SciKey
                    label={<Delete className="w-4 h-4 stroke-[1.35]" />}
                    subtle
                    onClick={handleSciBackspace}
                  />
                  <SciKey
                    label="%"
                    subtle
                    onClick={() => insertSciToken("%")}
                  />
                  <SciKey label="÷" op onClick={() => insertSciToken("/")} />

                  <SciKey label="7" digit onClick={() => insertSciToken("7")} />
                  <SciKey label="8" digit onClick={() => insertSciToken("8")} />
                  <SciKey label="9" digit onClick={() => insertSciToken("9")} />
                  <SciKey label="×" op onClick={() => insertSciToken("*")} />

                  <SciKey label="4" digit onClick={() => insertSciToken("4")} />
                  <SciKey label="5" digit onClick={() => insertSciToken("5")} />
                  <SciKey label="6" digit onClick={() => insertSciToken("6")} />
                  <SciKey label="−" op onClick={() => insertSciToken("-")} />

                  <SciKey label="1" digit onClick={() => insertSciToken("1")} />
                  <SciKey label="2" digit onClick={() => insertSciToken("2")} />
                  <SciKey label="3" digit onClick={() => insertSciToken("3")} />
                  <SciKey label="+" op onClick={() => insertSciToken("+")} />

                  <SciKey label="±" subtle onClick={handleSciNegate} />
                  <SciKey label="0" digit onClick={() => insertSciToken("0")} />
                  <SciKey label="." digit onClick={() => insertSciToken(".")} />
                  <SciKey label="=" accent onClick={evaluateScientific} />
                </div>
              </div>
            </div>
          </div>

          {/* Right: Persistent Searchable History Tape (matches Graph 272px rail) */}
          <aside
            className="w-[272px] shrink-0 border-l flex flex-col overflow-hidden"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--rule)",
            }}
          >
            <div
              className="px-3.5 py-2.5 border-b flex items-center justify-between"
              style={{ borderColor: "var(--rule)" }}
            >
              <span
                className="font-mono-tech text-[9.5px] tracking-[0.16em] uppercase"
                style={{ color: "var(--ink-muted)" }}
              >
                {t.calcHistory} ({String(calc.history.length).padStart(2, "0")})
              </span>
              {calc.history.length > 0 && (
                <button
                  type="button"
                  onClick={clearCalculatorHistory}
                  className="font-mono-tech text-[9.5px] hover:underline cursor-pointer"
                  style={{ color: "var(--ink-faint)" }}
                >
                  CLEAR
                </button>
              )}
            </div>

            {calc.history.length > 0 && (
              <div
                className="px-2.5 py-2 border-b flex items-center gap-1.5"
                style={{ borderColor: "var(--rule)" }}
              >
                <Search
                  className="w-3 h-3 stroke-[1.4] shrink-0"
                  style={{ color: "var(--ink-faint)" }}
                />
                <input
                  type="text"
                  value={historyQuery}
                  onChange={(e) => setHistoryQuery(e.target.value)}
                  placeholder="Filter tape..."
                  className="flex-1 min-w-0 bg-transparent font-mono-tech text-[11px] outline-none placeholder:text-[var(--ink-faint)]"
                  style={{ color: "var(--ink-primary)" }}
                />
                {historyQuery && (
                  <button
                    type="button"
                    onClick={() => setHistoryQuery("")}
                    className="w-4 h-4 flex items-center justify-center cursor-pointer"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
              {filteredHistory.length === 0 ? (
                <div
                  className="py-12 px-4 text-center font-mono-tech text-[10.5px]"
                  style={{ color: "var(--ink-faint)" }}
                >
                  {calc.history.length === 0
                    ? t.calcHistoryEmpty
                    : "No matching entries."}
                </div>
              ) : (
                filteredHistory.map((item) => (
                  <div
                    key={item.id}
                    className="group p-2.5 rounded-[2px] border hover:bg-[var(--bg-hover)] transition-colors space-y-1"
                    style={{
                      backgroundColor: "var(--bg-elevated)",
                      borderColor: "var(--rule)",
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setCalculatorExpression(item.expression)}
                        className="text-left font-mono-tech text-[11px] break-all cursor-pointer flex-1"
                        style={{ color: "var(--ink-muted)" }}
                        title="Recall expression"
                      >
                        {item.expression}
                      </button>
                      <button
                        type="button"
                        onClick={() => removeHistoryItem(item.id)}
                        className="w-4 h-4 flex items-center justify-center opacity-0 group-hover:opacity-100 cursor-pointer shrink-0"
                        style={{ color: "var(--ink-faint)" }}
                        title="Remove"
                      >
                        <Trash2 className="w-2.5 h-2.5" />
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          copyValue(
                            item.id,
                            formatNumber(item.numericValue, { grouping: false })
                          )
                        }
                        className="font-mono-tech text-[13px] cursor-pointer hover:underline"
                        style={{
                          color:
                            copiedId === item.id
                              ? "var(--accent)"
                              : "var(--ink-primary)",
                        }}
                        title="Copy result"
                      >
                        = {copiedId === item.id ? t.copied : item.result}
                      </button>
                      <button
                        type="button"
                        onClick={() => sendExpressionToSheet(item.expression)}
                        className="opacity-0 group-hover:opacity-100 font-mono-tech text-[9px] flex items-center gap-0.5 hover:underline cursor-pointer"
                        style={{ color: "var(--ink-muted)" }}
                        title="Send to Scratchpad"
                      >
                        <FilePlus2 className="w-2.5 h-2.5" />
                        <span>SHEET</span>
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Mode 3: 2D Function Grapher */}
      {calc.pageMode === "graph" && (
        <GraphCanvas functions={calc.graphFunctions} angleMode={calc.angleMode} />
      )}

      {/* Mode 4: Programmer & Unit / Media Converters */}
      {calc.pageMode === "tools" && <ToolsPanel />}
    </main>
  );
}

function SciKey({
  label,
  onClick,
  digit = false,
  op = false,
  subtle = false,
  accent = false,
  compact = false,
}: {
  label: React.ReactNode;
  onClick: () => void;
  digit?: boolean;
  op?: boolean;
  subtle?: boolean;
  accent?: boolean;
  compact?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`${
        compact ? "h-7 text-[10.5px]" : digit ? "text-[15px]" : "text-[12px]"
      } rounded-[2px] border flex items-center justify-center font-mono-tech cursor-pointer transition-colors duration-75 hover:brightness-95 active:scale-[0.98]`}
      style={{
        backgroundColor: accent
          ? "var(--accent)"
          : digit
          ? "var(--bg-elevated)"
          : subtle
          ? "var(--bg-surface)"
          : "var(--bg-canvas)",
        borderColor: accent ? "var(--accent)" : "var(--rule)",
        color: accent
          ? "var(--accent-ink)"
          : op
          ? "var(--accent)"
          : subtle
          ? "var(--ink-muted)"
          : "var(--ink-primary)",
      }}
    >
      {label}
    </button>
  );
}
