import { isTauriRuntime, tauriInvoke } from "../../core/ipc";
import type { EmbeddedYoutubeItem } from "../../core/types";

export async function listEmbeddedYoutube(
  workspaceId: string
): Promise<EmbeddedYoutubeItem[]> {
  if (!isTauriRuntime()) return [];
  return tauriInvoke<EmbeddedYoutubeItem[]>("list_embedded_youtube", {
    workspaceId,
  });
}

export async function addEmbeddedYoutube(
  workspaceId: string,
  videoId: string,
  url: string,
  title: string,
  note = ""
): Promise<EmbeddedYoutubeItem> {
  return tauriInvoke<EmbeddedYoutubeItem>("add_embedded_youtube", {
    workspaceId,
    videoId,
    url,
    title,
    note,
  });
}

export async function updateEmbeddedYoutube(
  id: string,
  title: string,
  note: string
): Promise<void> {
  if (!isTauriRuntime()) return;
  await tauriInvoke<void>("update_embedded_youtube", { id, title, note });
}

export async function removeEmbeddedYoutube(id: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await tauriInvoke<void>("remove_embedded_youtube", { id });
}

export async function downloadYoutubeVideo(
  workspaceId: string,
  relDir: string,
  url: string,
  format: "mp4" | "mp3" = "mp4"
): Promise<string> {
  return tauriInvoke<string>("download_youtube_video", {
    workspaceId,
    relDir,
    url,
    format,
  });
}

/**
 * Extracts a 11-char YouTube video ID from watch, youtu.be, shorts, embed, or live URLs.
 */
export function extractYoutubeVideoId(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl.trim());
    const host = u.hostname.replace(/^www\./, "").toLowerCase();
    if (host === "youtu.be") {
      const id = u.pathname.split("/").filter(Boolean)[0];
      return id && /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (
      host === "youtube.com" ||
      host === "m.youtube.com" ||
      host === "music.youtube.com" ||
      host === "youtube-nocookie.com"
    ) {
      if (u.pathname === "/watch") {
        const v = u.searchParams.get("v");
        return v && /^[a-zA-Z0-9_-]{11}$/.test(v) ? v : null;
      }
      const parts = u.pathname.split("/").filter(Boolean);
      if (
        parts.length >= 2 &&
        (parts[0] === "shorts" || parts[0] === "embed" || parts[0] === "live")
      ) {
        const id = parts[1];
        return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function getYoutubeThumbnail(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

export function getYoutubeEmbedUrl(videoId: string): string {
  return `https://www.youtube-nocookie.com/embed/${videoId}?rel=0&enablejsapi=1&origin=${encodeURIComponent(window.location.origin)}`;
}
