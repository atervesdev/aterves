import { useEffect, useRef, useState } from "react";
import { FolderPlus, X } from "lucide-react";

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
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [busy, onClose]);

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
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: "rgba(0, 0, 0, 0.45)" }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="atelier-modal w-full max-w-[420px] border rounded-[2px] overflow-hidden"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--rule-strong)",
          boxShadow: "0 18px 48px rgba(0,0,0,0.32)",
        }}
      >
        <div
          className="px-4 py-3 border-b flex items-center justify-between gap-3"
          style={{ borderColor: "var(--rule)" }}
        >
          <div className="flex items-center gap-2">
            <FolderPlus
              className="w-3.5 h-3.5 stroke-[1.4]"
              style={{ color: "var(--accent)" }}
            />
            <span
              className="text-[12.5px] font-normal"
              style={{ color: "var(--ink-primary)" }}
            >
              New Workspace
            </span>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ color: "var(--ink-faint)" }}
          >
            <X className="w-3.5 h-3.5 stroke-[1.4]" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div>
            <label
              className="block font-mono-tech text-[9.5px] uppercase tracking-[0.14em] mb-1.5"
              style={{ color: "var(--ink-muted)" }}
            >
              Workspace Name
            </label>
            <input
              ref={inputRef}
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError(null);
              }}
              placeholder="e.g. studio, design, inbox"
              className="w-full h-9 px-3 rounded-[2px] border text-[12.5px] font-light outline-none focus:border-[var(--accent)]"
              style={{
                borderColor: "var(--rule-strong)",
                backgroundColor: "var(--bg-canvas)",
                color: "var(--ink-primary)",
              }}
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
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="h-8 px-3 rounded-[2px] text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ color: "var(--ink-muted)" }}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!trimmed || busy}
            className="h-8 px-4 rounded-[2px] text-[11.5px] font-normal cursor-pointer disabled:opacity-45"
            style={{
              backgroundColor: "var(--ink-primary)",
              color: "var(--bg-canvas)",
            }}
          >
            {busy ? "Creating..." : "Create Workspace"}
          </button>
        </div>
      </form>
    </div>
  );
}
