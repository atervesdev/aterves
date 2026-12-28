import { useState } from "react";
import {
  vaultCreateItem,
  vaultGetStatus,
  vaultUpdateItem,
} from "../api";
import { parseEnvBlock } from "../helpers";
import {
  createEmptyPayload,
  type VaultItem,
  type VaultItemPayload,
  type VaultItemType,
  type VaultStatus,
} from "../types";

export interface UseVaultDraftOptions {
  activeFolderId: string;
  activeWorkspaceId: string;
  scopeCurrentWs: boolean;
  refreshItems: () => Promise<void>;
  syncStatus: (next: VaultStatus) => void;
  handlePossibleLockError: (err: unknown) => Promise<boolean>;
  showToast: (msg: string) => void;
  onSaved: (id: string) => void;
}

export function useVaultDraft({
  activeFolderId,
  activeWorkspaceId,
  scopeCurrentWs,
  refreshItems,
  syncStatus,
  handlePossibleLockError,
  showToast,
  onSaved,
}: UseVaultDraftOptions) {
  const [editing, setEditing] = useState(false);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [draftType, setDraftType] = useState<VaultItemType>("login");
  const [draftWorkspaceId, setDraftWorkspaceId] = useState("");
  const [draftPinned, setDraftPinned] = useState(false);
  const [draftPayload, setDraftPayload] = useState<VaultItemPayload>(
    createEmptyPayload()
  );
  const [draftTagsText, setDraftTagsText] = useState("");
  const [draftUrlsText, setDraftUrlsText] = useState("");
  const [savingItem, setSavingItem] = useState(false);

  const startCreateItem = (
    type: Exclude<VaultItemType, "file">,
    clearSelection: () => void
  ) => {
    setEditing(true);
    setDraftId(null);
    setDraftType(type);
    setDraftWorkspaceId(scopeCurrentWs ? activeWorkspaceId : "");
    setDraftPinned(false);
    setDraftPayload(
      createEmptyPayload({
        folderId: activeFolderId,
        envEntries: type === "api_key" ? [{ key: "", value: "" }] : [],
        recoveryCodes: type === "recovery_key" ? [{ code: "", used: false }] : [],
      })
    );
    setDraftTagsText("");
    setDraftUrlsText("");
    clearSelection();
  };

  const startEditItem = (item: VaultItem) => {
    setEditing(true);
    setDraftId(item.id);
    setDraftType(item.itemType);
    setDraftWorkspaceId(item.workspaceId);
    setDraftPinned(item.pinned);
    const existingCodes = (item.payload.recoveryCodes ?? []).map((c) => ({
      code: c.code,
      used: Boolean(c.used),
    }));
    const existingRawRecovery = item.payload.recoveryKey ?? "";
    setDraftPayload({
      ...createEmptyPayload(),
      ...item.payload,
      recoveryKey: existingRawRecovery,
      recoveryCodes:
        item.itemType === "recovery_key" &&
        existingCodes.length === 0 &&
        !existingRawRecovery.trim()
          ? [{ code: "", used: false }]
          : existingCodes,
      envEntries:
        item.itemType === "api_key" && item.payload.envEntries.length === 0
          ? [{ key: "", value: "" }]
          : item.payload.envEntries.map((e) => ({ ...e })),
    });
    setDraftTagsText(item.payload.tags.join(", "));
    setDraftUrlsText(item.payload.urls.join("\n"));
  };

  const handleSaveDraft = async () => {
    setSavingItem(true);
    try {
      const payload: VaultItemPayload = {
        ...draftPayload,
        title: draftPayload.title.trim() || draftPayload.fileName || "Untitled",
        tags: draftTagsText.split(",").map((s) => s.trim()).filter(Boolean),
        urls: draftUrlsText.split(/\r?\n/).map((s) => s.trim()).filter(Boolean),
        envEntries: draftPayload.envEntries.filter(
          (e) => e.key.trim() || e.value.trim()
        ),
        recoveryKey: draftPayload.recoveryKey.trim()
          ? draftPayload.recoveryKey
          : "",
        recoveryCodes: draftPayload.recoveryCodes
          .map((c) => ({ code: c.code.trim(), used: Boolean(c.used) }))
          .filter((c) => c.code.length > 0),
      };
      const saved = draftId
        ? await vaultUpdateItem({
            id: draftId,
            itemType: draftType,
            workspaceId: draftWorkspaceId,
            pinned: draftPinned,
            payload,
          })
        : await vaultCreateItem({
            itemType: draftType as Exclude<VaultItemType, "file">,
            workspaceId: draftWorkspaceId,
            pinned: draftPinned,
            payload,
          });
      await refreshItems();
      syncStatus(await vaultGetStatus());
      onSaved(saved.id);
      setEditing(false);
      showToast(draftId ? "Encrypted item updated." : "Item encrypted & saved.");
    } catch (err) {
      if (!(await handlePossibleLockError(err))) {
        showToast(err instanceof Error ? err.message : String(err));
      }
    } finally {
      setSavingItem(false);
    }
  };

  const handlePasteEnvBlock = (raw: string) => {
    const parsed = parseEnvBlock(raw);
    if (parsed.length > 0) {
      setDraftPayload((prev) => ({
        ...prev,
        envEntries: [
          ...prev.envEntries.filter((e) => e.key.trim() || e.value.trim()),
          ...parsed,
        ],
      }));
      showToast(`Imported ${parsed.length} env variables.`);
    }
  };

  return {
    editing,
    setEditing,
    draftId,
    draftType,
    draftWorkspaceId,
    setDraftWorkspaceId,
    draftPinned,
    setDraftPinned,
    draftPayload,
    setDraftPayload,
    draftTagsText,
    setDraftTagsText,
    draftUrlsText,
    setDraftUrlsText,
    savingItem,
    startCreateItem,
    startEditItem,
    handleSaveDraft,
    handlePasteEnvBlock,
  };
}
