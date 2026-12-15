import { useEffect, useState } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { isTauriRuntime, tauriInvoke } from "../ipc";

export interface ImageThumbItem {
  path: string;
  ext: string;
  sizeBytes: number;
  modified: string;
  category: string;
}

const MAX_CACHE_ENTRIES = 450;
const SMALL_DIRECT_BYTES = 250 * 1024; // <= 250 KB renders directly without thumbnailing
const MAX_CONCURRENT = 4;

interface CacheEntry {
  url: string;
  isBlob: boolean;
}

const thumbCache = new Map<string, CacheEntry>();
const inflightMap = new Map<string, Promise<string | null>>();

let activeCount = 0;
const queue: Array<() => void> = [];

function runQueued<T>(task: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const start = () => {
      activeCount += 1;
      task()
        .then(resolve, reject)
        .finally(() => {
          activeCount -= 1;
          const next = queue.shift();
          if (next) next();
        });
    };
    if (activeCount < MAX_CONCURRENT) {
      start();
    } else {
      queue.push(start);
    }
  });
}

function setCachedThumb(key: string, entry: CacheEntry) {
  if (thumbCache.has(key)) {
    thumbCache.delete(key);
  }
  thumbCache.set(key, entry);

  while (thumbCache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = thumbCache.keys().next().value;
    if (!oldestKey) break;
    const evicted = thumbCache.get(oldestKey);
    thumbCache.delete(oldestKey);
    if (evicted?.isBlob) {
      URL.revokeObjectURL(evicted.url);
    }
  }
}

function cacheKeyFor(item: Pick<ImageThumbItem, "path" | "sizeBytes" | "modified">): string {
  return `${item.path}|${item.sizeBytes}|${item.modified}`;
}

async function downscaleViaCanvas(assetUrl: string): Promise<string | null> {
  try {
    const res = await fetch(assetUrl);
    if (!res.ok) return null;
    const blob = await res.blob();
    const bitmap = await createImageBitmap(blob);
    try {
      const maxDim = 360;
      const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height, 1));
      const w = Math.max(1, Math.round(bitmap.width * scale));
      const h = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.drawImage(bitmap, 0, 0, w, h);
      return await new Promise<string | null>((resolve) => {
        canvas.toBlob(
          (out) => {
            if (!out) {
              resolve(null);
              return;
            }
            resolve(URL.createObjectURL(out));
          },
          "image/jpeg",
          0.8
        );
      });
    } finally {
      bitmap.close();
    }
  } catch {
    return null;
  }
}

export async function loadImageThumbnailUrl(
  item: Pick<ImageThumbItem, "path" | "ext" | "sizeBytes" | "modified">
): Promise<string | null> {
  if (!isTauriRuntime()) return null;

  const key = cacheKeyFor(item);
  const cached = thumbCache.get(key);
  if (cached) {
    // Refresh LRU recency
    thumbCache.delete(key);
    thumbCache.set(key, cached);
    return cached.url;
  }

  const extLower = item.ext.toLowerCase();
  if (extLower === "svg" || extLower === "gif" || item.sizeBytes <= SMALL_DIRECT_BYTES) {
    const directUrl = convertFileSrc(item.path);
    setCachedThumb(key, { url: directUrl, isBlob: false });
    return directUrl;
  }

  const existing = inflightMap.get(key);
  if (existing) return existing;

  const promise = runQueued(async () => {
    try {
      const thumbPath = await tauriInvoke<string>("get_image_thumbnail", {
        path: item.path,
      });
      if (thumbPath) {
        const url = convertFileSrc(thumbPath);
        setCachedThumb(key, { url, isBlob: false });
        return url;
      }
    } catch {
      // Backend magick/ffmpeg unavailable: downscale once in a bounded canvas queue
      const blobUrl = await downscaleViaCanvas(convertFileSrc(item.path));
      if (blobUrl) {
        setCachedThumb(key, { url: blobUrl, isBlob: true });
        return blobUrl;
      }
    }
    const fallbackUrl = convertFileSrc(item.path);
    setCachedThumb(key, { url: fallbackUrl, isBlob: false });
    return fallbackUrl;
  }).finally(() => {
    inflightMap.delete(key);
  });

  inflightMap.set(key, promise);
  return promise;
}

export function useImageThumbnail(
  item: ImageThumbItem | null | undefined,
  enabled = true
): string | null {
  const isImage = Boolean(item && item.category === "image");
  const key = item && isImage ? cacheKeyFor(item) : "";
  const [url, setUrl] = useState<string | null>(() =>
    key ? thumbCache.get(key)?.url ?? null : null
  );

  useEffect(() => {
    if (!isImage || !item || !enabled) {
      setUrl(key ? thumbCache.get(key)?.url ?? null : null);
      return;
    }

    const immediate = thumbCache.get(key)?.url;
    if (immediate) {
      setUrl(immediate);
      return;
    }

    setUrl(null);
    let cancelled = false;
    void loadImageThumbnailUrl(item).then((resolved) => {
      if (!cancelled && resolved) {
        setUrl(resolved);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [isImage, key, enabled, item]);

  return url;
}
