import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, RefreshCw, Trash2 } from "lucide-react";
import { Button, Modal } from "../../core/ui";
import { listWorkspaceRelPaths, type UnlinkedFileRecord } from "./api";
import {
  UnlinkedRecordRow,
  type PendingMergePrompt,
} from "./UnlinkedRecordRow";

interface UnlinkedRecordsModalProps {
  workspaceId: string;
  workspaceName: string;
  records: UnlinkedFileRecord[];
  onClose: () => void;
  onRescan: () => Promise<void>;
  onRelink: (
    fileId: string,
    targetWorkspaceId: string,
    targetRelPath: string,
    mergeIfExists?: boolean
  ) => Promise<void>;
  onDiscard: (fileIds: string[]) => Promise<void>;
}

export function UnlinkedRecordsModal({
  workspaceId,
  workspaceName,
  records,
  onClose,
  onRescan,
  onRelink,
  onDiscard,
}: UnlinkedRecordsModalProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rescanning, setRescanning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmDiscardAll, setConfirmDiscardAll] = useState(false);
  const [pickerForId, setPickerForId] = useState<string | null>(null);
  const [pickerQuery, setPickerQuery] = useState("");
  const [workspacePaths, setWorkspacePaths] = useState<string[] | null>(null);
  const [loadingPaths, setLoadingPaths] = useState(false);
  const [mergePrompt, setMergePrompt] = useState<PendingMergePrompt | null>(null);

  useEffect(() => {
    if (!pickerForId || workspacePaths !== null || loadingPaths) return;
    setLoadingPaths(true);
    void listWorkspaceRelPaths(workspaceId)
      .then((paths) => setWorkspacePaths(paths))
      .catch((err) => {
        console.error("Failed to list workspace files for relink picker:", err);
        setWorkspacePaths([]);
      })
      .finally(() => setLoadingPaths(false));
  }, [pickerForId, workspaceId, workspacePaths, loadingPaths]);

  const filteredPaths = useMemo(() => {
    if (!workspacePaths) return [];
    const q = pickerQuery.trim().toLowerCase();
    if (!q) return workspacePaths.slice(0, 60);
    return workspacePaths
      .filter((p) => p.toLowerCase().includes(q))
      .slice(0, 60);
  }, [workspacePaths, pickerQuery]);

  const handleRelinkAttempt = async (
    fileId: string,
    targetWorkspaceId: string,
    targetRelPath: string,
    crossWorkspace: boolean,
    mergeIfExists = false
  ) => {
    setErrorMsg(null);
    setBusyId(fileId);
    try {
      await onRelink(fileId, targetWorkspaceId, targetRelPath, mergeIfExists);
      setMergePrompt(null);
      if (pickerForId === fileId) {
        setPickerForId(null);
        setPickerQuery("");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("TARGET_HAS_METADATA:")) {
        setMergePrompt({
          fileId,
          targetWorkspaceId,
          targetRelPath,
          crossWorkspace,
        });
      } else {
        setErrorMsg(msg);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDiscard = async (ids: string[]) => {
    if (ids.length === 0) return;
    setErrorMsg(null);
    setBusyId(ids.length === 1 ? ids[0] : "__all__");
    try {
      await onDiscard(ids);
      setConfirmDiscardAll(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleRescan = async () => {
    setErrorMsg(null);
    setRescanning(true);
    try {
      setWorkspacePaths(null);
      await onRescan();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setRescanning(false);
    }
  };

  return (
    <Modal
      title={`Unlinked File Records · ${workspaceName}`}
      size="lg"
      onClose={onClose}
    >
      <div className="p-5 space-y-4 max-h-[76vh] flex flex-col">
        <div
          className="flex items-start gap-2.5 px-3 py-2.5 rounded-[2px] border text-[12px] leading-relaxed shrink-0"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--rule)",
            color: "var(--ink-secondary)",
          }}
        >
          <AlertTriangle
            className="w-4 h-4 shrink-0 mt-0.5 stroke-[1.5]"
            style={{ color: "#d97706" }}
          />
          <div>
            These saved SQLite records (tags, notes, or virtual folder assignments)
            no longer match a file at their recorded path—for example after an external
            move, rename, deletion, or duplicate ambiguity. Aterves never guesses or
            deletes your metadata automatically: relink to the moved file, keep waiting
            if you plan to move it back, or discard the record.
          </div>
        </div>

        {errorMsg && (
          <div
            className="px-3 py-2 rounded-[2px] border text-[11.5px] shrink-0"
            style={{
              backgroundColor: "rgba(220, 38, 38, 0.08)",
              borderColor: "rgba(220, 38, 38, 0.35)",
              color: "#dc2626",
            }}
          >
            {errorMsg}
          </div>
        )}

        <div className="flex-1 overflow-y-auto space-y-3 pr-1 min-h-0">
          {records.length === 0 ? (
            <div
              className="py-10 text-center text-[12.5px]"
              style={{ color: "var(--ink-muted)" }}
            >
              All file records in this workspace are healthy and linked.
            </div>
          ) : (
            records.map((rec) => (
              <UnlinkedRecordRow
                key={rec.id}
                workspaceId={workspaceId}
                rec={rec}
                isBusy={busyId === rec.id || busyId === "__all__"}
                isPickerOpen={pickerForId === rec.id}
                pickerQuery={pickerQuery}
                loadingPaths={loadingPaths}
                filteredPaths={filteredPaths}
                mergePrompt={mergePrompt}
                onTogglePicker={() => {
                  setMergePrompt(null);
                  setPickerQuery("");
                  setPickerForId(pickerForId === rec.id ? null : rec.id);
                }}
                onPickerQueryChange={setPickerQuery}
                onCancelMerge={() => setMergePrompt(null)}
                onRelinkAttempt={(...args) => void handleRelinkAttempt(...args)}
                onDiscard={() => void handleDiscard([rec.id])}
              />
            ))
          )}
        </div>

        <div
          className="flex items-center justify-between gap-3 pt-3 border-t shrink-0"
          style={{ borderColor: "var(--rule)" }}
        >
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              disabled={rescanning || busyId !== null}
              onClick={() => void handleRescan()}
              className="px-3 text-[12px]"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 mr-1.5 stroke-[1.4] ${
                  rescanning ? "animate-spin" : ""
                }`}
              />
              Rescan
            </Button>

            {records.length > 1 &&
              (confirmDiscardAll ? (
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="ghost"
                    disabled={busyId !== null}
                    onClick={() => void handleDiscard(records.map((r) => r.id))}
                    className="px-2.5 text-[11.5px]"
                    style={{ color: "#dc2626" }}
                  >
                    Confirm Discard All ({records.length})
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() => setConfirmDiscardAll(false)}
                    className="px-2 text-[11.5px]"
                  >
                    Cancel
                  </Button>
                </div>
              ) : (
                <Button
                  variant="ghost"
                  disabled={busyId !== null}
                  onClick={() => setConfirmDiscardAll(true)}
                  className="px-2.5 text-[11.5px]"
                  style={{ color: "#dc2626" }}
                >
                  <Trash2 className="w-3.5 h-3.5 mr-1 stroke-[1.4]" />
                  Discard All
                </Button>
              ))}
          </div>

          <Button variant="primary" onClick={onClose} className="px-4 text-[12px]">
            Keep &amp; Close
          </Button>
        </div>
      </div>
    </Modal>
  );
}
