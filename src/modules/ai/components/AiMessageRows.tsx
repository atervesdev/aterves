import { convertFileSrc } from "@tauri-apps/api/core";
import {
  Check,
  Copy,
  FileText,
  Image as ImageIcon,
  Pencil,
  RotateCw,
  Sparkles,
  StickyNote,
  Trash2,
} from "lucide-react";
import { isTauriRuntime } from "../../../core/ipc";
import { formatTime } from "../formatters";
import { MarkdownMessage } from "../MarkdownMessage";
import {
  parseAiAttachments,
  parseAiToolCalls,
  parseAiUsage,
  type AiMessageDto,
} from "../types";
import { ReasoningBlock, ToolCallsBlock } from "./AiTraceBlocks";

interface UserMessageRowProps {
  msg: AiMessageDto;
  isEditing: boolean;
  editMsgDraft: string;
  streaming: boolean;
  copied: boolean;
  onChangeEditDraft: (val: string) => void;
  onCancelEdit: () => void;
  onSaveEdit: (msg: AiMessageDto, resend: boolean) => void;
  onCopy: (msg: AiMessageDto) => void;
  onStartEdit: (msg: AiMessageDto) => void;
  onRegenerate: (msg: AiMessageDto) => void;
  onDelete: (msg: AiMessageDto) => void;
}

export function UserMessageRow({
  msg,
  isEditing,
  editMsgDraft,
  streaming,
  copied,
  onChangeEditDraft,
  onCancelEdit,
  onSaveEdit,
  onCopy,
  onStartEdit,
  onRegenerate,
  onDelete,
}: UserMessageRowProps) {
  const msgAttachments = parseAiAttachments(msg.attachmentsJson);

  return (
    <article className="group flex flex-col items-end">
      {isEditing ? (
        <div className="w-full space-y-2.5">
          <textarea
            autoFocus
            value={editMsgDraft}
            onChange={(e) => onChangeEditDraft(e.target.value)}
            rows={Math.min(12, Math.max(3, editMsgDraft.split("\n").length + 1))}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                e.preventDefault();
                onSaveEdit(msg, true);
              }
              if (e.key === "Escape") onCancelEdit();
            }}
            className="w-full p-3.5 rounded-xl border text-[13.5px] font-normal leading-[1.65] outline-none resize-y select-text"
            style={{
              borderColor: "var(--accent)",
              backgroundColor: "var(--bg-elevated)",
              color: "var(--chat-ink)",
            }}
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onCancelEdit}
              className="h-8 px-3 rounded-lg text-[12px] font-medium hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
              style={{ color: "var(--chat-ink-secondary)" }}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => onSaveEdit(msg, false)}
              className="h-8 px-3 rounded-lg border text-[12px] font-medium hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
              style={{
                borderColor: "var(--chat-border-strong)",
                color: "var(--chat-ink)",
              }}
            >
              Save
            </button>
            <button
              type="button"
              onClick={() => onSaveEdit(msg, true)}
              className="h-8 px-3.5 rounded-lg text-[12px] font-medium hover:opacity-90 cursor-pointer transition-opacity"
              style={{
                backgroundColor: "var(--accent)",
                color: "var(--accent-ink)",
              }}
            >
              Save &amp; Resend
            </button>
          </div>
        </div>
      ) : (
        <>
          <div
            className="max-w-[84%] rounded-2xl rounded-br-md px-4 py-3 border"
            style={{
              backgroundColor: "var(--chat-user-bg)",
              borderColor: "var(--chat-user-border)",
            }}
          >
            {msgAttachments.length > 0 && (
              <div className="mb-2.5 flex flex-wrap gap-2">
                {msgAttachments.map((att, idx) =>
                  att.kind === "image" && isTauriRuntime() ? (
                    <div
                      key={`${att.path}-${idx}`}
                      className="border rounded-lg overflow-hidden max-w-[200px]"
                      style={{
                        borderColor: "var(--chat-border)",
                        backgroundColor: "var(--bg-elevated)",
                      }}
                    >
                      <img
                        src={convertFileSrc(att.path)}
                        alt={att.name}
                        className="max-h-[140px] w-auto object-contain block"
                      />
                      <div
                        className="px-2 py-1 text-[11px] truncate border-t"
                        style={{
                          borderColor: "var(--chat-border)",
                          color: "var(--chat-ink-muted)",
                        }}
                      >
                        {att.name}
                      </div>
                    </div>
                  ) : (
                    <span
                      key={`${att.path}-${idx}`}
                      className="px-2.5 py-1 rounded-lg border text-[11.5px] font-medium inline-flex items-center gap-1.5"
                      style={{
                        borderColor: "var(--chat-border)",
                        backgroundColor: "var(--bg-elevated)",
                        color: "var(--chat-ink-secondary)",
                      }}
                    >
                      {att.kind === "image" ? (
                        <ImageIcon
                          className="w-3.5 h-3.5 stroke-[1.6]"
                          style={{ color: "var(--accent)" }}
                        />
                      ) : (
                        <FileText className="w-3.5 h-3.5 stroke-[1.6]" />
                      )}
                      <span className="truncate max-w-[220px]">{att.name}</span>
                    </span>
                  )
                )}
              </div>
            )}

            {msg.content && (
              <div
                className="text-[13.5px] font-normal leading-[1.65] whitespace-pre-wrap break-words select-text"
                style={{ color: "var(--chat-ink)" }}
              >
                {msg.content}
              </div>
            )}
          </div>

          {/* User Message Footer (Time + Actions) */}
          <div className="mt-1.5 px-1 flex items-center gap-1.5 select-none">
            {!streaming && (
              <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                <button
                  type="button"
                  onClick={() => onCopy(msg)}
                  className="h-6 px-2 rounded-md flex items-center gap-1 text-[11px] font-medium hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                  style={{
                    color: copied ? "var(--accent)" : "var(--chat-ink-muted)",
                  }}
                  title="Copy message"
                >
                  {copied ? (
                    <Check className="w-3 h-3 stroke-[1.9]" />
                  ) : (
                    <Copy className="w-3 h-3 stroke-[1.6]" />
                  )}
                  <span>{copied ? "Copied" : "Copy"}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onStartEdit(msg)}
                  className="h-6 px-2 rounded-md flex items-center gap-1 text-[11px] font-medium hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                  style={{ color: "var(--chat-ink-muted)" }}
                  title="Edit message"
                >
                  <Pencil className="w-3 h-3 stroke-[1.6]" />
                  <span>Edit</span>
                </button>

                <button
                  type="button"
                  onClick={() => onRegenerate(msg)}
                  className="h-6 px-2 rounded-md flex items-center gap-1 text-[11px] font-medium hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                  style={{ color: "var(--chat-ink-muted)" }}
                  title="Re-run from this prompt"
                >
                  <RotateCw className="w-3 h-3 stroke-[1.6]" />
                  <span>Resend</span>
                </button>

                <button
                  type="button"
                  onClick={() => onDelete(msg)}
                  className="h-6 w-6 rounded-md flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                  style={{ color: "var(--chat-ink-muted)" }}
                  title="Delete message"
                >
                  <Trash2 className="w-3 h-3 stroke-[1.6]" />
                </button>
              </div>
            )}
            <span
              className="text-[11px] tabular-nums"
              style={{ color: "var(--chat-ink-muted)" }}
            >
              {formatTime(msg.createdAt)}
            </span>
          </div>
        </>
      )}
    </article>
  );
}

