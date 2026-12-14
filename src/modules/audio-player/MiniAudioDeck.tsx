import { useSyncExternalStore } from "react";
import { Music, Pause, Play, Volume2, VolumeX, X } from "lucide-react";
import type { WorkspaceItem } from "../../core/types";
import {
  formatAudioTime,
  getAudioDeckState,
  seekAudio,
  stopAndCloseAudioDeck,
  subscribeAudioDeck,
  toggleAudioMute,
  toggleAudioPlay,
} from "./store";

interface MiniAudioDeckProps {
  /** Hide when the user is already viewing this audio track in the active editor tab */
  activeEditingPath?: string | null;
  onOpenTrack: (item: WorkspaceItem) => void;
}

export function MiniAudioDeck({ activeEditingPath, onOpenTrack }: MiniAudioDeckProps) {
  const deck = useSyncExternalStore(subscribeAudioDeck, getAudioDeckState);

  if (!deck.track) return null;
  if (activeEditingPath && activeEditingPath === deck.track.path) return null;

  const pct = deck.duration > 0 ? Math.min(100, (deck.currentTime / deck.duration) * 100) : 0;

  return (
    <div
      className="h-[30px] shrink-0 px-3 border-t flex items-center gap-2.5 font-mono-tech text-[10px] select-none z-30"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: deck.playing ? "var(--rule-strong)" : "var(--rule)",
      }}
    >
      {/* Play / Pause */}
      <button
        type="button"
        onClick={toggleAudioPlay}
        className="w-5 h-5 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
        style={{ color: "var(--accent)" }}
        title={deck.playing ? "Pause" : "Play"}
        aria-label={deck.playing ? "Pause audio" : "Play audio"}
      >
        {deck.playing ? (
          <Pause className="w-3 h-3 stroke-[1.75]" />
        ) : (
          <Play className="w-3 h-3 stroke-[1.75]" />
        )}
      </button>

      {/* Track info */}
      <div className="flex items-center gap-1.5 min-w-0 max-w-[260px]">
        <Music
          className={`w-3 h-3 stroke-[1.4] shrink-0 ${deck.playing ? "animate-pulse" : ""}`}
          style={{ color: deck.playing ? "var(--accent)" : "var(--ink-faint)" }}
        />
        <button
          type="button"
          onClick={() => onOpenTrack(deck.track!)}
          className="truncate text-left hover:underline cursor-pointer"
          style={{ color: "var(--ink-primary)" }}
          title={`Open ${deck.track.name}`}
        >
          {deck.track.name}
        </button>
        {deck.track.ext && (
          <span
            className="text-[8.5px] uppercase px-1 rounded-[2px] shrink-0"
            style={{ backgroundColor: "var(--bg-active)", color: "var(--ink-muted)" }}
          >
            {deck.track.ext}
          </span>
        )}
      </div>

      {/* Clickable compact scrub bar */}
      <div
        role="slider"
        aria-label="Audio progress"
        aria-valuemin={0}
        aria-valuemax={Math.round(deck.duration)}
        aria-valuenow={Math.round(deck.currentTime)}
        onClick={(e) => {
          if (deck.duration <= 0) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
          seekAudio(ratio * deck.duration);
        }}
        className="flex-1 h-4 flex items-center cursor-pointer group min-w-[80px]"
      >
        <div
          className="w-full h-[2px] group-hover:h-[3px] transition-all overflow-hidden rounded-[1px]"
          style={{ backgroundColor: "var(--rule-strong)" }}
        >
          <div
            className="h-full transition-[width] duration-100"
            style={{ width: `${pct}%`, backgroundColor: "var(--accent)" }}
          />
        </div>
      </div>

      {/* Time readout */}
      <span className="shrink-0 tabular-nums text-[9.5px]" style={{ color: "var(--ink-muted)" }}>
        {formatAudioTime(deck.currentTime)}
        <span style={{ color: "var(--ink-faint)" }}> / {formatAudioTime(deck.duration)}</span>
      </span>

      {/* Mute */}
      <button
        type="button"
        onClick={toggleAudioMute}
        className="w-5 h-5 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
        style={{ color: deck.muted ? "var(--accent)" : "var(--ink-muted)" }}
        title={deck.muted ? "Unmute" : "Mute"}
        aria-label={deck.muted ? "Unmute audio" : "Mute audio"}
      >
        {deck.muted ? (
          <VolumeX className="w-3 h-3 stroke-[1.5]" />
        ) : (
          <Volume2 className="w-3 h-3 stroke-[1.5]" />
        )}
      </button>

      {/* Close */}
      <button
        type="button"
        onClick={stopAndCloseAudioDeck}
        className="w-5 h-5 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
        style={{ color: "var(--ink-muted)" }}
        title="Close audio bar"
        aria-label="Close audio bar"
      >
        <X className="w-3 h-3 stroke-[1.5]" />
      </button>
    </div>
  );
}
