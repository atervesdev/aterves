import { useEffect, useRef, useState } from "react";
import { GitBranch } from "lucide-react";
import { Button, Checkbox, Input, Modal } from "../../core/ui";
import { notifyError, notifySuccess } from "../../core/notifications";
import { gitInitRepo, type GitStatusDto } from "./api";

interface GitInitModalProps {
  workspaceId: string;
  relDir?: string;
  targetPath: string;
  onInitialized: (status: GitStatusDto) => void;
  onClose: () => void;
}

export function GitInitModal({
  workspaceId,
  relDir,
  targetPath,
  onInitialized,
  onClose,
}: GitInitModalProps) {
  const [defaultBranch, setDefaultBranch] = useState("main");
  const [remoteUrl, setRemoteUrl] = useState("");
  const [useGlobal, setUseGlobal] = useState(true);
  const [localName, setLocalName] = useState("");
  const [localEmail, setLocalEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const status = await gitInitRepo({
        workspaceId,
        relDir,
        defaultBranch: defaultBranch.trim() || "main",
        remoteUrl: remoteUrl.trim() || undefined,
        useGlobalConfig: useGlobal,
        localUserName: useGlobal ? undefined : localName.trim(),
        localUserEmail: useGlobal ? undefined : localEmail.trim(),
      });
      notifySuccess("Initialized Git repository", {
        category: "system",
        source: "Git",
        workspaceId,
        message: `${status.branch || "main"}${remoteUrl.trim() ? " · origin configured" : ""}`,
      });
      onInitialized(status);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      notifyError("Git init failed", err, {
        category: "system",
        source: "Git",
        workspaceId,
      });
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Initialize Git Repository"
      icon={<GitBranch className="w-3.5 h-3.5 stroke-[1.4]" style={{ color: "var(--accent)" }} />}
      size="md"
      className="max-w-[460px]"
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form onSubmit={(e) => void handleSubmit(e)}>
        <div className="p-4 space-y-3">
          <div
            className="px-2.5 py-2 rounded-[2px] border font-mono-tech text-[10px] truncate"
            style={{
              borderColor: "var(--rule)",
              backgroundColor: "var(--bg-canvas)",
              color: "var(--ink-faint)",
            }}
            title={targetPath}
          >
            {targetPath}
          </div>

          <div>
            <label
              className="block font-mono-tech text-[9.5px] uppercase tracking-[0.12em] mb-1"
              style={{ color: "var(--ink-muted)" }}
            >
              Default Branch
            </label>
            <Input
              ref={inputRef}
              type="text"
              value={defaultBranch}
              disabled={busy}
              onChange={(e) => setDefaultBranch(e.target.value)}
              placeholder="main"
              className="font-mono-tech text-[11.5px]"
            />
          </div>

          <div>
            <label
              className="block font-mono-tech text-[9.5px] uppercase tracking-[0.12em] mb-1"
              style={{ color: "var(--ink-muted)" }}
            >
              Remote URL (optional · origin)
            </label>
            <Input
              type="text"
              value={remoteUrl}
              disabled={busy}
              onChange={(e) => setRemoteUrl(e.target.value)}
              placeholder="https://github.com/user/repo.git"
              className="font-mono-tech text-[11.5px]"
            />
          </div>

          <label className="flex items-center gap-2 pt-1 cursor-pointer select-none">
            <Checkbox
              checked={useGlobal}
              onChange={(e) => setUseGlobal(e.target.checked)}
              disabled={busy}
            />
            <span className="text-[11.5px] font-light" style={{ color: "var(--ink-primary)" }}>
              Use global Git config (user.name / user.email)
            </span>
          </label>

          {!useGlobal && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <div>
                <label
                  className="block font-mono-tech text-[9.5px] uppercase tracking-[0.12em] mb-1"
                  style={{ color: "var(--ink-muted)" }}
                >
                  Local user.name
                </label>
                <Input
                  type="text"
                  value={localName}
                  disabled={busy}
                  onChange={(e) => setLocalName(e.target.value)}
                  placeholder="Your Name"
                  className="font-mono-tech text-[11.5px]"
                />
              </div>
              <div>
                <label
                  className="block font-mono-tech text-[9.5px] uppercase tracking-[0.12em] mb-1"
                  style={{ color: "var(--ink-muted)" }}
                >
                  Local user.email
                </label>
                <Input
                  type="email"
                  value={localEmail}
                  disabled={busy}
                  onChange={(e) => setLocalEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="font-mono-tech text-[11.5px]"
                />
              </div>
            </div>
          )}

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
          <Button type="submit" variant="primary" disabled={busy}>
            {busy ? "Initializing..." : "Init Git"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
