import type { VideoSubtitleStream } from "../../mediaApi";
import type { WorkspaceItem } from "../../types";

export const QUICK_ACTION_JP: Record<string, string> = {
  note: "記録",
  file: "新規",
  folder: "階層",
  paste: "貼付",
  youtube: "映像",
  moodboard: "画廊",
  sparkles: "対話",
  calculator: "電卓",
  search: "検索",
  timer: "集中",
  wallet: "出納",
  tasks: "課題",
  compare: "差分",
  storage: "容量",
  git: "版管理",
  swatches: "色彩",
  bookmarks: "栞",
  devtools: "工具",
  vpn: "通信",
  clipboard: "履歴",
};

export function formatInspectorFileId(id: string): string {
  return id.replace(/^(?:lazy|pc):|^lib:[^:]+:/i, "").toUpperCase();
}

export function collectVideoSubtitles(
  item: Pick<WorkspaceItem, "relPath" | "media">,
  workspaceItems: readonly Pick<WorkspaceItem, "name" | "ext" | "relPath">[],
  probedSubs: readonly VideoSubtitleStream[]
): string[] {
  const norm = (p: string) => p.replace(/\\/g, "/").toLowerCase();
  const videoStem = norm(item.relPath).replace(/\.[^.]+$/, "");
  const extSubs = workspaceItems
    .filter((f) => {
      const ext = f.ext.toLowerCase();
      const p = norm(f.relPath);
      return (
        ["srt", "vtt", "ass"].includes(ext) &&
        (p.replace(/\.[^.]+$/, "") === videoStem || p.startsWith(`${videoStem}.`))
      );
    })
    .map((f) => f.name);

  const embeddedSubs =
    item.media?.subtitleTracks && item.media.subtitleTracks.length > 0
      ? item.media.subtitleTracks
      : probedSubs.map(
          (s) =>
            `${s.title || s.language || `Track ${s.streamIndex}`} (${s.codec.toUpperCase()})`
        );

  return [...embeddedSubs, ...extSubs];
}

export function isAiAutoTagUnsupported(
  item: Pick<WorkspaceItem, "category">,
  aiSupportsVision: boolean
): boolean {
  return (
    item.category === "video" ||
    (item.category === "image" && !aiSupportsVision)
  );
}

export function normalizeTagInput(raw: string): string {
  return raw.trim().toUpperCase();
}
