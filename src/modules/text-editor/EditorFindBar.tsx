import { useCallback, useEffect, useRef, useState } from "react";
import {
  CaseSensitive,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Regex,
  Replace,
  ReplaceAll,
  Search,
  WholeWord,
  X,
} from "lucide-react";
import type { EditorView } from "@codemirror/view";
import {
  findNext,
  findPrevious,
  replaceAll,
  replaceNext,
  SearchQuery,
  setSearchQuery,
} from "@codemirror/search";

interface EditorFindBarProps {
  viewRef: React.RefObject<EditorView | null>;
  open: boolean;
  showReplaceInitial?: boolean;
  onClose: () => void;
  /** Increment when Ctrl+F is pressed while already open to refocus & re-seed selection. */
  focusNonce?: number;
}

function countMatches(
  view: EditorView | null,
  query: SearchQuery
): { total: number; current: number; invalid: boolean } {
  if (!view || !query.search) {
    return { total: 0, current: 0, invalid: false };
  }
  if (!query.valid) {
    return { total: 0, current: 0, invalid: true };
  }

  const maxMatches = 2000;
  let total = 0;
  let current = 0;
  const sel = view.state.selection.main;

  try {
    const cursor = query.getCursor(view.state.doc);
    let step = cursor.next();
    while (!step.done && total < maxMatches) {
      total += 1;
      if (step.value.from === sel.from && step.value.to === sel.to) {
        current = total;
      } else if (
        current === 0 &&
        step.value.from <= sel.head &&
        step.value.to >= sel.head
      ) {
        current = total;
      }
      step = cursor.next();
    }
  } catch {
    return { total: 0, current: 0, invalid: true };
  }

  return { total, current, invalid: false };
}

