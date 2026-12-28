import type { RefObject } from "react";
import {
  AlertTriangle,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { WorkspaceItem } from "../../../core/types";
import { Slider } from "../../../core/ui";
import {
  AUDIO_PLAYBACK_RATES,
  cycleAudioRate,
  formatAudioTime,
  loadAudioTrack,
  setAbPoint,
  setAudioVolume,
  skipAudio,
  toggleAudioAutoAdvance,
  toggleAudioLoop,
  toggleAudioMute,
  toggleAudioPlay,
  type AudioDeckState,
} from "../store";

interface AudioProgressControlsProps {
  item: WorkspaceItem;
  siblingAudios: WorkspaceItem[];
  deck: AudioDeckState;
  isCurrentTrack: boolean;
  currentIdx: number;
  progressPct: number;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  scrubberRef: RefObject<HTMLDivElement | null>;
  onScrub: (e: React.MouseEvent<HTMLDivElement>) => void;
  onGoPrev: () => void;
  onGoNext: () => void;
}

export function AudioProgressControls({
  item,
  siblingAudios,
  deck,
  isCurrentTrack,
  currentIdx,
  progressPct,
  canvasRef,
  scrubberRef,
  onScrub,
  onGoPrev,
  onGoNext,
}: AudioProgressControlsProps) {
  return (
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
        onClick={onScrub}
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
            onClick={onGoPrev}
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
            onClick={onGoNext}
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
          <Slider
            min={0}
            max={1}
            step={0.02}
            value={deck.muted ? 0 : deck.volume}
            onChange={(e) => setAudioVolume(Number(e.target.value))}
            className="w-20"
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
  );
}
