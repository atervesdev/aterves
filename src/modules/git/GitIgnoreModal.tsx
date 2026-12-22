import { useEffect, useState } from "react";
import { FileX } from "lucide-react";
import { Button, Modal } from "../../core/ui";
import { notifyError, notifyInfo, notifySuccess } from "../../core/notifications";
import {
  applyGitignoreTemplate,
  listGitignoreTemplates,
  readGitignore,
  type GitignoreTemplateDto,
} from "./api";

interface GitIgnoreModalProps {
  workspaceId: string;
  workspaceName: string;
  relDir?: string;
  onClose: () => void;
  onChanged?: () => void;
}

export function GitIgnoreModal({
  workspaceId,
  workspaceName,
  relDir,
  onClose,
  onChanged,
}: GitIgnoreModalProps) {
  const [templates, setTemplates] = useState<GitignoreTemplateDto[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [currentContent, setCurrentContent] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void Promise.all([
      listGitignoreTemplates(),
      readGitignore(workspaceId, relDir).catch(() => ""),
    ])
      .then(([list, existing]) => {
        if (cancelled) return;
        setTemplates(list);
        setCurrentContent(existing);
        if (list.length > 0) setSelectedId(list[0].id);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [workspaceId]);

  const activeTemplate = templates.find((t) => t.id === selectedId) ?? null;

  const handleApply = async (mode: "append" | "replace") => {
    if (!activeTemplate || busy) return;
    setBusy(true);
    try {
      const res = await applyGitignoreTemplate(workspaceId, activeTemplate.id, mode, relDir);
      setCurrentContent(res.content);
      onChanged?.();
      if (mode === "append" && res.addedCount === 0) {
        notifyInfo(".gitignore already up to date", {
          category: "system",
          source: "Git",
          workspaceId,
          message: `All entries from "${activeTemplate.label}" are already present.`,
        });
      } else {
        notifySuccess(
          mode === "replace"
            ? `Replaced .gitignore with ${activeTemplate.label}`
            : `Appended ${res.addedCount} rule${res.addedCount === 1 ? "" : "s"} to .gitignore`,
          {
            category: "system",
            source: "Git",
            workspaceId,
          }
        );
      }
    } catch (err) {
      notifyError("Failed to update .gitignore", err, {
        category: "system",
        source: "Git",
        workspaceId,
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title=".gitignore Templates"
      subtitle={workspaceName}
      icon={<FileX className="w-3.5 h-3.5 stroke-[1.4]" style={{ color: "var(--accent)" }} />}
      size="2xl"
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <div className="p-4 space-y-4">
        {loading ? (
          <div className="py-8 text-center font-mono-tech text-[11px]" style={{ color: "var(--ink-faint)" }}>
            Loading templates…
          </div>
        ) : (
          <>
            <div>
              <div
                className="font-mono-tech text-[9.5px] uppercase tracking-[0.14em] mb-2"
                style={{ color: "var(--ink-muted)" }}
              >
                Choose Template
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {templates.map((tpl) => {
                  const active = tpl.id === selectedId;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => setSelectedId(tpl.id)}
                      className="px-2.5 py-2 rounded-[2px] border text-left hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                      style={{
                        borderColor: active ? "var(--accent)" : "var(--rule)",
                        backgroundColor: active ? "var(--accent-soft)" : "var(--bg-surface)",
                        color: active ? "var(--accent)" : "var(--ink-primary)",
                      }}
                    >
                      <div className="text-[11.5px] font-normal truncate">{tpl.label}</div>
                    </button>
                  );
                })}
              </div>
              {activeTemplate && (
                <p className="text-[11px] font-light mt-2" style={{ color: "var(--ink-muted)" }}>
                  {activeTemplate.description}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div
                  className="font-mono-tech text-[9.5px] uppercase tracking-[0.14em] mb-1.5"
                  style={{ color: "var(--ink-muted)" }}
                >
                  Template Rules
                </div>
                <pre
                  className="h-[190px] overflow-auto p-2.5 rounded-[2px] border font-mono-tech text-[10.5px] leading-[1.55] whitespace-pre"
                  style={{
                    borderColor: "var(--rule)",
                    backgroundColor: "var(--bg-canvas)",
                    color: "var(--ink-secondary)",
                  }}
                >
                  {activeTemplate?.content || "—"}
                </pre>
              </div>

              <div>
                <div
                  className="font-mono-tech text-[9.5px] uppercase tracking-[0.14em] mb-1.5"
                  style={{ color: "var(--ink-muted)" }}
                >
                  Current .gitignore
                </div>
                <pre
                  className="h-[190px] overflow-auto p-2.5 rounded-[2px] border font-mono-tech text-[10.5px] leading-[1.55] whitespace-pre"
                  style={{
                    borderColor: "var(--rule)",
                    backgroundColor: "var(--bg-canvas)",
                    color: currentContent ? "var(--ink-primary)" : "var(--ink-faint)",
                  }}
                >
                  {currentContent.trim() ? currentContent : "(No .gitignore file yet)"}
                </pre>
              </div>
            </div>
          </>
        )}
      </div>

      <div
        className="px-4 py-3 border-t flex items-center justify-between gap-2"
        style={{ borderColor: "var(--rule)" }}
      >
        <Button variant="ghost" disabled={busy} onClick={onClose}>
          Close
        </Button>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            disabled={!activeTemplate || busy || loading}
            onClick={() => void handleApply("replace")}
          >
            Replace
          </Button>
          <Button
            variant="primary"
            disabled={!activeTemplate || busy || loading}
            onClick={() => void handleApply("append")}
          >
            {busy ? "Applying..." : "Append (Deduplicated)"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
