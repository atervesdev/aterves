import { useSyncExternalStore } from "react";
import { Music, Pause, Play, Volume2, VolumeX, X } from "lucide-react";
import type { WorkspaceItem } from "../../core/types";
import {
  formatAudioTime,
  getAudioDeckState,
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
      className="px-3 py-1.5 border rounded-[3px] backdrop-blur-xl flex items-center gap-2.5 font-mono-tech text-[10px] max-w-[360px]"
      style={{
        backgroundColor: "var(--bg-glass)",
        borderColor: deck.playing ? "var(--accent)" : "var(--rule-strong)",
      }}
    >
      <Music
        className={`w-3 h-3 stroke-[1.45] shrink-0 ${deck.playing ? "animate-pulse" : ""}`}
        style={{ color: "var(--accent)" }}
      />

      <button
        type="button"
        onClick={() => onOpenTrack(deck.track!)}
        className="truncate max-w-[130px] text-left hover:underline cursor-pointer"
        style={{ color: "var(--ink-primary)" }}
        title={`Open ${deck.track.name}`}
      >
        {deck.track.name}
      </button>

      <div
        className="w-16 h-[2px] overflow-hidden shrink-0"
        style={{ backgroundColor: "var(--rule-strong)" }}
      >
        <div
          className="h-full transition-all duration-150"
          style={{ width: `${pct}%`, backgroundColor: "var(--accent)" }}
        />
      </div>

      <span className="shrink-0 tabular-nums" style={{ color: "var(--ink-muted)" }}>
        {formatAudioTime(deck.currentTime)}
      </span>

      <button
        type="button"
        onClick={toggleAudioPlay}
        className="w-5 h-5 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
        style={{ color: "var(--accent)" }}
        title={deck.playing ? "Pause" : "Play"}
      >
        {deck.playing ? (
          <Pause className="w-3 h-3 stroke-[1.7]" />
        ) : (
          <Play className="w-3 h-3 stroke-[1.7]" />
        )}
      </button>

      <button
        type="button"
        onClick={toggleAudioMute}
        className="w-5 h-5 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
        style={{ color: "var(--ink-muted)" }}
        title="Mute"
      >
        {deck.muted ? (
          <VolumeX className="w-3 h-3 stroke-[1.5]" />
        ) : (
          <Volume2 className="w-3 h-3 stroke-[1.5]" />
        )}
      </button>

      <button
        type="button"
        onClick={stopAndCloseAudioDeck}
        className="w-5 h-5 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
        style={{ color: "var(--ink-faint)" }}
        title="Stop audio deck"
      >
        <X className="w-3 h-3 stroke-[1.5]" />
      </button>
    </div>
  );
}
