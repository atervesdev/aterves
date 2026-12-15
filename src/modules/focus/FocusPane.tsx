import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { formatUserDateTime } from "../../core/formatting";
import {
  Check,
  Clock,
  Pause,
  Play,
  RotateCcw,
  Timer,
  Trash2,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import type { WorkspaceEntry } from "../../core/types";
import {
  completeAndLogFocusTimer,
  FOCUS_PRESETS,
  formatTimerClock,
  getDisplaySeconds,
  getFocusState,
  refreshFocusSessions,
  removeFocusSession,
  resetFocusTimer,
  selectFocusMode,
  setCustomFocusMinutes,
  setFocusDailyGoal,
  setFocusLabel,
  setFocusSoundEnabled,
  subscribeFocus,
  toggleFocusTimer,
} from "./store";

interface FocusPaneProps {
  t: Dictionary;
  bilingual: boolean;
  workspaces: WorkspaceEntry[];
  activeWorkspaceId: string;
}

function dayKeyFromUnix(ts: number): string {
  const d = new Date(ts * 1000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function formatDurationMin(sec: number): string {
  const mins = Math.round(sec / 60);
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }
  return `${mins}m`;
}

export function FocusPane({
  t,
  bilingual,
  workspaces,
  activeWorkspaceId,
}: FocusPaneProps) {
  const s = useSyncExternalStore(subscribeFocus, getFocusState);
  const [customMin, setCustomMin] = useState("45");
  const [scope, setScope] = useState<"all" | "workspace">("all");

  useEffect(() => {
    if (!s.hydrated) void refreshFocusSessions();
  }, [s.hydrated]);

  const wsNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const w of workspaces) map.set(w.id, w.name);
    return map;
  }, [workspaces]);

  const filteredSessions = useMemo(
    () =>
      scope === "workspace"
        ? s.sessions.filter((it) => it.workspaceId === activeWorkspaceId)
        : s.sessions,
    [s.sessions, scope, activeWorkspaceId]
  );

  const todayKey = useMemo(() => dayKeyFromUnix(Math.floor(Date.now() / 1000)), []);

  const { todayMinutes, totalSessions, weekMinutes, dailyBars } = useMemo(() => {
    const now = new Date();
    const keys: string[] = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      keys.push(
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
      );
    }
    const byDay = new Map<string, number>();
    for (const k of keys) byDay.set(k, 0);

    let todaySec = 0;
    let weekSec = 0;
    const sevenDaysAgo = Math.floor(Date.now() / 1000) - 7 * 86400;

    for (const sess of filteredSessions) {
      if (sess.mode === "short" || sess.mode === "long") continue;
      const k = dayKeyFromUnix(sess.endedAt);
      if (k === todayKey) todaySec += sess.completedSec;
      if (sess.endedAt >= sevenDaysAgo) weekSec += sess.completedSec;
      if (byDay.has(k)) {
        byDay.set(k, (byDay.get(k) ?? 0) + Math.round(sess.completedSec / 60));
      }
    }

    const bars = keys.map((k) => ({
      key: k,
      dayLabel: k.slice(8),
      minutes: byDay.get(k) ?? 0,
    }));

    return {
      todayMinutes: Math.round(todaySec / 60),
      weekMinutes: Math.round(weekSec / 60),
      totalSessions: filteredSessions.filter((it) => it.mode !== "short" && it.mode !== "long").length,
      dailyBars: bars,
    };
  }, [filteredSessions, todayKey]);

  const displaySec = getDisplaySeconds(s);
  const progressRatio =
    s.mode === "stopwatch" || s.targetSec <= 0
      ? (s.elapsedSec % 60) / 60
      : Math.min(1, s.elapsedSec / s.targetSec);
  const goalPct = Math.min(100, Math.round((todayMinutes / Math.max(1, s.dailyGoalMinutes)) * 100));
  const maxBar = Math.max(30, ...dailyBars.map((b) => b.minutes));

  const radius = 104;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset = circumference * (1 - progressRatio);

  return (
    <div
      className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      {/* Header */}
      <div
        className="h-12 shrink-0 px-6 border-b flex items-center justify-between gap-4"
        style={{ borderColor: "var(--rule)", backgroundColor: "var(--bg-surface)" }}
      >
        <div className="flex items-center gap-2.5">
          <Timer className="w-4 h-4 stroke-[1.4]" style={{ color: "var(--accent)" }} />
          <span className="text-[14px] font-light tracking-[0.02em]" style={{ color: "var(--ink-primary)" }}>
            {t.focusTitle || "Focus Timer"}
          </span>
          {bilingual && (
            <span className="font-jp-display text-[11px] tracking-[0.16em]" style={{ color: "var(--ink-faint)" }}>
              集中 // POMODORO STUDIO
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div
            className="flex items-center border rounded-[2px] overflow-hidden font-mono-tech text-[10px]"
            style={{ borderColor: "var(--rule)" }}
          >
            <button
              type="button"
              onClick={() => setScope("all")}
              className="h-7 px-2.5 cursor-pointer"
              style={{
                backgroundColor: scope === "all" ? "var(--bg-active)" : "transparent",
                color: scope === "all" ? "var(--ink-primary)" : "var(--ink-muted)",
              }}
            >
              ALL
            </button>
            <button
              type="button"
              onClick={() => setScope("workspace")}
              className="h-7 px-2.5 border-l cursor-pointer"
              style={{
                borderColor: "var(--rule)",
                backgroundColor: scope === "workspace" ? "var(--bg-active)" : "transparent",
                color: scope === "workspace" ? "var(--ink-primary)" : "var(--ink-muted)",
              }}
            >
              WORKSPACE
            </button>
          </div>
          <button
            type="button"
            onClick={() => setFocusSoundEnabled(!s.soundEnabled)}
            className="h-7 px-2.5 border rounded-[2px] flex items-center gap-1.5 font-mono-tech text-[10px] hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ borderColor: "var(--rule)", color: "var(--ink-secondary)" }}
          >
            {s.soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span>CHIME {s.soundEnabled ? "ON" : "OFF"}</span>
          </button>
        </div>
      </div>

      {/* Main Split Body */}
      <div className="flex-1 overflow-y-auto p-6">
        <div className="max-w-[1060px] mx-auto grid grid-cols-1 lg:grid-cols-[400px_1fr] gap-6">
          {/* Left: Studio Dial & Controls */}
          <div
            className="border rounded-[3px] p-6 flex flex-col items-center space-y-5"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--rule-strong)",
            }}
          >
            {/* Mode Selector */}
            <div className="w-full grid grid-cols-5 gap-1 font-mono-tech text-[10px]">
              {(["focus", "deep", "short", "long"] as const).map((m) => {
                const active = s.mode === m;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => selectFocusMode(m)}
                    className="py-1.5 rounded-[2px] border cursor-pointer transition-colors"
                    style={{
                      borderColor: active ? "var(--accent)" : "var(--rule)",
                      backgroundColor: active ? "var(--accent-soft)" : "transparent",
                      color: active ? "var(--accent)" : "var(--ink-muted)",
                    }}
                  >
                    <div>{FOCUS_PRESETS[m].minutes}m</div>
                    <div className="text-[8.5px] opacity-75">{FOCUS_PRESETS[m].jp}</div>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => selectFocusMode("stopwatch")}
                className="py-1.5 rounded-[2px] border cursor-pointer transition-colors"
                style={{
                  borderColor: s.mode === "stopwatch" ? "var(--accent)" : "var(--rule)",
                  backgroundColor: s.mode === "stopwatch" ? "var(--accent-soft)" : "transparent",
                  color: s.mode === "stopwatch" ? "var(--accent)" : "var(--ink-muted)",
                }}
              >
                <div>SW</div>
                <div className="text-[8.5px] opacity-75">計測</div>
              </button>
            </div>

            {/* SVG Architectural Dial */}
            <div className="relative w-[240px] h-[240px] flex items-center justify-center">
              <svg width="240" height="240" className="-rotate-90">
                <circle
                  cx="120"
                  cy="120"
                  r={radius}
                  fill="none"
                  stroke="var(--rule-strong)"
                  strokeWidth="2"
                />
                <circle
                  cx="120"
                  cy="120"
                  r={radius}
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="3"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeOffset}
                  strokeLinecap="butt"
                  style={{ transition: "stroke-dashoffset 220ms linear" }}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span
                  className="font-mono-tech text-[9.5px] tracking-[0.2em] uppercase mb-1"
                  style={{ color: "var(--ink-faint)" }}
                >
                  {s.mode === "stopwatch" ? "STOPWATCH" : FOCUS_PRESETS[s.mode].label}
                </span>
                <span
                  className="font-mono-tech text-[44px] font-light tabular-nums leading-none"
                  style={{ color: "var(--ink-primary)" }}
                >
                  {formatTimerClock(displaySec)}
                </span>
                <span
                  className="font-mono-tech text-[9.5px] mt-2"
                  style={{ color: s.running ? "var(--accent)" : "var(--ink-faint)" }}
                >
                  {s.running ? "● RUNNING" : "READY"}
                </span>
              </div>
            </div>

            {/* Session Intention Input */}
            <div className="w-full space-y-2">
              <input
                value={s.label}
                onChange={(e) => setFocusLabel(e.target.value)}
                placeholder="Session intention (e.g. Ship Audio Deck, Mix Track 03)…"
                className="w-full h-9 px-3 border rounded-[2px] bg-transparent text-[12.5px] outline-none"
                style={{ borderColor: "var(--rule-strong)", color: "var(--ink-primary)" }}
              />

              {/* Primary Buttons */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={toggleFocusTimer}
                  className="flex-1 h-10 rounded-[2px] flex items-center justify-center gap-2 font-mono-tech text-[11px] tracking-[0.1em] cursor-pointer"
                  style={{
                    backgroundColor: "var(--accent)",
                    color: "var(--accent-ink)",
                  }}
                >
                  {s.running ? (
                    <>
                      <Pause className="w-4 h-4 stroke-[1.7]" />
                      <span>PAUSE</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4 stroke-[1.7]" />
                      <span>START FOCUS</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={resetFocusTimer}
                  className="w-10 h-10 border rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                  style={{ borderColor: "var(--rule-strong)", color: "var(--ink-muted)" }}
                  title="Reset"
                >
                  <RotateCcw className="w-4 h-4 stroke-[1.4]" />
                </button>
                {s.elapsedSec >= 10 && (
                  <button
                    type="button"
                    onClick={() => void completeAndLogFocusTimer()}
                    className="h-10 px-3 border rounded-[2px] flex items-center gap-1.5 font-mono-tech text-[10px] hover:bg-[var(--bg-hover)] cursor-pointer"
                    style={{ borderColor: "var(--accent)", color: "var(--accent)" }}
                    title="Complete & Log"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>LOG</span>
                  </button>
                )}
              </div>

              {/* Custom Duration Row */}
              <div
                className="pt-3 border-t flex items-center justify-between gap-2 font-mono-tech text-[10px]"
                style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
              >
                <span>CUSTOM MINUTES</span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={1}
                    max={180}
                    value={customMin}
                    onChange={(e) => setCustomMin(e.target.value)}
                    className="w-16 h-7 px-2 border rounded-[2px] bg-transparent text-right outline-none"
                    style={{ borderColor: "var(--rule)", color: "var(--ink-primary)" }}
                  />
                  <button
                    type="button"
                    onClick={() => setCustomFocusMinutes(Number(customMin) || 25)}
                    className="h-7 px-2.5 border rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer"
                    style={{ borderColor: "var(--rule)", color: "var(--ink-primary)" }}
                  >
                    SET
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Right: Telemetry, 14-day Bar Chart & Session Log */}
          <div className="space-y-5 min-w-0">
            {/* KPI Strip */}
            <div className="grid grid-cols-3 gap-3">
              <div
                className="border rounded-[3px] p-4"
                style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
              >
                <div className="font-mono-tech text-[9.5px] tracking-[0.14em]" style={{ color: "var(--ink-faint)" }}>
                  TODAY FOCUS
                </div>
                <div className="font-mono-tech text-[24px] font-light mt-1 tabular-nums" style={{ color: "var(--ink-primary)" }}>
                  {formatDurationMin(todayMinutes * 60)}
                </div>
                <div className="mt-2 space-y-1">
                  <div className="h-[3px] w-full" style={{ backgroundColor: "var(--rule)" }}>
                    <div className="h-full" style={{ width: `${goalPct}%`, backgroundColor: "var(--accent)" }} />
                  </div>
                  <div className="flex items-center justify-between font-mono-tech text-[9px]" style={{ color: "var(--ink-faint)" }}>
                    <span>GOAL {s.dailyGoalMinutes}m</span>
                    <button
                      type="button"
                      onClick={() => {
                        const next = s.dailyGoalMinutes >= 240 ? 60 : s.dailyGoalMinutes + 30;
                        setFocusDailyGoal(next);
                      }}
                      className="hover:underline cursor-pointer"
                      style={{ color: "var(--accent)" }}
                    >
                      {goalPct}% · EDIT
                    </button>
                  </div>
                </div>
              </div>

              <div
                className="border rounded-[3px] p-4"
                style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
              >
                <div className="font-mono-tech text-[9.5px] tracking-[0.14em]" style={{ color: "var(--ink-faint)" }}>
                  7-DAY TOTAL
                </div>
                <div className="font-mono-tech text-[24px] font-light mt-1 tabular-nums" style={{ color: "var(--ink-primary)" }}>
                  {formatDurationMin(weekMinutes * 60)}
                </div>
                <div className="font-mono-tech text-[9.5px] mt-2" style={{ color: "var(--ink-faint)" }}>
                  DEEP WORK LOGGED
                </div>
              </div>

              <div
                className="border rounded-[3px] p-4"
                style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
              >
                <div className="font-mono-tech text-[9.5px] tracking-[0.14em]" style={{ color: "var(--ink-faint)" }}>
                  SESSIONS
                </div>
                <div className="font-mono-tech text-[24px] font-light mt-1 tabular-nums" style={{ color: "var(--ink-primary)" }}>
                  {totalSessions}
                </div>
                <div className="font-mono-tech text-[9.5px] mt-2" style={{ color: "var(--ink-faint)" }}>
                  COMPLETED LOGS
                </div>
              </div>
            </div>

            {/* 14-Day Activity Chart */}
            <div
              className="border rounded-[3px] p-4 space-y-3"
              style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
            >
              <div className="flex items-center justify-between font-mono-tech text-[9.5px] tracking-[0.14em]" style={{ color: "var(--ink-faint)" }}>
                <span>14-DAY FOCUS RHYTHM</span>
                <span>MINUTES / DAY</span>
              </div>
              <div className="h-[104px] flex items-end gap-1.5 pt-2">
                {dailyBars.map((b) => {
                  const hPct = b.minutes > 0 ? Math.max(8, Math.round((b.minutes / maxBar) * 100)) : 3;
                  const isToday = b.key === todayKey;
                  return (
                    <div key={b.key} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                      <div
                        className="w-full rounded-[1px] transition-all"
                        style={{
                          height: `${hPct}%`,
                          backgroundColor: b.minutes > 0 ? "var(--accent)" : "var(--rule)",
                          opacity: isToday ? 1 : b.minutes > 0 ? 0.72 : 0.45,
                        }}
                        title={`${b.key}: ${b.minutes} min`}
                      />
                      <span
                        className="font-mono-tech text-[8.5px]"
                        style={{ color: isToday ? "var(--accent)" : "var(--ink-faint)" }}
                      >
                        {b.dayLabel}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Session Log Table */}
            <div
              className="border rounded-[3px] overflow-hidden"
              style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
            >
              <div
                className="px-4 py-2.5 border-b flex items-center justify-between font-mono-tech text-[9.5px] tracking-[0.14em]"
                style={{ borderColor: "var(--rule)", color: "var(--ink-faint)" }}
              >
                <span className="flex items-center gap-1.5">
                  <Clock className="w-3 h-3" />
                  RECENT SESSIONS
                </span>
                <span>{filteredSessions.length} ENTRIES</span>
              </div>
              {filteredSessions.length === 0 ? (
                <div className="py-10 text-center text-[12px] font-light" style={{ color: "var(--ink-muted)" }}>
                  No focus sessions logged yet. Start a timer or press Alt+P from anywhere.
                </div>
              ) : (
                <div className="divide-y max-h-[300px] overflow-y-auto" style={{ borderColor: "var(--rule)" }}>
                  {filteredSessions.slice(0, 40).map((sess) => (
                    <div
                      key={sess.id}
                      className="px-4 py-2 flex items-center justify-between gap-3 hover:bg-[var(--bg-hover)]"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-[12.5px] truncate" style={{ color: "var(--ink-primary)" }}>
                            {sess.label || sess.mode}
                          </span>
                          <span
                            className="font-mono-tech text-[9px] uppercase px-1.5 py-[1px] border rounded-[2px]"
                            style={{ borderColor: "var(--rule)", color: "var(--ink-faint)" }}
                          >
                            {sess.mode}
                          </span>
                          {sess.workspaceId && wsNameMap.get(sess.workspaceId) && (
                            <span className="font-mono-tech text-[9.5px]" style={{ color: "var(--ink-faint)" }}>
                              · {wsNameMap.get(sess.workspaceId)}
                            </span>
                          )}
                        </div>
                        <div className="font-mono-tech text-[9.5px]" style={{ color: "var(--ink-faint)" }}>
                          {formatUserDateTime(sess.endedAt * 1000)}
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="font-mono-tech text-[11.5px] tabular-nums" style={{ color: "var(--accent)" }}>
                          {formatDurationMin(sess.completedSec)}
                        </span>
                        <button
                          type="button"
                          onClick={() => void removeFocusSession(sess.id)}
                          className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer"
                          style={{ color: "var(--ink-faint)" }}
                          title="Delete log"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
