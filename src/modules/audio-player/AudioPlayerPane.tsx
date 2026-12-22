import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ExternalLink,
  ListMusic,
  Music,
  PanelRight,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  RotateCw,
  Scissors,
  SkipBack,
  SkipForward,
  Sliders,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import type { WorkspaceItem } from "../../core/types";
import {
  AUDIO_PLAYBACK_RATES,
  cycleAudioRate,
  formatAudioTime,
  getAudioAnalyser,
  getAudioDeckState,
  loadAudioTrack,
  seekAudio,
  setAbPoint,
  setAudioVolume,
  skipAudio,
  subscribeAudioDeck,
  toggleAudioAutoAdvance,
  toggleAudioLoop,
  toggleAudioMute,
  toggleAudioPlay,
} from "./store";

interface AudioPlayerPaneProps {
  t: Dictionary;
  item: WorkspaceItem;
  siblingAudios: WorkspaceItem[];
  inspectorOpen: boolean;
  onToggleInspector: () => void;
  onSelectAudio: (item: WorkspaceItem) => void;
  onClose: () => void;
  onOpenExternal: (path: string) => void;
  onOpenMediaStudio: (item: WorkspaceItem) => void;
  onTrimSegment?: (item: WorkspaceItem, startSec: number, endSec: number) => void;
  isActive?: boolean;
}

