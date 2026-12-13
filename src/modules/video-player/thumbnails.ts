import { useEffect, useState } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { isTauriRuntime } from "../../core/ipc";
import type { WorkspaceItem } from "../../core/types";
import { getVideoThumbnail } from "./api";

const thumbUrlCache = new Map<string, string>();
const failedCache = new Set<string>();
const inflightMap = new Map<string, Promise<string | null>>();

const MAX_CONCURRENT = 3;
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

function cacheKeyFor(item: Pick<WorkspaceItem, "path" | "sizeBytes" | "modified">): string {
  return `${item.path}|${item.sizeBytes}|${item.modified}`;
}

function captureViaCanvasFallback(assetUrl: string): Promise<string | null> {
  return new Promise((resolve) => {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "metadata";
    video.crossOrigin = "anonymous";

    let settled = false;
    const finish = (result: string | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      video.pause();
      video.removeAttribute("src");
      video.load();
      resolve(result);
    };

    const timer = window.setTimeout(() => finish(null), 6000);

    video.onloadedmetadata = () => {
      const dur = Number.isFinite(video.duration) ? video.duration : 0;
      const targetTime = dur > 1.2 ? 1 : dur > 0 ? Math.min(dur * 0.1, 0.5) : 0;
      try {
        video.currentTime = targetTime;
      } catch {
        finish(null);
      }
    };

    video.onseeked = () => {
      try {
        const vw = video.videoWidth;
        const vh = video.videoHeight;
        if (!vw || !vh) {
          finish(null);
          return;
        }
        const maxW = 480;
        const scale = vw > maxW ? maxW / vw : 1;
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(vw * scale));
        canvas.height = Math.max(1, Math.round(vh * scale));
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          finish(null);
          return;
        }
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              finish(null);
              return;
            }
            finish(URL.createObjectURL(blob));
          },
          "image/jpeg",
          0.8
        );
      } catch {
        finish(null);
      }
    };

    video.onerror = () => finish(null);
    video.src = assetUrl;
  });
}

export async function loadVideoThumbnailUrl(
  item: Pick<WorkspaceItem, "path" | "sizeBytes" | "modified">
): Promise<string | null> {
  if (!isTauriRuntime()) return null;

  const key = cacheKeyFor(item);
  const cached = thumbUrlCache.get(key);
  if (cached) return cached;
  if (failedCache.has(key)) return null;

  const existing = inflightMap.get(key);
  if (existing) return existing;

  const promise = runQueued(async () => {
    try {
      const thumbPath = await getVideoThumbnail(item.path);
      if (thumbPath) {
        const url = convertFileSrc(thumbPath);
        thumbUrlCache.set(key, url);
        return url;
      }
    } catch {
      // Fallback to offscreen HTML5 <video> + <canvas> (e.g. when ffmpeg is not installed)
      const fallbackUrl = await captureViaCanvasFallback(convertFileSrc(item.path));
      if (fallbackUrl) {
        thumbUrlCache.set(key, fallbackUrl);
        return fallbackUrl;
      }
    }
    failedCache.add(key);
    return null;
  }).finally(() => {
    inflightMap.delete(key);
  });

  inflightMap.set(key, promise);
  return promise;
}

export function getCachedVideoThumbnailUrl(
  item: Pick<WorkspaceItem, "path" | "sizeBytes" | "modified">
): string | null {
  return thumbUrlCache.get(cacheKeyFor(item)) ?? null;
}

export function useVideoThumbnail(
  item: Pick<WorkspaceItem, "path" | "sizeBytes" | "modified" | "category"> | null | undefined,
  enabled = true
): string | null {
  const isVideo = Boolean(item && item.category === "video");
  const key = item && isVideo ? cacheKeyFor(item) : "";
  const [url, setUrl] = useState<string | null>(() =>
    key ? thumbUrlCache.get(key) ?? null : null
  );

  useEffect(() => {
    if (!isVideo || !item || !enabled) {
      setUrl(key ? thumbUrlCache.get(key) ?? null : null);
      return;
    }

    const immediate = thumbUrlCache.get(key);
    if (immediate) {
      setUrl(immediate);
      return;
    }

    setUrl(null);
    let cancelled = false;
    void loadVideoThumbnailUrl(item).then((resolved) => {
      if (!cancelled && resolved) {
        setUrl(resolved);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [isVideo, key, enabled, item]);

  return url;
}
