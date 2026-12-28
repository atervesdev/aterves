import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type SyntheticEvent,
} from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { isTauriRuntime } from "../../../core/ipc";
import type { WorkspaceItem } from "../../../core/types";
import { saveVideoFrame } from "../api";
import {
  clampSeekTime,
  formatFrameCaptureTimecode,
  IDLE_HIDE_DELAY_MS,
  parseFpsNumber,
  PLAYBACK_RATES,
  type OpenMenu,
} from "../videoHelpers";

interface UseVideoPlaybackOptions {
  item: WorkspaceItem;
  siblingVideos: WorkspaceItem[];
  onSelectVideo: (item: WorkspaceItem) => void;
  onFrameCaptured: () => void;
  isActive: boolean;
}

export function useVideoPlayback({
  item,
  siblingVideos,
  onSelectVideo,
  onFrameCaptured,
  isActive,
}: UseVideoPlaybackOptions) {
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
  const [controlsVisible, setControlsVisible] = useState(true);
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);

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
    const clamped = clampSeekTime(nextTime, vid.duration);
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
      const tcLabel = formatFrameCaptureTimecode(vid.currentTime);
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
  const showOverlay =
    controlsVisible || (!playing && !isFullscreen) || Boolean(loadError) || Boolean(openMenu);

  useEffect(() => {
    if (!showOverlay) {
      window.dispatchEvent(new CustomEvent("aterves-cursor-hide"));
    }
  }, [showOverlay]);

  const handleStagePointerLeave = useCallback(() => {
    if (playing && !isScrubbing && !isAdjustingVolume && !openMenu && !isFullscreen) {
      setControlsVisible(false);
    }
  }, [playing, isScrubbing, isAdjustingVolume, openMenu, isFullscreen]);

  const handleScrubberPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (duration <= 0) return;
      setIsScrubbing(true);
      seekFromClientX(e.clientX);
    },
    [duration, seekFromClientX]
  );

  const handleScrubberPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      const bar = scrubberRef.current;
      if (!bar || duration <= 0) return;
      const rect = bar.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      setHoverSeek({ ratio, time: ratio * duration });
    },
    [duration]
  );

  const handleVolumePointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      setIsAdjustingVolume(true);
      updateVolumeFromClientX(e.clientX);
    },
    [updateVolumeFromClientX]
  );

  const handleLoadedMetadata = useCallback(
    (e: SyntheticEvent<HTMLVideoElement>) => {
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
    },
    [isActive]
  );

  const handleTimeUpdate = useCallback((e: SyntheticEvent<HTMLVideoElement>) => {
    const v = e.currentTarget;
    setCurrentTime(v.currentTime);
    if (v.buffered.length > 0) {
      setBufferedEnd(v.buffered.end(v.buffered.length - 1));
    }
  }, []);

  const handleProgress = useCallback((e: SyntheticEvent<HTMLVideoElement>) => {
    const v = e.currentTarget;
    if (v.buffered.length > 0) {
      setBufferedEnd(v.buffered.end(v.buffered.length - 1));
    }
  }, []);

  const handleVideoError = useCallback(() => {
    setPlaying(false);
    setLoadError(
      `WebView cannot natively decode .${item.ext.toLowerCase()} (${
        item.media?.codec || "unsupported codec or container"
      }).`
    );
  }, [item.ext, item.media?.codec]);

  return {
    stageRef,
    videoRef,
    scrubberRef,
    volumeBarRef,
    srcUrl,
    playing,
    setPlaying,
    currentTime,
    duration,
    progressPct,
    bufferedPct,
    effectiveVolume,
    loop,
    setLoop,
    rateIndex,
    setRateIndex,
    playbackRate,
    isFullscreen,
    videoSize,
    loadError,
    capturing,
    capturedOk,
    hoverSeek,
    setHoverSeek,
    isScrubbing,
    openMenu,
    setOpenMenu,
    showOverlay,
    currentIdx,
    prevVideo,
    nextVideo,
    wakeControls,
    togglePlay,
    stepFrame,
    toggleFullscreen,
    toggleMute: () => setMuted((prev) => !prev),
    handleCaptureFrame,
    handleStagePointerLeave,
    handleScrubberPointerDown,
    handleScrubberPointerMove,
    handleVolumePointerDown,
    handleLoadedMetadata,
    handleTimeUpdate,
    handleProgress,
    handleVideoError,
  };
}