export function AudioPlayerPane({
  t,
  item,
  siblingAudios,
  inspectorOpen,
  onToggleInspector,
  onSelectAudio,
  onClose,
  onOpenExternal,
  onOpenMediaStudio,
  onTrimSegment,
  isActive = true,
}: AudioPlayerPaneProps) {
  const deck = useSyncExternalStore(subscribeAudioDeck, getAudioDeckState);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const scrubberRef = useRef<HTMLDivElement>(null);

  const isCurrentTrack = deck.track?.path === item.path;

  // Load this track into the global audio deck when opened
  useEffect(() => {
    if (isActive && deck.track?.path !== item.path) {
      loadAudioTrack(item, siblingAudios, false);
    }
  }, [isActive, item, siblingAudios, deck.track?.path]);

  // Keyboard shortcuts when active
  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === " " || e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (!isCurrentTrack) loadAudioTrack(item, siblingAudios, true);
        else toggleAudioPlay();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        skipAudio(e.shiftKey ? -15 : -5);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        skipAudio(e.shiftKey ? 15 : 5);
      } else if (e.key.toLowerCase() === "m") {
        e.preventDefault();
        toggleAudioMute();
      } else if (e.key.toLowerCase() === "l") {
        e.preventDefault();
        toggleAudioLoop();
      } else if (e.key === "[") {
        e.preventDefault();
        setAbPoint("a");
      } else if (e.key === "]") {
        e.preventDefault();
        setAbPoint("b");
      } else if (e.key === "\\") {
        e.preventDefault();
        setAbPoint("clear");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isActive, isCurrentTrack, item, siblingAudios]);

  // Live spectrum / decorative waveform visualizer
  useEffect(() => {
    if (!isActive) return;
    let raf = 0;
    const bars = 48;
    const seed = item.name.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 17);

    const draw = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const dpr = window.devicePixelRatio || 1;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const style = getComputedStyle(document.documentElement);
      const accent = style.getPropertyValue("--accent").trim() || "#c85a32";
      const ruleStrong = style.getPropertyValue("--rule-strong").trim() || "rgba(128,128,128,0.28)";
      const inkMuted = style.getPropertyValue("--ink-muted").trim() || "rgba(128,128,128,0.5)";

      const analyser = getAudioAnalyser();
      const freqData = analyser ? new Uint8Array(analyser.frequencyBinCount) : null;
      if (analyser && freqData && deck.playing && isCurrentTrack) {
        analyser.getByteFrequencyData(freqData);
      }

      const progress =
        isCurrentTrack && deck.duration > 0 ? deck.currentTime / deck.duration : 0;
      const gap = 3;
      const barW = Math.max(2, (w - gap * (bars - 1)) / bars);
      const midY = h / 2;

      // Center hairline
      ctx.fillStyle = ruleStrong;
      ctx.fillRect(0, midY - 0.5, w, 1);

      for (let i = 0; i < bars; i++) {
        const ratio = i / bars;
        // Deterministic studio silhouette + live frequency energy
        const base =
          0.18 +
          0.32 * Math.abs(Math.sin(seed * 0.13 + i * 0.41)) +
          0.16 * Math.abs(Math.cos(seed * 0.07 + i * 0.87));
        let amp = base;
        if (freqData && deck.playing && isCurrentTrack) {
          const bin = Math.min(freqData.length - 1, Math.floor((i / bars) * freqData.length * 0.85));
          const live = freqData[bin] / 255;
          amp = Math.min(0.95, base * 0.35 + live * 0.8);
        }
        const barH = Math.max(4, amp * (h - 18));
        const x = i * (barW + gap);
        const played = ratio <= progress;

        ctx.fillStyle = played ? accent : inkMuted;
        ctx.globalAlpha = played ? 0.92 : 0.35;
        ctx.fillRect(x, midY - barH / 2, barW, barH);
      }
      ctx.globalAlpha = 1;

      // A-B region highlight
      if (isCurrentTrack && deck.duration > 0 && deck.abLoop.a !== null) {
        const ax = (deck.abLoop.a / deck.duration) * w;
        const bx = deck.abLoop.b !== null ? (deck.abLoop.b / deck.duration) * w : ax + 2;
        ctx.fillStyle = accent;
        ctx.globalAlpha = 0.12;
        ctx.fillRect(ax, 0, Math.max(2, bx - ax), h);
        ctx.globalAlpha = 0.9;
        ctx.fillRect(ax, 0, 1.5, h);
        if (deck.abLoop.b !== null) {
          ctx.fillRect(bx, 0, 1.5, h);
        }
        ctx.globalAlpha = 1;
      }

      if (deck.playing && isCurrentTrack) {
        raf = requestAnimationFrame(draw);
      }
    };

    draw();
    return () => {
      if (raf) cancelAnimationFrame(raf);
    };
  }, [
    isActive,
    isCurrentTrack,
    item.name,
    deck.playing,
    deck.currentTime,
    deck.duration,
    deck.abLoop.a,
    deck.abLoop.b,
  ]);

  const currentIdx = useMemo(
    () => siblingAudios.findIndex((a) => a.id === item.id),
    [siblingAudios, item.id]
  );

  const goPrev = () => {
    if (siblingAudios.length < 2 || currentIdx <= 0) return;
    const prev = siblingAudios[currentIdx - 1];
    loadAudioTrack(prev, siblingAudios, deck.playing);
    onSelectAudio(prev);
  };

  const goNext = () => {
    if (siblingAudios.length < 2 || currentIdx < 0 || currentIdx >= siblingAudios.length - 1) return;
    const next = siblingAudios[currentIdx + 1];
    loadAudioTrack(next, siblingAudios, deck.playing);
    onSelectAudio(next);
  };

  const handleScrub = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!scrubberRef.current || !isCurrentTrack || deck.duration <= 0) return;
    const rect = scrubberRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    seekAudio(ratio * deck.duration);
  };

  const progressPct =
    isCurrentTrack && deck.duration > 0
      ? Math.min(100, (deck.currentTime / deck.duration) * 100)
      : 0;

  const hasAbRange =
    isCurrentTrack && deck.abLoop.a !== null && deck.abLoop.b !== null && deck.abLoop.b > deck.abLoop.a;

  return (
    <div
      className="flex-1 flex flex-col min-w-0 min-h-0"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      {/* Top Toolbar */}
      <div
        className="h-11 shrink-0 px-4 border-b flex items-center justify-between gap-3"
        style={{ borderColor: "var(--rule)", backgroundColor: "var(--bg-surface)" }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
            style={{ color: "var(--ink-muted)" }}
            title="Close"
          >
            <ArrowLeft className="w-3.5 h-3.5 stroke-[1.4]" />
          </button>
          <Music className="w-3.5 h-3.5 stroke-[1.4] shrink-0" style={{ color: "var(--accent)" }} />
          <span
            className="text-[12.5px] font-medium truncate"
            style={{ color: "var(--ink-primary)" }}
          >
            {item.name}
          </span>
          <span
            className="font-mono-tech text-[9.5px] px-1.5 py-0.5 rounded-[2px] border shrink-0"
            style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
          >
            {item.ext}
          </span>
          {item.media?.bitrate && (
            <span className="font-mono-tech text-[10px] shrink-0" style={{ color: "var(--ink-faint)" }}>
              {item.media.bitrate}
            </span>
          )}
          {item.media?.sampleRate && (
            <span className="font-mono-tech text-[10px] shrink-0" style={{ color: "var(--ink-faint)" }}>
              {item.media.sampleRate}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {hasAbRange && onTrimSegment && (
            <button
              type="button"
              onClick={() => onTrimSegment(item, deck.abLoop.a!, deck.abLoop.b!)}
              className="h-7 px-2.5 rounded-[2px] border flex items-center gap-1.5 font-mono-tech text-[10px] hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ borderColor: "var(--accent)", color: "var(--accent)" }}
            >
              <Scissors className="w-3 h-3 stroke-[1.4]" />
              <span>Export A–B</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onOpenMediaStudio(item)}
            className="h-7 px-2.5 rounded-[2px] border flex items-center gap-1.5 font-mono-tech text-[10px] hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ borderColor: "var(--rule)", color: "var(--ink-secondary)" }}
          >
            <Sliders className="w-3 h-3 stroke-[1.4]" />
            <span>FFmpeg Studio</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenExternal(item.path)}
            className="w-7 h-7 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
            title={t.ctxOpenDefault}
          >
            <ExternalLink className="w-3.5 h-3.5 stroke-[1.4]" />
          </button>
          <button
            type="button"
            onClick={onToggleInspector}
            className="w-7 h-7 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{
              borderColor: inspectorOpen ? "var(--accent)" : "var(--rule)",
              color: inspectorOpen ? "var(--accent)" : "var(--ink-muted)",
            }}
            title={t.inspectorTitle}
          >
            <PanelRight className="w-3.5 h-3.5 stroke-[1.4]" />
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left: Deck & Visualizer */}
        <div className="flex-1 flex flex-col items-center justify-center p-8 overflow-y-auto">
          <div
            className="w-full max-w-[680px] border rounded-[3px] p-6 space-y-5"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--rule-strong)",
            }}
          >
            {/* Header Strip */}
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div
                  className="font-mono-tech text-[9.5px] tracking-[0.2em] uppercase mb-1"
                  style={{ color: "var(--ink-faint)" }}
                >
                  PLG.17 // AUDIO DECK · {item.sizeLabel}
                </div>
                <h2
                  className="text-[18px] font-light tracking-[-0.01em] truncate"
                  style={{ color: "var(--ink-primary)" }}
                >
                  {item.name}
                </h2>
                <div
                  className="font-mono-tech text-[10.5px] mt-0.5 truncate"
                  style={{ color: "var(--ink-muted)" }}
                >
                  {item.relPath}
                </div>
              </div>
              <div
                className="font-mono-tech text-[22px] font-light tabular-nums shrink-0"
                style={{ color: "var(--ink-primary)" }}
              >
                {formatAudioTime(isCurrentTrack ? deck.currentTime : 0)}
                <span className="text-[12px] ml-1.5" style={{ color: "var(--ink-faint)" }}>
                  / {formatAudioTime(isCurrentTrack ? deck.duration : 0)}
                </span>
              </div>
            </div>

            {isCurrentTrack && deck.loadError && (
              <div
                className="px-3 py-2 border rounded-[2px] flex items-center gap-2 text-[11.5px]"
                style={{
                  borderColor: "var(--accent)",
                  backgroundColor: "var(--accent-soft)",
                  color: "var(--ink-primary)",
                }}
              >
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--accent)" }} />
                <span>{deck.loadError}</span>
              </div>
            )}

            {/* Waveform / Spectrum Canvas Scrubber */}
            <div
              ref={scrubberRef}
              onClick={handleScrub}
              className="relative h-[132px] w-full border rounded-[2px] cursor-pointer overflow-hidden"
              style={{
                borderColor: "var(--rule)",
                backgroundColor: "var(--bg-canvas)",
              }}
              title="Click anywhere to seek"
            >
              <canvas ref={canvasRef} className="w-full h-full block" />
              <div
                className="absolute top-0 bottom-0 w-[1.5px] pointer-events-none"
                style={{
                  left: `${progressPct}%`,
                  backgroundColor: "var(--accent)",
                }}
              />
            </div>

            {/* Transport Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={goPrev}
                  disabled={currentIdx <= 0}
                  className="w-8 h-8 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] disabled:opacity-35 cursor-pointer"
                  style={{ borderColor: "var(--rule)", color: "var(--ink-secondary)" }}
                  title="Previous track"
                >
                  <SkipBack className="w-3.5 h-3.5 stroke-[1.4]" />
                </button>
                <button
                  type="button"
                  onClick={() => skipAudio(-5)}
                  className="w-8 h-8 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                  style={{ borderColor: "var(--rule)", color: "var(--ink-secondary)" }}
                  title="Back 5s (Left)"
                >
                  <RotateCcw className="w-3.5 h-3.5 stroke-[1.4]" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!isCurrentTrack) loadAudioTrack(item, siblingAudios, true);
                    else toggleAudioPlay();
                  }}
                  className="h-9 px-4 rounded-[2px] flex items-center gap-2 font-mono-tech text-[11px] cursor-pointer"
                  style={{
                    backgroundColor: "var(--accent)",
                    color: "var(--accent-ink)",
                  }}
                >
                  {isCurrentTrack && deck.playing ? (
                    <>
                      <Pause className="w-3.5 h-3.5 stroke-[1.8]" />
                      <span>PAUSE</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5 stroke-[1.8]" />
                      <span>PLAY</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => skipAudio(5)}
                  className="w-8 h-8 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                  style={{ borderColor: "var(--rule)", color: "var(--ink-secondary)" }}
                  title="Forward 5s (Right)"
                >
                  <RotateCw className="w-3.5 h-3.5 stroke-[1.4]" />
                </button>
                <button
                  type="button"
                  onClick={goNext}
                  disabled={currentIdx < 0 || currentIdx >= siblingAudios.length - 1}
                  className="w-8 h-8 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] disabled:opacity-35 cursor-pointer"
                  style={{ borderColor: "var(--rule)", color: "var(--ink-secondary)" }}
                  title="Next track"
                >
                  <SkipForward className="w-3.5 h-3.5 stroke-[1.4]" />
                </button>
              </div>

              {/* Rate, Loop, A-B, Volume */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={cycleAudioRate}
                  className="h-7 px-2 rounded-[2px] border font-mono-tech text-[10px] hover:bg-[var(--bg-hover)] cursor-pointer"
                  style={{ borderColor: "var(--rule)", color: "var(--ink-secondary)" }}
                  title="Playback speed"
                >
                  {AUDIO_PLAYBACK_RATES[deck.rateIndex]}x
                </button>

                <button
                  type="button"
                  onClick={toggleAudioLoop}
                  className="w-7 h-7 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                  style={{
                    borderColor: deck.loop ? "var(--accent)" : "var(--rule)",
                    color: deck.loop ? "var(--accent)" : "var(--ink-muted)",
                  }}
                  title="Loop track (L)"
                >
                  <Repeat className="w-3.5 h-3.5 stroke-[1.4]" />
                </button>

                <div
                  className="flex items-center border rounded-[2px] overflow-hidden font-mono-tech text-[9.5px]"
                  style={{ borderColor: "var(--rule)" }}
                >
                  <button
                    type="button"
                    onClick={() => setAbPoint("a")}
                    className="h-7 px-2 hover:bg-[var(--bg-hover)] cursor-pointer"
                    style={{
                      color:
                        isCurrentTrack && deck.abLoop.a !== null
                          ? "var(--accent)"
                          : "var(--ink-muted)",
                    }}
                    title="Set A loop start ([)"
                  >
                    A{isCurrentTrack && deck.abLoop.a !== null ? ` ${formatAudioTime(deck.abLoop.a)}` : ""}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAbPoint("b")}
                    className="h-7 px-2 border-l hover:bg-[var(--bg-hover)] cursor-pointer"
                    style={{
                      borderColor: "var(--rule)",
                      color:
                        isCurrentTrack && deck.abLoop.b !== null
                          ? "var(--accent)"
                          : "var(--ink-muted)",
                    }}
                    title="Set B loop end (])"
                  >
                    B{isCurrentTrack && deck.abLoop.b !== null ? ` ${formatAudioTime(deck.abLoop.b)}` : ""}
                  </button>
                  {isCurrentTrack && (deck.abLoop.a !== null || deck.abLoop.b !== null) && (
                    <button
                      type="button"
                      onClick={() => setAbPoint("clear")}
                      className="h-7 px-1.5 border-l hover:bg-[var(--bg-hover)] cursor-pointer"
                      style={{ borderColor: "var(--rule)", color: "var(--ink-faint)" }}
                      title="Clear A-B loop (\)"
                    >
                      ×
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={toggleAudioMute}
                  className="w-7 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                  style={{ color: "var(--ink-muted)" }}
                  title="Mute (M)"
                >
                  {deck.muted || deck.volume === 0 ? (
                    <VolumeX className="w-3.5 h-3.5 stroke-[1.4]" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5 stroke-[1.4]" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={deck.muted ? 0 : deck.volume}
                  onChange={(e) => setAudioVolume(Number(e.target.value))}
                  className="w-20 accent-[var(--accent)] cursor-pointer"
                  aria-label="Volume"
                />
              </div>
            </div>

            {/* Keyboard Hints */}
            <div
              className="pt-3 border-t flex flex-wrap items-center justify-between gap-2 font-mono-tech text-[9.5px]"
              style={{ borderColor: "var(--rule)", color: "var(--ink-faint)" }}
            >
              <span>SPACE play · ←/→ ±5s · [ / ] A-B loop · L loop · M mute</span>
              <button
                type="button"
                onClick={toggleAudioAutoAdvance}
                className="cursor-pointer hover:underline"
                style={{ color: deck.autoAdvance ? "var(--accent)" : "var(--ink-faint)" }}
              >
                AUTO-NEXT: {deck.autoAdvance ? "ON" : "OFF"}
              </button>
            </div>
          </div>
        </div>

        {/* Right: Sibling Folder Audio Queue */}
        {siblingAudios.length > 1 && (
          <aside
            className="w-[240px] shrink-0 border-l flex flex-col min-h-0"
            style={{
              borderColor: "var(--rule)",
              backgroundColor: "var(--bg-surface)",
            }}
          >
            <div
              className="h-9 px-3 border-b flex items-center justify-between font-mono-tech text-[9.5px] tracking-[0.14em]"
              style={{ borderColor: "var(--rule)", color: "var(--ink-faint)" }}
            >
              <span className="flex items-center gap-1.5">
                <ListMusic className="w-3 h-3 stroke-[1.4]" />
                FOLDER QUEUE
              </span>
              <span>{siblingAudios.length}</span>
            </div>
            <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
              {siblingAudios.map((track, idx) => {
                const active = track.id === item.id;
                return (
                  <button
                    key={track.id}
                    type="button"
                    onClick={() => {
                      loadAudioTrack(track, siblingAudios, true);
                      onSelectAudio(track);
                    }}
                    className="w-full px-2 py-1.5 rounded-[2px] text-left flex items-center gap-2 hover:bg-[var(--bg-hover)] cursor-pointer"
                    style={{
                      backgroundColor: active ? "var(--bg-active)" : "transparent",
                      color: active ? "var(--ink-primary)" : "var(--ink-secondary)",
                    }}
                  >
                    <span
                      className="font-mono-tech text-[9.5px] w-4 shrink-0"
                      style={{ color: active ? "var(--accent)" : "var(--ink-faint)" }}
                    >
                      {String(idx + 1).padStart(2, "0")}
                    </span>
                    <span className="text-[11.5px] truncate flex-1">{track.name}</span>
                  </button>
                );
              })}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
