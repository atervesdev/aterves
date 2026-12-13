import { isTauriRuntime, tauriInvoke } from "../../core/ipc";

export interface ExifTag {
  key: string;
  value: string;
}

export interface ImageExifInfo {
  width: number;
  height: number;
  codec: string;
  pixFmt: string;
  colorSpace: string;
  fileSizeLabel: string;
  tags: ExifTag[];
}

export interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ImageEditRequest {
  inputPath: string;
  outputFilename: string;
  format: "webp" | "jpg" | "png" | "avif";
  quality: number;
  lossless: boolean;
  crop?: CropRect | null;
  flipH: boolean;
  flipV: boolean;
  rotateDeg: number;
  resizeWidth?: number | null;
  resizeHeight?: number | null;
  keepAspect: boolean;
  stripMetadata: boolean;
  grayscale: boolean;
}

export interface SplitImageRequest {
  inputPath: string;
  cols: number;
  rows: number;
  format: "png" | "webp" | "jpg";
  quality: number;
}

export async function inspectImageExif(path: string): Promise<ImageExifInfo | null> {
  if (!isTauriRuntime()) return null;
  return tauriInvoke<ImageExifInfo>("inspect_image_exif", { path });
}

export async function runImageEdit(request: ImageEditRequest): Promise<string> {
  return tauriInvoke<string>("run_image_edit", { request });
}

export async function splitImage(request: SplitImageRequest): Promise<string> {
  return tauriInvoke<string>("split_image", { request });
}
