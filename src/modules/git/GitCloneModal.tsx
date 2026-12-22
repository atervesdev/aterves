import { useEffect, useMemo, useRef, useState } from "react";
import { GitBranch } from "lucide-react";
import { Button, Input, Modal } from "../../core/ui";
import { notifyError, notifySuccess } from "../../core/notifications";
import type { WorkspaceEntry } from "../../core/types";
import { gitCloneIntoDir, gitCloneWorkspace } from "./api";

interface GitCloneModalProps {
  rootDir: string | null;
  targetWorkspaceId?: string;
  targetRelDir?: string;
  targetBasePath?: string;
  onCloned: (workspace: WorkspaceEntry) => void;
  onClonedIntoFolder?: (relPath: string) => void;
  onClose: () => void;
}

function previewRepoName(raw: string): string {
  const trimmed = raw.trim().replace(/[\\/]+$/, "");
  if (!trimmed) return "<repo>";
  const okScheme =
    trimmed.startsWith("https://") ||
    trimmed.startsWith("http://") ||
    trimmed.startsWith("ssh://") ||
    trimmed.startsWith("git://") ||
    trimmed.startsWith("git@");
  if (!okScheme) return "<repo>";
  const last = trimmed.split(/[/:]/).pop() ?? "";
  const cleaned = last.endsWith(".git") ? last.slice(0, -4) : last;
  return cleaned || "<repo>";
}

export function GitCloneModal({
  rootDir,
  targetWorkspaceId,
  targetRelDir,
  targetBasePath,
  onCloned,
  onClonedIntoFolder,
  onClose,
}: GitCloneModalProps) {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const derivedName = useMemo(() => previewRepoName(url), [url]);
  const cloneIntoFolder = Boolean(targetWorkspaceId && targetBasePath && onClonedIntoFolder);
  const targetPreview = cloneIntoFolder
    ? `${targetBasePath!.replace(/[\\/]+$/, "")}\\${derivedName}`
    : rootDir
    ? `${rootDir.replace(/[\\/]+$/, "")}\\Workspaces\\${derivedName}`
    : `Workspaces\\${derivedName}`;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = url.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (cloneIntoFolder && targetWorkspaceId) {
        const clonedRel = await gitCloneIntoDir(targetWorkspaceId, targetRelDir, trimmed);
        notifySuccess(`Cloned "${derivedName}"`, {
          category: "system",
          source: "Git",
          workspaceId: targetWorkspaceId,
          message: clonedRel,
        });
        onClonedIntoFolder?.(clonedRel);
      } else {
        const ws = await gitCloneWorkspace(trimmed);
        notifySuccess(`Cloned "${ws.name}"`, {
          category: "system",
          source: "Git",
          workspaceId: ws.id,
          message: ws.path,
        });
        onCloned(ws);
      }
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      notifyError("Git clone failed", err, {
        category: "system",
        source: "Git",
      });
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Clone Git Repository"
      icon={<GitBranch className="w-3.5 h-3.5 stroke-[1.4]" style={{ color: "var(--accent)" }} />}
      size="md"
      className="max-w-[460px]"
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form onSubmit={(e) => void handleSubmit(e)}>
        <div className="p-4 space-y-3">
          <div>
            <label
              className="block font-mono-tech text-[9.5px] uppercase tracking-[0.14em] mb-1.5"
              style={{ color: "var(--ink-muted)" }}
            >
              Repository URL
            </label>
            <Input
              ref={inputRef}
              type="text"
              value={url}
              disabled={busy}
              onChange={(e) => {
                setUrl(e.target.value);
                setError(null);
              }}
              placeholder="https://github.com/user/repo.git"
              className="font-mono-tech text-[11.5px]"
            />
          </div>

          <div
            className="px-2.5 py-2 rounded-[2px] border font-mono-tech text-[10px] truncate"
            style={{
              borderColor: "var(--rule)",
              backgroundColor: "var(--bg-canvas)",
              color: "var(--ink-faint)",
            }}
            title={targetPreview}
          >
            {targetPreview}
          </div>

          {error && (
            <div
              className="font-mono-tech text-[10.5px] break-words"
              style={{ color: "var(--accent)" }}
            >
              {error}
            </div>
          )}
        </div>

        <div
          className="px-4 py-3 border-t flex items-center justify-end gap-2"
          style={{ borderColor: "var(--rule)" }}
        >
          <Button variant="ghost" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={!url.trim() || busy}>
            {busy ? "Cloning..." : "Clone Repository"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
