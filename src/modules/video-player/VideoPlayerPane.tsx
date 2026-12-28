import {
  AlertTriangle,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Film,
  Play,
  Scissors,
  Sliders,
} from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import type { WorkspaceItem } from "../../core/types";
import { VideoControlsBar } from "./components/VideoControlsBar";
import { useVideoPlayback } from "./hooks/useVideoPlayback";
import { useVideoSubtitles } from "./hooks/useVideoSubtitles";

interface VideoPlayerPaneProps {
  t: Dictionary;
  item: WorkspaceItem;
  siblingVideos: WorkspaceItem[];
  inspectorOpen: boolean;
  onToggleInspector: () => void;
  onSelectVideo: (item: WorkspaceItem) => void;
  onClose: () => void;
  onOpenExternal: (path: string) => void;
  onOpenMediaStudio: (item: WorkspaceItem) => void;
  onQuickCompress: (item: WorkspaceItem) => void;
  onConvertMp4: (item: WorkspaceItem) => void;
  onFrameCaptured: () => void;
  isActive?: boolean;
  subtitleFiles?: WorkspaceItem[];
}

export function VideoPlayerPane({
  t,
  item,
  siblingVideos,
  onSelectVideo,
  onClose,
  onOpenExternal,
  onOpenMediaStudio,
  onQuickCompress,
  onConvertMp4,
  onFrameCaptured,
  isActive = true,
  subtitleFiles = [],
}: VideoPlayerPaneProps) {
  const player = useVideoPlayback({
    item,
    siblingVideos,
    onSelectVideo,
    onFrameCaptured,
    isActive,
  });

  const subs = useVideoSubtitles({
    itemId: item.id,
    itemPath: item.path,
    itemRelPath: item.relPath,
    subtitleFiles,
    videoRef: player.videoRef,
  });

  return (
    <main
      ref={player.stageRef}
      data-hide-cursor={!player.showOverlay ? "true" : undefined}
      onPointerMove={player.wakeControls}
      onPointerDown={player.wakeControls}
      onPointerLeave={player.handleStagePointerLeave}
      style={{ cursor: !player.showOverlay ? "none" : undefined }}
      className={`relative flex-1 min-w-0 h-full overflow-hidden select-none bg-[#070709] ${
        !player.showOverlay ? "cursor-none" : ""
      }`}
    >
      {/* Full-Bleed Video Stage */}
      <div className="w-full h-full flex items-center justify-center">
        {!player.loadError && player.srcUrl ? (
          <>
            <video
              key={player.srcUrl}
              ref={player.videoRef}
              src={player.srcUrl}
              playsInline
              preload="auto"
              onClick={player.togglePlay}
              onDoubleClick={player.toggleFullscreen}
              onPlay={() => player.setPlaying(true)}
              onPause={() => player.setPlaying(false)}
              onEnded={() => player.setPlaying(false)}
              onLoadedMetadata={player.handleLoadedMetadata}
              onTimeUpdate={player.handleTimeUpdate}
              onProgress={player.handleProgress}
              onError={player.handleVideoError}
              style={{ cursor: !player.showOverlay ? "none" : undefined }}
              className={`w-full h-full object-contain ${
                !player.showOverlay ? "cursor-none" : "cursor-pointer"
              }`}
            >
              {subs.subtitlesActive && subs.subtitleUrl && (
                <track
                  kind="subtitles"
                  src={subs.subtitleUrl}
                  srcLang="en"
                  label="Subtitles"
                  default
                />
              )}
            </video>

            {/* Transparent hit-test overlay when controls are hidden so WebView2 refreshes cursor: none */}
            {!player.showOverlay && (
              <div
                aria-hidden="true"
                onClick={player.togglePlay}
                onDoubleClick={player.toggleFullscreen}
                className="absolute inset-0 z-10 cursor-none"
                style={{ cursor: "none" }}
              />
            )}

            {/* Center Play Button when paused */}
            {!player.playing && (
              <button
                type="button"
                onClick={player.togglePlay}
                aria-label="Play video"
                className="absolute w-20 h-20 rounded-full flex items-center justify-center backdrop-blur-xl border border-white/20 bg-black/45 text-white shadow-2xl transition-all duration-200 hover:scale-105 hover:bg-black/60 cursor-pointer"
              >
                <Play className="w-9 h-9 ml-1 fill-current stroke-[1.4]" />
              </button>
            )}
          </>
        ) : (
          /* Unsupported codec / preview fallback */
          <div
            className="max-w-md mx-6 p-6 rounded-[var(--ui-radius)] border text-center space-y-4"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--rule-strong)",
            }}
          >
            <div className="flex justify-center">
              <div
                className="w-10 h-10 rounded-[var(--ui-radius)] flex items-center justify-center border"
                style={{
                  borderColor: "var(--rule)",
                  backgroundColor: "var(--bg-elevated)",
                  color: "var(--accent)",
                }}
              >
                <AlertTriangle className="w-5 h-5 stroke-[1.4]" />
              </div>
            </div>

            <div className="space-y-1.5">
              <div
                className="text-[13.5px] font-normal"
                style={{ color: "var(--ink-primary)" }}
              >
                Cannot play this video natively
              </div>
              <p
                className="text-[11.5px] font-light leading-relaxed"
                style={{ color: "var(--ink-muted)" }}
              >
                {player.loadError ||
                  "Video playback requires the Tauri desktop runtime."}
              </p>
              {item.media && (
                <div
                  className="pt-1 font-mono-tech text-[10px] flex items-center justify-center gap-2"
                  style={{ color: "var(--ink-faint)" }}
                >
                  {item.media.codec && <span>{item.media.codec}</span>}
                  {item.media.resolution && <span>· {item.media.resolution}</span>}
                  {item.media.duration && <span>· {item.media.duration}</span>}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => onConvertMp4(item)}
                className="h-8 px-3 rounded-[var(--ui-radius)] text-[11.5px] font-normal flex items-center gap-1.5 cursor-pointer"
                style={{
                  backgroundColor: "var(--ink-primary)",
                  color: "var(--bg-canvas)",
                }}
              >
                <Film className="w-3.5 h-3.5 stroke-[1.4]" />
                <span>Convert to MP4 (H.264)</span>
              </button>

              <button
                type="button"
                onClick={() => onOpenMediaStudio(item)}
                className="h-8 px-3 rounded-[var(--ui-radius)] border text-[11.5px] font-light flex items-center gap-1.5 hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{
                  borderColor: "var(--rule-strong)",
                  color: "var(--ink-primary)",
                }}
              >
                <Sliders className="w-3.5 h-3.5 stroke-[1.4]" />
                <span>FFmpeg Studio</span>
              </button>

              <button
                type="button"
                onClick={() => onOpenExternal(item.path)}
                className="h-8 px-3 rounded-[var(--ui-radius)] border text-[11.5px] font-light flex items-center gap-1.5 hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{
                  borderColor: "var(--rule)",
                  color: "var(--ink-secondary)",
                }}
              >
                <ExternalLink className="w-3.5 h-3.5 stroke-[1.4]" />
                <span>Open External</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Top Vidstack-Style Floating Header */}
      <header
        className={`absolute inset-x-0 top-0 z-20 px-4 pt-3 pb-7 flex items-center justify-between gap-3 transition-opacity duration-300 ${
          player.showOverlay ? "opacity-100" : "opacity-0 pointer-events-none"
        }`}
        style={{
          background:
            "linear-gradient(to bottom, rgba(7, 7, 9, 0.84) 0%, rgba(7, 7, 9, 0.45) 58%, transparent 100%)",
        }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-3 rounded-[var(--ui-radius)] bg-white/[0.08] hover:bg-white/[0.16] border border-white/[0.12] backdrop-blur-md flex items-center gap-1.5 text-[12.5px] font-light text-white/90 transition-colors cursor-pointer shrink-0"
            title="Back to Explorer (Esc)"
          >
            <ArrowLeft className="w-[18px] h-[18px] stroke-[1.6]" />
            <span>Back</span>
          </button>

          <div className="flex items-center gap-2 min-w-0 pl-1">
            <Film
              className="w-[18px] h-[18px] stroke-[1.5] shrink-0"
              style={{ color: "var(--accent)" }}
            />
            <span
              className="text-[13.5px] font-light text-white/95 truncate"
              title={item.path}
            >
              {item.name}
            </span>
            <span className="font-mono-tech text-[10px] uppercase px-1.5 py-[1px] rounded-[var(--ui-radius)] bg-white/[0.09] border border-white/[0.12] text-white/75 shrink-0">
              {item.ext}
            </span>
            {(player.videoSize || item.media?.resolution) && (
              <span className="hidden md:inline font-mono-tech text-[10.5px] text-white/50 shrink-0">
                {player.videoSize
                  ? `${player.videoSize.w}×${player.videoSize.h}`
                  : item.media?.resolution}
              </span>
            )}
          </div>

          {siblingVideos.length > 1 && (
            <div className="flex items-center gap-0.5 ml-1 pl-2 border-l border-white/15 shrink-0">
              <button
                type="button"
                disabled={!player.prevVideo}
                onClick={() => player.prevVideo && onSelectVideo(player.prevVideo)}
                className="w-8 h-8 rounded-[var(--ui-radius)] flex items-center justify-center text-white/80 hover:bg-white/15 disabled:opacity-30 disabled:pointer-events-none cursor-pointer transition-colors"
                title="Previous video (Alt+Left)"
              >
                <ChevronLeft className="w-[18px] h-[18px] stroke-[1.6]" />
              </button>
              <span className="font-mono-tech text-[11px] px-1 text-white/60 tabular-nums">
                {player.currentIdx + 1}/{siblingVideos.length}
              </span>
              <button
                type="button"
                disabled={!player.nextVideo}
                onClick={() => player.nextVideo && onSelectVideo(player.nextVideo)}
                className="w-8 h-8 rounded-[var(--ui-radius)] flex items-center justify-center text-white/80 hover:bg-white/15 disabled:opacity-30 disabled:pointer-events-none cursor-pointer transition-colors"
                title="Next video (Alt+Right)"
              >
                <ChevronRight className="w-[18px] h-[18px] stroke-[1.6]" />
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onQuickCompress(item)}
            className="h-9 px-3 rounded-[var(--ui-radius)] bg-white/[0.08] hover:bg-white/[0.16] border border-white/[0.12] backdrop-blur-md flex items-center gap-1.5 text-[12px] font-light text-white/85 transition-colors cursor-pointer"
            title={t.ctxCompressTarget8mb}
          >
            <Scissors className="w-[18px] h-[18px] stroke-[1.5]" />
            <span className="hidden lg:inline">8MB</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenMediaStudio(item)}
            className="h-9 px-3 rounded-[var(--ui-radius)] bg-white/[0.08] hover:bg-white/[0.16] border border-white/[0.12] backdrop-blur-md flex items-center gap-1.5 text-[12px] font-light text-white/85 transition-colors cursor-pointer"
            title={t.ctxOpenFfmpegStudio}
          >
            <Sliders className="w-[18px] h-[18px] stroke-[1.5]" />
            <span className="hidden md:inline">FFmpeg</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenExternal(item.path)}
            className="w-9 h-9 rounded-[var(--ui-radius)] bg-white/[0.08] hover:bg-white/[0.16] border border-white/[0.12] backdrop-blur-md flex items-center justify-center text-white/75 hover:text-white transition-colors cursor-pointer"
            title="Open in default external app"
          >
            <ExternalLink className="w-[18px] h-[18px] stroke-[1.5]" />
          </button>
        </div>
      </header>

      {/* Bottom Vidstack-Style Floating Control Bar */}
      {!player.loadError && (
        <VideoControlsBar
          showOverlay={player.showOverlay}
          scrubberRef={player.scrubberRef}
          volumeBarRef={player.volumeBarRef}
          playing={player.playing}
          currentTime={player.currentTime}
          duration={player.duration}
          progressPct={player.progressPct}
          bufferedPct={player.bufferedPct}
          effectiveVolume={player.effectiveVolume}
          loop={player.loop}
          rateIndex={player.rateIndex}
          playbackRate={player.playbackRate}
          isFullscreen={player.isFullscreen}
          canCapture={!player.loadError && Boolean(player.videoSize) && !player.capturing}
          capturedOk={player.capturedOk}
          hoverSeek={player.hoverSeek}
          isScrubbing={player.isScrubbing}
          openMenu={player.openMenu}
          hasAnySubtitles={subs.hasAnySubtitles}
          subtitlesActive={subs.subtitlesActive}
          activeSubtitleSource={subs.activeSubtitleSource}
          externalSubtitleMatch={subs.externalSubtitleMatch}
          embeddedSubtitleStreams={subs.embeddedSubtitleStreams}
          subtitleStatus={subs.subtitleStatus}
          onScrubberPointerDown={player.handleScrubberPointerDown}
          onScrubberPointerMove={player.handleScrubberPointerMove}
          onScrubberPointerLeave={() => player.setHoverSeek(null)}
          onVolumePointerDown={player.handleVolumePointerDown}
          onTogglePlay={player.togglePlay}
          onToggleMute={player.toggleMute}
          onStepFrame={player.stepFrame}
          onToggleMenu={player.setOpenMenu}
          onSelectRate={player.setRateIndex}
          onCaptureFrame={() => void player.handleCaptureFrame()}
          onToggleLoop={() => player.setLoop((prev) => !prev)}
          onSelectSubtitle={subs.setActiveSubtitleSource}
          onToggleFullscreen={player.toggleFullscreen}
        />
      )}
    </main>
  );
}
