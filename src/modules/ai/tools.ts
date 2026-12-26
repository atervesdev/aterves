import type { FileCategory } from "../../core/types";
import { getPluginAiTools } from "../../core/registry";
import { moveItem, readWorkspaceFilePreview, searchWorkspaceFiles } from "../explorer/api";
import { applyFileMetadataByPath, listWorkspaceTags } from "../metadata/api";
import { createNote, listNotes } from "../notes/api";
import { createFolder } from "../quick-create/api";
import type { AiAttachment, AiToolCall, AiToolDefinition } from "./types";

export const ATERVES_AI_TOOLS: AiToolDefinition[] = [
  {
    type: "function",
    function: {
      name: "search_files",
      description:
        "Recursively search files in the active workspace by keywords (filename, relative path, tags, notes, and text/code file content), category, extensions, tags, or modified date range. Use this to answer natural-language queries like 'find an invoice from a week ago on Cloudflare'.",
      parameters: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description:
              "Space-separated keywords to match against filenames, paths, tags, notes, and text contents (e.g. 'cloudflare invoice').",
          },
          category: {
            type: "string",
            enum: ["image", "video", "audio", "code", "text", "folder"],
            description:
              "Optional file category filter. Omit this parameter to search across all file types.",
          },
          extensions: {
            type: "array",
            items: { type: "string" },
            description: "Optional file extensions without leading dot (e.g. ['pdf', 'png', 'md']).",
          },
          tags: {
            type: "array",
            items: { type: "string" },
            description: "Optional tag filters (e.g. ['INVOICE', 'RAW']).",
          },
          modified_after: {
            type: "string",
            description: "Optional lower bound on modified date in YYYY-MM-DD format (inclusive).",
          },
          modified_before: {
            type: "string",
            description: "Optional upper bound on modified date in YYYY-MM-DD format (inclusive).",
          },
          include_content: {
            type: "boolean",
            description: "Whether to search inside text/code file contents (default true).",
          },
          limit: {
            type: "integer",
            description: "Max results to return (default 20, max 50).",
          },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "read_file",
      description:
        "Inspect a specific workspace file's metadata, tags, note, and bounded text content preview (up to 16KB). For images, also note whether the active model can inspect image pixels.",
      parameters: {
        type: "object",
        properties: {
          rel_path: {
            type: "string",
            description: "Relative path of the file inside the active workspace (e.g. 'invoices/cloudflare-dec.txt').",
          },
        },
        required: ["rel_path"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_workspace_tags",
      description:
        "List distinct tags already used in the active workspace along with usage counts so you can reuse consistent tags.",
      parameters: {
        type: "object",
        properties: {},
      },
    },
  },
  {
    type: "function",
    function: {
      name: "tag_file",
      description:
        "Directly apply tags and a descriptive note to a file in the active workspace (saved immediately to SQLite). If the active model is not multimodal, image and video files will be skipped automatically.",
      parameters: {
        type: "object",
        properties: {
          rel_path: {
            type: "string",
            description: "Relative path of the file inside the active workspace.",
          },
          tags: {
            type: "array",
            items: { type: "string" },
            description: "2 to 6 concise tags (will be normalized to uppercase kebab-case).",
          },
          note: {
            type: "string",
            description: "Concise 1 to 2 sentence descriptive note summarizing the file.",
          },
          merge_tags: {
            type: "boolean",
            description: "If true (default), merge with existing tags; if false, replace existing tags.",
          },
        },
        required: ["rel_path", "tags"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_notes",
      description:
        "Search studio Markdown notes in the active workspace by keyword (matches titles and Markdown body).",
      parameters: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description: "Keyword to search in note titles and content. Leave empty to list recent notes.",
          },
          limit: {
            type: "integer",
            description: "Maximum notes to return (default 10).",
          },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "create_note",
      description: "Create a new studio Markdown note saved in SQLite for the active workspace.",
      parameters: {
        type: "object",
        properties: {
          title: { type: "string", description: "Note title." },
          content: { type: "string", description: "Markdown body content." },
        },
        required: ["title", "content"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "organize_virtual_folder",
      description:
        "Create a folder (or virtual folder in virtual workspace mode) and optionally move/assign files into it.",
      parameters: {
        type: "object",
        properties: {
          folder_path: {
            type: "string",
            description: "Target folder path relative to workspace root (e.g. 'Invoices/2026').",
          },
          rel_paths: {
            type: "array",
            items: { type: "string" },
            description: "Optional list of workspace file relative paths to move/assign into this folder.",
          },
        },
        required: ["folder_path"],
      },
    },
  },
];

export function buildAiToolsSystemAddendum(opts: {
  workspaceName: string;
  activeRelDir: string;
  supportsVision: boolean;
}): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const isoDate = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const isoTime = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const weekday = now.toLocaleDateString("en-US", { weekday: "long" });

  return [
    "[Aterves Workspace Tools]",
    `Current local date/time: ${isoDate} ${isoTime} (${weekday}).`,
    `Active workspace: ${opts.workspaceName || "Untitled"}${opts.activeRelDir ? ` (current folder: ${opts.activeRelDir})` : " (root)"}.`,
    `Model multimodal/vision support: ${opts.supportsVision ? "YES" : "NO (do not attempt to inspect image/video pixels; skipping image/video tagging is fine)"}.`,
    `You can call ${getEffectiveAiTools()
      .map((t) => `\`${t.function.name}\``)
      .join(", ")} to assist in the active workspace.`,
    "For natural-language file searches (e.g. 'invoice from a week ago on Cloudflare'), convert relative dates using the current date above and broaden/retry search if an exact query returns nothing.",
    "When `search_files` finds matching files, summarize the useful details returned (path, modified date, tags, note/snippet) and briefly offer relevant next steps (such as reading/summarizing the contents or updating tags).",
    "When tagging files, reuse existing workspace tags when appropriate and write a concise, informative `note` alongside the tags.",
  ].join("\n");
}

export interface ToolExecutionContext {
  workspaceId: string;
  supportsVision: boolean;
  onWorkspaceMutated?: () => void;
}

export interface ToolExecutionResult {
  ok: boolean;
  summary: string;
  content: string;
  /** Optional image attachment to pass in a follow-up user turn if model supports vision */
  imageAttachment?: AiAttachment;
}

function safeParseArgs(raw: string): Record<string, unknown> {
  if (!raw || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

const VALID_CATEGORIES = new Set<FileCategory>([
  "image",
  "video",
  "audio",
  "code",
  "text",
  "folder",
]);

function normalizeCategoryArg(raw: unknown): FileCategory | undefined {
  if (typeof raw !== "string") return undefined;
  const cleaned = raw.trim().toLowerCase();
  if (VALID_CATEGORIES.has(cleaned as FileCategory)) {
    return cleaned as FileCategory;
  }
  return undefined;
}

function normalizeStringListArg(raw: unknown): string[] | undefined {
  if (Array.isArray(raw)) {
    const items = raw
      .filter((x): x is string => typeof x === "string")
      .map((s) => s.trim())
      .filter((s) => s.length > 0 && s !== "*" && s.toLowerCase() !== "all" && s.toLowerCase() !== "any");
    return items.length > 0 ? items : undefined;
  }
  if (typeof raw === "string") {
    const items = raw
      .split(/[,\s;]+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0 && s !== "*" && s.toLowerCase() !== "all" && s.toLowerCase() !== "any");
    return items.length > 0 ? items : undefined;
  }
  return undefined;
}

function normalizeDateArg(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  return /^\d{4}-\d{2}-\d{2}/.test(trimmed) ? trimmed.slice(0, 10) : undefined;
}

function normalizeLimitArg(raw: unknown, fallback: number): number {
  if (typeof raw === "number" && Number.isFinite(raw)) return Math.floor(raw);
  if (typeof raw === "string") {
    const parsed = Number(raw.trim());
    if (Number.isFinite(parsed)) return Math.floor(parsed);
  }
  return fallback;
}

function normalizeBoolArg(raw: unknown, fallback: boolean): boolean {
  if (typeof raw === "boolean") return raw;
  if (typeof raw === "string") {
    const lower = raw.trim().toLowerCase();
    if (lower === "true") return true;
    if (lower === "false") return false;
  }
  return fallback;
}

export function getEffectiveAiTools(): AiToolDefinition[] {
  const pluginDefs: AiToolDefinition[] = getPluginAiTools().map(({ tool }) => ({
    type: "function",
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters,
    },
  }));
  return [...ATERVES_AI_TOOLS, ...pluginDefs];
}

export async function executeAiToolCall(
  call: AiToolCall,
  ctx: ToolExecutionContext
): Promise<ToolExecutionResult> {
  const args = safeParseArgs(call.arguments);

  try {
    if (call.name === "search_files") {
      const query = typeof args.query === "string" ? args.query : undefined;
      const category = normalizeCategoryArg(args.category);
      const extensions = normalizeStringListArg(args.extensions);
      const tags = normalizeStringListArg(args.tags);
      const modifiedAfter = normalizeDateArg(args.modified_after);
      const modifiedBefore = normalizeDateArg(args.modified_before);
      const includeContent = normalizeBoolArg(args.include_content, true);
      const limit = normalizeLimitArg(args.limit, 20);

      const hits = await searchWorkspaceFiles({
        workspaceId: ctx.workspaceId,
        query,
        category,
        extensions,
        tags,
        modifiedAfter,
        modifiedBefore,
        includeContent,
        limit,
      });

      const compact = hits.map((h) => ({
        relPath: h.relPath,
        name: h.name,
        category: h.category,
        ext: h.ext,
        size: h.sizeLabel,
        modified: h.modified,
        tags: h.tags,
        note: h.note || undefined,
        snippet: h.snippet || undefined,
      }));

      return {
        ok: true,
        summary: `Found ${hits.length} file${hits.length === 1 ? "" : "s"}${query ? ` for "${query}"` : ""}`,
        content: JSON.stringify({ count: hits.length, files: compact }),
      };
    }

    if (call.name === "read_file") {
      const relPath = typeof args.rel_path === "string" ? args.rel_path : "";
      if (!relPath.trim()) {
        return {
          ok: false,
          summary: "Missing rel_path",
          content: JSON.stringify({ error: "rel_path is required" }),
        };
      }
      const preview = await readWorkspaceFilePreview(ctx.workspaceId, relPath, 16_000);
      const isImage = preview.category === "image";

      if (isImage && !ctx.supportsVision) {
        return {
          ok: true,
          summary: `Read metadata for ${preview.name} (vision unavailable)`,
          content: JSON.stringify({
            relPath: preview.relPath,
            name: preview.name,
            category: preview.category,
            modified: preview.modified,
            tags: preview.tags,
            note: preview.note,
            media: preview.media,
            visionNote: "Current model does not support multimodal/vision; image pixels were not sent.",
          }),
        };
      }

      return {
        ok: true,
        summary: `Read ${preview.relPath}`,
        content: JSON.stringify({
          relPath: preview.relPath,
          name: preview.name,
          category: preview.category,
          modified: preview.modified,
          tags: preview.tags,
          note: preview.note,
          media: preview.media,
          content: preview.content,
          truncated: preview.truncated,
          imageAttached: isImage && ctx.supportsVision ? true : undefined,
        }),
        imageAttachment:
          isImage && ctx.supportsVision
            ? { kind: "image", name: preview.name, path: preview.path }
            : undefined,
      };
    }

    if (call.name === "list_workspace_tags") {
      const tags = await listWorkspaceTags(ctx.workspaceId);
      return {
        ok: true,
        summary: `${tags.length} workspace tags`,
        content: JSON.stringify({ tags: tags.slice(0, 50) }),
      };
    }

    if (call.name === "tag_file") {
      const relPath = typeof args.rel_path === "string" ? args.rel_path : "";
      const tags = Array.isArray(args.tags)
        ? args.tags.filter((x): x is string => typeof x === "string")
        : [];
      const note = typeof args.note === "string" ? args.note : undefined;
      const mergeTags = typeof args.merge_tags === "boolean" ? args.merge_tags : true;

      if (!relPath.trim()) {
        return {
          ok: false,
          summary: "Missing rel_path",
          content: JSON.stringify({ error: "rel_path is required" }),
        };
      }

      // Check file category to enforce non-multimodal guard for image/video
      const preview = await readWorkspaceFilePreview(ctx.workspaceId, relPath, 512);
      if (preview.category === "video" || (preview.category === "image" && !ctx.supportsVision)) {
        return {
          ok: true,
          summary: `Skipped ${preview.name} (non-multimodal)`,
          content: JSON.stringify({
            skipped: true,
            relPath: preview.relPath,
            reason:
              preview.category === "video"
                ? "Video files are skipped for auto-tagging."
                : "Active model does not support vision/multimodal; image tagging skipped.",
          }),
        };
      }

      const applied = await applyFileMetadataByPath(
        ctx.workspaceId,
        relPath,
        tags,
        note ?? null,
        mergeTags
      );
      ctx.onWorkspaceMutated?.();

      return {
        ok: true,
        summary: `Tagged ${applied.relPath} (${applied.tags.length} tags)`,
        content: JSON.stringify({
          applied: true,
          id: applied.id,
          relPath: applied.relPath,
          tags: applied.tags,
          note: applied.note,
        }),
      };
    }

    if (call.name === "search_notes") {
      const q = (typeof args.query === "string" ? args.query : "").trim().toLowerCase();
      const limit = normalizeLimitArg(args.limit, 10);
      const all = await listNotes(ctx.workspaceId);
      const matched = all
        .filter(
          (n) =>
            !q ||
            n.title.toLowerCase().includes(q) ||
            n.content.toLowerCase().includes(q)
        )
        .slice(0, limit)
        .map((n) => ({
          id: n.id,
          title: n.title || "Untitled",
          pinned: n.pinned,
          preview: n.content.slice(0, 280),
        }));
      return {
        ok: true,
        summary: `Found ${matched.length} note${matched.length === 1 ? "" : "s"}`,
        content: JSON.stringify({ count: matched.length, notes: matched }),
      };
    }

    if (call.name === "create_note") {
      const title = typeof args.title === "string" ? args.title.trim() : "Studio Note";
      const content = typeof args.content === "string" ? args.content : "";
      const created = await createNote(ctx.workspaceId, title, content);
      ctx.onWorkspaceMutated?.();
      return {
        ok: true,
        summary: `Created note "${created.title}"`,
        content: JSON.stringify({ created: true, id: created.id, title: created.title }),
      };
    }

    // Dispatch declarative plugin-contributed AI tools (API v1 `aiTools`)
    {
      const pluginMatch = getPluginAiTools().find(({ tool }) => tool.name === call.name);
      if (pluginMatch) {
        const res = await pluginMatch.tool.execute(args, {
          activeWorkspaceId: ctx.workspaceId,
        });
        if (res.ok) ctx.onWorkspaceMutated?.();
        return {
          ok: res.ok,
          summary: res.summary,
          content: JSON.stringify(res.data ?? { ok: res.ok, summary: res.summary }),
        };
      }
    }

    if (call.name === "organize_virtual_folder") {
      const folderPath = (typeof args.folder_path === "string" ? args.folder_path : "")
        .replace(/\\/g, "/")
        .replace(/^\/+|\/+$/g, "");
      if (!folderPath) {
        return { ok: false, summary: "Missing folder_path", content: JSON.stringify({ error: "folder_path is required" }) };
      }
      const parts = folderPath.split("/").filter(Boolean);
      let acc = "";
      for (const part of parts) {
        try {
          await createFolder(ctx.workspaceId, acc, part);
        } catch {
          // already exists
        }
        acc = acc ? `${acc}/${part}` : part;
      }
      const relPaths = normalizeStringListArg(args.rel_paths) ?? [];
      let moved = 0;
      for (const rp of relPaths) {
        try {
          await moveItem(ctx.workspaceId, rp, folderPath);
          moved += 1;
        } catch {
          // continue
        }
      }
      ctx.onWorkspaceMutated?.();
      return {
        ok: true,
        summary: `Organized "${folderPath}" (${moved} item${moved === 1 ? "" : "s"} moved)`,
        content: JSON.stringify({ folderPath, moved }),
      };
    }

    return {
      ok: false,
      summary: `Unknown tool: ${call.name}`,
      content: JSON.stringify({ error: `Unknown tool "${call.name}"` }),
    };
  } catch (err) {
    const msg = typeof err === "string" ? err : err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      summary: `${call.name} failed`,
      content: JSON.stringify({ error: msg }),
    };
  }
}
