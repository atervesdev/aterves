import { useEffect, useState } from "react";
import { FilePlus2 } from "lucide-react";
import { Button, Checkbox, Dropdown, Input, Modal, Textarea } from "../../../core/ui";
import { vaultCreateTextFile } from "../api";
import type { VaultFolder, VaultItem } from "../types";

export interface NewVaultTextFileModalProps {
  open: boolean;
  workspaceId: string;
  folders: VaultFolder[];
  defaultFolderId?: string;
  onClose: () => void;
  onCreated: (item: VaultItem) => void;
  onToast: (msg: string) => void;
}

export function NewVaultTextFileModal({
  open,
  workspaceId,
  folders,
  defaultFolderId = "",
  onClose,
  onCreated,
  onToast,
}: NewVaultTextFileModalProps) {
  const [fileName, setFileName] = useState(".env.local");
  const [title, setTitle] = useState("");
  const [folderId, setFolderId] = useState(defaultFolderId);
  const [content, setContent] = useState("");
  const [notes, setNotes] = useState("");
  const [scopeToWorkspace, setScopeToWorkspace] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setFileName(".env.local");
      setTitle("");
      setFolderId(defaultFolderId);
      setContent("");
      setNotes("");
      setScopeToWorkspace(false);
    }
  }, [open, defaultFolderId]);

  const handleCreate = async () => {
    if (!fileName.trim()) {
      onToast("Enter a file name (e.g. .env.production or id_ed25519).");
      return;
    }
    setSaving(true);
    try {
      const item = await vaultCreateTextFile({
        fileName: fileName.trim(),
        content,
        workspaceId: scopeToWorkspace ? workspaceId : "",
        folderId,
        title: title.trim() || fileName.trim(),
        notes,
      });
      onCreated(item);
      onClose();
    } catch (err) {
      onToast(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  return (
    <Modal
      onClose={onClose}
      title="New Encrypted File"
      subtitle="ENCRYPTED DIRECTLY TO .ATERVES/VAULT_FILES"
      size="xl"
    >
      <div className="p-5 space-y-3">
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label
              className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
              style={{ color: "var(--ink-muted)" }}
            >
              Filename
            </label>
            <Input
              className="w-full"
              value={fileName}
              onChange={(e) => setFileName(e.target.value)}
              placeholder=".env.production / id_ed25519 / secrets.json"
            />
          </div>
          <div>
            <label
              className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
              style={{ color: "var(--ink-muted)" }}
            >
              Display Title (optional)
            </label>
            <Input
              className="w-full"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Production Env Config"
            />
          </div>
        </div>

        {folders.length > 0 && (
          <div>
            <label
              className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
              style={{ color: "var(--ink-muted)" }}
            >
              Folder (optional)
            </label>
            <Dropdown
              variant="field"
              size="lg"
              value={folderId}
              options={[
                { value: "", label: "Unfiled (No Folder)" },
                ...folders.map((f) => ({ value: f.id, label: f.name })),
              ]}
              onChange={setFolderId}
              ariaLabel="Vault folder"
            />
          </div>
        )}

        <div>
          <label
            className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
            style={{ color: "var(--ink-muted)" }}
          >
            File Contents
          </label>
          <Textarea
            rows={10}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Paste .env variables, SSH private key, certificate, or JSON config..."
            className="font-mono-tech text-[11.5px]"
          />
        </div>

        <div>
          <label
            className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
            style={{ color: "var(--ink-muted)" }}
          >
            Notes (optional)
          </label>
          <Input
            className="w-full"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Where this file is used..."
          />
        </div>

        {workspaceId && (
          <Checkbox
            checked={scopeToWorkspace}
            onChange={(e) => setScopeToWorkspace(e.target.checked)}
            className="text-[11.5px]"
            label={
              <span style={{ color: "var(--ink-secondary)" }}>
                Tag with active workspace
              </span>
            }
          />
        )}

        <div
          className="pt-2 border-t flex justify-end gap-2"
          style={{ borderColor: "var(--rule)" }}
        >
          <Button variant="ghost" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={saving || !fileName.trim()}
            onClick={() => void handleCreate()}
          >
            <FilePlus2 className="w-3.5 h-3.5 stroke-[1.4]" />
            {saving ? "Encrypting..." : "Encrypt & Save File"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
