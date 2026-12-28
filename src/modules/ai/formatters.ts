import type { AiMessageDto, AiModelInfo } from "./types";

export const IMAGE_EXTS = new Set(["png", "jpg", "jpeg", "webp", "gif", "bmp"]);
const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export const STARTER_PROMPTS = [
  "Find recent files in this workspace and list any that are missing tags.",
  "Find me an invoice or receipt from the past week and summarize it.",
  "Help me brainstorm a structured outline for a creative project brief.",
];

export function formatTime(unixSec: number, now: Date = new Date()): string {
  if (!unixSec) return "";
  const d = new Date(unixSec * 1000);
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const pad = (n: number) => String(n).padStart(2, "0");
  if (sameDay) return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return `${SHORT_MONTHS[d.getMonth()]} ${d.getDate()}`;
}

export function formatToolLabel(name?: string): string {
  if (!name) return "Tool";
  const map: Record<string, string> = {
    search_files: "Search files",
    read_file: "Read file",
    tag_file: "Tag file",
    list_tags: "List tags",
  };
  if (map[name]) return map[name];
  return name.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export function formatProviderLabel(mode: string): string {
  if (mode === "ollama") return "Ollama";
  if (mode === "openai") return "OpenAI";
  if (mode === "openai-extended") return "OpenAI Compatible";
  return mode;
}

export function formatCtxShort(n: number): string {
  return n >= 1024 ? `${Math.round(n / 1024)}K` : String(n);
}

export function formatWordCount(text: string): string {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  if (words <= 1) return `${text.trim().length} chars`;
  return `${words} words`;
}

export function classifyAttachmentKind(filename: string): "image" | "file" {
  const ext = filename.includes(".")
    ? filename.split(".").pop()!.toLowerCase()
    : "";
  return IMAGE_EXTS.has(ext) ? "image" : "file";
}

export function dedupeModelChoices(
  models: AiModelInfo[],
  activeModel: string
): AiModelInfo[] {
  const seen = new Set<string>();
  const out: AiModelInfo[] = [];
  for (const m of models) {
    if (!seen.has(m.id)) {
      seen.add(m.id);
      out.push(m);
    }
  }
  if (activeModel && !seen.has(activeModel)) {
    out.unshift({ id: activeModel, ownedBy: "custom" });
  }
  return out;
}

/**
 * Normalizes raw IPC message payloads before rendering so missing or malformed
 * fields never crash the chat history UI.
 */
export function normalizeAiMessages(
  rows: unknown,
  fallbackChatId: string
): AiMessageDto[] {
  if (!Array.isArray(rows)) return [];
  const asString = (value: unknown) => (typeof value === "string" ? value : "");

  return rows.flatMap((raw, index): AiMessageDto[] => {
    if (!raw || typeof raw !== "object") return [];
    const row = raw as Record<string, unknown>;
    if (typeof row.id !== "string" || typeof row.content !== "string") {
      return [];
    }
    const role: AiMessageDto["role"] =
      row.role === "user" || row.role === "system" || row.role === "tool"
        ? row.role
        : "assistant";
    return [
      {
        id: row.id || `history-${index}`,
        chatId: asString(row.chatId) || fallbackChatId,
        role,
        content: row.content,
        reasoning: asString(row.reasoning),
        attachmentsJson: asString(row.attachmentsJson),
        model: asString(row.model),
        usageJson: asString(row.usageJson),
        toolCallsJson: asString(row.toolCallsJson),
        toolCallId: asString(row.toolCallId),
        toolName: asString(row.toolName),
        createdAt:
          typeof row.createdAt === "number" && Number.isFinite(row.createdAt)
            ? row.createdAt
            : 0,
      },
    ];
  });
}

export interface ToolFileCardItem {
  relPath: string;
  name: string;
  ext?: string;
  category?: string;
  size?: string;
  modified?: string;
  tags?: string[];
  note?: string;
  snippet?: string;
}

export function parseToolResultPayload(content: string): {
  summary: string;
  fileItems: ToolFileCardItem[];
} {
  try {
    const parsed = JSON.parse(content) as Record<string, unknown>;
    if (typeof parsed.error === "string") {
      return { summary: `Error: ${parsed.error}`, fileItems: [] };
    }
    if (parsed.applied === true && typeof parsed.relPath === "string") {
      const tags = Array.isArray(parsed.tags)
        ? parsed.tags.filter((t): t is string => typeof t === "string")
        : [];
      const name = parsed.relPath.split("/").pop() || parsed.relPath;
      return {
        summary: `Tagged ${parsed.relPath} (${tags.length} tags)`,
        fileItems: [
          {
            relPath: parsed.relPath,
            name,
            tags,
            note: typeof parsed.note === "string" ? parsed.note : undefined,
          },
        ],
      };
    }
    if (parsed.skipped === true && typeof parsed.relPath === "string") {
      return { summary: `Skipped ${parsed.relPath}`, fileItems: [] };
    }
    if (typeof parsed.count === "number") {
      const rawFiles = Array.isArray(parsed.files) ? parsed.files : [];
      const mapped: ToolFileCardItem[] = rawFiles
        .filter((f): f is Record<string, unknown> =>
          Boolean(f && typeof f === "object")
        )
        .filter((f) => typeof f.relPath === "string")
        .map((f) => ({
          relPath: f.relPath as string,
          name:
            typeof f.name === "string"
              ? f.name
              : (f.relPath as string).split("/").pop() || (f.relPath as string),
          ext: typeof f.ext === "string" ? f.ext : undefined,
          category: typeof f.category === "string" ? f.category : undefined,
          size: typeof f.size === "string" ? f.size : undefined,
          modified: typeof f.modified === "string" ? f.modified : undefined,
          tags: Array.isArray(f.tags)
            ? f.tags.filter((t): t is string => typeof t === "string")
            : undefined,
          note: typeof f.note === "string" ? f.note : undefined,
          snippet: typeof f.snippet === "string" ? f.snippet : undefined,
        }));
      return {
        summary: `Found ${parsed.count} file${parsed.count === 1 ? "" : "s"}`,
        fileItems: mapped,
      };
    }
    if (typeof parsed.relPath === "string") {
      const name =
        typeof parsed.name === "string"
          ? parsed.name
          : parsed.relPath.split("/").pop() || parsed.relPath;
      return {
        summary: `Read ${parsed.relPath}`,
        fileItems: [
          {
            relPath: parsed.relPath,
            name,
            category:
              typeof parsed.category === "string" ? parsed.category : undefined,
            modified:
              typeof parsed.modified === "string" ? parsed.modified : undefined,
            tags: Array.isArray(parsed.tags)
              ? parsed.tags.filter((t): t is string => typeof t === "string")
              : undefined,
            note: typeof parsed.note === "string" ? parsed.note : undefined,
          },
        ],
      };
    }
    if (Array.isArray(parsed.tags)) {
      return {
        summary: `${parsed.tags.length} workspace tags`,
        fileItems: [],
      };
    }
  } catch {
    // fallback
  }
  return { summary: `${content.length} chars`, fileItems: [] };
}

export function buildChatExportMarkdown(
  title: string,
  model: string,
  messages: AiMessageDto[],
  exportedAtIso: string = new Date().toISOString()
): string {
  const lines: string[] = [
    `# ${title}`,
    "",
    `- **Model:** \`${model}\``,
    `- **Exported:** ${exportedAtIso}`,
    "",
    "---",
    "",
  ];
  for (const m of messages) {
    lines.push(
      `## ${m.role === "user" ? "User" : `Assistant (${m.model || model})`}`
    );
    lines.push("");
    if (m.reasoning.trim()) {
      lines.push("<details><summary>Thinking Process</summary>");
      lines.push("");
      lines.push(m.reasoning.trim());
      lines.push("");
      lines.push("</details>");
      lines.push("");
    }
    lines.push(m.content);
    lines.push("");
  }
  return lines.join("\n");
}
