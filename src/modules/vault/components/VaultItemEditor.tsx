import { Save } from "lucide-react";
import type { WorkspaceEntry } from "../../../core/types";
import { Button, Checkbox, Dropdown, Input, Textarea } from "../../../core/ui";
import { itemTypeMeta } from "../helpers";
import type { VaultFolder, VaultItemPayload, VaultItemType } from "../types";
import { EnvFields } from "./editors/EnvFields";
import { LicenseFields } from "./editors/LicenseFields";
import { LoginFields } from "./editors/LoginFields";
import { RecoveryKeyFields } from "./editors/RecoveryKeyFields";

export interface VaultItemEditorProps {
  draftId: string | null;
  draftType: VaultItemType;
  draftWorkspaceId: string;
  draftPinned: boolean;
  draftPayload: VaultItemPayload;
  draftTagsText: string;
  draftUrlsText: string;
  savingItem: boolean;
  folders: VaultFolder[];
  folderMap: Map<string, VaultFolder>;
  workspaces: WorkspaceEntry[];
  onPatchPayload: (patch: Partial<VaultItemPayload>) => void;
  onChangeWorkspaceId: (id: string) => void;
  onChangePinned: (pinned: boolean) => void;
  onChangeTagsText: (val: string) => void;
  onChangeUrlsText: (val: string) => void;
  onUpdateEnvRow: (index: number, patch: { key?: string; value?: string }) => void;
  onRemoveEnvRow: (index: number) => void;
  onAddEnvRow: () => void;
  onPasteEnvBlock: (raw: string) => void;
  onOpenGenerator: (target: "password" | "apiKey") => void;
  onCancel: () => void;
  onSave: () => void;
  onToast: (msg: string) => void;
}

