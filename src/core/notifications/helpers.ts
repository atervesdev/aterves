import type { NotificationCategory, NotificationEntry } from "./types";

export function makeNotificationId(): string {
  return `ntf-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function recomputeCounts(items: NotificationEntry[]): {
  unreadCount: number;
  unreadErrorCount: number;
  totalErrorCount: number;
} {
  let unreadCount = 0;
  let unreadErrorCount = 0;
  let totalErrorCount = 0;
  for (const it of items) {
    if (!it.read) {
      unreadCount += 1;
      if (it.level === "error") unreadErrorCount += 1;
    }
    if (it.level === "error") totalErrorCount += 1;
  }
  return { unreadCount, unreadErrorCount, totalErrorCount };
}

export function extractErrorInfo(err: unknown): { summary: string; detail: string } {
  if (err === null || err === undefined) {
    return { summary: "Unknown error", detail: "" };
  }
  if (typeof err === "string") {
    const trimmed = err.trim();
    const firstLine = trimmed.split(/\r?\n/)[0] ?? trimmed;
    return {
      summary: firstLine.slice(0, 180) || "Unknown error",
      detail: trimmed.length > firstLine.length || trimmed.length > 180 ? trimmed : "",
    };
  }
  if (err instanceof Error) {
    const msg = (err.message || err.name || "Unknown error").trim();
    const firstLine = msg.split(/\r?\n/)[0] ?? msg;
    const stack = err.stack?.trim() || "";
    const detail = stack && stack !== firstLine ? stack : msg.length > 180 ? msg : "";
    return {
      summary: firstLine.slice(0, 180),
      detail,
    };
  }
  try {
    const raw = JSON.stringify(err, null, 2);
    return {
      summary: raw.slice(0, 180),
      detail: raw.length > 180 ? raw : "",
    };
  } catch {
    const s = String(err);
    return { summary: s.slice(0, 180), detail: s.length > 180 ? s : "" };
  }
}

export function inferCategoryFromModule(moduleId: string, targetFile?: string): {
  category: NotificationCategory;
  source: string;
} {
  const m = moduleId.toLowerCase();
  const tf = (targetFile ?? "").toLowerCase();
  if (m.includes("youtube") || tf.includes("yt-dlp")) {
    return { category: "downloads", source: "YouTube" };
  }
  if (m.includes("media") || m.includes("ffmpeg")) {
    return { category: "media", source: "Media Studio" };
  }
  if (m.includes("image-editor")) {
    return { category: "media", source: "PLG.08 Image Editor" };
  }
  if (m.includes("ai")) {
    return { category: "auto-tag", source: "PLG.13 AI" };
  }
  if (m.includes("vault")) {
    return { category: "vault", source: "PLG.31 Vault" };
  }
  if (m.includes("archive")) {
    return { category: "archive", source: "PLG.23 Archive" };
  }
  if (m.includes("clipboard")) {
    return { category: "downloads", source: "PLG.04 Clipboard" };
  }
  if (m.includes("file-op") || m === "files") {
    return { category: "files", source: "File Transfer" };
  }
  if (m.includes("vpn")) {
    return { category: "vpn", source: "PLG.33 VPN" };
  }
  if (m.includes("focus")) {
    return { category: "focus", source: "Focus Timer" };
  }
  if (m.includes("backup")) {
    return { category: "backup", source: "Backup" };
  }
  return { category: "module", source: moduleId || "Operation" };
}

export function defaultSourceForCategory(category: NotificationCategory): string {
  switch (category) {
    case "ai":
      return "PLG.13 AI";
    case "auto-tag":
      return "Auto-Tag";
    case "media":
      return "Media";
    case "files":
      return "Files";
    case "vault":
      return "PLG.31 Vault";
    case "archive":
      return "PLG.23 Archive";
    case "downloads":
      return "Downloads";
    case "focus":
      return "Focus";
    case "vpn":
      return "PLG.33 VPN";
    case "backup":
      return "Backup";
    case "module":
      return "Aterves";
    case "system":
    default:
      return "System";
  }
}

export function formatNotificationsLogText(
  entries: NotificationEntry[],
  onlyErrors = false
): string {
  const list = onlyErrors ? entries.filter((e) => e.level === "error") : entries;
  if (list.length === 0) return "No log entries.";
  return list
    .map((e) => {
      const ts = new Date(e.createdAt).toISOString();
      const head = `[${ts}] [${e.level.toUpperCase()}] [${e.source || e.category}] ${e.title}`;
      const body = e.message ? `\n  Message: ${e.message}` : "";
      const detail = e.detail ? `\n  Detail: ${e.detail.replace(/\n/g, "\n    ")}` : "";
      return `${head}${body}${detail}`;
    })
    .join("\n\n");
}