interface AssistantMessageRowProps {
  msg: AiMessageDto;
  isLatestAssistant: boolean;
  isEditing: boolean;
  editMsgDraft: string;
  streaming: boolean;
  copied: boolean;
  savedNote: boolean;
  onChangeEditDraft: (val: string) => void;
  onCancelEdit: () => void;
  onSaveEdit: (msg: AiMessageDto, resend: boolean) => void;
  onCopy: (msg: AiMessageDto) => void;
  onStartEdit: (msg: AiMessageDto) => void;
  onRegenerate: (msg: AiMessageDto) => void;
  onSaveToNote: (msg: AiMessageDto) => void;
  onDelete: (msg: AiMessageDto) => void;
}

export function AssistantMessageRow({
  msg,
  isLatestAssistant,
  isEditing,
  editMsgDraft,
  streaming,
  copied,
  savedNote,
  onChangeEditDraft,
  onCancelEdit,
  onSaveEdit,
  onCopy,
  onStartEdit,
  onRegenerate,
  onSaveToNote,
  onDelete,
}: AssistantMessageRowProps) {
  const msgToolCalls = parseAiToolCalls(msg.toolCallsJson);
  const usage = parseAiUsage(msg.usageJson);

  return (
    <article className="group relative">
      {/* Assistant Header */}
      <div className="flex items-center justify-between gap-2 mb-2.5 select-none">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-6 h-6 rounded-full flex items-center justify-center shrink-0"
            style={{
              backgroundColor: "var(--accent-soft)",
              color: "var(--accent)",
            }}
          >
            <Sparkles className="w-3.5 h-3.5 stroke-[1.8]" />
          </span>
          <span
            className="text-[13px] font-semibold shrink-0"
            style={{ color: "var(--chat-ink)" }}
          >
            Assistant
          </span>
          {msg.model && (
            <span
              className="text-[11.5px] truncate"
              style={{ color: "var(--chat-ink-muted)" }}
            >
              · {msg.model}
            </span>
          )}
          <span
            className="text-[11px] tabular-nums shrink-0"
            style={{ color: "var(--chat-ink-muted)" }}
          >
            · {formatTime(msg.createdAt)}
          </span>
        </div>

        {(usage.completionTokens !== undefined ||
          usage.tokensPerSec !== undefined) && (
          <div
            className="text-[11px] tabular-nums flex items-center gap-2 shrink-0"
            style={{ color: "var(--chat-ink-muted)" }}
          >
            {usage.completionTokens !== undefined && (
              <span>{usage.completionTokens} tokens</span>
            )}
            {usage.tokensPerSec !== undefined && (
              <span>· {usage.tokensPerSec.toFixed(1)} tok/s</span>
            )}
          </div>
        )}
      </div>

      {/* Reasoning Trace & Tool Calls */}
      {!isEditing && (
        <>
          <ReasoningBlock reasoning={msg.reasoning} />
          <ToolCallsBlock toolCalls={msgToolCalls} />
        </>
      )}

      {/* Body or Inline Editor */}
      {isEditing ? (
        <div className="space-y-2.5">
          <textarea
            autoFocus
            value={editMsgDraft}
            onChange={(e) => onChangeEditDraft(e.target.value)}
            rows={Math.min(14, Math.max(4, editMsgDraft.split("\n").length + 1))}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                e.preventDefault();
                onSaveEdit(msg, false);
              }
              if (e.key === "Escape") onCancelEdit();
            }}
            className="w-full p-3.5 rounded-xl border text-[13.5px] font-normal leading-[1.65] outline-none resize-y select-text"
            style={{
              borderColor: "var(--accent)",
              backgroundColor: "var(--bg-elevated)",
              color: "var(--chat-ink)",
            }}
          />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onSaveEdit(msg, false)}
              className="h-8 px-3.5 rounded-lg text-[12px] font-medium hover:opacity-90 cursor-pointer transition-opacity"
              style={{
                backgroundColor: "var(--accent)",
                color: "var(--accent-ink)",
              }}
            >
              Save
            </button>
            <button
              type="button"
              onClick={onCancelEdit}
              className="h-8 px-3 rounded-lg text-[12px] font-medium hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
              style={{ color: "var(--chat-ink-secondary)" }}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        msg.content && <MarkdownMessage content={msg.content} />
      )}

      {/* Assistant Action Bar */}
      {!isEditing && !streaming && (
        <div
          className={`mt-2.5 flex items-center gap-1 select-none transition-opacity ${
            isLatestAssistant
              ? "opacity-75 group-hover:opacity-100"
              : "opacity-0 group-hover:opacity-100 focus-within:opacity-100"
          }`}
        >
          <button
            type="button"
            onClick={() => onCopy(msg)}
            className="h-7 px-2 rounded-md flex items-center gap-1.5 text-[11.5px] font-medium hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
            style={{
              color: copied ? "var(--accent)" : "var(--chat-ink-muted)",
            }}
            title="Copy response"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 stroke-[1.9]" />
            ) : (
              <Copy className="w-3.5 h-3.5 stroke-[1.6]" />
            )}
            <span>{copied ? "Copied" : "Copy"}</span>
          </button>

          <button
            type="button"
            onClick={() => onStartEdit(msg)}
            className="h-7 px-2 rounded-md flex items-center gap-1.5 text-[11.5px] font-medium hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
            style={{ color: "var(--chat-ink-muted)" }}
            title="Edit message"
          >
            <Pencil className="w-3.5 h-3.5 stroke-[1.6]" />
            <span>Edit</span>
          </button>

          <button
            type="button"
            onClick={() => onRegenerate(msg)}
            className="h-7 px-2 rounded-md flex items-center gap-1.5 text-[11.5px] font-medium hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
            style={{ color: "var(--chat-ink-muted)" }}
            title="Regenerate this response"
          >
            <RotateCw className="w-3.5 h-3.5 stroke-[1.6]" />
            <span>Regenerate</span>
          </button>

          <button
            type="button"
            onClick={() => onSaveToNote(msg)}
            className="h-7 px-2 rounded-md flex items-center gap-1.5 text-[11.5px] font-medium hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
            style={{
              color: savedNote ? "var(--accent)" : "var(--chat-ink-muted)",
            }}
            title="Save response to Aterves Notes"
          >
            {savedNote ? (
              <Check className="w-3.5 h-3.5 stroke-[1.9]" />
            ) : (
              <StickyNote className="w-3.5 h-3.5 stroke-[1.6]" />
            )}
            <span>{savedNote ? "Saved" : "Save to Notes"}</span>
          </button>

          <button
            type="button"
            onClick={() => onDelete(msg)}
            className="h-7 w-7 rounded-md flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
            style={{ color: "var(--chat-ink-muted)" }}
            title="Delete message"
          >
            <Trash2 className="w-3.5 h-3.5 stroke-[1.6]" />
          </button>
        </div>
      )}
    </article>
  );
}
