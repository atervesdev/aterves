import { useCallback, useEffect, useState } from "react";
import { notifyError, notifyInfo } from "../notifications";
import type { ActiveModal, BackgroundJob, WorkspaceItem } from "../types";
import {
  VAULT_MOVE_MODAL_ID,
  vaultGetStatus,
  vaultImportFile,
  vaultLock,
  type VaultStatus,
} from "../../modules/vault";

interface UseVaultBridgeOptions {
  vaultEnabled: boolean;
  rootDir: string | null;
  activeWorkspaceId: string;
  closeTabsForPaths: (paths: string[]) => void;
  refreshCurrent: () => Promise<void>;
  reportJob: (job: BackgroundJob | null) => void;
  setActiveModal: (modal: ActiveModal | null) => void;
  clearContextMenu: () => void;
}

export function useVaultBridge({
  vaultEnabled,
  rootDir,
  activeWorkspaceId,
  closeTabsForPaths,
  refreshCurrent,
  reportJob,
  setActiveModal,
  clearContextMenu,
}: UseVaultBridgeOptions) {
  const [vaultStatus, setVaultStatus] = useState<VaultStatus | null>(null);
  const [vaultRefreshTick, setVaultRefreshTick] = useState(0);

  useEffect(() => {
    if (!vaultEnabled) {
      setVaultStatus(null);
      return;
    }
    let active = true;
    void vaultGetStatus()
      .then((s) => {
        if (active) setVaultStatus(s);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [rootDir, vaultEnabled]);

  useEffect(() => {
    if (!vaultEnabled || !vaultStatus?.unlocked) return;
    const timer = window.setInterval(() => {
      void vaultGetStatus()
        .then((s) => setVaultStatus(s))
        .catch(() => {});
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [vaultEnabled, vaultStatus?.unlocked]);

  const notifyVaultChanged = useCallback(() => {
    setVaultRefreshTick((v) => v + 1);
  }, []);

  const lockVault = useCallback(() => {
    void vaultLock()
      .then((s) => {
        setVaultStatus(s);
        notifyInfo("Vault locked", {
          category: "vault",
          source: "PLG.31 Vault",
          message: "Encryption key wiped from memory.",
        });
      })
      .catch((err) => {
        notifyError("Failed to lock Vault", err, {
          category: "vault",
          source: "PLG.31 Vault",
        });
      });
  }, []);

  const moveItemsToVault = useCallback(
    async (itemsToVault: WorkspaceItem[], copyMode = false) => {
      const files = itemsToVault.filter((it) => it.category !== "folder");
      if (files.length === 0) return;

      const status = await vaultGetStatus();
      setVaultStatus(status);
      if (!status.initialized || !status.unlocked) {
        clearContextMenu();
        setActiveModal({
          id: VAULT_MOVE_MODAL_ID,
          payload: { items: files, copyMode },
        });
        return;
      }

      const jobId = `vault-move-${Date.now()}`;
      const verb = copyMode ? "Encrypting copy" : "Moving";
      reportJob({
        id: jobId,
        moduleId: "vault",
        label: `${verb} to Vault`,
        targetFile: files.length === 1 ? files[0].name : `${files.length} files`,
        progress: 15,
        status: "running",
      });

      try {
        for (let i = 0; i < files.length; i += 1) {
          const f = files[i];
          await vaultImportFile({
            sourcePath: f.path,
            workspaceId: activeWorkspaceId,
            title: f.name,
            notes: f.note || undefined,
            tags: f.tags.length > 0 ? f.tags : undefined,
            deleteOriginal: !copyMode,
          });
          reportJob({
            id: jobId,
            moduleId: "vault",
            label: `${verb} to Vault`,
            targetFile: f.name,
            progress: Math.round(((i + 1) / files.length) * 95),
            status: "running",
          });
        }

        if (!copyMode) {
          closeTabsForPaths(files.map((f) => f.path));
          await refreshCurrent();
        }
        const fresh = await vaultGetStatus();
        setVaultStatus(fresh);
        setVaultRefreshTick((v) => v + 1);

        reportJob({
          id: jobId,
          moduleId: "vault",
          label: copyMode ? "Copied to Vault" : "Moved to Vault",
          targetFile: files.length === 1 ? files[0].name : `${files.length} files`,
          progress: 100,
          status: "done",
          detail: "Encrypted with XChaCha20-Poly1305",
        });
      } catch (err) {
        reportJob({
          id: jobId,
          moduleId: "vault",
          label: "Vault import failed",
          targetFile: files.length === 1 ? files[0].name : `${files.length} files`,
          progress: 100,
          status: "error",
          detail: err instanceof Error ? err.message : String(err),
        });
      }
    },
    [
      activeWorkspaceId,
      clearContextMenu,
      closeTabsForPaths,
      refreshCurrent,
      reportJob,
      setActiveModal,
    ]
  );

  return {
    vaultStatus,
    setVaultStatus,
    vaultRefreshTick,
    notifyVaultChanged,
    lockVault,
    moveItemsToVault,
  };
}
