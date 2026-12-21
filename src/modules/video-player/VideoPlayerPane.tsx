import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import JASSUB from "jassub";
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Film,
  Maximize2,
  Minimize2,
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
import { isTauriRuntime } from "../../core/ipc";
import type { WorkspaceItem } from "../../core/types";
import { saveVideoFrame } from "./api";
import { extractVideoSubtitle, probeMedia, type VideoSubtitleStream } from "../media/api";

const PLAYBACK_RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2] as const;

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
  inspectorOpen,
  onToggleInspector,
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
  const [hoverSeek, setHoverSeek] = useState<{ ratio: number; time: number } | null>(
    null
  );
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [subtitleUrl, setSubtitleUrl] = useState<string | null>(null);
  const [assContent, setAssContent] = useState<string | null>(null);
  const [subtitleStatus, setSubtitleStatus] = useState("");
  const [subtitleFileName, setSubtitleFileName] = useState("");
  const [hasExternalSubtitle, setHasExternalSubtitle] = useState(false);
  const [embeddedSubtitleStreams, setEmbeddedSubtitleStreams] = useState<VideoSubtitleStream[]>([]);
  const [selectedEmbeddedSubtitle, setSelectedEmbeddedSubtitle] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;
    setSubtitleUrl(null);
    setAssContent(null);
    setSubtitleStatus("");
    setSubtitleFileName("");
    setHasExternalSubtitle(false);
    const normalizedPath = (path: string) => path.replace(/\\/g, "/").toLowerCase();
    const videoPath = normalizedPath(item.relPath);
    const videoStem = videoPath.replace(/\.[^.]+$/, "");
    const candidates = subtitleFiles.filter((file) => {
      const ext = file.ext.toLowerCase();
      const path = normalizedPath(file.relPath);
      return ["srt", "vtt", "ass"].includes(ext) &&
        (path.replace(/\.[^.]+$/, "") === videoStem || path.startsWith(`${videoStem}.`));
    });
    const match = candidates.sort((a, b) => {
      const aExact = normalizedPath(a.relPath).replace(/\.[^.]+$/, "") === videoStem;
      const bExact = normalizedPath(b.relPath).replace(/\.[^.]+$/, "") === videoStem;
      return Number(bExact) - Number(aExact);
    })[0];
    if (!match) return;
    void (async () => {
      try {
        const response = await fetch(convertFileSrc(match.path));
        if (!response.ok) throw new Error(`Subtitle file could not be read (${response.status})`);
        const bytes = await response.arrayBuffer();
        const encoding = bytes.byteLength >= 2 && new Uint8Array(bytes, 0, 2)[0] === 0xff && new Uint8Array(bytes, 0, 2)[1] === 0xfe
          ? "utf-16le"
          : bytes.byteLength >= 2 && new Uint8Array(bytes, 0, 2)[0] === 0xfe && new Uint8Array(bytes, 0, 2)[1] === 0xff
            ? "utf-16be"
            : "utf-8";
        let text = new TextDecoder(encoding).decode(bytes).replace(/^\uFEFF/, "");
        if (match.ext.toLowerCase() === "ass") {
          if (!cancelled) { setAssContent(text); setSubtitleFileName(match.name); setHasExternalSubtitle(true); }
          return;
        }
        if (match.ext.toLowerCase() === "srt") text = `WEBVTT\n\n${text.replace(/^\uFEFF?\s*\d+\s*\r?\n/gm, "").replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, "$1.$2")}`;
        objectUrl = URL.createObjectURL(new Blob([text], { type: "text/vtt" }));
        if (!cancelled) { setSubtitleUrl(objectUrl); setSubtitleFileName(match.name); setHasExternalSubtitle(true); }
      } catch (err) { console.info("[video-player] subtitle load failed:", err); if (!cancelled) setSubtitleStatus(err instanceof Error ? err.message : String(err)); }
    })();
    return () => { cancelled = true; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [item.id, item.relPath, subtitleFiles]);

  useEffect(() => {
    let cancelled = false;
    setEmbeddedSubtitleStreams([]);
    setSelectedEmbeddedSubtitle(null);
    void probeMedia(item.id, item.path).then((result) => {
      if (cancelled || !result) return;
      const supported = result.subtitleStreams.filter((stream) => ["ass", "ssa", "subrip", "srt", "webvtt"].includes(stream.codec));
      setEmbeddedSubtitleStreams(supported);
      const preferred = supported.find((stream) => stream.language.toLowerCase().startsWith("en")) ?? supported[0];
      if (preferred) setSelectedEmbeddedSubtitle(preferred.streamIndex);
    }).catch((err) => console.info("[video-player] embedded subtitle probe failed:", err));
    return () => { cancelled = true; };
  }, [item.id, item.path]);

  useEffect(() => {
    const track = embeddedSubtitleStreams.find((stream) => stream.streamIndex === selectedEmbeddedSubtitle);
    if (!track || hasExternalSubtitle) return;
    let cancelled = false;
    let objectUrl: string | null = null;
    setSubtitleUrl(null);
    setAssContent(null);
    setSubtitleStatus(`Extracting ${track.language} subtitles…`);
    void extractVideoSubtitle(item.path, track.streamIndex, track.codec).then((text) => {
      if (cancelled) return;
      if (["ass", "ssa"].includes(track.codec)) setAssContent(text);
      else {
        const vtt = track.codec === "webvtt" ? text : `WEBVTT\n\n${text.replace(/^\uFEFF?\s*\d+\s*\r?\n/gm, "").replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, "$1.$2")}`;
        objectUrl = URL.createObjectURL(new Blob([vtt], { type: "text/vtt" }));
        setSubtitleUrl(objectUrl);
      }
      setSubtitleFileName(`${track.title || track.language} · embedded ${track.codec.toUpperCase()}`);
      setSubtitleStatus("");
    }).catch((err) => {
      console.error("[video-player] embedded subtitle extraction failed:", err);
      if (!cancelled) setSubtitleStatus(err instanceof Error ? err.message : String(err));
    });
    return () => { cancelled = true; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [embeddedSubtitleStreams, selectedEmbeddedSubtitle, item.path, hasExternalSubtitle]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !assContent) return;
    let cancelled = false;
    let renderer: JASSUB | null = null;
    let workerErrorHandler: ((event: ErrorEvent) => void) | null = null;
    let readyTimer = 0;
    setSubtitleStatus("Loading ASS subtitles…");
    try {
      renderer = new JASSUB({ video, subContent: assContent });
      const worker = renderer._worker;
      workerErrorHandler = (event: ErrorEvent) => {
        console.error("[video-player] JASSUB worker error:", event.message, event.filename, event.lineno);
        if (!cancelled) setSubtitleStatus(`ASS worker failed to load${event.message ? `: ${event.message}` : ""}`);
      };
      worker.addEventListener("error", workerErrorHandler);
      readyTimer = window.setTimeout(() => {
        if (!cancelled) setSubtitleStatus("ASS renderer is taking too long to start; check worker asset loading");
      }, 12000);
      void renderer.ready.then(() => { window.clearTimeout(readyTimer); if (!cancelled) setSubtitleStatus(""); }).catch((err: unknown) => {
        window.clearTimeout(readyTimer);
        console.error("[video-player] JASSUB failed:", err);
        if (!cancelled) setSubtitleStatus("ASS subtitle rendering failed");
      });
    } catch (err) {
      window.clearTimeout(readyTimer);
      console.error("[video-player] JASSUB initialization failed:", err);
      setSubtitleStatus("ASS subtitle rendering is unavailable in this runtime");
    }
    return () => {
      cancelled = true;
      window.clearTimeout(readyTimer);
      if (renderer && workerErrorHandler) renderer._worker.removeEventListener("error", workerErrorHandler);
      if (renderer) void renderer.destroy().catch((err: unknown) => console.warn("[video-player] JASSUB cleanup failed:", err));
    };
  }, [assContent, item.id, item.path]);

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
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const togglePlay = useCallback(() => {
    const vid = videoRef.current;
    if (!vid || loadError) return;
    if (vid.paused || vid.ended) {
      void vid.play().catch((err) => {
        console.error("[video-player] play failed:", err);
      });
    } else {
      vid.pause();
    }
  }, [loadError]);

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
      seekTo(vid.currentTime + delta);
    },
    [seekTo]
  );

  const stepFrame = useCallback(
    (dir: -1 | 1) => {
      const vid = videoRef.current;
      if (!vid) return;
      if (!vid.paused) vid.pause();
      seekTo(vid.currentTime + dir * frameStepSec);
    },
    [frameStepSec, seekTo]
  );

  const toggleFullscreen = useCallback(() => {
    const el = stageRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    } else {
      void el.requestFullscreen().catch(() => {});
    }
  }, []);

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
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        Boolean(target?.isContentEditable)
      ) {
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
        setMuted((prev) => !prev);
      } else if (k === "f") {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key === "[") {
        e.preventDefault();
        setRateIndex((prev) => Math.max(0, prev - 1));
      } else if (e.key === "]") {
        e.preventDefault();
        setRateIndex((prev) => Math.min(PLAYBACK_RATES.length - 1, prev + 1));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setMuted(false);
        setVolume((v) => Math.min(1, Math.round((v + 0.1) * 10) / 10));
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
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
  ]);

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const bufferedPct = duration > 0 ? Math.min(100, (bufferedEnd / duration) * 100) : 0;

  return (
    <main
      ref={stageRef}
      className="flex-1 min-w-0 h-full flex flex-col overflow-hidden select-none"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      {/* Top Toolbar */}
      <header
        className="h-11 px-4 border-b flex items-center justify-between gap-3 shrink-0"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--rule)",
        }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="h-7 px-2 rounded-[2px] flex items-center gap-1.5 text-[11.5px] font-light hover:bg-[var(--bg-hover)] transition-colors cursor-pointer shrink-0"
            style={{ color: "var(--ink-secondary)" }}
            title="Back to Explorer (Esc)"
          >
            <ArrowLeft className="w-3.5 h-3.5 stroke-[1.4]" />
            <span>Back</span>
          </button>

          <span
            className="h-3.5 w-[1px] shrink-0"
            style={{ backgroundColor: "var(--rule-strong)" }}
          />

          <Film
            className="w-3.5 h-3.5 stroke-[1.35] shrink-0"
            style={{ color: "var(--accent)" }}
          />

          <span
            className="text-[12.5px] font-light truncate"
            style={{ color: "var(--ink-primary)" }}
            title={item.path}
          >
            {item.name}
          </span>

          <span
            className="font-mono-tech text-[9.5px] uppercase px-1.5 py-[1px] rounded-[2px] shrink-0"
            style={{
              backgroundColor: "var(--bg-elevated)",
              color: "var(--ink-muted)",
            }}
          >
            {item.ext}
          </span>

          {(videoSize || item.media?.resolution) && (
            <span
              className="hidden md:inline font-mono-tech text-[10px] shrink-0"
              style={{ color: "var(--ink-faint)" }}
            >
              {videoSize ? `${videoSize.w}×${videoSize.h}` : item.media?.resolution}
            </span>
          )}

          {siblingVideos.length > 1 && (
            <div
              className="flex items-center gap-0.5 ml-1 pl-2 border-l shrink-0"
              style={{ borderColor: "var(--rule)" }}
            >
              <button
                type="button"
                disabled={!prevVideo}
                onClick={() => prevVideo && onSelectVideo(prevVideo)}
                className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                style={{ color: "var(--ink-secondary)" }}
                title="Previous video (Alt+Left)"
              >
                <ChevronLeft className="w-3.5 h-3.5 stroke-[1.5]" />
              </button>
              <span
                className="font-mono-tech text-[10px] px-1"
                style={{ color: "var(--ink-faint)" }}
              >
                {currentIdx + 1}/{siblingVideos.length}
              </span>
              <button
                type="button"
                disabled={!nextVideo}
                onClick={() => nextVideo && onSelectVideo(nextVideo)}
                className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                style={{ color: "var(--ink-secondary)" }}
                title="Next video (Alt+Right)"
              >
                <ChevronRight className="w-3.5 h-3.5 stroke-[1.5]" />
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={Boolean(loadError) || !videoSize || capturing}
            onClick={() => void handleCaptureFrame()}
            className="h-7 px-2.5 rounded-[2px] border flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer"
            style={{
              borderColor: capturedOk ? "var(--accent)" : "var(--rule)",
              color: capturedOk ? "var(--accent)" : "var(--ink-secondary)",
            }}
            title="Save current frame as PNG next to video"
          >
            {capturedOk ? (
              <Check className="w-3 h-3 stroke-[1.5]" />
            ) : (
              <Camera className="w-3 h-3 stroke-[1.4]" />
            )}
            <span className="hidden sm:inline">
              {capturedOk ? "Saved PNG" : "Frame"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onQuickCompress(item)}
            className="h-7 px-2.5 rounded-[2px] border flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
            style={{
              borderColor: "var(--rule)",
              color: "var(--ink-secondary)",
            }}
            title={t.ctxCompressTarget8mb}
          >
            <Scissors className="w-3 h-3 stroke-[1.4]" />
            <span className="hidden lg:inline">8MB</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenMediaStudio(item)}
            className="h-7 px-2.5 rounded-[2px] border flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
            style={{
              borderColor: "var(--rule)",
              color: "var(--ink-secondary)",
            }}
            title={t.ctxOpenFfmpegStudio}
          >
            <Sliders className="w-3 h-3 stroke-[1.4]" />
            <span className="hidden md:inline">FFmpeg</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenExternal(item.path)}
            className="h-7 px-2 rounded-[2px] border flex items-center gap-1 text-[11px] font-light hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
            style={{
              borderColor: "var(--rule)",
              color: "var(--ink-muted)",
            }}
            title="Open in default external app"
          >
            <ExternalLink className="w-3 h-3 stroke-[1.4]" />
          </button>

          <button
            type="button"
            onClick={onToggleInspector}
            className="w-7 h-7 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
            style={{
              borderColor: inspectorOpen ? "var(--accent)" : "var(--rule)",
              color: inspectorOpen ? "var(--accent)" : "var(--ink-muted)",
            }}
            title="Toggle Inspector"
          >
            <PanelRight className="w-3.5 h-3.5 stroke-[1.4]" />
          </button>
        </div>
      </header>

      {/* Video Stage */}
      <div
        className="flex-1 min-h-0 relative flex items-center justify-center overflow-hidden"
        style={{ backgroundColor: "#0a0a0b" }}
      >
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
                if (isActive) void v.play().catch((err) => console.info("[video-player] autoplay unavailable:", err));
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
              className="w-full h-full object-contain cursor-pointer"
            >
              {subtitleUrl && <track kind="subtitles" src={subtitleUrl} srcLang="en" label="Subtitles" default />}
            </video>
            {(subtitleStatus || subtitleFileName) && <div className="absolute bottom-3 left-3 px-2 py-1 rounded bg-black/70 text-[10px] text-white pointer-events-none">{subtitleStatus || `Subtitles: ${subtitleFileName}`}</div>}
            {embeddedSubtitleStreams.length > 0 && <select aria-label="Subtitle track" className="absolute bottom-3 right-3 z-10 max-w-[220px] h-7 px-2 rounded bg-black/80 border border-white/30 text-[10px] text-white" value={selectedEmbeddedSubtitle ?? ""} onChange={(event) => { const value = Number(event.target.value); setHasExternalSubtitle(false); setSubtitleFileName(""); setSelectedEmbeddedSubtitle(Number.isFinite(value) ? value : null); }}><option value="">No embedded subtitles</option>{embeddedSubtitleStreams.map((track) => <option key={track.streamIndex} value={track.streamIndex}>{track.title || track.language} · {track.codec.toUpperCase()}</option>)}</select>}

            {/* Subtle center play badge when paused */}
            {!playing && (
              <button
                type="button"
                onClick={togglePlay}
                aria-label="Play video"
                className="absolute w-14 h-14 rounded-full flex items-center justify-center backdrop-blur-md border transition-transform duration-150 hover:scale-105 cursor-pointer"
                style={{
                  backgroundColor: "rgba(12, 12, 14, 0.62)",
                  borderColor: "rgba(255, 255, 255, 0.22)",
                  color: "#ffffff",
                }}
              >
                <Play className="w-6 h-6 ml-0.5 fill-current stroke-[1.4]" />
              </button>
            )}
          </>
        ) : (
          /* Unsupported codec / preview fallback */
          <div
            className="max-w-md mx-6 p-6 rounded-[3px] border text-center space-y-4"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--rule-strong)",
            }}
          >
            <div className="flex justify-center">
              <div
                className="w-10 h-10 rounded-[3px] flex items-center justify-center border"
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
                {loadError ||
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
                className="h-8 px-3 rounded-[2px] text-[11.5px] font-normal flex items-center gap-1.5 cursor-pointer"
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
                className="h-8 px-3 rounded-[2px] border text-[11.5px] font-light flex items-center gap-1.5 hover:bg-[var(--bg-hover)] cursor-pointer"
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
                className="h-8 px-3 rounded-[2px] border text-[11.5px] font-light flex items-center gap-1.5 hover:bg-[var(--bg-hover)] cursor-pointer"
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

      {/* Transport & Scrubber Bar */}
      <footer
        className="px-4 pt-2 pb-3 border-t shrink-0 space-y-2"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--rule)",
        }}
      >
        {/* Scrubber Track */}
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
          className="relative h-4 flex items-center cursor-pointer group"
        >
          {hoverSeek && (
            <div
              className="absolute -top-6 -translate-x-1/2 px-1.5 py-0.5 rounded-[2px] font-mono-tech text-[9.5px] pointer-events-none border"
              style={{
                left: `${hoverSeek.ratio * 100}%`,
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--rule-strong)",
                color: "var(--ink-primary)",
              }}
            >
              {formatTime(hoverSeek.time)}
            </div>
          )}

          <div
            className="w-full h-[4px] group-hover:h-[6px] transition-all rounded-full relative overflow-hidden"
            style={{ backgroundColor: "var(--rule-strong)" }}
          >
            {/* Buffered */}
            <div
              className="absolute inset-y-0 left-0 opacity-35"
              style={{
                width: `${bufferedPct}%`,
                backgroundColor: "var(--ink-muted)",
              }}
            />
            {/* Played */}
            <div
              className="absolute inset-y-0 left-0"
              style={{
                width: `${progressPct}%`,
                backgroundColor: "var(--accent)",
              }}
            />
          </div>

          {/* Scrubber Thumb */}
          <div
            className="absolute w-2.5 h-2.5 rounded-full -translate-x-1/2 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none"
            style={{
              left: `${progressPct}%`,
              backgroundColor: "var(--accent)",
            }}
          />
        </div>

        {/* Controls Row */}
        <div className="flex items-center justify-between gap-3">
          {/* Left: Playback controls + Timecode */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={togglePlay}
              disabled={Boolean(loadError)}
              className="w-8 h-7 rounded-[2px] flex items-center justify-center cursor-pointer disabled:opacity-35"
              style={{
                backgroundColor: "var(--ink-primary)",
                color: "var(--bg-canvas)",
              }}
              title="Play / Pause (Space)"
            >
              {playing ? (
                <Pause className="w-3.5 h-3.5 fill-current stroke-[1.5]" />
              ) : (
                <Play className="w-3.5 h-3.5 ml-0.5 fill-current stroke-[1.5]" />
              )}
            </button>

            <button
              type="button"
              onClick={() => seekBy(-5)}
              disabled={Boolean(loadError)}
              className="w-7 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] disabled:opacity-35 cursor-pointer"
              style={{ color: "var(--ink-secondary)" }}
              title="Seek -5s (Left)"
            >
              <RotateCcw className="w-3.5 h-3.5 stroke-[1.4]" />
            </button>

            <button
              type="button"
              onClick={() => stepFrame(-1)}
              disabled={Boolean(loadError)}
              className="w-7 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] disabled:opacity-35 cursor-pointer"
              style={{ color: "var(--ink-muted)" }}
              title="Previous frame (,)"
            >
              <SkipBack className="w-3 h-3 stroke-[1.4]" />
            </button>

            <button
              type="button"
              onClick={() => stepFrame(1)}
              disabled={Boolean(loadError)}
              className="w-7 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] disabled:opacity-35 cursor-pointer"
              style={{ color: "var(--ink-muted)" }}
              title="Next frame (.)"
            >
              <SkipForward className="w-3 h-3 stroke-[1.4]" />
            </button>

            <button
              type="button"
              onClick={() => seekBy(5)}
              disabled={Boolean(loadError)}
              className="w-7 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] disabled:opacity-35 cursor-pointer"
              style={{ color: "var(--ink-secondary)" }}
              title="Seek +5s (Right)"
            >
              <RotateCw className="w-3.5 h-3.5 stroke-[1.4]" />
            </button>

            <div
              className="ml-2 font-mono-tech text-[11px] font-light tabular-nums"
              style={{ color: "var(--ink-secondary)" }}
            >
              <span>{formatTime(currentTime)}</span>
              <span className="mx-1" style={{ color: "var(--ink-faint)" }}>
                /
              </span>
              <span style={{ color: "var(--ink-muted)" }}>
                {formatTime(duration)}
              </span>
            </div>
          </div>

          {/* Right: Speed, Loop, Volume, Fullscreen */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setRateIndex((prev) => (prev + 1) % PLAYBACK_RATES.length)
              }
              className="h-7 px-2 rounded-[2px] border font-mono-tech text-[10.5px] hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{
                borderColor: playbackRate !== 1 ? "var(--accent)" : "var(--rule)",
                color:
                  playbackRate !== 1 ? "var(--accent)" : "var(--ink-secondary)",
              }}
              title="Playback speed ([ / ])"
            >
              {playbackRate}x
            </button>

            <button
              type="button"
              onClick={() => setLoop((prev) => !prev)}
              className="w-7 h-7 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{
                borderColor: loop ? "var(--accent)" : "var(--rule)",
                color: loop ? "var(--accent)" : "var(--ink-muted)",
              }}
              title="Toggle loop"
            >
              <Repeat className="w-3.5 h-3.5 stroke-[1.4]" />
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setMuted((prev) => !prev)}
                className="w-7 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{ color: "var(--ink-secondary)" }}
                title="Mute / Unmute (M)"
              >
                {muted || volume === 0 ? (
                  <VolumeX className="w-3.5 h-3.5 stroke-[1.4]" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5 stroke-[1.4]" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : volume}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setVolume(next);
                  if (next > 0 && muted) setMuted(false);
                }}
                aria-label="Volume"
                className="w-16 h-1 accent-[var(--accent)] cursor-pointer"
              />
            </div>

            <button
              type="button"
              onClick={toggleFullscreen}
              className="w-7 h-7 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{
                borderColor: "var(--rule)",
                color: "var(--ink-secondary)",
              }}
              title="Fullscreen (F)"
            >
              {isFullscreen ? (
                <Minimize2 className="w-3.5 h-3.5 stroke-[1.4]" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5 stroke-[1.4]" />
              )}
            </button>
          </div>
        </div>
      </footer>
    </main>
  );
}
