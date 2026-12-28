import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Award,
  FileKey2,
  FilePlus2,
  FileText,
  Folder,
  FolderOpen,
  KeyRound,
  Pin,
  Plus,
  Search,
  Terminal,
  Upload,
  X,
} from "lucide-react";
import { Button, Checkbox } from "../../../core/ui";
import {
  UNFILED_FOLDER_FILTER,
  getVaultItemSubtitle,
  itemTypeMeta,
} from "../helpers";
import type { VaultFolder, VaultItem, VaultItemType } from "../types";

export interface VaultItemListProps {
  totalItemCount: number;
  filteredItems: VaultItem[];
  folderFilter: string | null;
  folderMap: Map<string, VaultFolder>;
  searchQuery: string;
  selectedId: string | null;
  editing: boolean;
  recoveryKeysRemaining: number;
  deleteOriginalOnImport: boolean;
  onChangeSearchQuery: (q: string) => void;
  onClearFolderFilter: () => void;
  onOpenSecurity: () => void;
  onSelectItem: (id: string) => void;
  onCreateItem: (type: Exclude<VaultItemType, "file">) => void;
  onOpenImportPasswords: () => void;
  onImportFilesFromDisk: () => void;
  onOpenNewTextFile: () => void;
  onChangeDeleteOriginalOnImport: (val: boolean) => void;
}

