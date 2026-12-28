import type { WorkspaceItem } from "../../core/types";
import type { VideoSubtitleStream } from "../../core/mediaApi";

export const PLAYBACK_RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2] as const;
export const IDLE_HIDE_DELAY_MS = 2500;

export const SUPPORTED_SUBTITLE_CODECS = [
  "ass",
  "ssa",
  "subrip",
  "srt",
  "webvtt",
] as const;

export const SUPPORTED_SIDECAR_SUBTITLE_EXTS = ["srt", "vtt", "ass"] as const;

export type ActiveSubtitleSource = "off" | "external" | number;
export type OpenMenu = "speed" | "subtitles" | null;

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00";
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  if (hrs > 0) return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  return `${pad(mins)}:${pad(secs)}`;
}

export function formatFrameCaptureTimecode(seconds: number): string {
  return formatTime(seconds).replace(/:/g, "-");
}

export function parseFpsNumber(fpsLabel?: string): number {
  if (!fpsLabel) return 30;
  const match = fpsLabel.match(/([\d.]+)/);
  const parsed = match ? Number(match[1]) : 30;
  return Number.isFinite(parsed) && parsed > 0 && parsed <= 240 ? parsed : 30;
}

export function clampSeekTime(nextTime: number, duration: number): number {
  const max = Number.isFinite(duration) && duration > 0 ? duration : 0;
  if (!Number.isFinite(nextTime)) return 0;
  return Math.max(0, Math.min(max, nextTime));
}

function normalizePath(path: string): string {
  return path.replace(/\\/g, "/").toLowerCase();
}

export function findExternalSubtitleMatch(
  videoRelPath: string,
  subtitleFiles: WorkspaceItem[]
): WorkspaceItem | null {
  const videoPath = normalizePath(videoRelPath);
  const videoStem = videoPath.replace(/\.[^.]+$/, "");
  const candidates = subtitleFiles.filter((file) => {
    const ext = file.ext.toLowerCase();
    const path = normalizePath(file.relPath);
    return (
      (SUPPORTED_SIDECAR_SUBTITLE_EXTS as readonly string[]).includes(ext) &&
      (path.replace(/\.[^.]+$/, "") === videoStem ||
        path.startsWith(`${videoStem}.`))
    );
  });

  return (
    candidates.sort((a, b) => {
      const aExact =
        normalizePath(a.relPath).replace(/\.[^.]+$/, "") === videoStem;
      const bExact =
        normalizePath(b.relPath).replace(/\.[^.]+$/, "") === videoStem;
      return Number(bExact) - Number(aExact);
    })[0] ?? null
  );
}

export function filterSupportedSubtitleStreams(
  streams: VideoSubtitleStream[]
): VideoSubtitleStream[] {
  return streams.filter((stream) =>
    (SUPPORTED_SUBTITLE_CODECS as readonly string[]).includes(stream.codec)
  );
}

export function pickPreferredEmbeddedSubtitle(
  streams: VideoSubtitleStream[]
): VideoSubtitleStream | null {
  return (
    streams.find((stream) => stream.language.toLowerCase().startsWith("en")) ??
    streams[0] ??
    null
  );
}

export function detectTextEncoding(
  bytes: ArrayBuffer
): "utf-16le" | "utf-16be" | "utf-8" {
  if (bytes.byteLength >= 2) {
    const header = new Uint8Array(bytes, 0, 2);
    if (header[0] === 0xff && header[1] === 0xfe) return "utf-16le";
    if (header[0] === 0xfe && header[1] === 0xff) return "utf-16be";
  }
  return "utf-8";
}

export function convertSrtToWebVtt(srtText: string): string {
  const cleaned = srtText
    .replace(/^\uFEFF?\s*\d+\s*\r?\n/gm, "")
    .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, "$1.$2");
  return `WEBVTT\n\n${cleaned}`;
}

export function formatSubtitleTrackLabel(track: VideoSubtitleStream): string {
  const name = track.title || track.language || `Track ${track.streamIndex}`;
  return `${name} · ${track.codec.toUpperCase()}`;
}
