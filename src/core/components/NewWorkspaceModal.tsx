import { useEffect, useRef, useState } from "react";
import { FolderPlus } from "lucide-react";
import { Button, Input, Modal } from "../ui";

interface NewWorkspaceModalProps {
  rootDir: string | null;
  onCreate: (name: string) => Promise<void>;
  onClose: () => void;
}

export function NewWorkspaceModal({
  rootDir,
  onCreate,
  onClose,
}: NewWorkspaceModalProps) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const trimmed = name.trim();
  const basePreview = rootDir
    ? `${rootDir.replace(/[\\/]+$/, "")}\\Workspaces\\${trimmed || "<name>"}`
    : `Workspaces\\${trimmed || "<name>"}`;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trimmed || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onCreate(trimmed);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <Modal
      title="New Workspace"
      icon={
        <FolderPlus
          className="w-3.5 h-3.5 stroke-[1.4]"
          style={{ color: "var(--accent)" }}
        />
      }
      size="md"
      className="max-w-[420px]"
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
              Workspace Name
            </label>
            <Input
              ref={inputRef}
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError(null);
              }}
              placeholder="e.g. studio, design, inbox"
              className="text-[12.5px]"
            />
          </div>

          <div
            className="px-2.5 py-2 rounded-[2px] border font-mono-tech text-[10px] truncate"
            style={{
              borderColor: "var(--rule)",
              backgroundColor: "var(--bg-canvas)",
              color: "var(--ink-faint)",
            }}
            title={basePreview}
          >
            {basePreview}
          </div>

          {error && (
            <div
              className="font-mono-tech text-[10.5px]"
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
          <Button type="submit" variant="primary" disabled={!trimmed || busy}>
            {busy ? "Creating..." : "Create Workspace"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
