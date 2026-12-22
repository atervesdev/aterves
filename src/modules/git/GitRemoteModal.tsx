import { useEffect, useRef, useState } from "react";
import { GitBranch } from "lucide-react";
import { Button, Input, Modal } from "../../core/ui";
import { notifyError, notifySuccess } from "../../core/notifications";
import { gitSetRemote, type GitStatusDto } from "./api";

interface GitRemoteModalProps {
  workspaceId: string;
  relDir?: string;
  hasRemote: boolean;
  currentUrl?: string;
  onUpdated: (status: GitStatusDto) => void;
  onClose: () => void;
}

export function GitRemoteModal({
  workspaceId,
  relDir,
  hasRemote,
  currentUrl = "",
  onUpdated,
  onClose,
}: GitRemoteModalProps) {
  const [url, setUrl] = useState(currentUrl);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = url.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setError(null);
    try {
      const status = await gitSetRemote(workspaceId, trimmed, relDir, "origin");
      notifySuccess(hasRemote ? "Updated remote origin" : "Added remote origin", {
        category: "system",
        source: "Git",
        workspaceId,
        message: trimmed,
      });
      onUpdated(status);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      notifyError("Failed to configure remote", err, {
        category: "system",
        source: "Git",
        workspaceId,
      });
      setBusy(false);
    }
  };

  return (
    <Modal
      title={hasRemote ? "Update Remote (origin)" : "Configure Remote (origin)"}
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
              className="block font-mono-tech text-[9.5px] uppercase tracking-[0.12em] mb-1"
              style={{ color: "var(--ink-muted)" }}
            >
              Remote URL (origin)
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

          {error && (
            <div className="font-mono-tech text-[10.5px] break-words" style={{ color: "var(--accent)" }}>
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
            {busy ? "Saving..." : "Save Remote"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
