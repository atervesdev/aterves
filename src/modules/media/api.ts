import { isTauriRuntime, tauriInvoke } from "../../core/ipc";
import type { MediaSpecs } from "../../core/types";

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

export interface FfmpegJobRequest {
  inputPath: string;
  outputFilename: string;
  mode: "ui" | "raw";
  targetMb?: number | null;
  format?: string | null;
  crf?: number | null;
  audioBitrateKbps?: number | null;
  maxHeight?: number | null;
  fps?: number | null;
  muteAudio?: boolean | null;
  rawArgs?: string | null;
}

export interface ImageJobRequest {
  inputPath: string;
  outputFilename: string;
  format: "webp" | "jpg" | "png" | "avif";
  quality: number;
  lossless: boolean;
  resizeWidth?: number | null;
  resizeHeight?: number | null;
  keepAspect: boolean;
  stripMetadata: boolean;
  grayscale: boolean;
  rawArgs?: string | null;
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

export async function extractVideoSubtitle(path: string, streamIndex: number, codec: string): Promise<string> {
  return tauriInvoke<string>("extract_video_subtitle", { path, streamIndex, codec });
}

export async function runFfmpegJob(request: FfmpegJobRequest): Promise<string> {
  return tauriInvoke<string>("run_ffmpeg_job", { request });
}

export async function runImageJob(request: ImageJobRequest): Promise<string> {
  return tauriInvoke<string>("run_image_job", { request });
}
