import { useEffect, useMemo, useRef, useState } from "react";
import {
  Brain,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FileText,
  FolderOpen,
  FolderSearch,
  Image as ImageIcon,
  Paperclip,
  Wrench,
} from "lucide-react";
import {
  formatToolLabel,
  formatWordCount,
  parseToolResultPayload,
} from "../formatters";
import type { AiMessageDto, AiToolCall } from "../types";

export function ReasoningBlock({
  reasoning,
  streaming,
}: {
  reasoning: string;
  streaming?: boolean;
}) {
  const [open, setOpen] = useState(Boolean(streaming));
  const bodyRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (streaming) setOpen(true);
  }, [streaming]);

  useEffect(() => {
    if (streaming && open && bodyRef.current) {
      bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
    }
  }, [reasoning, streaming, open]);

  if (!reasoning.trim()) return null;

  return (
    <div
      className="mb-3.5 border rounded-xl overflow-hidden"
      style={{
        borderColor: "var(--chat-border)",
        backgroundColor: "var(--chat-card-bg)",
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full h-9 px-3.5 flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] cursor-pointer select-none transition-colors"
      >
        <span className="flex items-center gap-2 min-w-0">
          {open ? (
            <ChevronDown
              className="w-3.5 h-3.5 stroke-[1.8] shrink-0"
              style={{ color: "var(--chat-ink-muted)" }}
            />
          ) : (
            <ChevronRight
              className="w-3.5 h-3.5 stroke-[1.8] shrink-0"
              style={{ color: "var(--chat-ink-muted)" }}
            />
          )}
          <Brain
            className={`w-3.5 h-3.5 stroke-[1.7] shrink-0 ${streaming ? "animate-pulse" : ""}`}
            style={{ color: "var(--accent)" }}
          />
          <span
            className="text-[12px] font-medium"
            style={{ color: "var(--chat-ink-secondary)" }}
          >
            {streaming ? "Thinking…" : "Thought process"}
          </span>
        </span>
        <span
          className="text-[11px] shrink-0"
          style={{ color: "var(--chat-ink-muted)" }}
        >
          {formatWordCount(reasoning)}
        </span>
      </button>

      {open && (
        <div
          ref={bodyRef}
          className="px-4 py-3 border-t text-[12.5px] font-normal leading-[1.68] whitespace-pre-wrap break-words max-h-[300px] overflow-y-auto select-text"
          style={{
            borderColor: "var(--chat-border)",
            color: "var(--chat-ink-secondary)",
          }}
        >
          {reasoning}
        </div>
      )}
    </div>
  );
}

