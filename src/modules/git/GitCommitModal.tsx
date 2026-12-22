import { useEffect, useRef, useState } from "react";
import { GitCommit } from "lucide-react";
import { Button, Checkbox, Modal } from "../../core/ui";
import { notifyError, notifySuccess, notifyWarning } from "../../core/notifications";
import { gitCommit, type GitStatusDto } from "./api";

interface GitCommitModalProps {
  workspaceId: string;
  relDir?: string;
  status: GitStatusDto;
  onCommitted: (status: GitStatusDto) => void;
  onClose: () => void;
}

export function GitCommitModal({
  workspaceId,
  relDir,
  status,
  onCommitted,
  onClose,
}: GitCommitModalProps) {
  const [message, setMessage] = useState("");
  const [stageAll, setStageAll] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    textRef.current?.focus();
  }, []);

  const dirtyCount = status.stagedCount + status.modifiedCount + status.untrackedCount;
  const canCommit = message.trim().length > 0 && !busy && (stageAll ? dirtyCount > 0 : status.stagedCount > 0);

  const runCommit = async (pushAfter: boolean) => {
    if (!canCommit) return;
    setBusy(true);
    setError(null);
    try {
      const res = await gitCommit({
        workspaceId,
        relDir,
        message: message.trim(),
        stageAll,
        pushAfter,
      });
      onCommitted(res.status);
      if (res.pushError) {
        notifyWarning("Committed, but push failed", {
          category: "system",
          source: "Git",
          workspaceId,
          message: res.pushError,
        });
      } else {
        notifySuccess(pushAfter ? "Committed & pushed to remote" : "Commit created", {
          category: "system",
          source: "Git",
          workspaceId,
          message: message.trim(),
        });
      }
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      notifyError("Git commit failed", err, {
        category: "system",
        source: "Git",
        workspaceId,
      });
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Commit Changes"
      subtitle={status.branch || "HEAD"}
      icon={<GitCommit className="w-3.5 h-3.5 stroke-[1.4]" style={{ color: "var(--accent)" }} />}
      size="md"
      className="max-w-[460px]"
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <div className="p-4 space-y-3">
        <div
          className="font-mono-tech text-[10px] flex items-center gap-3"
          style={{ color: "var(--ink-muted)" }}
        >
          <span>{dirtyCount} uncommitted</span>
          <span>staged: {status.stagedCount}</span>
          <span>modified: {status.modifiedCount}</span>
          <span>untracked: {status.untrackedCount}</span>
        </div>

        <div>
          <label
            className="block font-mono-tech text-[9.5px] uppercase tracking-[0.12em] mb-1"
            style={{ color: "var(--ink-muted)" }}
          >
            Commit Message
          </label>
          <textarea
            ref={textRef}
            rows={4}
            value={message}
            disabled={busy}
            onChange={(e) => {
              setMessage(e.target.value);
              setError(null);
            }}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && canCommit) {
                e.preventDefault();
                void runCommit(false);
              }
            }}
            placeholder="Describe your changes..."
            className="w-full p-2.5 rounded-[2px] border bg-transparent font-mono-tech text-[11.5px] outline-none resize-y placeholder:text-[var(--ink-faint)]"
            style={{
              borderColor: "var(--rule-strong)",
              backgroundColor: "var(--bg-elevated)",
              color: "var(--ink-primary)",
            }}
          />
        </div>

        <label className="flex items-center gap-2 cursor-pointer select-none">
          <Checkbox
            checked={stageAll}
            onChange={(e) => setStageAll(e.target.checked)}
            disabled={busy}
          />
          <span className="text-[11.5px] font-light" style={{ color: "var(--ink-primary)" }}>
            Stage all uncommitted changes (git add -A)
          </span>
        </label>

        {error && (
          <div className="font-mono-tech text-[10.5px] break-words" style={{ color: "var(--accent)" }}>
            {error}
          </div>
        )}
      </div>

      <div
        className="px-4 py-3 border-t flex items-center justify-between gap-2"
        style={{ borderColor: "var(--rule)" }}
      >
        <Button variant="ghost" disabled={busy} onClick={onClose}>
          Cancel
        </Button>
        <div className="flex items-center gap-2">
          <Button variant="outline" disabled={!canCommit} onClick={() => void runCommit(false)}>
            {busy ? "Working..." : "Commit"}
          </Button>
          {status.hasRemote && (
            <Button variant="primary" disabled={!canCommit} onClick={() => void runCommit(true)}>
              {busy ? "Working..." : "Commit & Push"}
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}
