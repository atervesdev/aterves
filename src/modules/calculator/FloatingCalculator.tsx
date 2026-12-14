import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  Check,
  Copy,
  Delete,
  ExternalLink,
  History,
  X,
} from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import { evaluateExpression, formatNumber } from "./engine";
import {
  closeFloatingCalculator,
  getCalculatorState,
  pushCalculatorHistory,
  setAngleMode,
  setCalculatorExpression,
  subscribeCalculator,
  updateCalculatorBounds,
} from "./store";

interface FloatingCalculatorProps {
  t: Dictionary;
  bilingual: boolean;
  onOpenFullPage: () => void;
}

const SCI_KEYS = [
  { label: "(", insert: "(" },
  { label: ")", insert: ")" },
  { label: "xʸ", insert: "^" },
  { label: "√", insert: "sqrt(" },
  { label: "π", insert: "pi" },
  { label: "sin", insert: "sin(" },
  { label: "cos", insert: "cos(" },
  { label: "log", insert: "log(" },
];

export function FloatingCalculator({
  t,
  bilingual,
  onOpenFullPage,
}: FloatingCalculatorProps) {
  const calc = useSyncExternalStore(subscribeCalculator, getCalculatorState);
  const [sciOpen, setSciOpen] = useState(false);
  const [tapeOpen, setTapeOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [errorFlash, setErrorFlash] = useState<string | null>(null);
  const [historyCursor, setHistoryCursor] = useState(-1);

  const inputRef = useRef<HTMLInputElement>(null);
  const dragRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);
  const resizeRef = useRef<{
    startX: number;
    startY: number;
    origW: number;
    origH: number;
  } | null>(null);

  useEffect(() => {
    if (calc.floatingOpen) {
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [calc.floatingOpen]);

  // Esc closes the floating calculator when open
  useEffect(() => {
    if (!calc.floatingOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closeFloatingCalculator();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [calc.floatingOpen]);

  const ansVars = useMemo(() => {
    const vars: Record<string, number> = { mem: calc.memory };
    if (calc.history.length > 0) {
      vars.ans = calc.history[0].numericValue;
      vars.prev = calc.history[0].numericValue;
    }
    return vars;
  }, [calc.history, calc.memory]);

  const liveEval = useMemo(() => {
    if (!calc.expression.trim()) return null;
    return evaluateExpression(calc.expression, calc.angleMode, ansVars);
  }, [calc.expression, calc.angleMode, ansVars]);

  const insertToken = useCallback(
    (token: string) => {
      setErrorFlash(null);
      setHistoryCursor(-1);
      const el = inputRef.current;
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
        setCalculatorExpression(expr + token);
        requestAnimationFrame(() => {
          el?.focus();
          const pos = (expr + token).length;
          el?.setSelectionRange(pos, pos);
        });
      }
    },
    [calc.expression]
  );

  const handleBackspace = useCallback(() => {
    setErrorFlash(null);
    const el = inputRef.current;
    const expr = calc.expression;
    if (!expr) return;
    if (el && document.activeElement === el) {
      const start = el.selectionStart ?? expr.length;
      const end = el.selectionEnd ?? expr.length;
      if (start !== end) {
        const next = expr.slice(0, start) + expr.slice(end);
        setCalculatorExpression(next);
        requestAnimationFrame(() => el.setSelectionRange(start, start));
        return;
      }
      if (start > 0) {
        const next = expr.slice(0, start - 1) + expr.slice(end);
        setCalculatorExpression(next);
        requestAnimationFrame(() => el.setSelectionRange(start - 1, start - 1));
        return;
      }
    }
    setCalculatorExpression(expr.slice(0, -1));
  }, [calc.expression]);

  const handleNegate = useCallback(() => {
    const trimmed = calc.expression.trim();
    if (!trimmed) {
      setCalculatorExpression("-");
      return;
    }
    if (trimmed.startsWith("-(") && trimmed.endsWith(")")) {
      setCalculatorExpression(trimmed.slice(2, -1));
    } else if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
      setCalculatorExpression(trimmed.startsWith("-") ? trimmed.slice(1) : `-${trimmed}`);
    } else {
      setCalculatorExpression(`-(${trimmed})`);
    }
  }, [calc.expression]);

  const handleEvaluate = useCallback(() => {
    const raw = calc.expression.trim();
    if (!raw) return;
    const outcome = evaluateExpression(raw, calc.angleMode, ansVars);
    if (outcome.ok) {
      setErrorFlash(null);
      setHistoryCursor(-1);
      pushCalculatorHistory(raw, outcome.formatted, outcome.value);
      setCalculatorExpression(formatNumber(outcome.value, { grouping: false }));
    } else {
      setErrorFlash(outcome.error);
    }
  }, [calc.expression, calc.angleMode, ansVars]);

  const handleCopyResult = useCallback(() => {
    const text =
      liveEval?.ok
        ? formatNumber(liveEval.value, { grouping: false })
        : calc.expression.trim() || calc.history[0]?.result;
    if (!text) return;
    void navigator.clipboard?.writeText(text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1200);
  }, [liveEval, calc.expression, calc.history]);

  const handleHeaderPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest("button")) return;
    e.preventDefault();
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: calc.bounds.x,
      origY: calc.bounds.y,
    };

    const onMove = (ev: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      updateCalculatorBounds({
        x: d.origX + (ev.clientX - d.startX),
        y: d.origY + (ev.clientY - d.startY),
      });
    };
    const onUp = () => {
      dragRef.current = null;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const handleResizePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    resizeRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origW: calc.bounds.w,
      origH: calc.bounds.h,
    };

    const onMove = (ev: PointerEvent) => {
      const r = resizeRef.current;
      if (!r) return;
      updateCalculatorBounds({
        w: r.origW + (ev.clientX - r.startX),
        h: r.origH + (ev.clientY - r.startY),
      });
    };
    const onUp = () => {
      resizeRef.current = null;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  if (!calc.floatingOpen) return null;

  const displayPreview = errorFlash
    ? errorFlash
    : liveEval?.ok
    ? `= ${liveEval.formatted}`
    : calc.history.length > 0 && !calc.expression
    ? `ANS ${calc.history[0].result}`
    : "0";

  return (
    <div
      role="dialog"
      data-floating-calc="true"
      aria-label={t.calcQuickTitle}
      className="fixed z-50 flex flex-col rounded-[3px] border backdrop-blur-xl overflow-hidden select-none"
      style={{
        left: calc.bounds.x,
        top: calc.bounds.y,
        width: calc.bounds.w,
        height: calc.bounds.h,
        backgroundColor: "var(--bg-glass)",
        borderColor: "var(--rule-strong)",
        boxShadow: "0 16px 40px rgba(0,0,0,0.22), 0 2px 8px rgba(0,0,0,0.12)",
      }}
    >
      {/* Top hairline accent strip */}
      <div
        className="h-[2px] w-full shrink-0"
        style={{ backgroundColor: "var(--accent)" }}
      />

      {/* Draggable Header */}
      <div
        onPointerDown={handleHeaderPointerDown}
        className="h-[32px] shrink-0 px-2.5 flex items-center justify-between gap-2 border-b cursor-grab active:cursor-grabbing"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--rule)",
        }}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className="w-1.5 h-1.5 rounded-full shrink-0"
            style={{ backgroundColor: "var(--accent)" }}
          />
          <span
            className="font-mono-tech text-[9.5px] tracking-[0.14em] uppercase truncate"
            style={{ color: "var(--ink-primary)" }}
          >
            {t.calcQuickTitle}
          </span>
          {bilingual && (
            <span
              className="font-jp-display text-[9px] tracking-[0.12em] font-extralight shrink-0"
              style={{ color: "var(--ink-faint)" }}
            >
              電卓
            </span>
          )}
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setAngleMode(calc.angleMode === "deg" ? "rad" : "deg")}
            className="h-5 px-1.5 rounded-[2px] border font-mono-tech text-[9px] tracking-[0.08em] uppercase hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
            style={{
              borderColor: "var(--rule)",
              color: "var(--ink-secondary)",
            }}
            title="Toggle Degrees / Radians"
          >
            {calc.angleMode.toUpperCase()}
          </button>

          <button
            type="button"
            onClick={() => setSciOpen((v) => !v)}
            className="h-5 px-1.5 rounded-[2px] border font-mono-tech text-[9px] tracking-[0.08em] uppercase hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
            style={{
              borderColor: sciOpen ? "var(--accent)" : "var(--rule)",
              color: sciOpen ? "var(--accent)" : "var(--ink-muted)",
            }}
            title="Toggle Scientific Row"
          >
            SCI
          </button>

          <button
            type="button"
            onClick={() => setTapeOpen((v) => !v)}
            className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
            style={{
              color: tapeOpen ? "var(--accent)" : "var(--ink-muted)",
            }}
            title={t.calcHistory}
            aria-label={t.calcHistory}
          >
            <History className="w-3.5 h-3.5 stroke-[1.35]" />
          </button>

          <button
            type="button"
            onClick={() => {
              closeFloatingCalculator();
              onOpenFullPage();
            }}
            className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
            style={{ color: "var(--ink-muted)" }}
            title={t.calcOpenFullPage}
            aria-label={t.calcOpenFullPage}
          >
            <ExternalLink className="w-3.5 h-3.5 stroke-[1.35]" />
          </button>

          <button
            type="button"
            onClick={closeFloatingCalculator}
            className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
            style={{ color: "var(--ink-muted)" }}
            title="Close (Esc)"
            aria-label="Close calculator"
          >
            <X className="w-3.5 h-3.5 stroke-[1.45]" />
          </button>
        </div>
      </div>

      {/* Display & Live Expression Input */}
      <div
        className="px-3 pt-2.5 pb-2 border-b shrink-0 space-y-1"
        style={{
          backgroundColor: "var(--bg-canvas)",
          borderColor: "var(--rule)",
        }}
      >
        <input
          ref={inputRef}
          type="text"
          value={calc.expression}
          onChange={(e) => {
            setErrorFlash(null);
            setHistoryCursor(-1);
            setCalculatorExpression(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              handleEvaluate();
            } else if (e.key === "ArrowUp" && calc.history.length > 0) {
              e.preventDefault();
              const nextIdx = Math.min(historyCursor + 1, calc.history.length - 1);
              setHistoryCursor(nextIdx);
              setCalculatorExpression(calc.history[nextIdx].expression);
            } else if (e.key === "ArrowDown" && historyCursor >= 0) {
              e.preventDefault();
              const nextIdx = historyCursor - 1;
              setHistoryCursor(nextIdx);
              setCalculatorExpression(
                nextIdx >= 0 ? calc.history[nextIdx].expression : ""
              );
            }
          }}
          placeholder="0"
          className="w-full bg-transparent text-right font-mono-tech text-[19px] font-light tracking-[-0.02em] outline-none placeholder:text-[var(--ink-faint)]"
          style={{ color: "var(--ink-primary)" }}
        />

        <div className="flex items-center justify-between gap-2 min-h-[20px]">
          <button
            type="button"
            onClick={handleCopyResult}
            className="h-5 px-1.5 rounded-[2px] flex items-center gap-1 font-mono-tech text-[9.5px] hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
            style={{ color: copied ? "var(--accent)" : "var(--ink-faint)" }}
            title="Copy result"
          >
            {copied ? (
              <Check className="w-2.5 h-2.5 stroke-[1.6]" />
            ) : (
              <Copy className="w-2.5 h-2.5 stroke-[1.35]" />
            )}
            <span>{copied ? t.copied : "COPY"}</span>
          </button>

          <div
            className="font-mono-tech text-[12px] truncate text-right"
            style={{
              color: errorFlash
                ? "var(--accent)"
                : liveEval?.ok
                ? "var(--ink-secondary)"
                : "var(--ink-faint)",
            }}
            title={displayPreview}
          >
            {displayPreview}
          </div>
        </div>
      </div>

      {/* Collapsible Mini History Tape */}
      {tapeOpen && (
        <div
          className="max-h-[108px] overflow-y-auto border-b px-2.5 py-1.5 space-y-1 shrink-0"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--rule)",
          }}
        >
          {calc.history.length === 0 ? (
            <div
              className="py-3 text-center font-mono-tech text-[10px]"
              style={{ color: "var(--ink-faint)" }}
            >
              {t.calcHistoryEmpty}
            </div>
          ) : (
            calc.history.slice(0, 8).map((entry) => (
              <button
                key={entry.id}
                type="button"
                onClick={() => {
                  setCalculatorExpression(entry.expression);
                  inputRef.current?.focus();
                }}
                className="w-full px-2 py-1 rounded-[2px] flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
              >
                <span
                  className="font-mono-tech text-[10.5px] truncate"
                  style={{ color: "var(--ink-muted)" }}
                >
                  {entry.expression}
                </span>
                <span
                  className="font-mono-tech text-[10.5px] shrink-0"
                  style={{ color: "var(--ink-primary)" }}
                >
                  = {entry.result}
                </span>
              </button>
            ))
          )}
        </div>
      )}

      {/* Optional Compact Scientific Row */}
      {sciOpen && (
        <div
          className="grid grid-cols-4 gap-1 px-2 pt-2 shrink-0"
          style={{ backgroundColor: "var(--bg-surface)" }}
        >
          {SCI_KEYS.map((k) => (
            <button
              key={k.label}
              type="button"
              onClick={() => insertToken(k.insert)}
              className="h-7 rounded-[2px] border font-mono-tech text-[10.5px] hover:bg-[var(--bg-hover)] active:bg-[var(--bg-active)] cursor-pointer transition-colors"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--rule)",
                color: "var(--ink-secondary)",
              }}
            >
              {k.label}
            </button>
          ))}
        </div>
      )}

      {/* Main 4x5 Tactile Monospace Keypad */}
      <div
        className="flex-1 grid grid-cols-4 grid-rows-5 gap-1 p-2 relative"
        style={{ backgroundColor: "var(--bg-surface)" }}
      >
        <KeypadBtn
          label="C"
          muted
          onClick={() => {
            setErrorFlash(null);
            setHistoryCursor(-1);
            setCalculatorExpression("");
            inputRef.current?.focus();
          }}
        />
        <KeypadBtn
          label={<Delete className="w-3.5 h-3.5 stroke-[1.4]" />}
          muted
          ariaLabel="Backspace"
          onClick={handleBackspace}
        />
        <KeypadBtn label="%" muted onClick={() => insertToken("%")} />
        <KeypadBtn label="÷" op onClick={() => insertToken("/")} />

        <KeypadBtn label="7" onClick={() => insertToken("7")} />
        <KeypadBtn label="8" onClick={() => insertToken("8")} />
        <KeypadBtn label="9" onClick={() => insertToken("9")} />
        <KeypadBtn label="×" op onClick={() => insertToken("*")} />

        <KeypadBtn label="4" onClick={() => insertToken("4")} />
        <KeypadBtn label="5" onClick={() => insertToken("5")} />
        <KeypadBtn label="6" onClick={() => insertToken("6")} />
        <KeypadBtn label="−" op onClick={() => insertToken("-")} />

        <KeypadBtn label="1" onClick={() => insertToken("1")} />
        <KeypadBtn label="2" onClick={() => insertToken("2")} />
        <KeypadBtn label="3" onClick={() => insertToken("3")} />
        <KeypadBtn label="+" op onClick={() => insertToken("+")} />

        <KeypadBtn label="±" muted onClick={handleNegate} />
        <KeypadBtn label="0" onClick={() => insertToken("0")} />
        <KeypadBtn label="." onClick={() => insertToken(".")} />
        <KeypadBtn label="=" accent onClick={handleEvaluate} />

        {/* Bottom-right resize grip */}
        <div
          onPointerDown={handleResizePointerDown}
          title="Drag to resize"
          className="absolute right-0 bottom-0 w-3.5 h-3.5 cursor-nwse-resize flex items-end justify-end p-[2px]"
          style={{ color: "var(--ink-faint)" }}
        >
          <svg viewBox="0 0 8 8" className="w-2 h-2 opacity-50">
            <path
              d="M7 1L1 7M7 4L4 7"
              stroke="currentColor"
              strokeWidth="1.2"
              strokeLinecap="round"
            />
          </svg>
        </div>
      </div>
    </div>
  );
}

function KeypadBtn({
  label,
  onClick,
  op = false,
  muted = false,
  accent = false,
  ariaLabel,
}: {
  label: React.ReactNode;
  onClick: () => void;
  op?: boolean;
  muted?: boolean;
  accent?: boolean;
  ariaLabel?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      className="rounded-[2px] border flex items-center justify-center font-mono-tech text-[13px] transition-colors duration-75 cursor-pointer hover:brightness-95 active:scale-[0.98]"
      style={{
        backgroundColor: accent
          ? "var(--accent)"
          : op || muted
          ? "var(--bg-canvas)"
          : "var(--bg-elevated)",
        borderColor: accent ? "var(--accent)" : "var(--rule)",
        color: accent
          ? "var(--accent-ink)"
          : op
          ? "var(--accent)"
          : muted
          ? "var(--ink-muted)"
          : "var(--ink-primary)",
      }}
    >
      {label}
    </button>
  );
}
