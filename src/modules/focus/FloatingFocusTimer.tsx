import { useSyncExternalStore } from "react";
import {
  Check,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  Timer,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import {
  closeFloatingFocus,
  completeAndLogFocusTimer,
  FOCUS_PRESETS,
  formatTimerClock,
  getDisplaySeconds,
  getFocusState,
  resetFocusTimer,
  selectFocusMode,
  setFocusLabel,
  setFocusSoundEnabled,
  subscribeFocus,
  toggleFocusTimer,
} from "./store";

interface FloatingFocusTimerProps {
  t: Dictionary;
  bilingual: boolean;
  onOpenFullPage: () => void;
}

export function FloatingFocusTimer({
  t,
  bilingual,
  onOpenFullPage,
}: FloatingFocusTimerProps) {
  const s = useSyncExternalStore(subscribeFocus, getFocusState);
  if (!s.floatingOpen) return null;

  const displaySec = getDisplaySeconds(s);
  const progressPct =
    s.mode === "stopwatch" || s.targetSec <= 0
      ? 0
      : Math.min(100, (s.elapsedSec / s.targetSec) * 100);

  return (
    <div
      data-floating-focus="true"
      className="fixed bottom-12 right-5 z-40 w-[300px] border rounded-[3px] shadow-2xl backdrop-blur-xl select-none overflow-hidden"
      style={{
        backgroundColor: "var(--bg-glass)",
        borderColor: s.running ? "var(--accent)" : "var(--rule-strong)",
      }}
    >
      {/* Header */}
      <div
        className="h-9 px-3 border-b flex items-center justify-between"
        style={{ borderColor: "var(--rule)" }}
      >
        <div className="flex items-center gap-2">
          <Timer className="w-3.5 h-3.5 stroke-[1.45]" style={{ color: "var(--accent)" }} />
          <span className="font-mono-tech text-[10.5px] tracking-[0.12em] uppercase" style={{ color: "var(--ink-primary)" }}>
            {t.focusTitle || "FOCUS"}
          </span>
          {bilingual && (
            <span className="font-jp-display text-[9.5px]" style={{ color: "var(--ink-faint)" }}>
              集中
            </span>
          )}
        </div>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => setFocusSoundEnabled(!s.soundEnabled)}
            className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ color: s.soundEnabled ? "var(--ink-secondary)" : "var(--ink-faint)" }}
            title={s.soundEnabled ? "Chime on" : "Chime muted"}
          >
            {s.soundEnabled ? (
              <Volume2 className="w-3 h-3 stroke-[1.4]" />
            ) : (
              <VolumeX className="w-3 h-3 stroke-[1.4]" />
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              closeFloatingFocus();
              onOpenFullPage();
            }}
            className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ color: "var(--ink-muted)" }}
            title="Open full Focus Studio (Alt+Shift+P)"
          >
            <Maximize2 className="w-3 h-3 stroke-[1.4]" />
          </button>
          <button
            type="button"
            onClick={closeFloatingFocus}
            className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ color: "var(--ink-muted)" }}
            title="Close (Alt+P)"
          >
            <X className="w-3.5 h-3.5 stroke-[1.4]" />
          </button>
        </div>
      </div>

      {/* Progress Hairline */}
      <div className="h-[2px] w-full" style={{ backgroundColor: "var(--rule)" }}>
        <div
          className="h-full transition-all duration-200"
          style={{ width: `${progressPct}%`, backgroundColor: "var(--accent)" }}
        />
      </div>

      <div className="p-3.5 space-y-3">
        {/* Preset Pills */}
        <div className="grid grid-cols-5 gap-1 font-mono-tech text-[9.5px]">
          {(["focus", "deep", "short", "long"] as const).map((m) => {
            const active = s.mode === m;
            return (
              <button
                key={m}
                type="button"
                onClick={() => selectFocusMode(m)}
                className="h-6 rounded-[2px] border cursor-pointer transition-colors"
                style={{
                  borderColor: active ? "var(--accent)" : "var(--rule)",
                  backgroundColor: active ? "var(--accent-soft)" : "transparent",
                  color: active ? "var(--accent)" : "var(--ink-muted)",
                }}
              >
                {FOCUS_PRESETS[m].minutes}m
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => selectFocusMode("stopwatch")}
            className="h-6 rounded-[2px] border cursor-pointer transition-colors"
            style={{
              borderColor: s.mode === "stopwatch" ? "var(--accent)" : "var(--rule)",
              backgroundColor: s.mode === "stopwatch" ? "var(--accent-soft)" : "transparent",
              color: s.mode === "stopwatch" ? "var(--accent)" : "var(--ink-muted)",
            }}
          >
            SW
          </button>
        </div>

        {/* Clock */}
        <div className="text-center py-1">
          <div
            className="font-mono-tech text-[38px] font-light leading-none tabular-nums tracking-[-0.02em]"
            style={{ color: "var(--ink-primary)" }}
          >
            {formatTimerClock(displaySec)}
          </div>
        </div>

        {/* Session Label */}
        <input
          value={s.label}
          onChange={(e) => setFocusLabel(e.target.value)}
          placeholder="What are you focusing on…"
          className="w-full h-7 px-2 border rounded-[2px] bg-transparent text-[11.5px] outline-none"
          style={{
            borderColor: "var(--rule)",
            color: "var(--ink-primary)",
          }}
        />

        {/* Controls */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={toggleFocusTimer}
            className="flex-1 h-8 rounded-[2px] flex items-center justify-center gap-1.5 font-mono-tech text-[10.5px] cursor-pointer"
            style={{
              backgroundColor: "var(--accent)",
              color: "var(--accent-ink)",
            }}
          >
            {s.running ? (
              <>
                <Pause className="w-3.5 h-3.5 stroke-[1.7]" />
                <span>PAUSE</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 stroke-[1.7]" />
                <span>START</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={resetFocusTimer}
            className="w-8 h-8 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
            title="Reset"
          >
            <RotateCcw className="w-3.5 h-3.5 stroke-[1.4]" />
          </button>
          {s.elapsedSec >= 10 && (
            <button
              type="button"
              onClick={() => void completeAndLogFocusTimer()}
              className="w-8 h-8 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ borderColor: "var(--accent)", color: "var(--accent)" }}
              title="Finish & Log Session"
            >
              <Check className="w-3.5 h-3.5 stroke-[1.6]" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Compact live Focus Timer pill shown in StatusBar while running and floating drawer is closed. */
export function FocusStatusPill({
  hideWhenActive,
  onOpenFocus,
}: {
  hideWhenActive?: boolean;
  onOpenFocus: () => void;
}) {
  const s = useSyncExternalStore(subscribeFocus, getFocusState);
  if ((!s.running && s.elapsedSec === 0) || s.floatingOpen || hideWhenActive) return null;

  const displaySec = getDisplaySeconds(s);
  return (
    <div
      className="px-3 py-1.5 border rounded-[3px] backdrop-blur-xl flex items-center gap-2 font-mono-tech text-[10px]"
      style={{
        backgroundColor: "var(--bg-glass)",
        borderColor: s.running ? "var(--accent)" : "var(--rule-strong)",
      }}
    >
      <Timer
        className={`w-3 h-3 stroke-[1.5] ${s.running ? "animate-pulse" : ""}`}
        style={{ color: "var(--accent)" }}
      />
      <button
        type="button"
        onClick={onOpenFocus}
        className="tabular-nums font-medium cursor-pointer hover:underline"
        style={{ color: "var(--ink-primary)" }}
      >
        {formatTimerClock(displaySec)}
      </button>
      {s.label && (
        <span className="truncate max-w-[110px]" style={{ color: "var(--ink-muted)" }}>
          {s.label}
        </span>
      )}
      <button
        type="button"
        onClick={toggleFocusTimer}
        className="w-5 h-5 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
        style={{ color: "var(--accent)" }}
      >
        {s.running ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
      </button>
    </div>
  );
}
