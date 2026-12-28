import { useCallback, useEffect, useRef, useState } from "react";
import { selectFileNameStem } from "../formatting";
import type { FileConflictChoice } from "../components/FileConflictModal";

export interface BrowserConflictPrompt {
  existingName: string;
  suggestedName: string;
  targetLabel?: string;
  remainingCount: number;
  resolve: (decision: { choice: FileConflictChoice; applyToAll: boolean } | null) => void;
}

interface UseBrowserUiStateOptions {
  noticeDurationMs?: number;
}

/**
 * Shared UI prompt/notice/rename state for file-browser controllers
 * (`useThisPcController`, `useLibraryController`).
 */
export function useBrowserUiState<TItem>({
  noticeDurationMs = 3000,
}: UseBrowserUiStateOptions = {}) {
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [copiedPath, setCopiedPath] = useState(false);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [newFileModalOpen, setNewFileModalOpen] = useState(false);
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [conflictPrompt, setConflictPrompt] = useState<BrowserConflictPrompt | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    item: TItem | null;
  } | null>(null);

  const noticeTimerRef = useRef<number | null>(null);
  const lastRenameSelectedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!renamingPath) lastRenameSelectedRef.current = null;
  }, [renamingPath]);

  useEffect(
    () => () => {
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    },
    []
  );

  const attachRenameRef = useCallback(
    (key: string, name: string, isDir: boolean) => (el: HTMLInputElement | null) => {
      if (el && lastRenameSelectedRef.current !== key) {
        lastRenameSelectedRef.current = key;
        selectFileNameStem(el, name, isDir);
      }
    },
    []
  );

  const flashNotice = useCallback(
    (msg: string) => {
      setStatusNotice(msg);
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = window.setTimeout(() => {
        setStatusNotice((prev) => (prev === msg ? null : prev));
      }, noticeDurationMs);
    },
    [noticeDurationMs]
  );

  const askConflict = useCallback(
    (
      existingName: string,
      suggestedName: string,
      remainingCount: number,
      targetLabel?: string
    ) =>
      new Promise<{ choice: FileConflictChoice; applyToAll: boolean } | null>((resolve) => {
        setConflictPrompt({
          existingName,
          suggestedName,
          targetLabel,
          remainingCount,
          resolve,
        });
      }),
    []
  );

  return {
    statusNotice,
    setStatusNotice,
    copiedPath,
    setCopiedPath,
    creatingFolder,
    setCreatingFolder,
    newFolderName,
    setNewFolderName,
    newFileModalOpen,
    setNewFileModalOpen,
    renamingPath,
    setRenamingPath,
    renameDraft,
    setRenameDraft,
    conflictPrompt,
    setConflictPrompt,
    contextMenu,
    setContextMenu,
    attachRenameRef,
    flashNotice,
    askConflict,
  };
}
