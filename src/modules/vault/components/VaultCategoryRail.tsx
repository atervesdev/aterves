import {
  Award,
  Check,
  Dices,
  Edit3,
  FileKey2,
  FileLock2,
  FileText,
  Folder,
  FolderOpen,
  KeyRound,
  Lock,
  Pin,
  Plus,
  Settings2,
  Shield,
  ShieldCheck,
  Terminal,
  Trash2,
  X,
} from "lucide-react";
import { UNFILED_FOLDER_FILTER, type VaultFilter } from "../helpers";
import type { VaultFolder } from "../types";

export interface VaultCategoryRailProps {
  bilingual: boolean;
  filter: VaultFilter;
  counts: Record<VaultFilter, number>;
  folders: VaultFolder[];
  folderFilter: string | null;
  folderCounts: { byId: Record<string, number>; unfiled: number };
  creatingFolder: boolean;
  newFolderName: string;
  folderBusy: boolean;
  renamingFolderId: string | null;
  renameFolderName: string;
  confirmDeleteFolderId: string | null;
  activeWorkspaceId: string;
  activeWorkspaceName: string;
  scopeCurrentWs: boolean;
  recoveryKeysRemaining: number;
  onSelectFilter: (f: VaultFilter) => void;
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
  onChangeScopeCurrentWs: (scoped: boolean) => void;
  onOpenGenerator: () => void;
  onOpenSecurity: () => void;
  onLockVault: () => void;
}

