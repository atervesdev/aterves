import { isTauriRuntime, tauriInvoke } from "./ipc";
import type { MediaSpecs } from "./types";

export interface MediaToolsStatus {
  ffmpegFound: boolean;
  ffmpegPath: string;
  ffmpegVersion: string;
  ffprobeFound: boolean;
  ffprobePath: string;
  ytDlpFound: boolean;
  ytDlpPath: string;
  ytDlpVersion: string;
  waifu2xFound: boolean;
  waifu2xPath: string;
  waifu2xModels: string[];
}

export interface ProbeResult {
  media: MediaSpecs;
  durationSec: number | null;
  subtitleStreams: VideoSubtitleStream[];
}

export interface VideoSubtitleStream {
  streamIndex: number;
  codec: string;
  language: string;
  title: string;
}

export interface JobProgressPayload {
  id: string;
  targetFile: string;
  outputPath: string;
  progress: number;
  status: "running" | "done" | "error";
  detail?: string | null;
}

export async function checkMediaTools(): Promise<MediaToolsStatus> {
  if (!isTauriRuntime()) {
    return {
      ffmpegFound: false,
      ffmpegPath: "ffmpeg",
      ffmpegVersion: "",
      ffprobeFound: false,
      ffprobePath: "ffprobe",
      ytDlpFound: false,
      ytDlpPath: "yt-dlp",
      ytDlpVersion: "",
      waifu2xFound: false,
      waifu2xPath: "waifu2x-ncnn-vulkan",
      waifu2xModels: [],
    };
  }
  return tauriInvoke<MediaToolsStatus>("check_media_tools");
}

export async function probeMedia(
  fileId: string,
  path: string
): Promise<ProbeResult | null> {
  if (!isTauriRuntime()) return null;
  return tauriInvoke<ProbeResult>("probe_media", { fileId, path });
}

export async function extractVideoSubtitle(
  path: string,
  streamIndex: number,
  codec: string
): Promise<string> {
  return tauriInvoke<string>("extract_video_subtitle", { path, streamIndex, codec });
}
