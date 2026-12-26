import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import JASSUB from "jassub";
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  Captions,
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Film,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Repeat,
  Scissors,
  SkipBack,
  SkipForward,
  Sliders,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import { isTauriRuntime } from "../../core/ipc";
import type { WorkspaceItem } from "../../core/types";
import { saveVideoFrame } from "./api";
import { extractVideoSubtitle, probeMedia, type VideoSubtitleStream } from "../../core/mediaApi";

const PLAYBACK_RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2] as const;
const IDLE_HIDE_DELAY_MS = 2500;

type ActiveSubtitleSource = "off" | "external" | number;
type OpenMenu = "speed" | "subtitles" | null;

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

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00";
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  if (hrs > 0) return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  return `${pad(mins)}:${pad(secs)}`;
}

function parseFpsNumber(fpsLabel?: string): number {
  if (!fpsLabel) return 30;
  const match = fpsLabel.match(/([\d.]+)/);
  const parsed = match ? Number(match[1]) : 30;
  return Number.isFinite(parsed) && parsed > 0 && parsed <= 240 ? parsed : 30;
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
  const stageRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const scrubberRef = useRef<HTMLDivElement>(null);
  const volumeBarRef = useRef<HTMLDivElement>(null);
  const hideTimerRef = useRef<number | null>(null);

  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [loop, setLoop] = useState(false);
  const [rateIndex, setRateIndex] = useState(3); // 1x
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [videoSize, setVideoSize] = useState<{ w: number; h: number } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [capturedOk, setCapturedOk] = useState(false);
  const [hoverSeek, setHoverSeek] = useState<{ ratio: number; time: number } | null>(null);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [isAdjustingVolume, setIsAdjustingVolume] = useState(false);

  // Overlay visibility & menus
  const [controlsVisible, setControlsVisible] = useState(true);
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);

  // Subtitles state (managed in bottom toolbar, never overlaid as raw controls on video)
  const [subtitleUrl, setSubtitleUrl] = useState<string | null>(null);
  const [assContent, setAssContent] = useState<string | null>(null);
  const [subtitleStatus, setSubtitleStatus] = useState("");
  const [embeddedSubtitleStreams, setEmbeddedSubtitleStreams] = useState<VideoSubtitleStream[]>([]);
  const [activeSubtitleSource, setActiveSubtitleSource] = useState<ActiveSubtitleSource>("off");

  const externalSubtitleMatch = useMemo(() => {
    const normalizedPath = (path: string) => path.replace(/\\/g, "/").toLowerCase();
    const videoPath = normalizedPath(item.relPath);
    const videoStem = videoPath.replace(/\.[^.]+$/, "");
    const candidates = subtitleFiles.filter((file) => {
      const ext = file.ext.toLowerCase();
      const path = normalizedPath(file.relPath);
      return (
        ["srt", "vtt", "ass"].includes(ext) &&
        (path.replace(/\.[^.]+$/, "") === videoStem || path.startsWith(`${videoStem}.`))
      );
    });
    return (
      candidates.sort((a, b) => {
        const aExact = normalizedPath(a.relPath).replace(/\.[^.]+$/, "") === videoStem;
        const bExact = normalizedPath(b.relPath).replace(/\.[^.]+$/, "") === videoStem;
        return Number(bExact) - Number(aExact);
      })[0] ?? null
    );
  }, [item.relPath, subtitleFiles]);

  // Auto-select external subtitle if present, else probe embedded streams
  useEffect(() => {
    let cancelled = false;
    setEmbeddedSubtitleStreams([]);
    setSubtitleUrl(null);
    setAssContent(null);
    setSubtitleStatus("");
    setActiveSubtitleSource(externalSubtitleMatch ? "external" : "off");

    void probeMedia(item.id, item.path)
      .then((result) => {
        if (cancelled || !result) return;
        const supported = result.subtitleStreams.filter((stream) =>
          ["ass", "ssa", "subrip", "srt", "webvtt"].includes(stream.codec)
        );
        setEmbeddedSubtitleStreams(supported);
        if (!externalSubtitleMatch) {
          const preferred =
            supported.find((stream) => stream.language.toLowerCase().startsWith("en")) ??
            supported[0];
          if (preferred) setActiveSubtitleSource(preferred.streamIndex);
        }
      })
      .catch((err) => console.info("[video-player] embedded subtitle probe failed:", err));

    return () => {
      cancelled = true;
    };
  }, [item.id, item.path, externalSubtitleMatch]);

  // Load whichever subtitle source is currently active
  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;
    setSubtitleUrl(null);
    setAssContent(null);
    setSubtitleStatus("");

    if (activeSubtitleSource === "off") return;

    if (activeSubtitleSource === "external") {
      if (!externalSubtitleMatch) return;
      void (async () => {
        try {
          const response = await fetch(convertFileSrc(externalSubtitleMatch.path));
          if (!response.ok) {
            throw new Error(`Subtitle file could not be read (${response.status})`);
          }
          const bytes = await response.arrayBuffer();
          const encoding =
            bytes.byteLength >= 2 &&
            new Uint8Array(bytes, 0, 2)[0] === 0xff &&
            new Uint8Array(bytes, 0, 2)[1] === 0xfe
              ? "utf-16le"
              : bytes.byteLength >= 2 &&
                  new Uint8Array(bytes, 0, 2)[0] === 0xfe &&
                  new Uint8Array(bytes, 0, 2)[1] === 0xff
                ? "utf-16be"
                : "utf-8";
          let text = new TextDecoder(encoding).decode(bytes).replace(/^\uFEFF/, "");
          if (externalSubtitleMatch.ext.toLowerCase() === "ass") {
            if (!cancelled) setAssContent(text);
            return;
          }
          if (externalSubtitleMatch.ext.toLowerCase() === "srt") {
            text = `WEBVTT\n\n${text
              .replace(/^\uFEFF?\s*\d+\s*\r?\n/gm, "")
              .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, "$1.$2")}`;
          }
          objectUrl = URL.createObjectURL(new Blob([text], { type: "text/vtt" }));
          if (!cancelled) setSubtitleUrl(objectUrl);
        } catch (err) {
          console.info("[video-player] subtitle load failed:", err);
          if (!cancelled) setSubtitleStatus(err instanceof Error ? err.message : String(err));
        }
      })();
      return () => {
        cancelled = true;
        if (objectUrl) URL.revokeObjectURL(objectUrl);
      };
    }

    const track = embeddedSubtitleStreams.find(
      (stream) => stream.streamIndex === activeSubtitleSource
    );
    if (!track) return;

    setSubtitleStatus(`Extracting ${track.language || "subtitle"}…`);
    void extractVideoSubtitle(item.path, track.streamIndex, track.codec)
      .then((text) => {
        if (cancelled) return;
        if (["ass", "ssa"].includes(track.codec)) {
          setAssContent(text);
        } else {
          const vtt =
            track.codec === "webvtt"
              ? text
              : `WEBVTT\n\n${text
                  .replace(/^\uFEFF?\s*\d+\s*\r?\n/gm, "")
                  .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, "$1.$2")}`;
          objectUrl = URL.createObjectURL(new Blob([vtt], { type: "text/vtt" }));
          setSubtitleUrl(objectUrl);
        }
        setSubtitleStatus("");
      })
      .catch((err) => {
        console.error("[video-player] embedded subtitle extraction failed:", err);
        if (!cancelled) setSubtitleStatus(err instanceof Error ? err.message : String(err));
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [activeSubtitleSource, embeddedSubtitleStreams, externalSubtitleMatch, item.path]);

  // JASSUB renderer for ASS/SSA subtitles
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !assContent || activeSubtitleSource === "off") return;
    let cancelled = false;
    let renderer: JASSUB | null = null;
    let workerErrorHandler: ((event: ErrorEvent) => void) | null = null;
    let readyTimer = 0;
    setSubtitleStatus("Loading ASS subtitles…");
    try {
      renderer = new JASSUB({ video, subContent: assContent });
      const worker = renderer._worker;
      workerErrorHandler = (event: ErrorEvent) => {
        console.error(
          "[video-player] JASSUB worker error:",
          event.message,
          event.filename,
          event.lineno
        );
        if (!cancelled) {
          setSubtitleStatus(
            `ASS worker failed to load${event.message ? `: ${event.message}` : ""}`
          );
        }
      };
      worker.addEventListener("error", workerErrorHandler);
      readyTimer = window.setTimeout(() => {
        if (!cancelled) {
          setSubtitleStatus("ASS renderer is taking too long to start");
        }
      }, 12000);
      void renderer.ready
        .then(() => {
          window.clearTimeout(readyTimer);
          if (!cancelled) setSubtitleStatus("");
        })
        .catch((err: unknown) => {
          window.clearTimeout(readyTimer);
          console.error("[video-player] JASSUB failed:", err);
          if (!cancelled) setSubtitleStatus("ASS subtitle rendering failed");
        });
    } catch (err) {
      window.clearTimeout(readyTimer);
      console.error("[video-player] JASSUB initialization failed:", err);
      setSubtitleStatus("ASS subtitle rendering is unavailable");
    }
    return () => {
      cancelled = true;
      window.clearTimeout(readyTimer);
      if (renderer && workerErrorHandler) {
        renderer._worker.removeEventListener("error", workerErrorHandler);
      }
      if (renderer) {
        void renderer.destroy().catch((err: unknown) =>
          console.warn("[video-player] JASSUB cleanup failed:", err)
        );
      }
    };
  }, [assContent, activeSubtitleSource, item.id, item.path]);

  const srcUrl = useMemo(
    () => (isTauriRuntime() ? convertFileSrc(item.path) : ""),
    [item.path]
  );

  const fps = useMemo(() => parseFpsNumber(item.media?.fps), [item.media?.fps]);
  const frameStepSec = 1 / fps;

  const currentIdx = useMemo(
    () => siblingVideos.findIndex((v) => v.id === item.id),
    [siblingVideos, item.id]
  );
  const prevVideo = currentIdx > 0 ? siblingVideos[currentIdx - 1] : null;
  const nextVideo =
    currentIdx >= 0 && currentIdx < siblingVideos.length - 1
      ? siblingVideos[currentIdx + 1]
      : null;

  const playbackRate = PLAYBACK_RATES[rateIndex] ?? 1;

  // Reset player state when switching clips
  useEffect(() => {
    setPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setBufferedEnd(0);
    setVideoSize(null);
    setLoadError(null);
    setCapturedOk(false);
    setOpenMenu(null);
    setControlsVisible(true);
  }, [item.id, item.path]);

  // Keep video element synced with volume, muted, loop, playbackRate
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.volume = volume;
    vid.muted = muted;
    vid.loop = loop;
    vid.playbackRate = playbackRate;
  }, [volume, muted, loop, playbackRate, srcUrl]);

  // Track fullscreen changes
  useEffect(() => {
    const onFsChange = () => {
      const fullscreen = Boolean(document.fullscreenElement);
      setIsFullscreen(fullscreen);
      setControlsVisible(true);
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  // Auto-hide overlay controls when idle in fullscreen (or while playing)
  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const scheduleHideControls = useCallback(() => {
    clearHideTimer();
    const shouldAutoHide =
      (isFullscreen || playing) &&
      !isScrubbing &&
      !isAdjustingVolume &&
      !openMenu &&
      !loadError;
    if (!shouldAutoHide) return;

    hideTimerRef.current = window.setTimeout(() => {
      setControlsVisible(false);
    }, IDLE_HIDE_DELAY_MS);
  }, [
    clearHideTimer,
    isAdjustingVolume,
    isFullscreen,
    isScrubbing,
    loadError,
    openMenu,
    playing,
  ]);

  const wakeControls = useCallback(() => {
    setControlsVisible(true);
    scheduleHideControls();
  }, [scheduleHideControls]);

  useEffect(() => {
    if (isFullscreen || playing) {
      scheduleHideControls();
    } else {
      clearHideTimer();
      setControlsVisible(true);
    }
    return clearHideTimer;
  }, [clearHideTimer, isFullscreen, playing, scheduleHideControls]);

  // Close popovers when clicking outside
  useEffect(() => {
    if (!openMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("[data-player-menu]")) return;
      setOpenMenu(null);
    };
    window.addEventListener("pointerdown", onPointerDown);
    return () => window.removeEventListener("pointerdown", onPointerDown);
  }, [openMenu]);

  const togglePlay = useCallback(() => {
    const vid = videoRef.current;
    if (!vid || loadError) return;
    wakeControls();
    if (vid.paused || vid.ended) {
      void vid.play().catch((err) => {
        console.error("[video-player] play failed:", err);
      });
    } else {
      vid.pause();
    }
  }, [loadError, wakeControls]);

  const seekTo = useCallback((nextTime: number) => {
    const vid = videoRef.current;
    if (!vid) return;
    const max = Number.isFinite(vid.duration) ? vid.duration : 0;
    const clamped = Math.max(0, Math.min(max, nextTime));
    vid.currentTime = clamped;
    setCurrentTime(clamped);
  }, []);

  const seekBy = useCallback(
    (delta: number) => {
      const vid = videoRef.current;
      if (!vid) return;
      wakeControls();
      seekTo(vid.currentTime + delta);
    },
    [seekTo, wakeControls]
  );

  const stepFrame = useCallback(
    (dir: -1 | 1) => {
      const vid = videoRef.current;
      if (!vid) return;
      wakeControls();
      if (!vid.paused) vid.pause();
      seekTo(vid.currentTime + dir * frameStepSec);
    },
    [frameStepSec, seekTo, wakeControls]
  );

  const toggleFullscreen = useCallback(() => {
    const el = stageRef.current;
    if (!el) return;
    wakeControls();
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    } else {
      void el.requestFullscreen().catch(() => {});
    }
  }, [wakeControls]);

  const handleCaptureFrame = useCallback(async () => {
    const vid = videoRef.current;
    if (!vid || !vid.videoWidth || !vid.videoHeight || capturing) return;
    setCapturing(true);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = vid.videoWidth;
      canvas.height = vid.videoHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL("image/png");
      const tcLabel = formatTime(vid.currentTime).replace(/:/g, "-");
      if (isTauriRuntime()) {
        await saveVideoFrame(item.path, tcLabel, dataUrl);
        onFrameCaptured();
      }
      setCapturedOk(true);
      window.setTimeout(() => setCapturedOk(false), 1600);
    } catch (err) {
      console.error("[video-player] frame capture failed:", err);
    } finally {
      setCapturing(false);
    }
  }, [capturing, item.path, onFrameCaptured]);

  // Scrubber pointer dragging
  const seekFromClientX = useCallback(
    (clientX: number) => {
      const bar = scrubberRef.current;
      if (!bar || duration <= 0) return;
      const rect = bar.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      seekTo(ratio * duration);
    },
    [duration, seekTo]
  );

  useEffect(() => {
    if (!isScrubbing) return;
    const onMove = (e: PointerEvent) => seekFromClientX(e.clientX);
    const onUp = () => setIsScrubbing(false);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [isScrubbing, seekFromClientX]);

  // Volume bar pointer dragging
  const updateVolumeFromClientX = useCallback((clientX: number) => {
    const bar = volumeBarRef.current;
    if (!bar) return;
    const rect = bar.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    setVolume(Math.round(ratio * 20) / 20);
    setMuted(ratio === 0);
  }, []);

  useEffect(() => {
    if (!isAdjustingVolume) return;
    const onMove = (e: PointerEvent) => updateVolumeFromClientX(e.clientX);
    const onUp = () => setIsAdjustingVolume(false);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [isAdjustingVolume, updateVolumeFromClientX]);

  // Auto-pause video when tab is backgrounded
  useEffect(() => {
    if (!isActive && videoRef.current && !videoRef.current.paused) {
      videoRef.current.pause();
    }
  }, [isActive]);

  // Keyboard shortcuts while player is active
  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || Boolean(target?.isContentEditable)) {
        return;
      }

      if (e.altKey && e.key === "ArrowLeft" && prevVideo) {
        e.preventDefault();
        onSelectVideo(prevVideo);
        return;
      }
      if (e.altKey && e.key === "ArrowRight" && nextVideo) {
        e.preventDefault();
        onSelectVideo(nextVideo);
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const k = e.key.toLowerCase();
      if (e.key === " " || k === "k") {
        e.preventDefault();
        togglePlay();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        seekBy(-5);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        seekBy(5);
      } else if (k === "j") {
        e.preventDefault();
        seekBy(-10);
      } else if (k === "l") {
        e.preventDefault();
        seekBy(10);
      } else if (e.key === ",") {
        e.preventDefault();
        stepFrame(-1);
      } else if (e.key === ".") {
        e.preventDefault();
        stepFrame(1);
      } else if (k === "m") {
        e.preventDefault();
        wakeControls();
        setMuted((prev) => !prev);
      } else if (k === "f") {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key === "[") {
        e.preventDefault();
        wakeControls();
        setRateIndex((prev) => Math.max(0, prev - 1));
      } else if (e.key === "]") {
        e.preventDefault();
        wakeControls();
        setRateIndex((prev) => Math.min(PLAYBACK_RATES.length - 1, prev + 1));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        wakeControls();
        setMuted(false);
        setVolume((v) => Math.min(1, Math.round((v + 0.1) * 10) / 10));
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        wakeControls();
        setVolume((v) => Math.max(0, Math.round((v - 0.1) * 10) / 10));
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    isActive,
    nextVideo,
    onSelectVideo,
    prevVideo,
    seekBy,
    stepFrame,
    toggleFullscreen,
    togglePlay,
    wakeControls,
  ]);

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const bufferedPct = duration > 0 ? Math.min(100, (bufferedEnd / duration) * 100) : 0;
  const effectiveVolume = muted ? 0 : volume;
  const hasAnySubtitles = Boolean(externalSubtitleMatch) || embeddedSubtitleStreams.length > 0;
  const subtitlesActive = activeSubtitleSource !== "off";
  const showOverlay = controlsVisible || (!playing && !isFullscreen) || Boolean(loadError) || Boolean(openMenu);

  useEffect(() => {
    if (!showOverlay) {
      window.dispatchEvent(new CustomEvent("aterves-cursor-hide"));
    }
  }, [showOverlay]);

  return (
    <main
      ref={stageRef}
      data-hide-cursor={!showOverlay ? "true" : undefined}
      onPointerMove={wakeControls}
      onPointerDown={wakeControls}
      onPointerLeave={() => {
        if (playing && !isScrubbing && !isAdjustingVolume && !openMenu && !isFullscreen) {
          setControlsVisible(false);
        }
      }}
      style={{ cursor: !showOverlay ? "none" : undefined }}
      className={`relative flex-1 min-w-0 h-full overflow-hidden select-none bg-[#070709] ${
        !showOverlay ? "cursor-none" : ""
      }`}
    >
      {/* Full-Bleed Video Stage */}
      <div className="w-full h-full flex items-center justify-center">
        {!loadError && srcUrl ? (
          <>
            <video
              key={srcUrl}
              ref={videoRef}
              src={srcUrl}
              playsInline
              preload="auto"
              onClick={togglePlay}
              onDoubleClick={toggleFullscreen}
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onEnded={() => setPlaying(false)}
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                setDuration(Number.isFinite(v.duration) ? v.duration : 0);
                if (v.videoWidth && v.videoHeight) {
                  setVideoSize({ w: v.videoWidth, h: v.videoHeight });
                }
                if (isActive) {
                  void v
                    .play()
                    .catch((err) => console.info("[video-player] autoplay unavailable:", err));
                }
              }}
              onTimeUpdate={(e) => {
                const v = e.currentTarget;
                setCurrentTime(v.currentTime);
                if (v.buffered.length > 0) {
                  setBufferedEnd(v.buffered.end(v.buffered.length - 1));
                }
              }}
              onProgress={(e) => {
                const v = e.currentTarget;
                if (v.buffered.length > 0) {
                  setBufferedEnd(v.buffered.end(v.buffered.length - 1));
                }
              }}
              onError={() => {
                setPlaying(false);
                setLoadError(
                  `WebView cannot natively decode .${item.ext.toLowerCase()} (${
                    item.media?.codec || "unsupported codec or container"
                  }).`
                );
              }}
              style={{ cursor: !showOverlay ? "none" : undefined }}
              className={`w-full h-full object-contain ${
                !showOverlay ? "cursor-none" : "cursor-pointer"
              }`}
            >
              {subtitlesActive && subtitleUrl && (
                <track kind="subtitles" src={subtitleUrl} srcLang="en" label="Subtitles" default />
              )}
            </video>

            {/* Transparent hit-test overlay when controls are hidden so WebView2 refreshes cursor: none */}
            {!showOverlay && (
              <div
                aria-hidden="true"
                onClick={togglePlay}
                onDoubleClick={toggleFullscreen}
                className="absolute inset-0 z-10 cursor-none"
                style={{ cursor: "none" }}
              />
            )}

            {/* Center Play Button when paused */}
            {!playing && (
              <button
                type="button"
                onClick={togglePlay}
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
              <div className="text-[13.5px] font-normal" style={{ color: "var(--ink-primary)" }}>
                Cannot play this video natively
              </div>
              <p
                className="text-[11.5px] font-light leading-relaxed"
                style={{ color: "var(--ink-muted)" }}
              >
                {loadError || "Video playback requires the Tauri desktop runtime."}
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
          showOverlay ? "opacity-100" : "opacity-0 pointer-events-none"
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
            <Film className="w-[18px] h-[18px] stroke-[1.5] shrink-0" style={{ color: "var(--accent)" }} />
            <span
              className="text-[13.5px] font-light text-white/95 truncate"
              title={item.path}
            >
              {item.name}
            </span>
            <span className="font-mono-tech text-[10px] uppercase px-1.5 py-[1px] rounded-[var(--ui-radius)] bg-white/[0.09] border border-white/[0.12] text-white/75 shrink-0">
              {item.ext}
            </span>
            {(videoSize || item.media?.resolution) && (
              <span className="hidden md:inline font-mono-tech text-[10.5px] text-white/50 shrink-0">
                {videoSize ? `${videoSize.w}×${videoSize.h}` : item.media?.resolution}
              </span>
            )}
          </div>

          {siblingVideos.length > 1 && (
            <div className="flex items-center gap-0.5 ml-1 pl-2 border-l border-white/15 shrink-0">
              <button
                type="button"
                disabled={!prevVideo}
                onClick={() => prevVideo && onSelectVideo(prevVideo)}
                className="w-8 h-8 rounded-[var(--ui-radius)] flex items-center justify-center text-white/80 hover:bg-white/15 disabled:opacity-30 disabled:pointer-events-none cursor-pointer transition-colors"
                title="Previous video (Alt+Left)"
              >
                <ChevronLeft className="w-[18px] h-[18px] stroke-[1.6]" />
              </button>
              <span className="font-mono-tech text-[11px] px-1 text-white/60 tabular-nums">
                {currentIdx + 1}/{siblingVideos.length}
              </span>
              <button
                type="button"
                disabled={!nextVideo}
                onClick={() => nextVideo && onSelectVideo(nextVideo)}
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
      {!loadError && (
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
            onPointerDown={(e) => {
              if (duration <= 0) return;
              setIsScrubbing(true);
              seekFromClientX(e.clientX);
            }}
            onPointerMove={(e) => {
              const bar = scrubberRef.current;
              if (!bar || duration <= 0) return;
              const rect = bar.getBoundingClientRect();
              const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
              setHoverSeek({ ratio, time: ratio * duration });
            }}
            onPointerLeave={() => setHoverSeek(null)}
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
                isScrubbing ? "scale-100" : "scale-0 group-hover/scrubber:scale-100"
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
                onClick={togglePlay}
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
                  onClick={() => setMuted((prev) => !prev)}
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
                  onPointerDown={(e) => {
                    setIsAdjustingVolume(true);
                    updateVolumeFromClientX(e.clientX);
                  }}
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

            {/* Right Group: Frame step, Speed menu, Frame capture, Loop, Subtitles (CC) menu, Fullscreen */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => stepFrame(-1)}
                className="w-9 h-9 rounded-[var(--ui-radius)] flex items-center justify-center text-white/75 hover:text-white hover:bg-white/12 transition-colors cursor-pointer"
                title="Previous frame (,)"
              >
                <SkipBack className="w-5 h-5 stroke-[1.6]" />
              </button>

              <button
                type="button"
                onClick={() => stepFrame(1)}
                className="w-9 h-9 rounded-[var(--ui-radius)] flex items-center justify-center text-white/75 hover:text-white hover:bg-white/12 transition-colors cursor-pointer"
                title="Next frame (.)"
              >
                <SkipForward className="w-5 h-5 stroke-[1.6]" />
              </button>

              {/* Speed Popover */}
              <div className="relative" data-player-menu>
                <button
                  type="button"
                  onClick={() => setOpenMenu((m) => (m === "speed" ? null : "speed"))}
                  className="h-9 px-2.5 rounded-[var(--ui-radius)] font-mono-tech text-[13px] hover:bg-white/12 transition-colors cursor-pointer"
                  style={{
                    color: playbackRate !== 1 ? "var(--accent)" : "rgba(255,255,255,0.85)",
                  }}
                  title="Playback speed ([ / ])"
                >
                  {playbackRate}x
                </button>

                {openMenu === "speed" && (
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
                            setRateIndex(idx);
                            setOpenMenu(null);
                          }}
                          className="w-full px-2.5 py-1.5 text-left font-mono-tech text-[11px] flex items-center justify-between hover:bg-white/10 transition-colors cursor-pointer"
                          style={{ color: active ? "var(--accent)" : "rgba(255,255,255,0.88)" }}
                        >
                          <span>{rate}x</span>
                          {active && <Check className="w-3 h-3 stroke-[1.8]" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Frame Capture (Camera icon only) */}
              <button
                type="button"
                disabled={Boolean(loadError) || !videoSize || capturing}
                onClick={() => void handleCaptureFrame()}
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

              {/* Loop */}
              <button
                type="button"
                onClick={() => setLoop((prev) => !prev)}
                className="w-10 h-10 rounded-[var(--ui-radius)] flex items-center justify-center hover:bg-white/12 transition-colors cursor-pointer"
                style={{
                  color: loop ? "var(--accent)" : "rgba(255,255,255,0.78)",
                }}
                title="Toggle loop"
              >
                <Repeat className="w-[22px] h-[22px] stroke-[1.6]" />
              </button>

              {/* Subtitles (CC) Menu — lives in bottom control bar, never inside the video */}
              {hasAnySubtitles && (
                <div className="relative" data-player-menu>
                  <button
                    type="button"
                    onClick={() => setOpenMenu((m) => (m === "subtitles" ? null : "subtitles"))}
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

                  {openMenu === "subtitles" && (
                    <div className="absolute right-0 bottom-11 w-56 py-1 rounded-[var(--ui-radius)] border border-white/15 bg-[#101013]/95 backdrop-blur-xl shadow-2xl z-30">
                      <div className="px-3 py-1.5 text-[9.5px] font-mono-tech uppercase tracking-wider text-white/45 border-b border-white/10">
                        Subtitles
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setActiveSubtitleSource("off");
                          setOpenMenu(null);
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
                        {activeSubtitleSource === "off" && <Check className="w-3 h-3 stroke-[1.8]" />}
                      </button>

                      {externalSubtitleMatch && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveSubtitleSource("external");
                            setOpenMenu(null);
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
                              setActiveSubtitleSource(track.streamIndex);
                              setOpenMenu(null);
                            }}
                            className="w-full px-3 py-1.5 text-left text-[11.5px] font-light flex items-center justify-between gap-2 hover:bg-white/10 transition-colors cursor-pointer"
                            style={{
                              color: active ? "var(--accent)" : "rgba(255,255,255,0.88)",
                            }}
                          >
                            <span className="truncate">
                              {track.title || track.language || `Track ${track.streamIndex}`} ·{" "}
                              {track.codec.toUpperCase()}
                            </span>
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
              )}

              {/* Fullscreen */}
              <button
                type="button"
                onClick={toggleFullscreen}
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
      )}
    </main>
  );
}
