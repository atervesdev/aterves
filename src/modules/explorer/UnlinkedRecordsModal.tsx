import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  FolderOpen,
  Link2,
  RefreshCw,
  Search,
  StickyNote,
  Tag,
  Trash2,
} from "lucide-react";
import { Button, Input, Modal } from "../../core/ui";
import {
  listWorkspaceRelPaths,
  type RelinkCandidate,
  type UnlinkedFileRecord,
} from "./api";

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

interface PendingMergePrompt {
  fileId: string;
  targetWorkspaceId: string;
  targetRelPath: string;
  crossWorkspace: boolean;
}

function reasonBadge(reason: string): { label: string; color: string; bg: string } {
  switch (reason) {
    case "ambiguous_duplicate":
      return {
        label: "AMBIGUOUS DUPLICATE",
        color: "#d97706",
        bg: "rgba(217, 119, 6, 0.12)",
      };
    case "path_conflict":
      return {
        label: "PATH CONFLICT",
        color: "#dc2626",
        bg: "rgba(220, 38, 38, 0.12)",
      };
    default:
      return {
        label: "MISSING ON DISK",
        color: "var(--ink-secondary)",
        bg: "var(--bg-hover)",
      };
  }
}

function matchKindLabel(matchKind: string): string {
  switch (matchKind) {
    case "fs_id":
      return "NTFS File ID";
    case "content_hash":
      return "Exact Content";
    case "same_name":
      return "Same Filename";
    default:
      return "Match";
  }
}

