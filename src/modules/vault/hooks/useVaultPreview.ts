import { useEffect, useState } from "react";
import {
  vaultGenerateTotp,
  vaultReadFilePreview,
  vaultUpdateTextFileContent,
} from "../api";
import type { TotpCode, VaultFilePreview, VaultItem } from "../types";

export interface UseVaultPreviewOptions {
  selectedItem: VaultItem | null;
  selectedId: string | null;
  editing: boolean;
  onItemUpdated: (updated: VaultItem) => void;
  handlePossibleLockError: (err: unknown) => Promise<boolean>;
  showToast: (msg: string) => void;
}

export function useVaultPreview({
  selectedItem,
  selectedId,
  editing,
  onItemUpdated,
  handlePossibleLockError,
  showToast,
}: UseVaultPreviewOptions) {
  const [totp, setTotp] = useState<TotpCode | null>(null);
  const [totpError, setTotpError] = useState("");
  const [filePreview, setFilePreview] = useState<VaultFilePreview | null>(null);
  const [filePreviewLoading, setFilePreviewLoading] = useState(false);
  const [filePreviewError, setFilePreviewError] = useState("");
  const [editingFileText, setEditingFileText] = useState(false);
  const [fileTextDraft, setFileTextDraft] = useState("");
  const [savingFileText, setSavingFileText] = useState(false);

  useEffect(() => {
    setEditingFileText(false);
    setFilePreview(null);
    setFilePreviewError("");
  }, [selectedId]);

  useEffect(() => {
    const secret = selectedItem?.payload.totpSecret?.trim();
    if (!selectedItem || editing || !secret) {
      setTotp(null);
      setTotpError("");
      return;
    }
    let cancelled = false;
    const tick = async () => {
      try {
        const res = await vaultGenerateTotp(secret);
        if (!cancelled) {
          setTotp(res);
          setTotpError("");
        }
      } catch (err) {
        if (!cancelled) {
          setTotp(null);
          setTotpError(err instanceof Error ? err.message : String(err));
        }
      }
    };
    void tick();
    const timer = window.setInterval(() => void tick(), 1000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [selectedItem, editing]);

  useEffect(() => {
    if (!selectedItem || selectedItem.itemType !== "file" || editing) return;
    let cancelled = false;
    setFilePreviewLoading(true);
    setFilePreviewError("");
    (async () => {
      try {
        const preview = await vaultReadFilePreview(selectedItem.id);
        if (!cancelled) {
          setFilePreview(preview);
          if (preview.kind === "text" && preview.textContent !== null) {
            setFileTextDraft(preview.textContent);
          }
        }
      } catch (err) {
        if (!cancelled && !(await handlePossibleLockError(err))) {
          setFilePreviewError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (!cancelled) setFilePreviewLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedItem, editing, handlePossibleLockError]);

  const handleSaveEditedFileText = async () => {
    if (!selectedItem) return;
    setSavingFileText(true);
    try {
      const updated = await vaultUpdateTextFileContent(
        selectedItem.id,
        fileTextDraft
      );
      onItemUpdated(updated);
      setFilePreview((prev) =>
        prev
          ? {
              ...prev,
              textContent: fileTextDraft,
              originalSizeBytes: updated.payload.originalSizeBytes,
              sha256: updated.payload.sha256,
            }
          : prev
      );
      setEditingFileText(false);
      showToast("Encrypted file updated.");
    } catch (err) {
      if (!(await handlePossibleLockError(err))) {
        showToast(err instanceof Error ? err.message : String(err));
      }
    } finally {
      setSavingFileText(false);
    }
  };

  return {
    totp,
    totpError,
    filePreview,
    setFilePreview,
    filePreviewLoading,
    filePreviewError,
    editingFileText,
    setEditingFileText,
    fileTextDraft,
    setFileTextDraft,
    savingFileText,
    handleSaveEditedFileText,
  };
}
