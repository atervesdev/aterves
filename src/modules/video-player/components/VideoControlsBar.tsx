import type { PointerEvent as ReactPointerEvent, RefObject } from "react";
import {
  Camera,
  Check,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Repeat,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { WorkspaceItem } from "../../../core/types";
import type { VideoSubtitleStream } from "../../../core/mediaApi";
import {
  formatTime,
  type ActiveSubtitleSource,
  type OpenMenu,
} from "../videoHelpers";
import { VideoTrackPopover } from "./VideoTrackPopover";

interface VideoControlsBarProps {
  showOverlay: boolean;
  scrubberRef: RefObject<HTMLDivElement | null>;
  volumeBarRef: RefObject<HTMLDivElement | null>;
  playing: boolean;
  currentTime: number;
  duration: number;
  progressPct: number;
  bufferedPct: number;
  effectiveVolume: number;
  loop: boolean;
  rateIndex: number;
  playbackRate: number;
  isFullscreen: boolean;
  canCapture: boolean;
  capturedOk: boolean;
  hoverSeek: { ratio: number; time: number } | null;
  isScrubbing: boolean;
  openMenu: OpenMenu;
  hasAnySubtitles: boolean;
  subtitlesActive: boolean;
  activeSubtitleSource: ActiveSubtitleSource;
  externalSubtitleMatch: WorkspaceItem | null;
  embeddedSubtitleStreams: VideoSubtitleStream[];
  subtitleStatus: string;
  onScrubberPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onScrubberPointerMove: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onScrubberPointerLeave: () => void;
  onVolumePointerDown: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onTogglePlay: () => void;
  onToggleMute: () => void;
  onStepFrame: (dir: -1 | 1) => void;
  onToggleMenu: (menu: OpenMenu) => void;
  onSelectRate: (index: number) => void;
  onCaptureFrame: () => void;
  onToggleLoop: () => void;
  onSelectSubtitle: (source: ActiveSubtitleSource) => void;
  onToggleFullscreen: () => void;
}

export function VideoControlsBar({
  showOverlay,
  scrubberRef,
  volumeBarRef,
  playing,
  currentTime,
  duration,
  progressPct,
  bufferedPct,
  effectiveVolume,
  loop,
  rateIndex,
  playbackRate,
  isFullscreen,
  canCapture,
  capturedOk,
  hoverSeek,
  isScrubbing,
  openMenu,
  hasAnySubtitles,
  subtitlesActive,
  activeSubtitleSource,
  externalSubtitleMatch,
  embeddedSubtitleStreams,
  subtitleStatus,
  onScrubberPointerDown,
  onScrubberPointerMove,
  onScrubberPointerLeave,
  onVolumePointerDown,
  onTogglePlay,
  onToggleMute,
  onStepFrame,
  onToggleMenu,
  onSelectRate,
  onCaptureFrame,
  onToggleLoop,
  onSelectSubtitle,
  onToggleFullscreen,
}: VideoControlsBarProps) {
  return (
    <footer
      className={`absolute inset-x-0 bottom-0 z-20 px-4 pt-10 pb-3.5 transition-opacity duration-300 ${
        showOverlay ? "opacity-100" : "opacity-0 pointer-events-none"
      }`}
      style={{
        background:
          "linear-gradient(to top, rgba(7, 7, 9, 0.9) 0%, rgba(7, 7, 9, 0.56) 55%, transparent 100%)",
      }}
    >
      {/* Time Scrubber */}
      <div
        ref={scrubberRef}
        onPointerDown={onScrubberPointerDown}
        onPointerMove={onScrubberPointerMove}
        onPointerLeave={onScrubberPointerLeave}
        className="relative h-5 flex items-center cursor-pointer group/scrubber"
      >
        {hoverSeek && (
          <div
            className="absolute -top-7 -translate-x-1/2 px-2 py-0.5 rounded-[var(--ui-radius)] font-mono-tech text-[10px] pointer-events-none border border-white/15 bg-[#0c0c0e]/90 backdrop-blur-md text-white shadow-lg"
            style={{ left: `${hoverSeek.ratio * 100}%` }}
          >
            {formatTime(hoverSeek.time)}
          </div>
        )}

        <div className="w-full h-[3px] group-hover/scrubber:h-[5px] transition-all duration-150 rounded-full relative overflow-hidden bg-white/20">
          <div
            className="absolute inset-y-0 left-0 bg-white/30"
            style={{ width: `${bufferedPct}%` }}
          />
          <div
            className="absolute inset-y-0 left-0"
            style={{
              width: `${progressPct}%`,
              backgroundColor: "var(--accent)",
            }}
          />
        </div>

        <div
          className={`absolute w-3 h-3 rounded-full -translate-x-1/2 transition-transform duration-150 pointer-events-none shadow-md ${
            isScrubbing
              ? "scale-100"
              : "scale-0 group-hover/scrubber:scale-100"
          }`}
          style={{
            left: `${progressPct}%`,
            backgroundColor: "var(--accent)",
            boxShadow: "0 0 0 2px rgba(255,255,255,0.22)",
          }}
        />
      </div>

      {/* Controls Row */}
      <div className="flex items-center justify-between gap-3 pt-1">
        {/* Left Group: Play/Pause, Volume, Timecode */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onTogglePlay}
            className="w-10 h-10 rounded-[var(--ui-radius)] flex items-center justify-center text-white hover:bg-white/12 transition-colors cursor-pointer"
            title="Play / Pause (Space)"
          >
            {playing ? (
              <Pause className="w-6 h-6 fill-current stroke-[1.5]" />
            ) : (
              <Play className="w-6 h-6 ml-0.5 fill-current stroke-[1.5]" />
            )}
          </button>

          {/* Volume Control */}
          <div className="flex items-center gap-2 group/vol">
            <button
              type="button"
              onClick={onToggleMute}
              className="w-10 h-10 rounded-[var(--ui-radius)] flex items-center justify-center text-white/85 hover:text-white hover:bg-white/12 transition-colors cursor-pointer"
              title="Mute / Unmute (M)"
            >
              {effectiveVolume === 0 ? (
                <VolumeX className="w-6 h-6 stroke-[1.6]" />
              ) : (
                <Volume2 className="w-6 h-6 stroke-[1.6]" />
              )}
            </button>

            <div
              ref={volumeBarRef}
              onPointerDown={onVolumePointerDown}
              role="slider"
              aria-label="Volume"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(effectiveVolume * 100)}
              tabIndex={0}
              className="w-20 h-6 flex items-center cursor-pointer"
            >
              <div className="w-full h-[3px] group-hover/vol:h-[4px] transition-all rounded-full bg-white/25 relative overflow-visible">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${effectiveVolume * 100}%`,
                    backgroundColor: "var(--accent)",
                  }}
                />
                <div
                  className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-white shadow opacity-0 group-hover/vol:opacity-100 transition-opacity pointer-events-none"
                  style={{ left: `${effectiveVolume * 100}%` }}
                />
              </div>
            </div>
          </div>

          {/* Timecode */}
          <div className="ml-1 font-mono-tech text-[12.5px] font-light tabular-nums text-white/90">
            <span>{formatTime(currentTime)}</span>
            <span className="mx-1 text-white/40">/</span>
            <span className="text-white/60">{formatTime(duration)}</span>
          </div>
        </div>

        {/* Right Group: Frame step, Speed menu, Frame capture, Loop, Subtitles, Fullscreen */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onStepFrame(-1)}
            className="w-9 h-9 rounded-[var(--ui-radius)] flex items-center justify-center text-white/75 hover:text-white hover:bg-white/12 transition-colors cursor-pointer"
            title="Previous frame (,)"
          >
            <SkipBack className="w-5 h-5 stroke-[1.6]" />
          </button>

          <button
            type="button"
            onClick={() => onStepFrame(1)}
            className="w-9 h-9 rounded-[var(--ui-radius)] flex items-center justify-center text-white/75 hover:text-white hover:bg-white/12 transition-colors cursor-pointer"
            title="Next frame (.)"
          >
            <SkipForward className="w-5 h-5 stroke-[1.6]" />
          </button>

          <VideoTrackPopover
            kind="speed"
            openMenu={openMenu}
            rateIndex={rateIndex}
            playbackRate={playbackRate}
            onToggleMenu={onToggleMenu}
            onSelectRate={onSelectRate}
          />

          <button
            type="button"
            disabled={!canCapture}
            onClick={onCaptureFrame}
            className="w-10 h-10 rounded-[var(--ui-radius)] flex items-center justify-center hover:bg-white/12 transition-colors cursor-pointer disabled:opacity-40 disabled:pointer-events-none"
            style={{
              color: capturedOk ? "var(--accent)" : "rgba(255,255,255,0.82)",
            }}
            aria-label="Save current frame as PNG"
            title="Save current frame as PNG next to video"
          >
            {capturedOk ? (
              <Check className="w-6 h-6 stroke-[1.8]" />
            ) : (
              <Camera className="w-6 h-6 stroke-[1.6]" />
            )}
          </button>

          <button
            type="button"
            onClick={onToggleLoop}
            className="w-10 h-10 rounded-[var(--ui-radius)] flex items-center justify-center hover:bg-white/12 transition-colors cursor-pointer"
            style={{
              color: loop ? "var(--accent)" : "rgba(255,255,255,0.78)",
            }}
            title="Toggle loop"
          >
            <Repeat className="w-[22px] h-[22px] stroke-[1.6]" />
          </button>

          {hasAnySubtitles && (
            <VideoTrackPopover
              kind="subtitles"
              openMenu={openMenu}
              subtitlesActive={subtitlesActive}
              activeSubtitleSource={activeSubtitleSource}
              externalSubtitleMatch={externalSubtitleMatch}
              embeddedSubtitleStreams={embeddedSubtitleStreams}
              subtitleStatus={subtitleStatus}
              onToggleMenu={onToggleMenu}
              onSelectSubtitle={onSelectSubtitle}
            />
          )}

          <button
            type="button"
            onClick={onToggleFullscreen}
            className="w-10 h-10 rounded-[var(--ui-radius)] flex items-center justify-center text-white/85 hover:text-white hover:bg-white/12 transition-colors cursor-pointer"
            title="Fullscreen (F)"
          >
            {isFullscreen ? (
              <Minimize2 className="w-6 h-6 stroke-[1.6]" />
            ) : (
              <Maximize2 className="w-6 h-6 stroke-[1.6]" />
            )}
          </button>
        </div>
      </div>
    </footer>
  );
}
