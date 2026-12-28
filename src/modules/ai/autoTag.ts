import { isTauriRuntime } from "../../core/ipc";
import type { WorkspaceItem } from "../../core/types";
import { readWorkspaceFilePreview } from "../explorer/api";
import { applyFileMetadataByPath, listWorkspaceTags } from "../metadata/api";
import { inspectAiModel, streamAiChat } from "./streamClient";
import type { AiAttachment, AiSettingsConfig } from "./types";

export interface AutoTagResult {
  ok: boolean;
  skipped?: boolean;
  reason?: string;
  tags?: string[];
  note?: string;
  error?: string;
}

function parseAutoTagJson(raw: string): { tags: string[]; note: string } | null {
  const cleaned = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const tryParse = (s: string): { tags: string[]; note: string } | null => {
    try {
      const obj = JSON.parse(s) as { tags?: unknown; note?: unknown };
      if (!obj || typeof obj !== "object") return null;
      const tags = Array.isArray(obj.tags)
        ? obj.tags
            .filter((t): t is string => typeof t === "string")
            .map((t) =>
              t
                .trim()
                .replace(/^#+/, "")
                .replace(/\s+/g, "-")
                .toUpperCase()
            )
            .filter((t) => t.length > 0 && t.length <= 32)
            .slice(0, 6)
        : [];
      const note = typeof obj.note === "string" ? obj.note.trim() : "";
      if (tags.length === 0 && !note) return null;
      return { tags, note };
    } catch {
      return null;
    }
  };

  const direct = tryParse(cleaned);
  if (direct) return direct;

  const firstBrace = cleaned.indexOf("{");
  const lastBrace = cleaned.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return tryParse(cleaned.slice(firstBrace, lastBrace + 1));
  }
  return null;
}

export async function autoTagWorkspaceItem(input: {
  workspaceId: string;
  item: WorkspaceItem;
  aiSettings: AiSettingsConfig;
  model?: string;
}): Promise<AutoTagResult> {
  if (!isTauriRuntime()) {
    return { ok: false, error: "Desktop runtime required" };
  }

  const targetModel = (input.model || input.aiSettings.defaultModel).trim();
  if (!targetModel) {
    return { ok: false, error: "No AI model configured" };
  }

  const { item, workspaceId, aiSettings } = input;
  if (item.category === "folder") {
    return { ok: true, skipped: true, reason: "Folders are skipped" };
  }

  const caps = await inspectAiModel(
    aiSettings.baseUrl,
    aiSettings.apiKey,
    aiSettings.providerMode,
    targetModel
  );

  // If model is not multimodal, do not send images and skip image/video cleanly
  if (item.category === "video") {
    return {
      ok: true,
      skipped: true,
      reason: "Video files are skipped for auto-tagging",
    };
  }
  if (item.category === "image" && !caps.vision) {
    return {
      ok: true,
      skipped: true,
      reason: `Model "${targetModel}" does not support vision/multimodal`,
    };
  }

  try {
    const [existingTags, preview] = await Promise.all([
      listWorkspaceTags(workspaceId).catch(() => []),
      readWorkspaceFilePreview(workspaceId, item.relPath, 10_000).catch(
        () => null
      ),
    ]);

    const vocabList = existingTags
      .slice(0, 30)
      .map((t) => t.tag)
      .join(", ");

    const metaLines = [
      `Filename: ${item.name}`,
      `Relative path: ${item.relPath}`,
      `Category: ${item.category} (${item.ext})`,
      `Size: ${item.sizeLabel} · Modified: ${item.modified}`,
    ];
    if (item.media) {
      const mParts = [
        item.media.resolution,
        item.media.codec,
        item.media.duration,
        item.media.bitrate,
      ].filter(Boolean);
      if (mParts.length > 0) metaLines.push(`Media specs: ${mParts.join(" · ")}`);
    }
    if (item.tags.length > 0) {
      metaLines.push(`Current tags: ${item.tags.join(", ")}`);
    }
    if (item.note.trim()) {
      metaLines.push(`Current note: ${item.note.trim()}`);
    }
    if (vocabList) {
      metaLines.push(
        `Existing workspace tags (prefer reusing when relevant): ${vocabList}`
      );
    }
    if (preview?.content) {
      metaLines.push(
        `\nFile content preview:\n${preview.content.slice(0, 6000)}`
      );
    }

    const attachments: AiAttachment[] = [];
    if (item.category === "image" && caps.vision) {
      attachments.push({ kind: "image", name: item.name, path: item.path });
    }

    const done = await streamAiChat({
      streamId: `autotag-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      baseUrl: aiSettings.baseUrl,
      apiKey: aiSettings.apiKey,
      providerMode: aiSettings.providerMode,
      model: targetModel,
      messages: [
        {
          role: "system",
          content:
            'You are a file-cataloging assistant. Given a file and its metadata (and image or text preview when provided), output ONLY a strict JSON object with two keys: "tags" (array of 2 to 5 concise uppercase kebab-case tags, e.g. ["INVOICE", "CLOUDFLARE", "FINANCE"]) and "note" (a concise 1 to 2 sentence descriptive summary of what this file is, including key entities/dates if visible). No markdown, no extra text.',
          attachments: [],
        },
        {
          role: "user",
          content: metaLines.join("\n"),
          attachments,
        },
      ],
      params: {
        think: false,
        temperature: 0.2,
        topP: 0.9,
        topK: 20,
        minP: 0.0,
        maxTokens: 256,
        numCtx: Math.max(4096, aiSettings.defaultParams.numCtx || 4096),
        repeatPenalty: 1.0,
        presencePenalty: 0.0,
        frequencyPenalty: 0.0,
      },
    });

    const parsed = parseAutoTagJson(done.content);
    if (!parsed) {
      return { ok: false, error: "AI did not return valid tag/note JSON" };
    }

    const applied = await applyFileMetadataByPath(
      workspaceId,
      item.relPath,
      parsed.tags,
      parsed.note || item.note,
      true
    );

    return {
      ok: true,
      tags: applied.tags,
      note: applied.note,
    };
  } catch (err) {
    return {
      ok: false,
      error:
        typeof err === "string"
          ? err
          : err instanceof Error
            ? err.message
            : String(err),
    };
  }
}
