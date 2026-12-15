import { isTauriRuntime, tauriInvoke } from "../../core/ipc";

export type Waifu2xModelId =
  | "models-upconv_7_anime_style_art_rgb"
  | "models-cunet"
  | "models-upconv_7_photo";

export type Waifu2xScale = 1 | 2 | 4 | 8 | 16 | 32;
export type Waifu2xNoise = -1 | 0 | 1 | 2 | 3;

export interface Waifu2xJobRequest {
  inputPaths: string[];
  outputFilename?: string | null;
  scale: Waifu2xScale;
  noise: Waifu2xNoise;
  model: Waifu2xModelId;
  tta: boolean;
  tileSize: number;
  gpuId?: number | null;
}

export interface Waifu2xDoneEvent {
  jobId: string;
  inputPath: string;
  outputPath: string;
  scale: number;
  model: string;
}

export async function runWaifu2xJob(request: Waifu2xJobRequest): Promise<string> {
  if (!isTauriRuntime()) {
    return `W2X-preview-${Date.now()}`;
  }
  return tauriInvoke<string>("run_waifu2x_job", { request });
}
