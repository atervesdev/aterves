import type { AngleMode } from "./engine";
import { isTauriRuntime, tauriInvoke } from "../../core/ipc";

const CALCULATOR_MODULE_ID = "calculator";

export type CalculatorPageMode = "scratchpad" | "scientific" | "graph" | "tools";

export interface CalcHistoryItem {
  id: string;
  expression: string;
  result: string;
  numericValue: number;
  timestamp: number;
}

export interface CalcSheet {
  id: string;
  title: string;
  content: string;
  updatedAt: number;
}

export interface GraphFunctionItem {
  id: string;
  label: string;
  expr: string;
  color: string;
  visible: boolean;
}

export interface CalculatorBounds {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CalculatorStoreState {
  floatingOpen: boolean;
  bounds: CalculatorBounds;
  angleMode: AngleMode;
  expression: string;
  memory: number;
  history: CalcHistoryItem[];
  pageMode: CalculatorPageMode;
  sheets: CalcSheet[];
  activeSheetId: string | null;
  graphFunctions: GraphFunctionItem[];
}

const STORAGE_KEY = "atelier:calculator:v1";
const PREF_KEY = "calculatorState";
const DEFAULT_W = 316;
const DEFAULT_H = 446;

const STARTER_SHEET_CONTENT = `# Studio Scratchpad — type math & variables line by line
width = 1920
height = 1080
aspect = width / height
pixels = width * height

# Estimate 1080p export size (Mbps -> MB)
bitrate_mbps = 12
duration_sec = 180
est_mb = (bitrate_mbps * duration_sec) / 8

# Quick percentages & trig
25% of 480
sin(45)^2 + cos(45)^2`;

const DEFAULT_GRAPH_FUNCTIONS: GraphFunctionItem[] = [
  { id: "fn-1", label: "f₁", expr: "sin(x)", color: "var(--accent)", visible: true },
  { id: "fn-2", label: "f₂", expr: "0.25 * x^2 - 1", color: "var(--ink-primary)", visible: true },
  { id: "fn-3", label: "f₃", expr: "cos(2*x) * 0.6", color: "#9c7844", visible: false },
];

export const GRAPH_PALETTE = [
  "var(--accent)",
  "var(--ink-primary)",
  "#9c7844",
  "#4c7c7d",
  "#7a6298",
  "#b85c38",
];

function clampBounds(bounds: CalculatorBounds): CalculatorBounds {
  if (typeof window === "undefined") return bounds;
  const w = Math.max(288, Math.min(460, bounds.w));
  const h = Math.max(360, Math.min(660, bounds.h));
  const maxX = Math.max(12, window.innerWidth - w - 12);
  const maxY = Math.max(38, window.innerHeight - h - 12);
  return {
    x: Math.max(12, Math.min(maxX, bounds.x)),
    y: Math.max(38, Math.min(maxY, bounds.y)),
    w,
    h,
  };
}

function defaultBounds(): CalculatorBounds {
  if (typeof window === "undefined") {
    return { x: 860, y: 64, w: DEFAULT_W, h: DEFAULT_H };
  }
  return clampBounds({
    x: Math.round(window.innerWidth - DEFAULT_W - 28),
    y: 52,
    w: DEFAULT_W,
    h: DEFAULT_H,
  });
}

function parsePersistedCalculator(
  raw: string,
  base: CalculatorStoreState
): CalculatorStoreState | null {
  try {
    const parsed = JSON.parse(raw) as Partial<CalculatorStoreState>;
    const sheets = Array.isArray(parsed.sheets) ? parsed.sheets : base.sheets;
    const activeSheetId =
      parsed.activeSheetId && sheets.some((s) => s.id === parsed.activeSheetId)
        ? parsed.activeSheetId
        : sheets[0]?.id ?? null;
    return {
      ...base,
      angleMode: parsed.angleMode === "rad" ? "rad" : "deg",
      memory:
        typeof parsed.memory === "number" && Number.isFinite(parsed.memory)
          ? parsed.memory
          : 0,
      history: Array.isArray(parsed.history) ? parsed.history.slice(0, 80) : [],
      pageMode:
        parsed.pageMode === "scientific" ||
        parsed.pageMode === "graph" ||
        parsed.pageMode === "tools" ||
        parsed.pageMode === "scratchpad"
          ? parsed.pageMode
          : "scratchpad",
      sheets,
      activeSheetId,
      graphFunctions:
        Array.isArray(parsed.graphFunctions) && parsed.graphFunctions.length > 0
          ? parsed.graphFunctions
          : base.graphFunctions,
      bounds: parsed.bounds ? clampBounds(parsed.bounds) : base.bounds,
    };
  } catch {
    return null;
  }
}

function createInitialState(): CalculatorStoreState {
  const starterSheet: CalcSheet = {
    id: "sheet-default",
    title: "Scratchpad 01",
    content: STARTER_SHEET_CONTENT,
    updatedAt: Date.now(),
  };

  const base: CalculatorStoreState = {
    floatingOpen: false,
    bounds: defaultBounds(),
    angleMode: "deg",
    expression: "",
    memory: 0,
    history: [],
    pageMode: "scratchpad",
    sheets: [starterSheet],
    activeSheetId: starterSheet.id,
    graphFunctions: DEFAULT_GRAPH_FUNCTIONS,
  };

  if (typeof window === "undefined" || isTauriRuntime()) return base;

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return base;
    return parsePersistedCalculator(raw, base) ?? base;
  } catch {
    return base;
  }
}

