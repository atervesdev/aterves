import { useEffect, useState } from "react";
import { Sparkles, X } from "lucide-react";
import type { Dictionary } from "../../i18n";
import type { WorkspaceItem } from "../../types";
import {
  isAiAutoTagUnsupported,
  normalizeTagInput,
} from "./inspectorHelpers";

interface MetadataTagsNotesSectionProps {
  item: WorkspaceItem;
  t: Dictionary;
  editingMeta: boolean;
  readOnly: boolean;
  onAddTag: (id: string, tag: string) => void;
  onRemoveTag: (id: string, tag: string) => void;
  onUpdateNote: (id: string, note: string) => void;
  onAiAutoTag?: (item: WorkspaceItem) => Promise<void>;
  aiAutoTaggingId?: string | null;
  aiSupportsVision: boolean;
}

export function MetadataTagsNotesSection({
  item,
  t,
  editingMeta,
  readOnly,
  onAddTag,
  onRemoveTag,
  onUpdateNote,
  onAiAutoTag,
  aiAutoTaggingId,
  aiSupportsVision,
}: MetadataTagsNotesSectionProps) {
  const [newTag, setNewTag] = useState("");
  const [noteDraft, setNoteDraft] = useState(item.note);
  const canEdit = editingMeta && !readOnly;

  useEffect(() => {
    setNewTag("");
    setNoteDraft(item.note);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.path]);

  // Keep draft synced with external updates when not actively editing
  useEffect(() => {
    if (!canEdit) {
      setNoteDraft(item.note);
    }
  }, [item.note, canEdit]);

  const isBusy = aiAutoTaggingId === item.id || item.aiTagStatus === "running";
  const isFailed = item.aiTagStatus === "failed";
  const unsupported = isAiAutoTagUnsupported(item, aiSupportsVision);

  return (
    <div
      className="pt-4 border-t space-y-4"
      style={{ borderColor: "var(--rule)" }}
    >
      <div>
        <div className="flex items-center justify-between gap-2 mb-2">
          <div
            className="text-[10px] tracking-[0.16em]"
            style={{ color: "var(--ink-muted)" }}
          >
            {t.metaTags}
          </div>

          {onAiAutoTag && item.category !== "folder" && (
            <button
              type="button"
              disabled={isBusy || unsupported}
              onClick={() => void onAiAutoTag(item)}
              className="h-5 px-1.5 rounded-[2px] flex items-center gap-1 font-mono-tech text-[9px] tracking-[0.08em] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
              style={{
                color: isBusy || isFailed ? "var(--accent)" : "var(--ink-muted)",
              }}
              title={
                unsupported
                  ? item.category === "video"
                    ? "Video files are skipped for AI auto-tagging"
                    : "Active AI model does not support vision/multimodal"
                  : isFailed
                  ? `Last auto-tag failed: ${
                      item.aiTagError || "Unknown error"
                    } — click to retry`
                  : "AI auto-tag & generate note"
              }
            >
              <Sparkles
                className={`w-2.5 h-2.5 stroke-[1.4] ${
                  isBusy ? "animate-pulse" : ""
                }`}
                style={{
                  color:
                    isBusy || isFailed || !unsupported
                      ? "var(--accent)"
                      : "var(--ink-faint)",
                }}
              />
              <span>{isBusy ? "TAGGING…" : isFailed ? "RETRY" : "AUTO"}</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {item.tags.length === 0 ? (
            <span
              className="text-[11px] font-light"
              style={{ color: "var(--ink-faint)" }}
            >
              —
            </span>
          ) : (
            item.tags.map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-1 text-[11px] font-light px-2 py-0.5 rounded-[2px]"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  color: "var(--ink-secondary)",
                }}
              >
                {tag.toLowerCase()}
                {canEdit && (
                  <button
                    onClick={() => onRemoveTag(item.id, tag)}
                    className="hover:text-[var(--accent)] cursor-pointer"
                    aria-label={`Remove ${tag}`}
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                )}
              </span>
            ))
          )}
        </div>

        {canEdit && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const clean = normalizeTagInput(newTag);
              if (clean) {
                onAddTag(item.id, clean);
                setNewTag("");
              }
            }}
            className="mt-2 flex gap-1.5"
          >
            <input
              value={newTag}
              onChange={(e) => setNewTag(e.target.value)}
              placeholder="add tag..."
              className="flex-1 h-7 px-2.5 rounded-[2px] border bg-transparent text-[11.5px] font-light outline-none"
              style={{
                borderColor: "var(--rule-strong)",
                color: "var(--ink-primary)",
              }}
            />
            <button
              type="submit"
              className="h-7 px-2.5 rounded-[2px] text-[10.5px] cursor-pointer"
              style={{
                backgroundColor: "var(--ink-primary)",
                color: "var(--bg-canvas)",
              }}
            >
              +
            </button>
          </form>
        )}
      </div>

      {/* Notes */}
      <div className="flex flex-col">
        <span
          className="text-[10px] tracking-[0.16em] mb-1.5"
          style={{ color: "var(--ink-muted)" }}
        >
          {t.metaNotes}
        </span>
        {canEdit ? (
          <textarea
            value={noteDraft}
            onChange={(e) => {
              const next = e.target.value;
              setNoteDraft(next);
              onUpdateNote(item.id, next);
            }}
            onBlur={() => {
              if (noteDraft !== item.note) {
                onUpdateNote(item.id, noteDraft);
              }
            }}
            placeholder={t.metaNotesPlaceholder}
            rows={4}
            className="w-full p-2.5 rounded-[2px] border text-[12.5px] font-light leading-relaxed outline-none resize-none placeholder:text-[var(--ink-faint)]"
            style={{
              borderColor: "var(--rule-strong)",
              backgroundColor: "var(--bg-elevated)",
              color: "var(--ink-primary)",
            }}
          />
        ) : (
          <p
            className="text-[12.5px] font-light leading-relaxed whitespace-pre-wrap"
            style={{
              color: item.note ? "var(--ink-secondary)" : "var(--ink-faint)",
            }}
          >
            {item.note || "—"}
          </p>
        )}
      </div>
    </div>
  );
}
