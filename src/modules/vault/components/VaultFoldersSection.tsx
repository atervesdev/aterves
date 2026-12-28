import { Check, Edit3, Folder, FolderOpen, Plus, Trash2, X } from "lucide-react";
import { UNFILED_FOLDER_FILTER } from "../helpers";
import type { VaultFolder } from "../types";

export interface VaultFoldersSectionProps {
  folders: VaultFolder[];
  folderFilter: string | null;
  folderCounts: { byId: Record<string, number>; unfiled: number };
  creatingFolder: boolean;
  newFolderName: string;
  folderBusy: boolean;
  renamingFolderId: string | null;
  renameFolderName: string;
  confirmDeleteFolderId: string | null;
  onToggleFolderFilter: (folderId: string) => void;
  onToggleCreatingFolder: () => void;
  onCancelCreateFolder: () => void;
  onChangeNewFolderName: (v: string) => void;
  onCreateFolder: () => void;
  onStartRenameFolder: (folder: VaultFolder) => void;
  onCancelRenameFolder: () => void;
  onChangeRenameFolderName: (v: string) => void;
  onRenameFolder: (id: string) => void;
  onAskDeleteFolder: (id: string) => void;
  onCancelDeleteFolder: () => void;
  onConfirmDeleteFolder: (folder: VaultFolder) => void;
}