export function VaultItemList({
  totalItemCount,
  filteredItems,
  folderFilter,
  folderMap,
  searchQuery,
  selectedId,
  editing,
  recoveryKeysRemaining,
  deleteOriginalOnImport,
  onChangeSearchQuery,
  onClearFolderFilter,
  onOpenSecurity,
  onSelectItem,
  onCreateItem,
  onOpenImportPasswords,
  onImportFilesFromDisk,
  onOpenNewTextFile,
  onChangeDeleteOriginalOnImport,
}: VaultItemListProps) {
  const [newMenuOpen, setNewMenuOpen] = useState(false);
  const newMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!newMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!newMenuRef.current?.contains(e.target as Node)) {
        setNewMenuOpen(false);
      }
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [newMenuOpen]);

  return (
    <section
      className="w-[270px] shrink-0 border-r flex flex-col min-h-0"
      style={{
        backgroundColor: "var(--bg-base)",
        borderColor: "var(--rule)",
      }}
    >
      <div
        className="p-2.5 border-b flex items-center gap-1.5"
        style={{ borderColor: "var(--rule)" }}
      >
        <div className="relative flex-1 min-w-0">
          <Search
            className="w-3.5 h-3.5 stroke-[1.3] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
            style={{ color: "var(--ink-faint)" }}
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onChangeSearchQuery(e.target.value)}
            placeholder="Search decrypted vault..."
            className="w-full h-8 pl-8 pr-2 rounded-[2px] border text-[12px] outline-none focus:border-[var(--accent)]"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--rule)",
              color: "var(--ink-primary)",
            }}
          />
        </div>

        <div ref={newMenuRef} className="relative shrink-0">
          <button
            type="button"
            onClick={() => setNewMenuOpen((v) => !v)}
            className="h-8 px-2.5 rounded-[2px] flex items-center gap-1 font-mono-tech text-[10.5px] uppercase tracking-[0.08em] cursor-pointer"
            style={{
              backgroundColor: "var(--accent)",
              color: "var(--accent-ink)",
            }}
          >
            <Plus className="w-3.5 h-3.5 stroke-[1.7]" />
            <span>New</span>
          </button>

          {newMenuOpen && (
            <div
              className="absolute right-0 top-[calc(100%+4px)] w-[216px] border rounded-[3px] py-1 z-40 backdrop-blur-xl shadow-lg"
              style={{
                backgroundColor: "var(--bg-glass)",
                borderColor: "var(--rule-strong)",
              }}
            >
              {[
                {
                  label: "Login (+ TOTP 2FA)",
                  icon: KeyRound,
                  type: "login" as const,
                },
                {
                  label: "API Key / .env Secret",
                  icon: Terminal,
                  type: "api_key" as const,
                },
                {
                  label: "Recovery Key / Codes",
                  icon: FileKey2,
                  type: "recovery_key" as const,
                },
                {
                  label: "Secure Note",
                  icon: FileText,
                  type: "note" as const,
                },
                {
                  label: "License / Serial Key",
                  icon: Award,
                  type: "license" as const,
                },
              ].map((opt) => {
                const Icon = opt.icon;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => {
                      setNewMenuOpen(false);
                      onCreateItem(opt.type);
                    }}
                    className="w-full px-3 h-8 flex items-center gap-2 text-left text-[12px] hover:bg-[var(--bg-hover)] cursor-pointer"
                    style={{ color: "var(--ink-primary)" }}
                  >
                    <Icon
                      className="w-3.5 h-3.5 stroke-[1.35]"
                      style={{ color: "var(--accent)" }}
                    />
                    <span>{opt.label}</span>
                  </button>
                );
              })}

              <div
                className="my-1 mx-2 border-t"
                style={{ borderColor: "var(--rule)" }}
              />

              <button
                type="button"
                onClick={() => {
                  setNewMenuOpen(false);
                  onOpenImportPasswords();
                }}
                className="w-full px-3 h-8 flex items-center gap-2 text-left text-[12px] hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{ color: "var(--ink-primary)" }}
              >
                <Upload
                  className="w-3.5 h-3.5 stroke-[1.35]"
                  style={{ color: "var(--accent)" }}
                />
                <span>Import Passwords…</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setNewMenuOpen(false);
                  onImportFilesFromDisk();
                }}
                className="w-full px-3 h-8 flex items-center gap-2 text-left text-[12px] hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{ color: "var(--ink-primary)" }}
              >
                <Upload
                  className="w-3.5 h-3.5 stroke-[1.35]"
                  style={{ color: "var(--accent)" }}
                />
                <span>Encrypt File from Disk…</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setNewMenuOpen(false);
                  onOpenNewTextFile();
                }}
                className="w-full px-3 h-8 flex items-center gap-2 text-left text-[12px] hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{ color: "var(--ink-primary)" }}
              >
                <FilePlus2
                  className="w-3.5 h-3.5 stroke-[1.35]"
                  style={{ color: "var(--accent)" }}
                />
                <span>New Encrypted File…</span>
              </button>

              <Checkbox
                checked={deleteOriginalOnImport}
                onChange={(e) =>
                  onChangeDeleteOriginalOnImport(e.target.checked)
                }
                className="px-3 py-1.5 text-[10.5px]"
                label={
                  <span style={{ color: "var(--ink-muted)" }}>
                    Delete original file on import
                  </span>
                }
              />
            </div>
          )}
        </div>
      </div>

      {/* Active Folder Filter Pill */}
      {folderFilter !== null && (
        <div
          className="mx-2.5 mt-2 px-2.5 py-1.5 border rounded-[2px] flex items-center justify-between gap-2"
          style={{
            borderColor: "var(--accent)",
            backgroundColor: "var(--accent-soft)",
            color: "var(--ink-primary)",
          }}
        >
          <span className="flex items-center gap-1.5 min-w-0 font-mono-tech text-[10.5px]">
            <FolderOpen
              className="w-3 h-3 shrink-0"
              style={{ color: "var(--accent)" }}
            />
            <span className="truncate">
              {folderFilter === UNFILED_FOLDER_FILTER
                ? "Unfiled"
                : folderMap.get(folderFilter)?.name ?? "Folder"}
            </span>
          </span>
          <button
            type="button"
            onClick={onClearFolderFilter}
            className="w-4 h-4 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
            style={{ color: "var(--ink-muted)" }}
            title="Show all folders"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Recovery key low warning banner */}
      {recoveryKeysRemaining <= 2 && (
        <button
          type="button"
          onClick={onOpenSecurity}
          className="mx-2.5 mt-2.5 p-2 border rounded-[2px] flex items-center gap-2 text-left text-[11px] cursor-pointer"
          style={{
            borderColor: "#d97706",
            backgroundColor: "rgba(217,119,6,0.08)",
            color: "var(--ink-primary)",
          }}
        >
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-[#d97706]" />
          <span>
            Only <strong>{recoveryKeysRemaining}</strong> recovery{" "}
            {recoveryKeysRemaining === 1 ? "key" : "keys"} left. Click to
            regenerate.
          </span>
        </button>
      )}

      <div className="flex-1 min-h-0 overflow-y-auto p-1.5 space-y-0.5">
        {filteredItems.length === 0 ? (
          <div className="p-6 text-center space-y-2">
            <FileKey2
              className="w-6 h-6 stroke-[1.2] mx-auto"
              style={{ color: "var(--ink-faint)" }}
            />
            <p className="text-[12px]" style={{ color: "var(--ink-muted)" }}>
              {totalItemCount === 0
                ? "Your encrypted vault is empty."
                : "No matching items."}
            </p>
            {totalItemCount === 0 && (
              <div className="flex flex-wrap justify-center gap-1.5 pt-1">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onCreateItem("login")}
                >
                  + Login
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={onOpenImportPasswords}
                >
                  Import Passwords
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={onImportFilesFromDisk}
                >
                  + Lock File
                </Button>
              </div>
            )}
          </div>
        ) : (
          filteredItems.map((item) => {
            const meta = itemTypeMeta(item.itemType);
            const Icon = meta.icon;
            const active = !editing && selectedId === item.id;
            const itemFolderName =
              folderFilter === null && item.payload.folderId
                ? folderMap.get(item.payload.folderId)?.name ?? ""
                : "";
            const subtitle = getVaultItemSubtitle(item);

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectItem(item.id)}
                className="w-full px-2.5 py-2 rounded-[2px] flex items-start gap-2.5 text-left hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                style={{
                  backgroundColor: active ? "var(--bg-active)" : "transparent",
                }}
              >
                <Icon
                  className="w-3.5 h-3.5 stroke-[1.35] shrink-0 mt-0.5"
                  style={{
                    color: active ? "var(--accent)" : "var(--ink-muted)",
                  }}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className="text-[12px] truncate"
                      style={{
                        color: active
                          ? "var(--ink-primary)"
                          : "var(--ink-secondary)",
                        fontWeight: active ? 500 : 400,
                      }}
                    >
                      {item.payload.title}
                    </span>
                    {item.pinned && (
                      <Pin
                        className="w-2.5 h-2.5 shrink-0"
                        style={{ color: "var(--accent)" }}
                      />
                    )}
                  </div>
                  <div
                    className="font-mono-tech text-[10px] truncate mt-0.5 flex items-center gap-1.5"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    {itemFolderName && (
                      <span
                        className="inline-flex items-center gap-0.5 px-1 py-px rounded-[2px] border shrink-0 max-w-[90px] truncate"
                        style={{
                          borderColor: "var(--rule)",
                          color: "var(--ink-muted)",
                        }}
                      >
                        <Folder className="w-2.5 h-2.5 shrink-0" />
                        <span className="truncate">{itemFolderName}</span>
                      </span>
                    )}
                    <span className="truncate">{subtitle}</span>
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>
    </section>
  );
}
