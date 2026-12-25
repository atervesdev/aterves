import { useState } from "react";
import type { AtervesModule, ModuleRuntimeContext, WorkspaceItem } from "../../core/types";
import { Button, Checkbox, Dropdown, Modal } from "../../core/ui";
import { listLibraryFolders, moveWorkspaceItemToLibrary } from "./api";

let pendingTransfer: { item: WorkspaceItem; ctx: ModuleRuntimeContext; copy: boolean } | null = null;
let openTransferModal: (() => void) | null = null;

function LibraryTransferModal() {
  const [open, setOpen] = useState(false);
  const [folders, setFolders] = useState<string[]>(["Documents", "Pictures", "Audio", "Videos"]);
  const [destination, setDestination] = useState("Documents");
  const [copy, setCopy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  openTransferModal = () => {
    setError("");
    setOpen(true);
    void listLibraryFolders().then((value) => {
      setFolders(value);
      setDestination((current) => value.includes(current) ? current : value[0] ?? "Documents");
    }).catch((err) => setError(String(err)));
  };
  const close = () => { if (!busy) { setOpen(false); pendingTransfer = null; } };
  const submit = async () => {
    const pending = pendingTransfer;
    if (!pending || !destination) return;
    setBusy(true); setError("");
    try {
      const result = await moveWorkspaceItemToLibrary(pending.ctx.activeWorkspaceId!, pending.item.relPath, destination, copy);
      await pending.ctx.refreshWorkspace();
      pending.ctx.notify({ level: "success", title: copy ? "Copied to Library" : "Moved to Library", message: `${pending.item.name} → ${result.bucket}/${result.finalName}`, category: "files", source: "Explorer", workspaceId: pending.ctx.activeWorkspaceId! });
      setOpen(false); pendingTransfer = null;
    } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(false); }
  };
  return open ? <Modal title="Transfer to Library" size="sm" onClose={close}><div className="p-5 space-y-4">
    <p className="text-xs" style={{ color: "var(--ink-muted)" }}>{pendingTransfer?.item.name}</p>
          <div className="space-y-1">
            <span className="block text-xs">Destination</span>
            <Dropdown
              variant="field"
              size="md"
              value={destination}
              options={folders.map((folder) => ({ value: folder, label: folder }))}
              onChange={setDestination}
            />
          </div>
          <Checkbox
            checked={copy}
            onChange={(e) => setCopy(e.target.checked)}
            label={<span className="text-xs">Copy and keep original</span>}
          />
    {error && <p className="text-xs" style={{ color: "var(--accent)" }}>{error}</p>}
    <div className="flex justify-end gap-2"><Button variant="ghost" onClick={close} disabled={busy}>Cancel</Button><Button variant="primary" onClick={() => void submit()} disabled={busy || !destination}>{busy ? "Transferring…" : copy ? "Copy" : "Move"}</Button></div>
  </div></Modal> : null;
}

export const libraryModule: AtervesModule = {
  id: "library",
  code: "PLG.30",
  order: 30,
  category: "workspace",
  name: "Shared Library",
  jpName: "書庫",
  enabled: true,
  docs: {
    summary:
      "Shared cross-workspace Library buckets (Documents, Pictures, Audio, Videos) inside the Aterves Root with per-workspace Auto-Sort and opt-in System Drive OS Intake.",
    capabilities: [
      "Always-visible Documents, Pictures, Audio, and Videos pages in the sidebar",
      "Drag-and-drop or context-menu move/copy from any workspace or This PC into Library buckets",
      "Optional per-workspace Auto-Sort plus opt-in OS Intake (Downloads, Screenshots, Pictures, Captures, Videos, Music, Desktop — never auto for Documents)",
    ],
    aiContext:
      "Shared Library stores cross-workspace Documents, Pictures, Audio, and Videos inside <AtervesRoot>/Library, with optional OS Intake rules for moving loose files off the system drive.",
  },
  contextActions: [
    {
      id: "library:shared-library-cat",
      moduleId: "library",
      label: "Shared Library",
      target: "item",
      group: "transfer",
      children: [
        {
          id: "library:send-auto",
          moduleId: "library",
          label: "Send to Shared Library",
          target: "item",
          categories: ["image", "video", "audio", "text", "code"],
          group: "transfer",
        },
        {
          id: "library:copy-auto",
          moduleId: "library",
          label: "Copy to Shared Library",
          target: "item",
          categories: ["image", "video", "audio", "text", "code"],
          group: "transfer",
        },
        {
          id: "library:transfer-folder",
          moduleId: "library",
          label: "Send Folder to Shared Library",
          target: "item",
          categories: ["folder"],
          group: "transfer",
        },
      ],
    },
  ],
  renderModal: (_ctx) => <LibraryTransferModal />,
  async onAction(action, item, ctx) {
    if ((action.id === "library:send-auto" || action.id === "library:copy-auto") && item && ctx.activeWorkspaceId) {
      if (item.category === "folder") {
        pendingTransfer = { item, ctx, copy: action.id === "library:copy-auto" };
        openTransferModal?.();
        return;
      }
      try {
        await moveWorkspaceItemToLibrary(ctx.activeWorkspaceId, item.relPath, null, action.id === "library:copy-auto");
        await ctx.refreshWorkspace();
        ctx.notify({ level: "success", title: action.id === "library:copy-auto" ? "Copied to Library" : "Moved to Library", message: item.name, category: "files", source: "Explorer", workspaceId: ctx.activeWorkspaceId });
      } catch (err) {
        if (action.id === "library:send-auto") {
          pendingTransfer = { item, ctx, copy: false };
          openTransferModal?.();
        } else {
          pendingTransfer = { item, ctx, copy: true };
          openTransferModal?.();
        }
      }
    }
    if (action.id === "library:transfer-folder" && item && ctx.activeWorkspaceId) { pendingTransfer = { item, ctx, copy: false }; openTransferModal?.(); }
  },
};