function formatMissingSince(unixSec: number): string {
  if (!unixSec) return "";
  try {
    return new Date(unixSec * 1000).toLocaleString();
  } catch {
    return "";
  }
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

  const renderSuggestionRow = (rec: UnlinkedFileRecord, cand: RelinkCandidate) => {
    const isBusy = busyId === rec.id;
    return (
      <div
        key={`${cand.workspaceId}:${cand.relPath}`}
        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[2px] border"
        style={{
          backgroundColor: "var(--bg-canvas)",
          borderColor: "var(--rule)",
        }}
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span
              className="font-mono-tech text-[10px] px-1.5 py-0.5 rounded-[2px]"
              style={{
                backgroundColor: cand.crossWorkspace
                  ? "rgba(217, 119, 6, 0.12)"
                  : "var(--accent-soft)",
                color: cand.crossWorkspace ? "#d97706" : "var(--accent)",
              }}
            >
              {matchKindLabel(cand.matchKind)}
            </span>
            {cand.crossWorkspace && (
              <span
                className="font-mono-tech text-[10px] px-1.5 py-0.5 rounded-[2px]"
                style={{
                  backgroundColor: "var(--bg-hover)",
                  color: "var(--ink-secondary)",
                }}
              >
                Workspace: {cand.workspaceName}
              </span>
            )}
            <span
              className="text-[11.5px] font-mono-tech truncate"
              style={{ color: "var(--ink-primary)" }}
              title={cand.relPath}
            >
              {cand.relPath}
            </span>
          </div>
          {cand.crossWorkspace && rec.virtualFolder && (
            <p
              className="text-[10.5px] mt-0.5"
              style={{ color: "var(--ink-muted)" }}
            >
              Transferring across workspaces clears the old virtual folder ({rec.virtualFolder}).
            </p>
          )}
        </div>
        <Button
          variant="primary"
          disabled={isBusy}
          onClick={() =>
            void handleRelinkAttempt(
              rec.id,
              cand.workspaceId,
              cand.relPath,
              cand.crossWorkspace,
              false
            )
          }
          className="px-2.5 h-[26px] text-[11px] shrink-0"
        >
          <Link2 className="w-3 h-3 mr-1 stroke-[1.5]" />
          {cand.crossWorkspace ? "Transfer & Relink" : "Relink"}
        </Button>
      </div>
    );
  };

  return (
    <Modal
      title={`Unlinked File Records · ${workspaceName}`}
      size="lg"
      onClose={onClose}
    >
      <div className="p-5 space-y-4 max-h-[76vh] flex flex-col">
        {/* Explanation banner */}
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

        {/* Record list */}
        <div className="flex-1 overflow-y-auto space-y-3 pr-1 min-h-0">
          {records.length === 0 ? (
            <div
              className="py-10 text-center text-[12.5px]"
              style={{ color: "var(--ink-muted)" }}
            >
              All file records in this workspace are healthy and linked.
            </div>
          ) : (
            records.map((rec) => {
              const badge = reasonBadge(rec.reason);
              const isBusy = busyId === rec.id || busyId === "__all__";
              const isPickerOpen = pickerForId === rec.id;
              const isMergePromptHere = mergePrompt?.fileId === rec.id;

              return (
                <div
                  key={rec.id}
                  className="p-3.5 rounded-[2px] border space-y-2.5"
                  style={{
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--rule)",
                  }}
                >
                  {/* Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className="text-[13px] font-medium truncate"
                          style={{ color: "var(--ink-primary)" }}
                        >
                          {rec.name}
                        </span>
                        <span
                          className="font-mono-tech text-[9.5px] px-1.5 py-0.5 rounded-[2px] tracking-[0.05em]"
                          style={{
                            color: badge.color,
                            backgroundColor: badge.bg,
                          }}
                        >
                          {badge.label}
                        </span>
                      </div>
                      <div
                        className="font-mono-tech text-[11px] mt-0.5 break-all"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        {rec.relPath}
                        {rec.missingSince > 0 && (
                          <span className="ml-2 opacity-75">
                            · Missing since {formatMissingSince(rec.missingSince)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        variant="ghost"
                        disabled={isBusy}
                        onClick={() => {
                          setMergePrompt(null);
                          setPickerQuery("");
                          setPickerForId(isPickerOpen ? null : rec.id);
                        }}
                        className="px-2 h-[26px] text-[11px]"
                      >
                        <Search className="w-3 h-3 mr-1 stroke-[1.4]" />
                        {isPickerOpen ? "Close Picker" : "Pick File"}
                      </Button>
                      <Button
                        variant="ghost"
                        disabled={isBusy}
                        onClick={() => void handleDiscard([rec.id])}
                        className="px-2 h-[26px] text-[11px]"
                        style={{ color: "#dc2626" }}
                        title="Permanently delete this orphaned metadata record"
                      >
                        <Trash2 className="w-3 h-3 mr-1 stroke-[1.4]" />
                        Discard
                      </Button>
                    </div>
                  </div>

                  {/* Preserved metadata preview */}
                  <div className="flex items-center gap-2 flex-wrap text-[11px]">
                    {rec.tags.length > 0 && (
                      <div className="flex items-center gap-1 flex-wrap">
                        <Tag
                          className="w-3 h-3 stroke-[1.4]"
                          style={{ color: "var(--ink-faint)" }}
                        />
                        {rec.tags.map((tag) => (
                          <span
                            key={tag}
                            className="font-mono-tech text-[10px] px-1.5 py-0.5 rounded-[2px]"
                            style={{
                              backgroundColor: "var(--accent-soft)",
                              color: "var(--accent)",
                            }}
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>
                    )}
                    {rec.virtualFolder && (
                      <span
                        className="inline-flex items-center gap-1 font-mono-tech text-[10px] px-1.5 py-0.5 rounded-[2px]"
                        style={{
                          backgroundColor: "var(--bg-hover)",
                          color: "var(--ink-secondary)",
                        }}
                      >
                        <FolderOpen className="w-3 h-3 stroke-[1.4]" />
                        /{rec.virtualFolder}
                      </span>
                    )}
                    {rec.note && (
                      <span
                        className="inline-flex items-center gap-1 text-[11px] truncate max-w-[360px]"
                        style={{ color: "var(--ink-secondary)" }}
                        title={rec.note}
                      >
                        <StickyNote
                          className="w-3 h-3 shrink-0 stroke-[1.4]"
                          style={{ color: "var(--ink-faint)" }}
                        />
                        “{rec.note}”
                      </span>
                    )}
                  </div>

                  {/* Merge confirmation if destination already has saved metadata */}
                  {isMergePromptHere && mergePrompt && (
                    <div
                      className="p-2.5 rounded-[2px] border flex items-center justify-between gap-3 text-[11.5px]"
                      style={{
                        backgroundColor: "rgba(217, 119, 6, 0.08)",
                        borderColor: "rgba(217, 119, 6, 0.35)",
                        color: "var(--ink-primary)",
                      }}
                    >
                      <div className="min-w-0">
                        <span className="font-mono-tech">{mergePrompt.targetRelPath}</span>{" "}
                        already has saved tags or notes. Merge both records safely?
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Button
                          variant="ghost"
                          onClick={() => setMergePrompt(null)}
                          className="h-[26px] px-2 text-[11px]"
                        >
                          Cancel
                        </Button>
                        <Button
                          variant="primary"
                          disabled={isBusy}
                          onClick={() =>
                            void handleRelinkAttempt(
                              mergePrompt.fileId,
                              mergePrompt.targetWorkspaceId,
                              mergePrompt.targetRelPath,
                              mergePrompt.crossWorkspace,
                              true
                            )
                          }
                          className="h-[26px] px-2.5 text-[11px]"
                        >
                          Merge & Relink
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* Suggested candidates */}
                  {rec.suggestions.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      <div
                        className="font-mono-tech text-[10px] uppercase tracking-[0.08em]"
                        style={{ color: "var(--ink-faint)" }}
                      >
                        {rec.reason === "ambiguous_duplicate"
                          ? "Multiple identical candidates found — pick the right one"
                          : "Suggested matches"}
                      </div>
                      {rec.suggestions.map((cand) => renderSuggestionRow(rec, cand))}
                    </div>
                  )}

                  {/* Manual workspace file picker */}
                  {isPickerOpen && (
                    <div
                      className="pt-2 border-t space-y-2"
                      style={{ borderColor: "var(--rule)" }}
                    >
                      <Input
                        type="text"
                        value={pickerQuery}
                        onChange={(e) => setPickerQuery(e.target.value)}
                        placeholder="Filter files in this workspace..."
                        className="w-full h-[30px] text-[12px]"
                        autoFocus
                      />
                      <div
                        className="max-h-[160px] overflow-y-auto rounded-[2px] border divide-y"
                        style={{
                          backgroundColor: "var(--bg-canvas)",
                          borderColor: "var(--rule)",
                        }}
                      >
                        {loadingPaths ? (
                          <div
                            className="p-3 text-[11.5px] text-center"
                            style={{ color: "var(--ink-muted)" }}
                          >
                            Scanning workspace files…
                          </div>
                        ) : filteredPaths.length === 0 ? (
                          <div
                            className="p-3 text-[11.5px] text-center"
                            style={{ color: "var(--ink-muted)" }}
                          >
                            No matching files found in this workspace.
                          </div>
                        ) : (
                          filteredPaths.map((rp) => (
                            <div
                              key={rp}
                              className="flex items-center justify-between gap-2 px-2.5 py-1.5 hover:bg-[var(--bg-hover)] transition-colors"
                            >
                              <span
                                className="font-mono-tech text-[11px] truncate"
                                style={{ color: "var(--ink-primary)" }}
                                title={rp}
                              >
                                {rp}
                              </span>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  void handleRelinkAttempt(
                                    rec.id,
                                    workspaceId,
                                    rp,
                                    false,
                                    false
                                  )
                                }
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[2px] text-[10.5px] font-mono-tech shrink-0 cursor-pointer hover:opacity-90"
                                style={{
                                  backgroundColor: "var(--accent-soft)",
                                  color: "var(--accent)",
                                }}
                              >
                                Relink
                                <ArrowRight className="w-3 h-3 stroke-[1.5]" />
                              </button>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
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

            {records.length > 1 && (
              confirmDiscardAll ? (
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="ghost"
                    disabled={busyId !== null}
                    onClick={() =>
                      void handleDiscard(records.map((r) => r.id))
                    }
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
              )
            )}
          </div>

          <Button variant="primary" onClick={onClose} className="px-4 text-[12px]">
            Keep &amp; Close
          </Button>
        </div>
      </div>
    </Modal>
  );
}