export function VaultFoldersSection({
  folders,
  folderFilter,
  folderCounts,
  creatingFolder,
  newFolderName,
  folderBusy,
  renamingFolderId,
  renameFolderName,
  confirmDeleteFolderId,
  onToggleFolderFilter,
  onToggleCreatingFolder,
  onCancelCreateFolder,
  onChangeNewFolderName,
  onCreateFolder,
  onStartRenameFolder,
  onCancelRenameFolder,
  onChangeRenameFolderName,
  onRenameFolder,
  onAskDeleteFolder,
  onCancelDeleteFolder,
  onConfirmDeleteFolder,
}: VaultFoldersSectionProps) {
  return (
    <div
      className="pt-2.5 border-t space-y-1"
      style={{ borderColor: "var(--rule)" }}
    >
      <div className="px-2 flex items-center justify-between">
        <span
          className="font-mono-tech text-[9px] uppercase tracking-[0.16em]"
          style={{ color: "var(--ink-faint)" }}
        >
          Folders
        </span>
        <button
          type="button"
          onClick={onToggleCreatingFolder}
          className="w-5 h-5 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
          style={{ color: "var(--ink-muted)" }}
          title="New Folder"
        >
          <Plus className="w-3 h-3 stroke-[1.6]" />
        </button>
      </div>

      {creatingFolder && (
        <div className="px-1 flex items-center gap-1">
          <input
            type="text"
            value={newFolderName}
            onChange={(e) => onChangeNewFolderName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") onCreateFolder();
              if (e.key === "Escape") onCancelCreateFolder();
            }}
            placeholder="Work, Personal..."
            autoFocus
            disabled={folderBusy}
            className="flex-1 min-w-0 h-7 px-2 rounded-[2px] border text-[11px] outline-none focus:border-[var(--accent)]"
            style={{
              backgroundColor: "var(--bg-base)",
              borderColor: "var(--rule-strong)",
              color: "var(--ink-primary)",
            }}
          />
          <button
            type="button"
            disabled={folderBusy || !newFolderName.trim()}
            onClick={onCreateFolder}
            className="w-6 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-40"
            style={{ color: "var(--accent)" }}
            title="Create folder"
          >
            <Check className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={onCancelCreateFolder}
            className="w-6 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ color: "var(--ink-faint)" }}
            title="Cancel"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {folders.length === 0 && !creatingFolder ? (
        <button
          type="button"
          onClick={onToggleCreatingFolder}
          className="w-full px-2.5 h-7 rounded-[2px] flex items-center gap-1.5 text-left text-[11px] hover:bg-[var(--bg-hover)] cursor-pointer"
          style={{ color: "var(--ink-faint)" }}
        >
          <Plus className="w-3 h-3 shrink-0" />
          <span className="truncate">New folder…</span>
        </button>
      ) : (
        <div className="space-y-0.5">
          {folders.map((folder) => {
            const active = folderFilter === folder.id;
            const count = folderCounts.byId[folder.id] ?? 0;

            if (renamingFolderId === folder.id) {
              return (
                <div key={folder.id} className="px-1 flex items-center gap-1">
                  <input
                    type="text"
                    value={renameFolderName}
                    onChange={(e) => onChangeRenameFolderName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") onRenameFolder(folder.id);
                      if (e.key === "Escape") onCancelRenameFolder();
                    }}
                    autoFocus
                    disabled={folderBusy}
                    className="flex-1 min-w-0 h-7 px-2 rounded-[2px] border text-[11px] outline-none focus:border-[var(--accent)]"
                    style={{
                      backgroundColor: "var(--bg-base)",
                      borderColor: "var(--rule-strong)",
                      color: "var(--ink-primary)",
                    }}
                  />
                  <button
                    type="button"
                    disabled={folderBusy || !renameFolderName.trim()}
                    onClick={() => onRenameFolder(folder.id)}
                    className="w-6 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-40"
                    style={{ color: "var(--accent)" }}
                    title="Save name"
                  >
                    <Check className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={onCancelRenameFolder}
                    className="w-6 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                    style={{ color: "var(--ink-faint)" }}
                    title="Cancel"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              );
            }

            if (confirmDeleteFolderId === folder.id) {
              return (
                <div
                  key={folder.id}
                  className="px-2 py-1 rounded-[2px] border flex items-center justify-between gap-1 text-[10.5px]"
                  style={{
                    borderColor: "rgba(220,38,38,0.45)",
                    backgroundColor: "rgba(220,38,38,0.06)",
                    color: "var(--ink-primary)",
                  }}
                >
                  <span className="truncate">Delete?</span>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={folderBusy}
                      onClick={() => onConfirmDeleteFolder(folder)}
                      className="px-1.5 h-5 rounded-[2px] font-mono-tech text-[9.5px] uppercase cursor-pointer"
                      style={{ backgroundColor: "#dc2626", color: "#fff" }}
                    >
                      Yes
                    </button>
                    <button
                      type="button"
                      onClick={onCancelDeleteFolder}
                      className="px-1.5 h-5 rounded-[2px] font-mono-tech text-[9.5px] uppercase hover:bg-[var(--bg-hover)] cursor-pointer"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      No
                    </button>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={folder.id}
                className="group w-full px-2.5 h-7 rounded-[2px] flex items-center justify-between gap-1 hover:bg-[var(--bg-hover)] transition-colors"
                style={{
                  backgroundColor: active ? "var(--bg-active)" : "transparent",
                  color: active ? "var(--ink-primary)" : "var(--ink-muted)",
                }}
              >
                <button
                  type="button"
                  onClick={() => onToggleFolderFilter(folder.id)}
                  className="flex items-center gap-2 min-w-0 flex-1 h-full text-left cursor-pointer"
                  title={
                    active
                      ? `Showing "${folder.name}" (click to show all folders)`
                      : `Filter by "${folder.name}"`
                  }
                >
                  {active ? (
                    <FolderOpen
                      className="w-3.5 h-3.5 stroke-[1.35] shrink-0"
                      style={{ color: "var(--accent)" }}
                    />
                  ) : (
                    <Folder
                      className="w-3.5 h-3.5 stroke-[1.3] shrink-0"
                      style={{ color: "var(--ink-muted)" }}
                    />
                  )}
                  <span
                    className="text-[11.5px] truncate"
                    style={{ fontWeight: active ? 500 : 300 }}
                  >
                    {folder.name}
                  </span>
                </button>
                <div className="flex items-center shrink-0">
                  <span
                    className="font-mono-tech text-[10px] group-hover:hidden"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    {String(count).padStart(2, "0")}
                  </span>
                  <div className="hidden group-hover:flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onStartRenameFolder(folder);
                      }}
                      className="w-5 h-5 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer"
                      style={{ color: "var(--ink-muted)" }}
                      title="Rename folder"
                    >
                      <Edit3 className="w-2.5 h-2.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onAskDeleteFolder(folder.id);
                      }}
                      className="w-5 h-5 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-active)] cursor-pointer"
                      style={{ color: "var(--ink-muted)" }}
                      title="Delete folder (items move to Unfiled)"
                    >
                      <Trash2 className="w-2.5 h-2.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}

          {folders.length > 0 && (
            <button
              type="button"
              onClick={() => onToggleFolderFilter(UNFILED_FOLDER_FILTER)}
              className="w-full px-2.5 h-7 rounded-[2px] flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
              style={{
                backgroundColor:
                  folderFilter === UNFILED_FOLDER_FILTER
                    ? "var(--bg-active)"
                    : "transparent",
                color:
                  folderFilter === UNFILED_FOLDER_FILTER
                    ? "var(--ink-primary)"
                    : "var(--ink-faint)",
              }}
            >
              <span className="flex items-center gap-2 min-w-0">
                <Folder
                  className="w-3.5 h-3.5 stroke-[1.2] shrink-0 opacity-60"
                  style={{
                    color:
                      folderFilter === UNFILED_FOLDER_FILTER
                        ? "var(--accent)"
                        : "var(--ink-faint)",
                  }}
                />
                <span
                  className="text-[11px] truncate"
                  style={{
                    fontWeight:
                      folderFilter === UNFILED_FOLDER_FILTER ? 500 : 300,
                  }}
                >
                  Unfiled
                </span>
              </span>
              <span
                className="font-mono-tech text-[10px] shrink-0"
                style={{ color: "var(--ink-faint)" }}
              >
                {String(folderCounts.unfiled).padStart(2, "0")}
              </span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
