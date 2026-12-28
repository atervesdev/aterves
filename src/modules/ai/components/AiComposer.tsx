import {
  useEffect,
  useMemo,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { open as openFileDialog } from "@tauri-apps/plugin-dialog";
import {
  ArrowUp,
  FileText,
  Image as ImageIcon,
  Paperclip,
  Square,
  X,
} from "lucide-react";
import type { Dictionary } from "../../../core/i18n";
import { isTauriRuntime } from "../../../core/ipc";
import type { WorkspaceItem } from "../../../core/types";
import { classifyAttachmentKind, formatCtxShort } from "../formatters";
import type {
  AiAttachment,
  AiGenParams,
  AiProviderMode,
} from "../types";

export interface AiComposerProps {
  t: Dictionary;
  composerRef: RefObject<HTMLTextAreaElement | null>;
  draft: string;
  onChangeDraft: (val: string) => void;
  attachments: AiAttachment[];
  setAttachments: Dispatch<SetStateAction<AiAttachment[]>>;
  workspaceItems: WorkspaceItem[];
  providerMode: AiProviderMode;
  params: AiGenParams;
  streaming: boolean;
  onSend: () => void;
  onStopStream: () => void;
  onOpenAiSettings: () => void;
}

export function AiComposer({
  t,
  composerRef,
  draft,
  onChangeDraft,
  attachments,
  setAttachments,
  workspaceItems,
  providerMode,
  params,
  streaming,
  onSend,
  onStopStream,
  onOpenAiSettings,
}: AiComposerProps) {
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [attachQuery, setAttachQuery] = useState("");

  // Auto-resize composer textarea
  useEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(200, Math.max(44, el.scrollHeight))}px`;
  }, [draft, composerRef]);

  useEffect(() => {
    if (streaming) setAttachMenuOpen(false);
  }, [streaming]);

  const attachableWorkspaceFiles = useMemo(() => {
    const q = attachQuery.trim().toLowerCase();
    return workspaceItems
      .filter(
        (it) =>
          it.category === "code" ||
          it.category === "text" ||
          it.category === "image"
      )
      .filter((it) => !q || it.name.toLowerCase().includes(q))
      .slice(0, 24);
  }, [workspaceItems, attachQuery]);

  const handlePickDiskFile = async () => {
    if (!isTauriRuntime()) return;
    setAttachMenuOpen(false);
    const picked = await openFileDialog({
      multiple: true,
      directory: false,
      title: "Attach file or image to chat",
    });
    if (!picked) return;
    const paths = Array.isArray(picked) ? picked : [picked];
    const added: AiAttachment[] = paths.map((p) => {
      const name = p.split(/[\\/]/).pop() || p;
      return {
        kind: classifyAttachmentKind(name),
        name,
        path: p,
      };
    });
    setAttachments((prev) => {
      const existing = new Set(prev.map((a) => a.path));
      return [...prev, ...added.filter((a) => !existing.has(a.path))];
    });
  };

  const triggerSend = () => {
    setAttachMenuOpen(false);
    onSend();
  };

  return (
    <div
      className="shrink-0 px-6 sm:px-8 pt-2 pb-5 relative"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      <div className="max-w-[760px] mx-auto">
        <div
          className="ai-chat-composer border rounded-2xl transition-all"
          style={{
            borderColor: "var(--chat-border-strong)",
            backgroundColor: "var(--bg-elevated)",
            boxShadow: "var(--chat-shadow)",
          }}
        >
          {/* Attached files/images chips */}
          {attachments.length > 0 && (
            <div className="px-3.5 pt-3 pb-1 flex flex-wrap gap-2">
              {attachments.map((att) => (
                <span
                  key={att.path}
                  className="h-8 pl-2 pr-1.5 rounded-lg border inline-flex items-center gap-2 text-[12px]"
                  style={{
                    borderColor: "var(--chat-border)",
                    backgroundColor: "var(--chat-card-bg)",
                    color: "var(--chat-ink)",
                  }}
                >
                  {att.kind === "image" && isTauriRuntime() ? (
                    <img
                      src={convertFileSrc(att.path)}
                      alt={att.name}
                      className="w-5 h-5 rounded object-cover shrink-0"
                    />
                  ) : att.kind === "image" ? (
                    <ImageIcon
                      className="w-3.5 h-3.5 stroke-[1.6]"
                      style={{ color: "var(--accent)" }}
                    />
                  ) : (
                    <FileText
                      className="w-3.5 h-3.5 stroke-[1.6]"
                      style={{ color: "var(--chat-ink-muted)" }}
                    />
                  )}
                  <span className="max-w-[180px] truncate">{att.name}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setAttachments((prev) =>
                        prev.filter((a) => a.path !== att.path)
                      )
                    }
                    className="w-5 h-5 flex items-center justify-center rounded-md hover:bg-[var(--bg-hover)] cursor-pointer"
                    style={{ color: "var(--chat-ink-muted)" }}
                    title="Remove attachment"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          )}

          <textarea
            ref={composerRef}
            value={draft}
            onChange={(e) => onChangeDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                triggerSend();
              }
            }}
            placeholder={t.aiInputPlaceholder}
            rows={1}
            className="w-full px-4 pt-3.5 pb-2 bg-transparent text-[13.5px] font-normal leading-[1.6] outline-none resize-none select-text placeholder:text-[var(--chat-ink-muted)]"
            style={{ color: "var(--chat-ink)" }}
          />

          {/* Composer Bottom Strip */}
          <div className="px-3 py-2 flex items-center justify-between gap-2 select-none">
            <div className="flex items-center gap-2 relative min-w-0">
              <button
                type="button"
                onClick={() => setAttachMenuOpen((v) => !v)}
                disabled={streaming}
                className="h-8 px-2.5 rounded-lg flex items-center gap-1.5 text-[12px] font-medium hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-40 transition-colors shrink-0"
                style={{ color: "var(--chat-ink-secondary)" }}
                title="Attach workspace file or image"
              >
                <Paperclip className="w-3.5 h-3.5 stroke-[1.7]" />
                <span>Attach</span>
              </button>

              {/* Workspace File Picker Popover */}
              {attachMenuOpen && (
                <div
                  className="absolute bottom-10 left-0 z-30 w-[310px] border rounded-xl backdrop-blur-xl overflow-hidden"
                  style={{
                    borderColor: "var(--chat-border-strong)",
                    backgroundColor: "var(--bg-elevated)",
                    boxShadow: "0 8px 28px rgba(0, 0, 0, 0.16)",
                  }}
                >
                  <div
                    className="p-2.5 border-b flex items-center justify-between gap-2"
                    style={{ borderColor: "var(--chat-border)" }}
                  >
                    <input
                      autoFocus
                      value={attachQuery}
                      onChange={(e) => setAttachQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") setAttachMenuOpen(false);
                      }}
                      placeholder="Filter workspace files…"
                      className="flex-1 min-w-0 h-8 px-2.5 rounded-lg border text-[12.5px] font-normal outline-none placeholder:text-[var(--chat-ink-muted)]"
                      style={{
                        borderColor: "var(--chat-border)",
                        backgroundColor: "var(--bg-canvas)",
                        color: "var(--chat-ink)",
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => setAttachMenuOpen(false)}
                      className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                      style={{ color: "var(--chat-ink-muted)" }}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="max-h-[220px] overflow-y-auto p-1.5 space-y-0.5">
                    {attachableWorkspaceFiles.length === 0 ? (
                      <div
                        className="px-3 py-4 text-[12px] text-center"
                        style={{ color: "var(--chat-ink-muted)" }}
                      >
                        No text, code, or image files in current folder
                      </div>
                    ) : (
                      attachableWorkspaceFiles.map((it) => (
                        <button
                          key={it.id}
                          type="button"
                          onClick={() => {
                            const next: AiAttachment = {
                              kind: it.category === "image" ? "image" : "file",
                              name: it.name,
                              path: it.path,
                            };
                            setAttachments((prev) =>
                              prev.some((a) => a.path === next.path)
                                ? prev
                                : [...prev, next]
                            );
                            setAttachMenuOpen(false);
                          }}
                          className="w-full px-2.5 py-2 rounded-lg flex items-center gap-2 text-left hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                        >
                          {it.category === "image" ? (
                            <ImageIcon
                              className="w-3.5 h-3.5 stroke-[1.6] shrink-0"
                              style={{ color: "var(--accent)" }}
                            />
                          ) : (
                            <FileText
                              className="w-3.5 h-3.5 stroke-[1.6] shrink-0"
                              style={{ color: "var(--chat-ink-muted)" }}
                            />
                          )}
                          <span
                            className="text-[12.5px] truncate"
                            style={{ color: "var(--chat-ink)" }}
                          >
                            {it.name}
                          </span>
                        </button>
                      ))
                    )}
                  </div>

                  <div
                    className="p-2 border-t"
                    style={{ borderColor: "var(--chat-border)" }}
                  >
                    <button
                      type="button"
                      onClick={() => void handlePickDiskFile()}
                      className="w-full h-8 px-2.5 rounded-lg text-[12px] font-medium hover:bg-[var(--bg-hover)] cursor-pointer text-left transition-colors"
                      style={{ color: "var(--accent)" }}
                    >
                      + Browse file or image from disk…
                    </button>
                  </div>
                </div>
              )}

              {/* Active Parameter Summary */}
              <button
                type="button"
                onClick={onOpenAiSettings}
                className="hidden sm:inline-flex items-center gap-1.5 text-[11px] hover:underline cursor-pointer truncate"
                style={{ color: "var(--chat-ink-muted)" }}
                title="Open AI & Models Settings to adjust generation parameters"
              >
                <span>Temp {params.temperature.toFixed(2)}</span>
                <span>·</span>
                <span>Top-P {params.topP.toFixed(2)}</span>
                {providerMode !== "openai" && (
                  <>
                    <span>·</span>
                    <span>Top-K {params.topK}</span>
                  </>
                )}
                {providerMode === "ollama" && (
                  <>
                    <span>·</span>
                    <span>{formatCtxShort(params.numCtx)} ctx</span>
                  </>
                )}
              </button>
            </div>

            {/* Send / Stop */}
            {streaming ? (
              <button
                type="button"
                onClick={onStopStream}
                className="h-8 px-3.5 rounded-lg flex items-center gap-1.5 text-[12.5px] font-medium hover:opacity-90 cursor-pointer transition-opacity shrink-0"
                style={{
                  backgroundColor: "var(--accent)",
                  color: "var(--accent-ink)",
                }}
              >
                <Square className="w-3 h-3 fill-current" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={triggerSend}
                disabled={!draft.trim() && attachments.length === 0}
                className="h-8 px-3.5 rounded-lg flex items-center gap-1.5 text-[12.5px] font-medium hover:opacity-90 cursor-pointer transition-opacity disabled:opacity-35 disabled:cursor-not-allowed shrink-0"
                style={{
                  backgroundColor: "var(--chat-ink)",
                  color: "var(--bg-canvas)",
                }}
              >
                <ArrowUp className="w-3.5 h-3.5 stroke-[2.2]" />
                <span>Send</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
