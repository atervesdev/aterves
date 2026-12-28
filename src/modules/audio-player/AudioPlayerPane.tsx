import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import {
  ArrowLeft,
  ExternalLink,
  Music,
  PanelRight,
  Scissors,
  Sliders,
} from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import type { WorkspaceItem } from "../../core/types";
import { AudioPlaylistOrMeta } from "./components/AudioPlaylistOrMeta";
import { AudioProgressControls } from "./components/AudioProgressControls";
import {
  getAudioAnalyser,
  getAudioDeckState,
  loadAudioTrack,
  seekAudio,
  setAbPoint,
  skipAudio,
  subscribeAudioDeck,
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

      ctx.fillStyle = ruleStrong;
      ctx.fillRect(0, midY - 0.5, w, 1);

      for (let i = 0; i < bars; i++) {
        const ratio = i / bars;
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
        <div className="flex-1 flex flex-col items-center justify-center p-8 overflow-y-auto">
          <AudioProgressControls
            item={item}
            siblingAudios={siblingAudios}
            deck={deck}
            isCurrentTrack={isCurrentTrack}
            currentIdx={currentIdx}
            progressPct={progressPct}
            canvasRef={canvasRef}
            scrubberRef={scrubberRef}
            onScrub={handleScrub}
            onGoPrev={goPrev}
            onGoNext={goNext}
          />
        </div>

        <AudioPlaylistOrMeta
          item={item}
          siblingAudios={siblingAudios}
          onSelectAudio={onSelectAudio}
        />
      </div>
    </div>
  );
}
