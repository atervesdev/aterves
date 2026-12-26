import { extractYoutubeVideoId } from "../../core/youtubeUtils";

export type SmartClipboardPayload =
  | {
      kind: "text";
      content: string;
      suggestedName: string;
      suggestedExt: string;
      detectedLabel: string;
    }
  | {
      kind: "image";
      source: "clipboard" | "url";
      previewUrl: string;
      base64Data?: string;
      sourceUrl?: string;
      suggestedName: string;
      sizeLabel?: string;
    }
  | {
      kind: "url";
      url: string;
      isRawLink: boolean;
      suggestedName: string;
      suggestedExt: string;
      host: string;
    }
  | {
      kind: "youtube";
      url: string;
      videoId: string;
    };

const IMAGE_EXTENSIONS = new Set([
  "png",
  "jpg",
  "jpeg",
  "webp",
  "gif",
  "avif",
  "bmp",
  "svg",
]);

const RAW_FILE_EXTENSIONS = new Set([
  "txt",
  "md",
  "json",
  "yaml",
  "yml",
  "toml",
  "xml",
  "csv",
  "html",
  "htm",
  "css",
  "js",
  "ts",
  "tsx",
  "jsx",
  "py",
  "rs",
  "sh",
  "sql",
  "ini",
  "env",
  "log",
]);

function timestampStamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(
    d.getHours()
  )}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error ?? new Error("Failed to read image"));
    reader.readAsDataURL(blob);
  });
}

function detectTextFormat(text: string): { ext: string; label: string } {
  const trimmed = text.trim();
  if (
    (trimmed.startsWith("{") && trimmed.endsWith("}")) ||
    (trimmed.startsWith("[") && trimmed.endsWith("]"))
  ) {
    try {
      JSON.parse(trimmed);
      return { ext: ".json", label: "JSON" };
    } catch {
      // fall through
    }
  }
  if (/^<!doctype\s+html|^<html[\s>]|^<(div|section|main|head|body)[\s>]/i.test(trimmed)) {
    return { ext: ".html", label: "HTML" };
  }
  if (/^(def\s+\w+|class\s+\w+.*:|import\s+\w+|from\s+\w+\s+import)/m.test(trimmed)) {
    return { ext: ".py", label: "Python" };
  }
  if (
    /^(import\s+.*from\s+["']|export\s+(default\s+)?(function|const|interface|type)|interface\s+\w+\s*\{)/m.test(
      trimmed
    )
  ) {
    return { ext: ".ts", label: "TypeScript" };
  }
  if (/^(const|let|var|function)\s+\w+/m.test(trimmed)) {
    return { ext: ".js", label: "JavaScript" };
  }
  if (/^(fn\s+\w+|use\s+\w+::|pub\s+(fn|struct|enum))/m.test(trimmed)) {
    return { ext: ".rs", label: "Rust" };
  }
  if (/^#!\s*\/bin\/(ba)?sh/m.test(trimmed)) {
    return { ext: ".sh", label: "Shell" };
  }
  if (/^[.#@]?[a-zA-Z0-9_-]+\s*\{[\s\S]*?:[\s\S]*?;/m.test(trimmed)) {
    return { ext: ".css", label: "CSS" };
  }
  if (/^#{1,6}\s+\S+/m.test(trimmed)) {
    return { ext: ".md", label: "Markdown" };
  }
  return { ext: ".txt", label: "Text" };
}

function parseSingleUrl(text: string): URL | null {
  const trimmed = text.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  if (!/^https?:\/\//i.test(trimmed)) return null;
  try {
    return new URL(trimmed);
  } catch {
    return null;
  }
}

export async function classifyClipboard(
  data: DataTransfer | null
): Promise<SmartClipboardPayload | null> {
  if (!data) return null;

  // 1. Check for pasted image binary from clipboard (screenshots, copied images)
  const items = Array.from(data.items ?? []);
  const imageItem = items.find((it) => it.kind === "file" && it.type.startsWith("image/"));
  if (imageItem) {
    const file = imageItem.getAsFile();
    if (file) {
      const dataUrl = await readBlobAsDataUrl(file);
      const mimeExt = file.type.split("/")[1]?.replace("jpeg", "jpg") || "png";
      const safeExt = IMAGE_EXTENSIONS.has(mimeExt) ? mimeExt : "png";
      return {
        kind: "image",
        source: "clipboard",
        previewUrl: dataUrl,
        base64Data: dataUrl,
        suggestedName: `paste_${timestampStamp()}.${safeExt}`,
        sizeLabel: formatBytes(file.size),
      };
    }
  }

  // 2. Check plain text
  const text = data.getData("text/plain");
  if (!text || !text.trim()) return null;

  const trimmed = text.trim();

  // 2a. Data URL image
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(trimmed)) {
    const match = trimmed.match(/^data:image\/([a-z]+);base64,/i);
    const ext = match?.[1]?.replace("jpeg", "jpg") || "png";
    return {
      kind: "image",
      source: "clipboard",
      previewUrl: trimmed,
      base64Data: trimmed,
      suggestedName: `paste_${timestampStamp()}.${ext}`,
    };
  }

  // 2b. Single URL check
  const parsedUrl = parseSingleUrl(trimmed);
  if (parsedUrl) {
    // YouTube URL?
    const videoId = extractYoutubeVideoId(trimmed);
    if (videoId) {
      return {
        kind: "youtube",
        url: trimmed,
        videoId,
      };
    }

    const lastSegment = parsedUrl.pathname.split("/").filter(Boolean).pop() ?? "";
    const decodedSeg = decodeURIComponent(lastSegment).replace(/[<>:"/\\|?*]/g, "_");
    const dotIdx = decodedSeg.lastIndexOf(".");
    const extRaw =
      dotIdx > 0 && dotIdx < decodedSeg.length - 1
        ? decodedSeg.slice(dotIdx + 1).toLowerCase()
        : "";

    // Direct Image URL?
    if (IMAGE_EXTENSIONS.has(extRaw)) {
      return {
        kind: "image",
        source: "url",
        previewUrl: trimmed,
        sourceUrl: trimmed,
        suggestedName: decodedSeg || `image_${timestampStamp()}.${extRaw}`,
      };
    }

    // Raw link or general URL
    const host = parsedUrl.hostname.replace(/^www\./, "");
    const isRawHost =
      host === "raw.githubusercontent.com" ||
      host === "gist.githubusercontent.com" ||
      host === "pastebin.com";
    const isRawLink = isRawHost || RAW_FILE_EXTENSIONS.has(extRaw);

    const suggestedExt = extRaw ? `.${extRaw}` : ".txt";
    const baseName =
      dotIdx > 0
        ? decodedSeg.slice(0, dotIdx)
        : decodedSeg || host.replace(/\./g, "_");

    return {
      kind: "url",
      url: trimmed,
      isRawLink,
      suggestedName: baseName,
      suggestedExt,
      host,
    };
  }

  // 3. Plain text / code snippet
  const detected = detectTextFormat(text);
  return {
    kind: "text",
    content: text,
    suggestedName: `clip_${timestampStamp()}`,
    suggestedExt: detected.ext,
    detectedLabel: detected.label,
  };
}
