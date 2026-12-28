import {
  FileKey2,
  FilePlus2,
  KeyRound,
  ShieldCheck,
  Terminal,
  Upload,
} from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import type { WorkspaceEntry } from "../../core/types";
import { Button } from "../../core/ui";
import { vaultGetStatus } from "./api";
import { VaultCategoryRail } from "./components/VaultCategoryRail";
import { VaultItemDetail } from "./components/VaultItemDetail";
import { VaultItemEditor } from "./components/VaultItemEditor";
import { VaultItemList } from "./components/VaultItemList";
import { VaultLockedView } from "./components/VaultLockedView";
import { VaultSetupView } from "./components/VaultSetupView";
import { useVaultController } from "./hooks/useVaultController";
import { NewVaultTextFileModal } from "./modals/NewVaultTextFileModal";
import { PasswordGeneratorModal } from "./modals/PasswordGeneratorModal";
import { VaultImportPasswordsModal } from "./modals/VaultImportPasswordsModal";
import { VaultSecurityModal } from "./modals/VaultSecurityModal";
import type { VaultStatus } from "./types";

interface VaultPaneProps {
  t: Dictionary;
  bilingual: boolean;
  workspaces: WorkspaceEntry[];
  activeWorkspaceId: string;
  vaultStatus: VaultStatus | null;
  refreshSignal?: number;
  onStatusChange: (status: VaultStatus) => void;
}

