import { Captions, Check } from "lucide-react";
import type { WorkspaceItem } from "../../../core/types";
import type { VideoSubtitleStream } from "../../../core/mediaApi";
import {
  formatSubtitleTrackLabel,
  PLAYBACK_RATES,
  type ActiveSubtitleSource,
  type OpenMenu,
} from "../videoHelpers";

interface SpeedPopoverProps {
  kind: "speed";
  openMenu: OpenMenu;
  rateIndex: number;
  playbackRate: number;
  onToggleMenu: (menu: OpenMenu) => void;
  onSelectRate: (index: number) => void;
}

interface SubtitlesPopoverProps {
  kind: "subtitles";
  openMenu: OpenMenu;
  subtitlesActive: boolean;
  activeSubtitleSource: ActiveSubtitleSource;
  externalSubtitleMatch: WorkspaceItem | null;
  embeddedSubtitleStreams: VideoSubtitleStream[];
  subtitleStatus: string;
  onToggleMenu: (menu: OpenMenu) => void;
  onSelectSubtitle: (source: ActiveSubtitleSource) => void;
}

export type VideoTrackPopoverProps = SpeedPopoverProps | SubtitlesPopoverProps;

export function VideoTrackPopover(props: VideoTrackPopoverProps) {
  if (props.kind === "speed") {
    const { openMenu, rateIndex, playbackRate, onToggleMenu, onSelectRate } = props;
    const isOpen = openMenu === "speed";

    return (
      <div className="relative" data-player-menu>
        <button
          type="button"
          onClick={() => onToggleMenu(isOpen ? null : "speed")}
          className="h-9 px-2.5 rounded-[var(--ui-radius)] font-mono-tech text-[13px] hover:bg-white/12 transition-colors cursor-pointer"
          style={{
            color:
              playbackRate !== 1 ? "var(--accent)" : "rgba(255,255,255,0.85)",
          }}
          title="Playback speed ([ / ])"
        >
          {playbackRate}x
        </button>

        {isOpen && (
          <div className="absolute right-0 bottom-11 w-28 py-1 rounded-[var(--ui-radius)] border border-white/15 bg-[#101013]/95 backdrop-blur-xl shadow-2xl z-30">
            <div className="px-2.5 py-1 text-[9.5px] font-mono-tech uppercase tracking-wider text-white/45 border-b border-white/10">
              Speed
            </div>
            {PLAYBACK_RATES.map((rate, idx) => {
              const active = idx === rateIndex;
              return (
                <button
                  key={rate}
                  type="button"
                  onClick={() => {
                    onSelectRate(idx);
                    onToggleMenu(null);
                  }}
                  className="w-full px-2.5 py-1.5 text-left font-mono-tech text-[11px] flex items-center justify-between hover:bg-white/10 transition-colors cursor-pointer"
                  style={{
                    color: active ? "var(--accent)" : "rgba(255,255,255,0.88)",
                  }}
                >
                  <span>{rate}x</span>
                  {active && <Check className="w-3 h-3 stroke-[1.8]" />}
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  const {
    openMenu,
    subtitlesActive,
    activeSubtitleSource,
    externalSubtitleMatch,
    embeddedSubtitleStreams,
    subtitleStatus,
    onToggleMenu,
    onSelectSubtitle,
  } = props;
  const isOpen = openMenu === "subtitles";

  return (
    <div className="relative" data-player-menu>
      <button
        type="button"
        onClick={() => onToggleMenu(isOpen ? null : "subtitles")}
        className="relative w-10 h-10 rounded-[var(--ui-radius)] flex items-center justify-center hover:bg-white/12 transition-colors cursor-pointer"
        style={{
          color: subtitlesActive ? "var(--accent)" : "rgba(255,255,255,0.82)",
        }}
        title="Subtitles"
        aria-label="Subtitles"
      >
        <Captions className="w-6 h-6 stroke-[1.6]" />
        {subtitlesActive && (
          <span
            className="absolute bottom-1.5 left-1/2 -translate-x-1/2 w-4 h-[2px] rounded-full"
            style={{ backgroundColor: "var(--accent)" }}
          />
        )}
      </button>

      {isOpen && (
        <div className="absolute right-0 bottom-11 w-56 py-1 rounded-[var(--ui-radius)] border border-white/15 bg-[#101013]/95 backdrop-blur-xl shadow-2xl z-30">
          <div className="px-3 py-1.5 text-[9.5px] font-mono-tech uppercase tracking-wider text-white/45 border-b border-white/10">
            Subtitles
          </div>

          <button
            type="button"
            onClick={() => {
              onSelectSubtitle("off");
              onToggleMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left text-[11.5px] font-light flex items-center justify-between hover:bg-white/10 transition-colors cursor-pointer"
            style={{
              color:
                activeSubtitleSource === "off"
                  ? "var(--accent)"
                  : "rgba(255,255,255,0.88)",
            }}
          >
            <span>Off</span>
            {activeSubtitleSource === "off" && (
              <Check className="w-3 h-3 stroke-[1.8]" />
            )}
          </button>

          {externalSubtitleMatch && (
            <button
              type="button"
              onClick={() => {
                onSelectSubtitle("external");
                onToggleMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left text-[11.5px] font-light flex items-center justify-between gap-2 hover:bg-white/10 transition-colors cursor-pointer"
              style={{
                color:
                  activeSubtitleSource === "external"
                    ? "var(--accent)"
                    : "rgba(255,255,255,0.88)",
              }}
            >
              <span className="truncate">{externalSubtitleMatch.name}</span>
              {activeSubtitleSource === "external" && (
                <Check className="w-3 h-3 stroke-[1.8] shrink-0" />
              )}
            </button>
          )}

          {embeddedSubtitleStreams.map((track) => {
            const active = activeSubtitleSource === track.streamIndex;
            return (
              <button
                key={track.streamIndex}
                type="button"
                onClick={() => {
                  onSelectSubtitle(track.streamIndex);
                  onToggleMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left text-[11.5px] font-light flex items-center justify-between gap-2 hover:bg-white/10 transition-colors cursor-pointer"
                style={{
                  color: active ? "var(--accent)" : "rgba(255,255,255,0.88)",
                }}
              >
                <span className="truncate">{formatSubtitleTrackLabel(track)}</span>
                {active && <Check className="w-3 h-3 stroke-[1.8] shrink-0" />}
              </button>
            );
          })}

          {subtitleStatus && (
            <div className="px-3 py-1.5 border-t border-white/10 text-[10px] text-white/55">
              {subtitleStatus}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