type Listener = () => void;

let state: CalculatorStoreState = createInitialState();
const listeners = new Set<Listener>();
let persistTimer: number | null = null;

function serializeCalculatorPayload(s: CalculatorStoreState): string {
  return JSON.stringify({
    bounds: s.bounds,
    angleMode: s.angleMode,
    memory: s.memory,
    history: s.history.slice(0, 80),
    pageMode: s.pageMode,
    sheets: s.sheets,
    activeSheetId: s.activeSheetId,
    graphFunctions: s.graphFunctions,
  });
}

export function hydrateCalculatorFromPreferences(
  prefs: Record<string, string>
): void {
  const applyHydrated = (raw: string): boolean => {
    const hydrated = parsePersistedCalculator(raw, state);
    if (!hydrated) return false;
    state = {
      ...hydrated,
      floatingOpen: state.floatingOpen,
      expression: state.expression,
    };
    for (const fn of listeners) fn();
    return true;
  };

  if (isTauriRuntime()) {
    void (async () => {
      try {
        const fromPluginFile = await tauriInvoke<string | null>(
          "builtin_plugin_state_read",
          { moduleId: CALCULATOR_MODULE_ID }
        );
        if (fromPluginFile) {
          applyHydrated(fromPluginFile);
        }
      } catch {
        // Ignore read errors
      }
    })();
    return;
  }

  if (typeof window === "undefined") return;
  try {
    const legacy = window.localStorage.getItem(STORAGE_KEY);
    if (legacy) applyHydrated(legacy);
  } catch {
    // Ignore storage read errors
  }
}

function schedulePersist() {
  if (typeof window === "undefined") return;
  if (persistTimer !== null) {
    window.clearTimeout(persistTimer);
  }
  persistTimer = window.setTimeout(() => {
    persistTimer = null;
    const serialized = serializeCalculatorPayload(state);
    if (isTauriRuntime()) {
      void tauriInvoke<void>("builtin_plugin_state_write", {
        moduleId: CALCULATOR_MODULE_ID,
        json: serialized,
      });
      return;
    }
    try {
      window.localStorage.setItem(STORAGE_KEY, serialized);
    } catch {
      // Ignore storage quota errors
    }
  }, 200);
}

function setState(updater: (prev: CalculatorStoreState) => CalculatorStoreState) {
  const next = updater(state);
  if (next === state) return;
  state = next;
  schedulePersist();
  for (const fn of listeners) fn();
}