export function VaultItemEditor({
  draftId,
  draftType,
  draftWorkspaceId,
  draftPinned,
  draftPayload,
  draftTagsText,
  draftUrlsText,
  savingItem,
  folders,
  folderMap,
  workspaces,
  onPatchPayload,
  onChangeWorkspaceId,
  onChangePinned,
  onChangeTagsText,
  onChangeUrlsText,
  onUpdateEnvRow,
  onRemoveEnvRow,
  onAddEnvRow,
  onPasteEnvBlock,
  onOpenGenerator,
  onCancel,
  onSave,
  onToast,
}: VaultItemEditorProps) {
  const draftKey = draftId ?? `new-${draftType}`;

  return (
    <div className="max-w-[680px] mx-auto space-y-4">
      <div
        className="pb-3 border-b flex items-center justify-between gap-3"
        style={{ borderColor: "var(--rule)" }}
      >
        <div>
          <span
            className="font-mono-tech text-[10px] uppercase tracking-[0.16em]"
            style={{ color: "var(--accent)" }}
          >
            {draftId ? "EDIT" : "NEW"} ·{" "}
            {itemTypeMeta(draftType).label.toUpperCase()}
          </span>
          <h2
            className="aterves-title text-[16px]"
            style={{ color: "var(--ink-primary)" }}
          >
            {draftPayload.title || `New ${itemTypeMeta(draftType).label}`}
          </h2>
        </div>
        <div className="flex items-center gap-1.5">
          <Button variant="ghost" size="sm" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={savingItem}
            onClick={onSave}
          >
            <Save className="w-3.5 h-3.5 stroke-[1.4]" />
            {savingItem ? "Encrypting..." : "Save Encrypted"}
          </Button>
        </div>
      </div>

      {/* Common Title + Folder + Workspace Scope */}
      <div className="space-y-2.5">
        <div>
          <label
            className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
            style={{ color: "var(--ink-muted)" }}
          >
            Title
          </label>
          <Input
            className="w-full"
            value={draftPayload.title}
            onChange={(e) => onPatchPayload({ title: e.target.value })}
            placeholder="e.g. GitHub, OpenAI Production, Server SSH"
            autoFocus
          />
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label
              className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
              style={{ color: "var(--ink-muted)" }}
            >
              Folder
            </label>
            <Dropdown
              variant="field"
              size="lg"
              value={
                draftPayload.folderId && folderMap.has(draftPayload.folderId)
                  ? draftPayload.folderId
                  : ""
              }
              options={[
                { value: "", label: "Unfiled (No Folder)" },
                ...folders.map((f) => ({ value: f.id, label: f.name })),
              ]}
              onChange={(val) => onPatchPayload({ folderId: val })}
              ariaLabel="Vault folder"
            />
          </div>
          <div>
            <label
              className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
              style={{ color: "var(--ink-muted)" }}
            >
              Workspace Scope
            </label>
            <Dropdown
              variant="field"
              size="lg"
              value={draftWorkspaceId}
              options={[
                { value: "", label: "Global (All Workspaces)" },
                ...workspaces.map((ws) => ({ value: ws.id, label: ws.name })),
              ]}
              onChange={onChangeWorkspaceId}
              ariaLabel="Workspace scope"
            />
          </div>
        </div>
      </div>

      {draftType === "login" && (
        <LoginFields
          draftKey={draftKey}
          payload={draftPayload}
          urlsText={draftUrlsText}
          onChangeUrlsText={onChangeUrlsText}
          onPatchPayload={onPatchPayload}
          onGeneratePassword={() => onOpenGenerator("password")}
          onToast={onToast}
        />
      )}

      {draftType === "api_key" && (
        <EnvFields
          payload={draftPayload}
          onPatchPayload={onPatchPayload}
          onUpdateEnvRow={onUpdateEnvRow}
          onRemoveEnvRow={onRemoveEnvRow}
          onAddEnvRow={onAddEnvRow}
          onPasteEnvBlock={onPasteEnvBlock}
          onGenerateApiKey={() => onOpenGenerator("apiKey")}
          onToast={onToast}
        />
      )}

      {draftType === "recovery_key" && (
        <RecoveryKeyFields
          draftKey={draftKey}
          payload={draftPayload}
          onPatchPayload={onPatchPayload}
          onToast={onToast}
        />
      )}

      {draftType === "license" && (
        <LicenseFields payload={draftPayload} onPatchPayload={onPatchPayload} />
      )}

      {draftType === "file" && (
        <div>
          <label
            className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
            style={{ color: "var(--ink-muted)" }}
          >
            Original Filename
          </label>
          <Input
            value={draftPayload.fileName}
            onChange={(e) => onPatchPayload({ fileName: e.target.value })}
            className="w-full font-mono-tech text-[11.5px]"
          />
        </div>
      )}

      {/* NOTES & TAGS */}
      <div>
        <label
          className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
          style={{ color: "var(--ink-muted)" }}
        >
          {draftType === "note" ? "Encrypted Note Content" : "Notes"}
        </label>
        <Textarea
          rows={draftType === "note" ? 12 : 4}
          value={draftPayload.notes}
          onChange={(e) => onPatchPayload({ notes: e.target.value })}
          placeholder={
            draftType === "note"
              ? "Write recovery codes, private memos, SSH config notes..."
              : "Additional encrypted notes..."
          }
          className="font-mono-tech text-[12px]"
        />
      </div>

      <div className="flex items-center justify-between gap-4">
        <div className="flex-1">
          <label
            className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
            style={{ color: "var(--ink-muted)" }}
          >
            Tags (comma separated)
          </label>
          <Input
            className="w-full"
            value={draftTagsText}
            onChange={(e) => onChangeTagsText(e.target.value)}
            placeholder="prod, ssh, personal"
          />
        </div>
        <Checkbox
          checked={draftPinned}
          onChange={(e) => onChangePinned(e.target.checked)}
          className="text-[12px] pt-5"
          label={<span style={{ color: "var(--ink-secondary)" }}>Pin item</span>}
        />
      </div>
    </div>
  );
}