export function VaultPane({
  bilingual,
  workspaces,
  activeWorkspaceId,
  vaultStatus,
  refreshSignal = 0,
  onStatusChange,
}: VaultPaneProps) {
  const c = useVaultController({
    workspaces,
    activeWorkspaceId,
    vaultStatus,
    refreshSignal,
    onStatusChange,
  });

  if (c.loading) {
    return (
      <div className="flex-1 h-full flex items-center justify-center">
        <span
          className="font-mono-tech text-[11px] tracking-[0.16em] uppercase"
          style={{ color: "var(--ink-faint)" }}
        >
          INITIALIZING VAULT...
        </span>
      </div>
    );
  }

  if (!c.status?.initialized || c.auth.pendingRecoveryKit) {
    return (
      <VaultSetupView
        bilingual={bilingual}
        setupPw={c.auth.setupPw}
        setupConfirm={c.auth.setupConfirm}
        setupShowPw={c.auth.setupShowPw}
        setupBusy={c.auth.setupBusy}
        setupError={c.auth.setupError}
        pendingRecoveryKit={c.auth.pendingRecoveryKit}
        setupKitDownloaded={c.auth.setupKitDownloaded}
        setupKitAck={c.auth.setupKitAck}
        onChangeSetupPw={c.auth.setSetupPw}
        onChangeSetupConfirm={c.auth.setSetupConfirm}
        onToggleShowPw={() => c.auth.setSetupShowPw((v) => !v)}
        onSubmitSetup={() => void c.auth.handleSetup()}
        onDownloadKit={() => void c.auth.handleDownloadSetupKit()}
        onChangeKitAck={c.auth.setSetupKitAck}
        onEnterVault={c.auth.handleEnterVaultAfterSetup}
      />
    );
  }

  if (!c.status.unlocked) {
    return (
      <VaultLockedView
        bilingual={bilingual}
        status={c.status}
        unlockMode={c.auth.unlockMode}
        unlockPw={c.auth.unlockPw}
        unlockShowPw={c.auth.unlockShowPw}
        unlockBusy={c.auth.unlockBusy}
        unlockError={c.auth.unlockError}
        recCodeInput={c.auth.recCodeInput}
        recNewPw={c.auth.recNewPw}
        recNewPwConfirm={c.auth.recNewPwConfirm}
        recBusy={c.auth.recBusy}
        recError={c.auth.recError}
        lockedWipeOpen={c.auth.lockedWipeOpen}
        lockedWipeConfirm={c.auth.lockedWipeConfirm}
        lockedWipeBusy={c.auth.lockedWipeBusy}
        lockedWipeError={c.auth.lockedWipeError}
        onChangeUnlockMode={c.auth.setUnlockMode}
        onChangeUnlockPw={c.auth.setUnlockPw}
        onToggleUnlockShowPw={() => c.auth.setUnlockShowPw((v) => !v)}
        onSubmitUnlock={() => void c.auth.handleUnlock()}
        onChangeRecCodeInput={c.auth.setRecCodeInput}
        onChangeRecNewPw={c.auth.setRecNewPw}
        onChangeRecNewPwConfirm={c.auth.setRecNewPwConfirm}
        onSubmitRecover={() => void c.auth.handleRecover()}
        onOpenLockedWipe={() => c.auth.setLockedWipeOpen(true)}
        onCloseLockedWipe={c.auth.closeLockedWipe}
        onChangeLockedWipeConfirm={c.auth.setLockedWipeConfirm}
        onSubmitLockedWipe={() => void c.auth.handleLockedWipe()}
      />
    );
  }

  return (
    <div className="flex-1 h-full flex min-h-0 overflow-hidden">
      <VaultCategoryRail
        bilingual={bilingual}
        filter={c.filter}
        counts={c.counts}
        folders={c.folders}
        folderFilter={c.folderFilter}
        folderCounts={c.folderCounts}
        creatingFolder={c.creatingFolder}
        newFolderName={c.newFolderName}
        folderBusy={c.folderBusy}
        renamingFolderId={c.renamingFolderId}
        renameFolderName={c.renameFolderName}
        confirmDeleteFolderId={c.confirmDeleteFolderId}
        activeWorkspaceId={activeWorkspaceId}
        activeWorkspaceName={c.activeWorkspaceName}
        scopeCurrentWs={c.scopeCurrentWs}
        recoveryKeysRemaining={c.status.recoveryKeysRemaining}
        onSelectFilter={c.setFilter}
        onToggleFolderFilter={(fid) =>
          c.setFolderFilter((cur) => (cur === fid ? null : fid))
        }
        onToggleCreatingFolder={() => {
          c.setCreatingFolder((v) => !v);
          c.setNewFolderName("");
          c.setRenamingFolderId(null);
          c.setConfirmDeleteFolderId(null);
        }}
        onCancelCreateFolder={() => {
          c.setCreatingFolder(false);
          c.setNewFolderName("");
        }}
        onChangeNewFolderName={c.setNewFolderName}
        onCreateFolder={() => void c.handleCreateFolder()}
        onStartRenameFolder={(folder) => {
          c.setRenamingFolderId(folder.id);
          c.setRenameFolderName(folder.name);
          c.setConfirmDeleteFolderId(null);
          c.setCreatingFolder(false);
        }}
        onCancelRenameFolder={() => {
          c.setRenamingFolderId(null);
          c.setRenameFolderName("");
        }}
        onChangeRenameFolderName={c.setRenameFolderName}
        onRenameFolder={(id) => void c.handleRenameFolder(id)}
        onAskDeleteFolder={(id) => {
          c.setConfirmDeleteFolderId(id);
          c.setRenamingFolderId(null);
          c.setCreatingFolder(false);
        }}
        onCancelDeleteFolder={() => c.setConfirmDeleteFolderId(null)}
        onConfirmDeleteFolder={(folder) => void c.handleDeleteFolder(folder)}
        onChangeScopeCurrentWs={c.setScopeCurrentWs}
        onOpenGenerator={() => {
          c.setGenApplyTarget(null);
          c.setGenOpen(true);
        }}
        onOpenSecurity={() => c.setSecurityOpen(true)}
        onLockVault={() => void c.auth.handleLock()}
      />

      <VaultItemList
        totalItemCount={c.items.length}
        filteredItems={c.filteredItems}
        folderFilter={c.folderFilter}
        folderMap={c.folderMap}
        searchQuery={c.searchQuery}
        selectedId={c.selectedId}
        editing={c.editing}
        recoveryKeysRemaining={c.status.recoveryKeysRemaining}
        deleteOriginalOnImport={c.deleteOriginalOnImport}
        onChangeSearchQuery={c.setSearchQuery}
        onClearFolderFilter={() => c.setFolderFilter(null)}
        onOpenSecurity={() => c.setSecurityOpen(true)}
        onSelectItem={(id) => {
          c.setEditing(false);
          c.setSelectedId(id);
        }}
        onCreateItem={c.startCreateItem}
        onOpenImportPasswords={() => c.setImportPasswordsOpen(true)}
        onImportFilesFromDisk={() => void c.handleImportFilesFromDisk()}
        onOpenNewTextFile={() => c.setNewTextFileOpen(true)}
        onChangeDeleteOriginalOnImport={c.setDeleteOriginalOnImport}
      />

      <main className="flex-1 min-w-0 h-full overflow-y-auto p-5">
        {c.editing ? (
          <VaultItemEditor
            draftId={c.draftId}
            draftType={c.draftType}
            draftWorkspaceId={c.draftWorkspaceId}
            draftPinned={c.draftPinned}
            draftPayload={c.draftPayload}
            draftTagsText={c.draftTagsText}
            draftUrlsText={c.draftUrlsText}
            savingItem={c.savingItem}
            folders={c.folders}
            folderMap={c.folderMap}
            workspaces={workspaces}
            onPatchPayload={(patch) =>
              c.setDraftPayload((p) => ({ ...p, ...patch }))
            }
            onChangeWorkspaceId={c.setDraftWorkspaceId}
            onChangePinned={c.setDraftPinned}
            onChangeTagsText={c.setDraftTagsText}
            onChangeUrlsText={c.setDraftUrlsText}
            onUpdateEnvRow={(idx, patch) =>
              c.setDraftPayload((p) => {
                const next = [...p.envEntries];
                next[idx] = { ...next[idx], ...patch };
                return { ...p, envEntries: next };
              })
            }
            onRemoveEnvRow={(idx) =>
              c.setDraftPayload((p) => ({
                ...p,
                envEntries: p.envEntries.filter((_, i) => i !== idx),
              }))
            }
            onAddEnvRow={() =>
              c.setDraftPayload((p) => ({
                ...p,
                envEntries: [...p.envEntries, { key: "", value: "" }],
              }))
            }
            onPasteEnvBlock={c.handlePasteEnvBlock}
            onOpenGenerator={(target) => {
              c.setGenApplyTarget(target);
              c.setGenOpen(true);
            }}
            onCancel={() => c.setEditing(false)}
            onSave={() => void c.handleSaveDraft()}
            onToast={c.showToast}
          />
        ) : c.selectedItem ? (
          <VaultItemDetail
            item={c.selectedItem}
            folderMap={c.folderMap}
            workspaces={workspaces}
            confirmDeleteId={c.confirmDeleteId}
            revealSecret={c.revealSecret}
            revealedEnvIdx={c.revealedEnvIdx}
            togglingRecoveryIdx={c.togglingRecoveryIdx}
            totp={c.totp}
            totpError={c.totpError}
            filePreview={c.filePreview}
            filePreviewLoading={c.filePreviewLoading}
            filePreviewError={c.filePreviewError}
            editingFileText={c.editingFileText}
            fileTextDraft={c.fileTextDraft}
            savingFileText={c.savingFileText}
            itemHistory={c.itemHistory}
            onFilterByFolder={c.setFolderFilter}
            onOpenHistory={() => void c.handleOpenHistory(c.selectedItem!.id)}
            onCloseHistory={() => c.setItemHistory(null)}
            onRestoreHistory={(revId) =>
              void c.handleRestoreHistory(c.selectedItem!.id, revId)
            }
            onTogglePin={() => void c.handleTogglePin(c.selectedItem!)}
            onStartEdit={() => c.startEditItem(c.selectedItem!)}
            onAskDelete={() => c.setConfirmDeleteId(c.selectedItem!.id)}
            onConfirmDelete={() => void c.handleDeleteItem(c.selectedItem!.id)}
            onToggleRevealSecret={() => c.setRevealSecret((v) => !v)}
            onToggleEnvReveal={(idx) =>
              c.setRevealedEnvIdx((prev) => ({ ...prev, [idx]: !prev[idx] }))
            }
            onToggleRecoveryCodeUsed={(idx) =>
              void c.handleToggleRecoveryCodeUsed(c.selectedItem!, idx)
            }
            onChangeFileTextDraft={c.setFileTextDraft}
            onStartEditFileText={() => {
              c.setFileTextDraft(c.filePreview?.textContent ?? "");
              c.setEditingFileText(true);
            }}
            onCancelEditFileText={() => {
              c.setEditingFileText(false);
              c.setFileTextDraft(c.filePreview?.textContent ?? "");
            }}
            onSaveEditedFileText={() => void c.handleSaveEditedFileText()}
            onExportDecryptedFile={() =>
              void c.handleExportDecryptedFile(c.selectedItem!)
            }
            onCopySecret={(val, label) => void c.handleCopySecret(val, label)}
          />
        ) : (
          <div className="h-full flex flex-col items-center justify-center text-center max-w-[420px] mx-auto space-y-3">
            <div
              className="w-11 h-11 rounded-[2px] border flex items-center justify-center"
              style={{
                borderColor: "var(--rule-strong)",
                backgroundColor: "var(--bg-surface)",
                color: "var(--accent)",
              }}
            >
              <ShieldCheck className="w-5 h-5 stroke-[1.3]" />
            </div>
            <h3 className="aterves-title text-[15px]" style={{ color: "var(--ink-primary)" }}>
              Vault Unlocked
            </h3>
            <p className="text-[12px] leading-relaxed" style={{ color: "var(--ink-muted)" }}>
              Select an item to inspect or create a new encrypted login, API
              secret, recovery key, note, license, or locked file. Secrets
              copied from Vault bypass Windows Win+V history and auto-clear
              automatically.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              <Button variant="outline" size="sm" onClick={() => c.startCreateItem("login")}>
                <KeyRound className="w-3.5 h-3.5 stroke-[1.35]" />
                New Login
              </Button>
              <Button variant="outline" size="sm" onClick={() => c.startCreateItem("api_key")}>
                <Terminal className="w-3.5 h-3.5 stroke-[1.35]" />
                New API / .env
              </Button>
              <Button variant="outline" size="sm" onClick={() => c.startCreateItem("recovery_key")}>
                <FileKey2 className="w-3.5 h-3.5 stroke-[1.35]" />
                New Recovery Key
              </Button>
              <Button variant="outline" size="sm" onClick={() => void c.handleImportFilesFromDisk()}>
                <Upload className="w-3.5 h-3.5 stroke-[1.35]" />
                Encrypt File
              </Button>
              <Button variant="outline" size="sm" onClick={() => c.setNewTextFileOpen(true)}>
                <FilePlus2 className="w-3.5 h-3.5 stroke-[1.35]" />
                New Text File
              </Button>
            </div>
          </div>
        )}
      </main>

      <PasswordGeneratorModal
        open={c.genOpen}
        onClose={() => {
          c.setGenOpen(false);
          c.setGenApplyTarget(null);
        }}
        onUseValue={
          c.genApplyTarget
            ? (val) =>
                c.setDraftPayload((prev) => ({
                  ...prev,
                  [c.genApplyTarget!]: val,
                }))
            : undefined
        }
        onToast={c.showToast}
      />

      <VaultSecurityModal
        open={c.securityOpen}
        status={c.status}
        onClose={() => c.setSecurityOpen(false)}
        onStatusUpdated={c.syncStatus}
        onWiped={(next) => {
          c.syncStatus(next);
          c.showToast("Vault permanently wiped.");
        }}
        onToast={c.showToast}
      />

      <NewVaultTextFileModal
        open={c.newTextFileOpen}
        workspaceId={activeWorkspaceId}
        folders={c.folders}
        defaultFolderId={c.activeFolderId}
        onClose={() => c.setNewTextFileOpen(false)}
        onCreated={async (created) => {
          await c.refreshItems();
          c.syncStatus(await vaultGetStatus());
          c.setSelectedId(created.id);
          c.setEditing(false);
          c.showToast(`Encrypted file "${created.payload.fileName}" created.`);
        }}
        onToast={c.showToast}
      />

      <VaultImportPasswordsModal
        open={c.importPasswordsOpen}
        folders={c.folders}
        workspaceId={c.scopeCurrentWs ? activeWorkspaceId : ""}
        onClose={() => c.setImportPasswordsOpen(false)}
        onImported={async (result) => {
          await c.refreshItems();
          c.syncStatus(await vaultGetStatus());
          const parts: string[] = [];
          if (result.importedCount > 0) parts.push(`${result.importedCount} imported`);
          if (result.updatedCount > 0) parts.push(`${result.updatedCount} updated`);
          if (result.skippedCount > 0) parts.push(`${result.skippedCount} skipped`);
          if (result.createdFoldersCount > 0) {
            parts.push(`${result.createdFoldersCount} folder${result.createdFoldersCount === 1 ? "" : "s"} created`);
          }
          c.showToast(parts.length > 0 ? `Import complete: ${parts.join(", ")}.` : "Import complete.");
        }}
        onToast={c.showToast}
      />
    </div>
  );
}