export function getCalculatorState(): CalculatorStoreState {
  return state;
}

export function subscribeCalculator(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function toggleFloatingCalculator(): void {
  setState((prev) => ({
    ...prev,
    floatingOpen: !prev.floatingOpen,
    bounds: clampBounds(prev.bounds),
  }));
}

export function openFloatingCalculator(initialExpr?: string): void {
  setState((prev) => ({
    ...prev,
    floatingOpen: true,
    bounds: clampBounds(prev.bounds),
    expression: initialExpr !== undefined ? initialExpr : prev.expression,
  }));
}

export function closeFloatingCalculator(): void {
  setState((prev) => (prev.floatingOpen ? { ...prev, floatingOpen: false } : prev));
}

export function updateCalculatorBounds(patch: Partial<CalculatorBounds>): void {
  setState((prev) => ({
    ...prev,
    bounds: clampBounds({ ...prev.bounds, ...patch }),
  }));
}

export function setCalculatorExpression(expression: string): void {
  setState((prev) => ({ ...prev, expression }));
}

export function setAngleMode(angleMode: AngleMode): void {
  setState((prev) => ({ ...prev, angleMode }));
}

export function setCalculatorPageMode(pageMode: CalculatorPageMode): void {
  setState((prev) => ({ ...prev, pageMode }));
}

export function setCalculatorMemory(memory: number): void {
  setState((prev) => ({ ...prev, memory }));
}

export function pushCalculatorHistory(
  expression: string,
  result: string,
  numericValue: number
): void {
  const entry: CalcHistoryItem = {
    id: `calc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    expression,
    result,
    numericValue,
    timestamp: Date.now(),
  };
  setState((prev) => ({
    ...prev,
    history: [entry, ...prev.history].slice(0, 80),
  }));
}

export function removeHistoryItem(id: string): void {
  setState((prev) => ({
    ...prev,
    history: prev.history.filter((h) => h.id !== id),
  }));
}

export function clearCalculatorHistory(): void {
  setState((prev) => ({ ...prev, history: [] }));
}

export function selectCalcSheet(id: string): void {
  setState((prev) =>
    prev.sheets.some((s) => s.id === id) ? { ...prev, activeSheetId: id } : prev
  );
}

export function createCalcSheet(title?: string, content = ""): CalcSheet {
  const existingTitles = new Set(
    state.sheets.map((s) => s.title.trim().toLowerCase())
  );
  let num = 1;
  while (existingTitles.has(`scratchpad ${String(num).padStart(2, "0")}`)) {
    num += 1;
  }
  const defaultTitle = `Scratchpad ${String(num).padStart(2, "0")}`;
  const sheet: CalcSheet = {
    id: `sheet-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    title: title?.trim() || defaultTitle,
    content,
    updatedAt: Date.now(),
  };
  setState((prev) => ({
    ...prev,
    sheets: [sheet, ...prev.sheets],
    activeSheetId: sheet.id,
  }));
  return sheet;
}

export function updateCalcSheet(
  id: string,
  patch: Partial<Pick<CalcSheet, "title" | "content">>
): void {
  setState((prev) => ({
    ...prev,
    sheets: prev.sheets.map((s) =>
      s.id === id ? { ...s, ...patch, updatedAt: Date.now() } : s
    ),
  }));
}

export function deleteCalcSheet(id: string): void {
  setState((prev) => {
    const remaining = prev.sheets.filter((s) => s.id !== id);
    const nextActive =
      prev.activeSheetId && remaining.some((s) => s.id === prev.activeSheetId)
        ? prev.activeSheetId
        : remaining[0]?.id ?? null;
    return {
      ...prev,
      sheets: remaining,
      activeSheetId: nextActive,
    };
  });
}

export function setGraphFunctions(
  updater: (prev: GraphFunctionItem[]) => GraphFunctionItem[]
): void {
  setState((prev) => ({
    ...prev,
    graphFunctions: updater(prev.graphFunctions),
  }));
}
