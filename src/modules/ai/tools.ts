import type { FileCategory } from "../../core/types";
import { getPluginAiTools } from "../../core/registry";
import { moveItem, readWorkspaceFilePreview, searchWorkspaceFiles } from "../explorer/api";
import { applyFileMetadataByPath, listWorkspaceTags } from "../metadata/api";
import { createNote, listNotes } from "../notes/api";
import { createFolder } from "../quick-create/api";
import { ATERVES_AI_TOOLS } from "./toolSchemas";
import type { AiAttachment, AiToolCall, AiToolDefinition } from "./types";

export { ATERVES_AI_TOOLS };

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
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : {};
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
      .filter(
        (s) =>
          s.length > 0 &&
          s !== "*" &&
          s.toLowerCase() !== "all" &&
          s.toLowerCase() !== "any"
      );
    return items.length > 0 ? items : undefined;
  }
  if (typeof raw === "string") {
    const items = raw
      .split(/[,\s;]+/)
      .map((s) => s.trim())
      .filter(
        (s) =>
          s.length > 0 &&
          s !== "*" &&
          s.toLowerCase() !== "all" &&
          s.toLowerCase() !== "any"
      );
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
      const preview = await readWorkspaceFilePreview(
        ctx.workspaceId,
        relPath,
        16_000
      );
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
            visionNote:
              "Current model does not support multimodal/vision; image pixels were not sent.",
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
      const mergeTags =
        typeof args.merge_tags === "boolean" ? args.merge_tags : true;

      if (!relPath.trim()) {
        return {
          ok: false,
          summary: "Missing rel_path",
          content: JSON.stringify({ error: "rel_path is required" }),
        };
      }

      // Check file category to enforce non-multimodal guard for image/video
      const preview = await readWorkspaceFilePreview(
        ctx.workspaceId,
        relPath,
        512
      );
      if (
        preview.category === "video" ||
        (preview.category === "image" && !ctx.supportsVision)
      ) {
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
      const q = (typeof args.query === "string" ? args.query : "")
        .trim()
        .toLowerCase();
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
      const title =
        typeof args.title === "string" ? args.title.trim() : "Studio Note";
      const content = typeof args.content === "string" ? args.content : "";
      const created = await createNote(ctx.workspaceId, title, content);
      ctx.onWorkspaceMutated?.();
      return {
        ok: true,
        summary: `Created note "${created.title}"`,
        content: JSON.stringify({
          created: true,
          id: created.id,
          title: created.title,
        }),
      };
    }

    // Dispatch declarative plugin-contributed AI tools (API v1 `aiTools`)
    {
      const pluginMatch = getPluginAiTools().find(
        ({ tool }) => tool.name === call.name
      );
      if (pluginMatch) {
        const res = await pluginMatch.tool.execute(args, {
          activeWorkspaceId: ctx.workspaceId,
        });
        if (res.ok) ctx.onWorkspaceMutated?.();
        return {
          ok: res.ok,
          summary: res.summary,
          content: JSON.stringify(
            res.data ?? { ok: res.ok, summary: res.summary }
          ),
        };
      }
    }

    if (call.name === "organize_virtual_folder") {
      const folderPath = (
        typeof args.folder_path === "string" ? args.folder_path : ""
      )
        .replace(/\\/g, "/")
        .replace(/^\/+|\/+$/g, "");
      if (!folderPath) {
        return {
          ok: false,
          summary: "Missing folder_path",
          content: JSON.stringify({ error: "folder_path is required" }),
        };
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
          const res = await moveItem(ctx.workspaceId, rp, folderPath, "rename");
          if (res.status === "ok") moved += 1;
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
    const msg =
      typeof err === "string"
        ? err
        : err instanceof Error
          ? err.message
          : String(err);
    return {
      ok: false,
      summary: `${call.name} failed`,
      content: JSON.stringify({ error: msg }),
    };
  }
}