export function EditorFindBar({
  viewRef,
  open,
  showReplaceInitial = false,
  onClose,
  focusNonce = 0,
}: EditorFindBarProps) {
  const [searchText, setSearchText] = useState("");
  const [replaceText, setReplaceText] = useState("");
  const [replaceOpen, setReplaceOpen] = useState(showReplaceInitial);
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [regexp, setRegexp] = useState(false);
  const [stats, setStats] = useState({ total: 0, current: 0, invalid: false });

  const inputRef = useRef<HTMLInputElement>(null);

  const buildQuery = useCallback(
    (s = searchText, r = replaceText) =>
      new SearchQuery({
        search: s,
        replace: r,
        caseSensitive,
        wholeWord,
        regexp,
      }),
    [searchText, replaceText, caseSensitive, wholeWord, regexp]
  );

  // Focus input & seed from active editor selection whenever opened or re-invoked
  useEffect(() => {
    if (!open) return;
    if (showReplaceInitial) setReplaceOpen(true);

    const view = viewRef.current;
    if (view) {
      const sel = view.state.selection.main;
      if (!sel.empty && sel.to - sel.from <= 120) {
        const selected = view.state.doc.sliceString(sel.from, sel.to);
        if (!selected.includes("\n")) {
          setSearchText(selected);
        }
      }
    }

    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
  }, [open, focusNonce, showReplaceInitial, viewRef]);

  // Sync SearchQuery to CodeMirror whenever parameters change while open
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    if (!open) {
      view.dispatch({
        effects: setSearchQuery.of(new SearchQuery({ search: "" })),
      });
      setStats({ total: 0, current: 0, invalid: false });
      return;
    }

    const q = buildQuery();
    view.dispatch({ effects: setSearchQuery.of(q) });
    setStats(countMatches(view, q));
  }, [open, buildQuery, viewRef]);

  const refreshStats = useCallback(
    (q?: SearchQuery) => {
      const view = viewRef.current;
      if (!view) return;
      setStats(countMatches(view, q ?? buildQuery()));
    },
    [viewRef, buildQuery]
  );

  const handleFindNext = useCallback(() => {
    const view = viewRef.current;
    if (!view || !searchText) return;
    const q = buildQuery();
    if (!q.valid) return;
    view.dispatch({ effects: setSearchQuery.of(q) });
    findNext(view);
    refreshStats(q);
  }, [viewRef, searchText, buildQuery, refreshStats]);

  const handleFindPrev = useCallback(() => {
    const view = viewRef.current;
    if (!view || !searchText) return;
    const q = buildQuery();
    if (!q.valid) return;
    view.dispatch({ effects: setSearchQuery.of(q) });
    findPrevious(view);
    refreshStats(q);
  }, [viewRef, searchText, buildQuery, refreshStats]);

  const handleReplaceNext = useCallback(() => {
    const view = viewRef.current;
    if (!view || !searchText) return;
    const q = buildQuery();
    if (!q.valid) return;
    view.dispatch({ effects: setSearchQuery.of(q) });
    replaceNext(view);
    refreshStats(q);
  }, [viewRef, searchText, buildQuery, refreshStats]);

  const handleReplaceAll = useCallback(() => {
    const view = viewRef.current;
    if (!view || !searchText) return;
    const q = buildQuery();
    if (!q.valid) return;
    view.dispatch({ effects: setSearchQuery.of(q) });
    replaceAll(view);
    refreshStats(q);
  }, [viewRef, searchText, buildQuery, refreshStats]);

  const handleClose = useCallback(() => {
    onClose();
    requestAnimationFrame(() => viewRef.current?.focus());
  }, [onClose, viewRef]);

  if (!open) return null;

  const toggleBtnStyle = (active: boolean): React.CSSProperties => ({
    backgroundColor: active ? "var(--accent-soft)" : "transparent",
    borderColor: active ? "var(--accent)" : "transparent",
    color: active ? "var(--accent)" : "var(--ink-muted)",
  });

  const countLabel = !searchText
    ? ""
    : stats.invalid
    ? "Invalid regex"
    : stats.total === 0
    ? "No results"
    : `${stats.current > 0 ? stats.current : 1} / ${stats.total}${stats.total >= 2000 ? "+" : ""}`;

  return (
    <div
      role="dialog"
      aria-label="Find and Replace"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          handleClose();
        }
      }}
      className="absolute top-2.5 right-3 z-20 w-[min(360px,calc(100%-24px))] border rounded-[3px] shadow-lg backdrop-blur-xl p-1.5 space-y-1.5 select-none"
      style={{
        backgroundColor: "var(--bg-glass)",
        borderColor: stats.invalid ? "var(--accent)" : "var(--rule-strong)",
      }}
    >
      {/* Find Row */}
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => setReplaceOpen((v) => !v)}
          className="w-5 h-6 shrink-0 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer"
          style={{ color: "var(--ink-muted)" }}
          title={replaceOpen ? "Hide Replace" : "Show Replace (Ctrl+H)"}
          aria-label="Toggle replace"
        >
          {replaceOpen ? (
            <ChevronDown className="w-3.5 h-3.5 stroke-[1.5]" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 stroke-[1.5]" />
          )}
        </button>

        <div
          className="flex-1 min-w-0 h-7 px-2 border rounded-[2px] flex items-center gap-1.5"
          style={{
            backgroundColor: "var(--bg-canvas)",
            borderColor: stats.invalid ? "var(--accent)" : "var(--rule)",
          }}
        >
          <Search
            className="w-3 h-3 shrink-0 stroke-[1.5]"
            style={{ color: "var(--ink-faint)" }}
          />
          <input
            ref={inputRef}
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (e.shiftKey) handleFindPrev();
                else handleFindNext();
              }
            }}
            placeholder="Find…"
            className="flex-1 min-w-0 bg-transparent text-[11.5px] font-light outline-none placeholder:text-[var(--ink-faint)]"
            style={{ color: "var(--ink-primary)" }}
          />
          {countLabel && (
            <span
              className="font-mono-tech text-[9.5px] shrink-0 whitespace-nowrap"
              style={{
                color:
                  stats.invalid || stats.total === 0
                    ? "var(--accent)"
                    : "var(--ink-faint)",
              }}
            >
              {countLabel}
            </span>
          )}
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setCaseSensitive((v) => !v)}
            className="w-6 h-6 border rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
            style={toggleBtnStyle(caseSensitive)}
            title="Match Case"
            aria-label="Match Case"
            aria-pressed={caseSensitive}
          >
            <CaseSensitive className="w-3.5 h-3.5 stroke-[1.5]" />
          </button>
          <button
            type="button"
            onClick={() => setWholeWord((v) => !v)}
            className="w-6 h-6 border rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
            style={toggleBtnStyle(wholeWord)}
            title="Match Whole Word"
            aria-label="Match Whole Word"
            aria-pressed={wholeWord}
          >
            <WholeWord className="w-3.5 h-3.5 stroke-[1.5]" />
          </button>
          <button
            type="button"
            onClick={() => setRegexp((v) => !v)}
            className="w-6 h-6 border rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
            style={toggleBtnStyle(regexp)}
            title="Use Regular Expression"
            aria-label="Use Regular Expression"
            aria-pressed={regexp}
          >
            <Regex className="w-3.5 h-3.5 stroke-[1.5]" />
          </button>
        </div>

        <div className="flex items-center shrink-0 border-l pl-1 ml-0.5" style={{ borderColor: "var(--rule)" }}>
          <button
            type="button"
            onClick={handleFindPrev}
            disabled={!searchText || stats.total === 0}
            className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-35 disabled:cursor-default"
            style={{ color: "var(--ink-secondary)" }}
            title="Previous Match (Shift+Enter)"
            aria-label="Previous Match"
          >
            <ChevronUp className="w-3.5 h-3.5 stroke-[1.6]" />
          </button>
          <button
            type="button"
            onClick={handleFindNext}
            disabled={!searchText || stats.total === 0}
            className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-35 disabled:cursor-default"
            style={{ color: "var(--ink-secondary)" }}
            title="Next Match (Enter)"
            aria-label="Next Match"
          >
            <ChevronDown className="w-3.5 h-3.5 stroke-[1.6]" />
          </button>
          <button
            type="button"
            onClick={handleClose}
            className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ color: "var(--ink-muted)" }}
            title="Close (Esc)"
            aria-label="Close find bar"
          >
            <X className="w-3.5 h-3.5 stroke-[1.5]" />
          </button>
        </div>
      </div>

      {/* Collapsible Replace Row */}
      {replaceOpen && (
        <div className="flex items-center gap-1 pl-6">
          <div
            className="flex-1 min-w-0 h-7 px-2 border rounded-[2px] flex items-center gap-1.5"
            style={{
              backgroundColor: "var(--bg-canvas)",
              borderColor: "var(--rule)",
            }}
          >
            <Replace
              className="w-3 h-3 shrink-0 stroke-[1.5]"
              style={{ color: "var(--ink-faint)" }}
            />
            <input
              type="text"
              value={replaceText}
              onChange={(e) => setReplaceText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (e.ctrlKey || e.metaKey) handleReplaceAll();
                  else handleReplaceNext();
                }
              }}
              placeholder="Replace…"
              className="flex-1 min-w-0 bg-transparent text-[11.5px] font-light outline-none placeholder:text-[var(--ink-faint)]"
              style={{ color: "var(--ink-primary)" }}
            />
          </div>
          <button
            type="button"
            onClick={handleReplaceNext}
            disabled={!searchText || stats.total === 0}
            className="h-7 px-2 border rounded-[2px] flex items-center gap-1 text-[10.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-35 disabled:cursor-default shrink-0"
            style={{
              borderColor: "var(--rule)",
              color: "var(--ink-primary)",
            }}
            title="Replace Next (Enter)"
          >
            <Replace className="w-3 h-3 stroke-[1.5]" />
            <span>One</span>
          </button>
          <button
            type="button"
            onClick={handleReplaceAll}
            disabled={!searchText || stats.total === 0}
            className="h-7 px-2 border rounded-[2px] flex items-center gap-1 text-[10.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-35 disabled:cursor-default shrink-0"
            style={{
              borderColor: "var(--rule)",
              color: "var(--ink-primary)",
            }}
            title="Replace All (Ctrl+Enter)"
          >
            <ReplaceAll className="w-3 h-3 stroke-[1.5]" />
            <span>All</span>
          </button>
        </div>
      )}
    </div>
  );
}