export function VaultCategoryRail({
  bilingual,
  filter,
  counts,
  folders,
  folderFilter,
  folderCounts,
  creatingFolder,
  newFolderName,
  folderBusy,
  renamingFolderId,
  renameFolderName,
  confirmDeleteFolderId,
  activeWorkspaceId,
  activeWorkspaceName,
  scopeCurrentWs,
  recoveryKeysRemaining,
  onSelectFilter,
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
  onChangeScopeCurrentWs,
  onOpenGenerator,
  onOpenSecurity,
  onLockVault,
}: VaultCategoryRailProps) {
  const navFilters: {
    id: VaultFilter;
    label: string;
    count: number;
    icon: typeof Shield;
  }[] = [
    { id: "all", label: "All Items", count: counts.all, icon: ShieldCheck },
    { id: "pinned", label: "Pinned", count: counts.pinned, icon: Pin },
    { id: "login", label: "Logins", count: counts.login, icon: KeyRound },
    { id: "api_key", label: "API / .env", count: counts.api_key, icon: Terminal },
    {
      id: "recovery_key",
      label: "Recovery Keys",
      count: counts.recovery_key,
      icon: FileKey2,
    },
    { id: "file", label: "Files", count: counts.file, icon: FileLock2 },
    { id: "note", label: "Secure Notes", count: counts.note, icon: FileText },
    { id: "license", label: "Licenses", count: counts.license, icon: Award },
  ];

  return (
    <aside
      className="w-[186px] shrink-0 border-r flex flex-col justify-between p-2.5 select-none"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--rule)",
      }}
    >
      <div className="space-y-3 min-h-0 overflow-y-auto">
        <div className="px-2 pt-1 flex items-center justify-between">
          <div className="flex items-baseline gap-1.5">
            <span
              className="aterves-title text-[13px]"
              style={{ color: "var(--ink-primary)" }}
            >
              Vault
            </span>
            {bilingual && (
              <span
                className="font-jp-display text-[10px] font-extralight tracking-[0.14em]"
                style={{ color: "var(--ink-faint)" }}
              >
                金庫
              </span>
            )}
          </div>
          <span
            className="font-mono-tech text-[9px] uppercase tracking-[0.12em] px-1.5 py-0.5 rounded-[2px] border"
            style={{
              borderColor: "var(--accent)",
              color: "var(--accent)",
              backgroundColor: "var(--accent-soft)",
            }}
          >
            E2EE
          </span>
        </div>

        <div className="space-y-0.5">
          {navFilters.map((f) => {
            const Icon = f.icon;
            const active = filter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => onSelectFilter(f.id)}
                className="w-full px-2.5 h-8 rounded-[2px] flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                style={{
                  backgroundColor: active ? "var(--bg-active)" : "transparent",
                  color: active ? "var(--ink-primary)" : "var(--ink-muted)",
                }}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Icon
                    className="w-3.5 h-3.5 stroke-[1.3] shrink-0"
                    style={{
                      color: active ? "var(--accent)" : "var(--ink-muted)",
                    }}
                  />
                  <span
                    className="text-[11.5px] truncate"
                    style={{ fontWeight: active ? 500 : 300 }}
                  >
                    {f.label}
                  </span>
                </span>
                <span
                  className="font-mono-tech text-[10px] shrink-0"
                  style={{ color: "var(--ink-faint)" }}
                >
                  {String(f.count).padStart(2, "0")}
                </span>
              </button>
            );
          })}
        </div>

        {/* Encrypted Folders */}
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
                    <div
                      key={folder.id}
                      className="px-1 flex items-center gap-1"
                    >
                      <input
                        type="text"
                        value={renameFolderName}
                        onChange={(e) =>
                          onChangeRenameFolderName(e.target.value)
                        }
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
                      backgroundColor: active
                        ? "var(--bg-active)"
                        : "transparent",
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

        {activeWorkspaceId && (
          <div
            className="pt-2.5 border-t space-y-1.5 px-1"
            style={{ borderColor: "var(--rule)" }}
          >
            <span
              className="block px-1 font-mono-tech text-[9px] uppercase tracking-[0.16em]"
              style={{ color: "var(--ink-faint)" }}
            >
              Scope
            </span>
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => onChangeScopeCurrentWs(false)}
                className="flex-1 h-6 rounded-[2px] border font-mono-tech text-[9.5px] uppercase cursor-pointer"
                style={{
                  borderColor: !scopeCurrentWs
                    ? "var(--accent)"
                    : "var(--rule)",
                  color: !scopeCurrentWs ? "var(--accent)" : "var(--ink-muted)",
                  backgroundColor: !scopeCurrentWs
                    ? "var(--accent-soft)"
                    : "transparent",
                }}
              >
                All
              </button>
              <button
                type="button"
                onClick={() => onChangeScopeCurrentWs(true)}
                className="flex-1 h-6 rounded-[2px] border font-mono-tech text-[9.5px] uppercase truncate px-1 cursor-pointer"
                style={{
                  borderColor: scopeCurrentWs ? "var(--accent)" : "var(--rule)",
                  color: scopeCurrentWs ? "var(--accent)" : "var(--ink-muted)",
                  backgroundColor: scopeCurrentWs
                    ? "var(--accent-soft)"
                    : "transparent",
                }}
                title={`Only tagged with ${activeWorkspaceName}`}
              >
                {activeWorkspaceName || "Workspace"}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Vault Controls */}
      <div
        className="pt-2.5 border-t space-y-1"
        style={{ borderColor: "var(--rule)" }}
      >
        <button
          type="button"
          onClick={onOpenGenerator}
          className="w-full px-2.5 h-7 rounded-[2px] flex items-center gap-2 text-[11.5px] hover:bg-[var(--bg-hover)] cursor-pointer"
          style={{ color: "var(--ink-secondary)" }}
        >
          <Dices className="w-3.5 h-3.5 stroke-[1.3]" />
          <span>Generator</span>
        </button>

        <button
          type="button"
          onClick={onOpenSecurity}
          className="w-full px-2.5 h-7 rounded-[2px] flex items-center justify-between gap-2 text-[11.5px] hover:bg-[var(--bg-hover)] cursor-pointer"
          style={{ color: "var(--ink-secondary)" }}
        >
          <span className="flex items-center gap-2 min-w-0">
            <Settings2 className="w-3.5 h-3.5 stroke-[1.3] shrink-0" />
            <span className="truncate">Security &amp; Keys</span>
          </span>
          <span
            className="font-mono-tech text-[9.5px] px-1 rounded-[2px]"
            style={{
              color:
                recoveryKeysRemaining <= 2 ? "#d97706" : "var(--ink-faint)",
            }}
            title="Remaining single-use recovery keys"
          >
            {recoveryKeysRemaining}/6
          </span>
        </button>

        <button
          type="button"
          onClick={onLockVault}
          className="w-full px-2.5 h-7 rounded-[2px] flex items-center justify-between gap-2 text-[11.5px] hover:bg-[var(--bg-hover)] cursor-pointer"
          style={{ color: "var(--accent)" }}
          title="Lock Vault (Ctrl+Shift+L)"
        >
          <span className="flex items-center gap-2">
            <Lock className="w-3.5 h-3.5 stroke-[1.4]" />
            <span>Lock Vault</span>
          </span>
          <span className="font-mono-tech text-[9px] opacity-70">^⇧L</span>
        </button>
      </div>
    </aside>
  );
}