export function ToolCallsBlock({ toolCalls }: { toolCalls: AiToolCall[] }) {
  const [open, setOpen] = useState(false);
  if (toolCalls.length === 0) return null;

  return (
    <div
      className="mb-3 border rounded-xl overflow-hidden"
      style={{
        borderColor: "var(--chat-border)",
        backgroundColor: "var(--chat-card-bg)",
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full h-9 px-3.5 flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] cursor-pointer select-none transition-colors"
      >
        <span className="flex items-center gap-2 min-w-0">
          {open ? (
            <ChevronDown
              className="w-3.5 h-3.5 stroke-[1.8] shrink-0"
              style={{ color: "var(--chat-ink-muted)" }}
            />
          ) : (
            <ChevronRight
              className="w-3.5 h-3.5 stroke-[1.8] shrink-0"
              style={{ color: "var(--chat-ink-muted)" }}
            />
          )}
          <Wrench
            className="w-3.5 h-3.5 stroke-[1.7] shrink-0"
            style={{ color: "var(--accent)" }}
          />
          <span
            className="text-[12px] font-medium truncate"
            style={{ color: "var(--chat-ink-secondary)" }}
          >
            Used {toolCalls.map((tc) => formatToolLabel(tc.name)).join(", ")}
          </span>
        </span>
        <span
          className="text-[11px] shrink-0"
          style={{ color: "var(--chat-ink-muted)" }}
        >
          {toolCalls.length} {toolCalls.length === 1 ? "call" : "calls"}
        </span>
      </button>

      {open && (
        <div
          className="px-4 py-2.5 border-t space-y-2 font-mono-tech text-[11.5px] leading-[1.55] max-h-[240px] overflow-y-auto select-text"
          style={{
            borderColor: "var(--chat-border)",
            color: "var(--chat-ink-secondary)",
          }}
        >
          {toolCalls.map((tc) => (
            <div key={tc.id} className="break-all">
              <span className="font-medium" style={{ color: "var(--accent)" }}>
                {tc.name}
              </span>
              <span style={{ color: "var(--chat-ink-muted)" }}>
                ({tc.arguments})
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function ToolResultRow({
  msg,
  onOpenFile,
  onLocateFile,
  onRevealFile,
  onAttachFile,
}: {
  msg: AiMessageDto;
  onOpenFile?: (relPath: string) => void;
  onLocateFile?: (relPath: string) => void;
  onRevealFile?: (relPath: string) => void;
  onAttachFile?: (relPath: string) => void;
}) {
  const [open, setOpen] = useState(false);

  const { summary, fileItems } = useMemo(
    () => parseToolResultPayload(msg.content),
    [msg.content]
  );

  return (
    <div
      className="border rounded-xl overflow-hidden"
      style={{
        borderColor: "var(--chat-border)",
        backgroundColor: "var(--chat-card-bg)",
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full h-9 px-3.5 flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] cursor-pointer select-none transition-colors"
      >
        <span className="flex items-center gap-2 min-w-0">
          {open ? (
            <ChevronDown
              className="w-3.5 h-3.5 stroke-[1.8] shrink-0"
              style={{ color: "var(--chat-ink-muted)" }}
            />
          ) : (
            <ChevronRight
              className="w-3.5 h-3.5 stroke-[1.8] shrink-0"
              style={{ color: "var(--chat-ink-muted)" }}
            />
          )}
          <Wrench
            className="w-3.5 h-3.5 stroke-[1.6] shrink-0"
            style={{ color: "var(--chat-ink-muted)" }}
          />
          <span
            className="text-[12px] font-medium shrink-0"
            style={{ color: "var(--chat-ink)" }}
          >
            {formatToolLabel(msg.toolName)}
          </span>
          <span
            className="text-[12px] truncate"
            style={{ color: "var(--chat-ink-muted)" }}
          >
            · {summary}
          </span>
        </span>
      </button>

      {fileItems.length > 0 && (
        <div
          className="border-t divide-y"
          style={{
            borderColor: "var(--chat-border)",
            backgroundColor: "var(--bg-elevated)",
          }}
        >
          {fileItems.slice(0, 8).map((item) => {
            const desc = item.note || item.snippet;
            return (
              <div
                key={item.relPath}
                className="px-3.5 py-2.5 flex items-start justify-between gap-3 hover:bg-[var(--bg-hover)] transition-colors"
                style={{ borderColor: "var(--chat-border)" }}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 min-w-0 flex-wrap">
                    {item.category === "image" ? (
                      <ImageIcon
                        className="w-3.5 h-3.5 shrink-0"
                        style={{ color: "var(--accent)" }}
                      />
                    ) : (
                      <FileText
                        className="w-3.5 h-3.5 shrink-0"
                        style={{ color: "var(--accent)" }}
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenFile?.(item.relPath)}
                      className="text-[13px] font-medium truncate text-left hover:underline cursor-pointer"
                      style={{ color: "var(--chat-ink)" }}
                      title={`Open ${item.relPath}`}
                    >
                      {item.name}
                    </button>
                    {item.ext && (
                      <span
                        className="font-mono-tech text-[10.5px] uppercase px-1.5 py-0.5 border rounded-md shrink-0"
                        style={{
                          borderColor: "var(--chat-border)",
                          color: "var(--chat-ink-muted)",
                          backgroundColor: "var(--chat-card-bg)",
                        }}
                      >
                        {item.ext}
                      </span>
                    )}
                    {item.size && (
                      <span
                        className="text-[11px] shrink-0"
                        style={{ color: "var(--chat-ink-muted)" }}
                      >
                        {item.size}
                      </span>
                    )}
                    {item.modified && (
                      <span
                        className="text-[11px] shrink-0"
                        style={{ color: "var(--chat-ink-muted)" }}
                      >
                        · {item.modified}
                      </span>
                    )}
                  </div>

                  {item.relPath !== item.name && (
                    <div
                      className="font-mono-tech text-[11px] truncate mt-0.5"
                      style={{ color: "var(--chat-ink-muted)" }}
                    >
                      {item.relPath}
                    </div>
                  )}

                  {desc && (
                    <div
                      className="text-[12px] leading-[1.5] line-clamp-2 mt-1"
                      style={{ color: "var(--chat-ink-secondary)" }}
                    >
                      {desc}
                    </div>
                  )}

                  {item.tags && item.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-1.5">
                      {item.tags.slice(0, 6).map((tag) => (
                        <span
                          key={tag}
                          className="text-[11px] px-2 py-0.5 rounded-full"
                          style={{
                            backgroundColor: "var(--chat-card-bg)",
                            color: "var(--chat-ink-secondary)",
                            border: "1px solid var(--chat-border)",
                          }}
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0 pt-0.5">
                  {onOpenFile && (
                    <button
                      type="button"
                      onClick={() => onOpenFile(item.relPath)}
                      title="Open in Aterves"
                      className="h-7 px-2.5 flex items-center gap-1.5 border rounded-md text-[11.5px] font-medium hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                      style={{
                        borderColor: "var(--chat-border-strong)",
                        color: "var(--chat-ink)",
                      }}
                    >
                      <ExternalLink className="w-3 h-3 stroke-[1.7]" />
                      <span>Open</span>
                    </button>
                  )}
                  {onLocateFile && (
                    <button
                      type="button"
                      onClick={() => onLocateFile(item.relPath)}
                      title="Locate in Aterves Explorer"
                      className="h-7 w-7 flex items-center justify-center border rounded-md hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                      style={{
                        borderColor: "var(--chat-border)",
                        color: "var(--chat-ink-secondary)",
                      }}
                    >
                      <FolderSearch className="w-3.5 h-3.5 stroke-[1.6]" />
                    </button>
                  )}
                  {onRevealFile && (
                    <button
                      type="button"
                      onClick={() => onRevealFile(item.relPath)}
                      title="Reveal in File Explorer"
                      className="h-7 w-7 flex items-center justify-center border rounded-md hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                      style={{
                        borderColor: "var(--chat-border)",
                        color: "var(--chat-ink-secondary)",
                      }}
                    >
                      <FolderOpen className="w-3.5 h-3.5 stroke-[1.6]" />
                    </button>
                  )}
                  {onAttachFile && (
                    <button
                      type="button"
                      onClick={() => onAttachFile(item.relPath)}
                      title="Attach to chat"
                      className="h-7 w-7 flex items-center justify-center border rounded-md hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                      style={{
                        borderColor: "var(--chat-border)",
                        color: "var(--chat-ink-secondary)",
                      }}
                    >
                      <Paperclip className="w-3.5 h-3.5 stroke-[1.6]" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          {fileItems.length > 8 && (
            <div
              className="px-3.5 py-2 text-[11.5px]"
              style={{ color: "var(--chat-ink-muted)" }}
            >
              +{fileItems.length - 8} more files (click header above to inspect
              raw JSON)
            </div>
          )}
        </div>
      )}

      {open && (
        <pre
          className="px-4 py-3 border-t font-mono-tech text-[11.5px] leading-[1.55] whitespace-pre-wrap break-words max-h-[240px] overflow-y-auto select-text"
          style={{
            borderColor: "var(--chat-border)",
            color: "var(--chat-ink-secondary)",
          }}
        >
          {msg.content}
        </pre>
      )}
    </div>
  );
}
