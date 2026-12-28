import { useState } from "react";
import {
  vaultDownloadRecoveryKit,
  vaultGetStatus,
  vaultLock,
  vaultRecoverWithCode,
  vaultSetup,
  vaultUnlock,
  vaultWipe,
} from "../api";
import type { VaultRecoveryKit, VaultStatus } from "../types";

export interface UseVaultAuthOptions {
  syncStatus: (next: VaultStatus) => void;
  showToast: (msg: string) => void;
  refreshItems: () => Promise<void>;
}

export function useVaultAuth({
  syncStatus,
  showToast,
  refreshItems,
}: UseVaultAuthOptions) {
  // Setup state
  const [setupPw, setSetupPw] = useState("");
  const [setupConfirm, setSetupConfirm] = useState("");
  const [setupShowPw, setSetupShowPw] = useState(false);
  const [setupBusy, setSetupBusy] = useState(false);
  const [setupError, setSetupError] = useState("");
  const [pendingRecoveryKit, setPendingRecoveryKit] =
    useState<VaultRecoveryKit | null>(null);
  const [setupKitDownloaded, setSetupKitDownloaded] = useState(false);
  const [setupKitAck, setSetupKitAck] = useState(false);

  // Unlock / Recovery state
  const [unlockMode, setUnlockMode] = useState<"password" | "recover">(
    "password"
  );
  const [unlockPw, setUnlockPw] = useState("");
  const [unlockShowPw, setUnlockShowPw] = useState(false);
  const [unlockBusy, setUnlockBusy] = useState(false);
  const [unlockError, setUnlockError] = useState("");

  const [recCodeInput, setRecCodeInput] = useState("");
  const [recNewPw, setRecNewPw] = useState("");
  const [recNewPwConfirm, setRecNewPwConfirm] = useState("");
  const [recBusy, setRecBusy] = useState(false);
  const [recError, setRecError] = useState("");

  const [lockedWipeOpen, setLockedWipeOpen] = useState(false);
  const [lockedWipeConfirm, setLockedWipeConfirm] = useState("");
  const [lockedWipeBusy, setLockedWipeBusy] = useState(false);
  const [lockedWipeError, setLockedWipeError] = useState("");

  const handleSetup = async () => {
    if (setupPw.length < 10) {
      setSetupError("Master Password must be at least 10 characters.");
      return;
    }
    if (setupPw !== setupConfirm) {
      setSetupError("Passwords do not match.");
      return;
    }
    setSetupBusy(true);
    setSetupError("");
    try {
      const kit = await vaultSetup(setupPw);
      setSetupPw("");
      setSetupConfirm("");
      setPendingRecoveryKit(kit);
      setSetupKitDownloaded(false);
      setSetupKitAck(false);
      syncStatus(kit.status);
    } catch (err) {
      setSetupError(err instanceof Error ? err.message : String(err));
    } finally {
      setSetupBusy(false);
    }
  };

  const handleDownloadSetupKit = async () => {
    if (!pendingRecoveryKit) return;
    try {
      const saved = await vaultDownloadRecoveryKit(
        pendingRecoveryKit.recoveryKitText,
        pendingRecoveryKit.status.vaultId
      );
      if (saved) {
        setSetupKitDownloaded(true);
        showToast("Recovery Kit downloaded.");
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err));
    }
  };

  const handleEnterVaultAfterSetup = () => {
    setPendingRecoveryKit(null);
    setSetupKitDownloaded(false);
    setSetupKitAck(false);
    void refreshItems();
  };

  const handleUnlock = async () => {
    if (!unlockPw) return;
    setUnlockBusy(true);
    setUnlockError("");
    try {
      const next = await vaultUnlock(unlockPw);
      setUnlockPw("");
      syncStatus(next);
    } catch (err) {
      setUnlockError(err instanceof Error ? err.message : String(err));
      const fresh = await vaultGetStatus().catch(() => null);
      if (fresh) syncStatus(fresh);
    } finally {
      setUnlockBusy(false);
    }
  };

  const handleRecover = async () => {
    if (!recCodeInput.trim()) {
      setRecError("Paste one of your unused Recovery Keys.");
      return;
    }
    if (recNewPw.length < 10) {
      setRecError("New Master Password must be at least 10 characters.");
      return;
    }
    if (recNewPw !== recNewPwConfirm) {
      setRecError("New passwords do not match.");
      return;
    }
    setRecBusy(true);
    setRecError("");
    try {
      const next = await vaultRecoverWithCode(recCodeInput.trim(), recNewPw);
      setRecCodeInput("");
      setRecNewPw("");
      setRecNewPwConfirm("");
      setUnlockMode("password");
      syncStatus(next);
      showToast(
        `Master Password reset. That recovery key is now burned (${next.recoveryKeysRemaining} remaining).`
      );
    } catch (err) {
      setRecError(err instanceof Error ? err.message : String(err));
    } finally {
      setRecBusy(false);
    }
  };

  const handleLock = async () => {
    const next = await vaultLock();
    syncStatus(next);
    showToast("Vault locked and key wiped from memory.");
  };

  const handleLockedWipe = async () => {
    setLockedWipeBusy(true);
    setLockedWipeError("");
    try {
      const next = await vaultWipe(lockedWipeConfirm);
      setLockedWipeOpen(false);
      setLockedWipeConfirm("");
      syncStatus(next);
      showToast("Vault wiped.");
    } catch (err) {
      setLockedWipeError(err instanceof Error ? err.message : String(err));
    } finally {
      setLockedWipeBusy(false);
    }
  };

  return {
    setupPw,
    setSetupPw,
    setupConfirm,
    setSetupConfirm,
    setupShowPw,
    setSetupShowPw,
    setupBusy,
    setupError,
    pendingRecoveryKit,
    setupKitDownloaded,
    setupKitAck,
    setSetupKitAck,
    handleSetup,
    handleDownloadSetupKit,
    handleEnterVaultAfterSetup,

    unlockMode,
    setUnlockMode: (mode: "password" | "recover") => {
      setUnlockMode(mode);
      setUnlockError("");
      setRecError("");
    },
    unlockPw,
    setUnlockPw,
    unlockShowPw,
    setUnlockShowPw,
    unlockBusy,
    unlockError,
    handleUnlock,

    recCodeInput,
    setRecCodeInput,
    recNewPw,
    setRecNewPw,
    recNewPwConfirm,
    setRecNewPwConfirm,
    recBusy,
    recError,
    handleRecover,

    lockedWipeOpen,
    setLockedWipeOpen,
    lockedWipeConfirm,
    setLockedWipeConfirm,
    lockedWipeBusy,
    lockedWipeError,
    closeLockedWipe: () => {
      setLockedWipeOpen(false);
      setLockedWipeConfirm("");
      setLockedWipeError("");
    },
    handleLockedWipe,
    handleLock,
  };
}
