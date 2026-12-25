import { useState } from "react";
import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import {
  ArrowRightLeft,
  Check,
  Download,
  Folder,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Inbox,
  Layers,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import type { Dictionary } from "../../i18n";
import { isTauriRuntime } from "../../ipc";
import { Dropdown } from "../../ui";
import { notifyError, notifyInfo, notifySuccess } from "../../notifications";
import type { WorkspaceEntry, WorkspaceOrganizationMode } from "../../types";
import { exportWorkspaceBackup, importWorkspaceBackup } from "../../../modules/workspaces/backupApi";
import { revealInExplorer } from "../../../modules/explorer/api";
import type {
  OsIntakeMode,
  OsIntakeSnapshot,
  OsIntakeSweepResult,
  SortWorkspaceResult,
} from "../../../modules/library/api";

interface WorkspacesPageProps {
  t: Dictionary;
  rootDir: string | null;
  roots: string[];
  workspaces: WorkspaceEntry[];
  activeWorkspaceId: string;
  onSelectWorkspace: (id: string) => void;
  onAddWorkspace: () => void;
  onChangeRoot: () => void;
  onAddRoot: (path: string) => Promise<void>;
  onSelectRoot: (path: string) => Promise<void>;
  onRemoveWorkspace: (id: string) => void;
  onToggleAutoTag: (id: string, enabled: boolean) => void;
  onToggleAutoSort: (id: string, enabled: boolean) => void;
  onSortWorkspaceNow: (id: string) => Promise<SortWorkspaceResult>;
  onChangeOrganizationMode: (id: string, mode: WorkspaceOrganizationMode) => void;
  osIntake?: OsIntakeSnapshot;
  onUpdateOsIntakeMode?: (sourceId: string, mode: OsIntakeMode) => Promise<OsIntakeSnapshot>;
  onSweepOsIntakeNow?: (sourceId?: string | null) => Promise<OsIntakeSweepResult>;
}

export function WorkspacesPage({
  rootDir,
  roots,
  workspaces,
  activeWorkspaceId,
  onSelectWorkspace,
  onAddWorkspace,
  onChangeRoot,
  onAddRoot,
  onSelectRoot,
  onRemoveWorkspace,
  onToggleAutoTag,
  onToggleAutoSort,
  onSortWorkspaceNow,
  onChangeOrganizationMode,
  osIntake,
  onUpdateOsIntakeMode,
  onSweepOsIntakeNow,
}: WorkspacesPageProps) {
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [sortingId, setSortingId] = useState<string | null>(null);
  const [intakeBusyId, setIntakeBusyId] = useState<string | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);
  const [rootBusy, setRootBusy] = useState(false);

  const handleAddRoot = async () => {
    if (!isTauriRuntime()) return;
    const selected = await openDialog({ directory: true, multiple: false, title: "Select an existing Aterves root" });
    if (typeof selected !== "string") return;
    setRootBusy(true);
    try { await onAddRoot(selected); notifySuccess("Aterves root saved", { message: selected }); }
    catch (err) { notifyError("Could not save Aterves root", err); }
    finally { setRootBusy(false); }
  };

  const handleSelectRoot = async (path: string) => {
    if (!path || path === rootDir) return;
    setRootBusy(true);
    try { await onSelectRoot(path); notifySuccess("Active Aterves root changed", { message: path }); }
    catch (err) { notifyError("Could not switch Aterves root", err); }
    finally { setRootBusy(false); }
  };

  const handleOsIntakeSweep = async (sourceId?: string | null, label?: string) => {
    if (!onSweepOsIntakeNow || intakeBusyId) return;
    setIntakeBusyId(sourceId ?? "__all__");
    try {
      const res = await onSweepOsIntakeNow(sourceId ?? null);
      if (res.movedCount === 0) {
        notifyInfo("OS Intake sweep", {
          category: "downloads",
          source: "OS Intake",
          message: label
            ? `"${label}": No loose sortable files waiting.`
            : "No loose sortable files waiting in enabled OS Intake sources.",
        });
      } else {
        const parts: string[] = [];
        if (res.documents > 0) parts.push(`${res.documents} Doc`);
        if (res.pictures > 0) parts.push(`${res.pictures} Pic`);
        if (res.audio > 0) parts.push(`${res.audio} Audio`);
        if (res.videos > 0) parts.push(`${res.videos} Video`);
        const srcTag = label ? ` from ${label}` : "";
        const msg = `Moved ${res.movedCount} file${res.movedCount > 1 ? "s" : ""}${srcTag} → Aterves Library (${parts.join(", ")})`;
        notifySuccess("OS Intake sweep completed", {
          category: "downloads",
          source: "OS Intake",
          message: msg,
        });
      }
    } catch (err) {
      notifyError("OS Intake sweep failed", err, {
        category: "downloads",
        source: "OS Intake",
      });
    } finally {
      setIntakeBusyId(null);
    }
  };

  const handleSortNow = async (ws: WorkspaceEntry) => {
    if (sortingId) return;
    setSortingId(ws.id);
    try {
      const res = await onSortWorkspaceNow(ws.id);
      if (res.movedCount === 0) {
        notifyInfo("Nothing to sort", {
          category: "files",
          source: "Auto-Sort",
          workspaceId: ws.id,
          message: `"${ws.name}": No sortable media/documents in workspace root.`,
        });
      } else {
        const parts: string[] = [];
        if (res.documents > 0) parts.push(`${res.documents} Doc`);
        if (res.pictures > 0) parts.push(`${res.pictures} Pic`);
        if (res.audio > 0) parts.push(`${res.audio} Audio`);
        if (res.videos > 0) parts.push(`${res.videos} Video`);
        const msg = `Sorted ${res.movedCount} file${res.movedCount > 1 ? "s" : ""} from "${ws.name}" → Library (${parts.join(", ")})`;
        notifySuccess("Workspace sorted to Library", {
          category: "files",
          source: "Auto-Sort",
          workspaceId: ws.id,
          message: msg,
        });
      }
    } catch (err) {
      notifyError(`Failed to sort "${ws.name}"`, err, {
        category: "files",
        source: "Auto-Sort",
        workspaceId: ws.id,
      });
    } finally {
      setSortingId(null);
    }
  };

  const handleExportBackup = async (scope: "active" | "all", format: "json" | "zip") => {
    if (!isTauriRuntime() || backupBusy) return;
    setBackupBusy(true);
    try {
      const dateStamp = new Date().toISOString().slice(0, 10);
      const ext = format === "zip" ? "zip" : "aterves.json";
      const defaultPath = `aterves-backup-${scope === "all" ? "all" : "workspace"}-${dateStamp}.${ext}`;
      const chosen = await saveDialog({
        title: "Export Aterves Metadata Backup",
        defaultPath,
        filters:
          format === "zip"
            ? [{ name: "Aterves Backup Archive", extensions: ["zip"] }]
            : [{ name: "Aterves Backup JSON", extensions: ["json"] }],
      });
      if (!chosen) return;
      const res = await exportWorkspaceBackup(
        chosen,
        scope === "active" ? activeWorkspaceId : null,
        format
      );
      const total =
        res.counts.files +
        res.counts.notes +
        res.counts.moodboards +
        res.counts.tasks +
        res.counts.bookmarks +
        res.counts.palettes +
        res.counts.expenses;
      const msg = `Exported ${total} metadata records (${(res.sizeBytes / 1024).toFixed(1)} KB) → ${res.path.split(/[\\/]/).pop()}`;
      notifySuccess("Backup exported", {
        category: "backup",
        source: "Backup",
        message: msg,
      });
    } catch (err) {
      notifyError("Backup export failed", err, {
        category: "backup",
        source: "Backup",
      });
    } finally {
      setBackupBusy(false);
    }
  };

  const handleImportBackup = async () => {
    if (!isTauriRuntime() || backupBusy) return;
    setBackupBusy(true);
    try {
      const selected = await openDialog({
        title: "Import Aterves Metadata Backup",
        multiple: false,
        filters: [{ name: "Aterves Backup", extensions: ["json", "zip"] }],
      });
      const sourcePath = typeof selected === "string" ? selected : null;
      if (!sourcePath) return;
      const counts = await importWorkspaceBackup(sourcePath);
      const msg = `Imported: ${counts.workspaces} workspaces, ${counts.files} file tags/notes, ${counts.notes} notes, ${counts.tasks} tasks, ${counts.bookmarks} bookmarks, ${counts.palettes} palettes, ${counts.expenses} expenses.`;
      notifyInfo("Backup imported", {
        category: "backup",
        source: "Backup",
        message: msg,
      });
    } catch (err) {
      notifyError("Backup import failed", err, {
        category: "backup",
        source: "Backup",
      });
    } finally {
      setBackupBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Managed Aterves Root Card */}
      <div
        className="border rounded-[2px] p-4 flex flex-wrap items-center justify-between gap-4"
        style={{
          borderColor: "var(--rule)",
          backgroundColor: "var(--bg-surface)",
        }}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <HardDrive
              className="w-3.5 h-3.5 stroke-[1.35] shrink-0"
              style={{ color: "var(--accent)" }}
            />
            <span
              className="text-[12.5px] font-normal"
              style={{ color: "var(--ink-primary)" }}
            >
              Aterves Root
            </span>
          </div>
          <div
            className="font-mono-tech text-[10.5px] truncate mt-1"
            style={{ color: "var(--ink-muted)" }}
          >
            {rootDir || "Not configured"}
          </div>
          <div className="mt-3 flex items-center gap-2">
            <Dropdown
              variant="field"
              size="sm"
              fullWidth={false}
              mono
              className="max-w-[360px]"
              value={rootDir || ""}
              disabled={rootBusy}
              options={[
                ...(rootDir && !roots.includes(rootDir)
                  ? [{ value: rootDir, label: rootDir }]
                  : []),
                ...roots.map((path) => ({ value: path, label: path })),
              ]}
              onChange={(val) => void handleSelectRoot(val)}
            />
            <button type="button" disabled={rootBusy} onClick={() => void handleAddRoot()} className="h-8 px-3 rounded-[2px] border text-[11px] hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-50" style={{ borderColor: "var(--rule-strong)", color: "var(--ink-primary)" }}>
              Add Root
            </button>
          </div>
          <div
            className="text-[11px] font-light mt-1"
            style={{ color: "var(--ink-faint)" }}
          >
            Holds .aterves\ (DB &amp; assets), Library\ (Documents / Pictures / Audio / Videos), and Workspaces\.
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {rootDir && (
            <button
              type="button"
              onClick={() => void revealInExplorer(rootDir)}
              className="h-8 px-3 rounded-[2px] border flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{
                borderColor: "var(--rule-strong)",
                color: "var(--ink-secondary)",
              }}
            >
              <FolderOpen className="w-3.5 h-3.5 stroke-[1.3]" />
              <span>Open Root</span>
            </button>
          )}
          <button
            type="button"
            onClick={onChangeRoot}
            className="h-8 px-3 rounded-[2px] border flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{
              borderColor: "var(--rule-strong)",
              color: "var(--ink-primary)",
            }}
          >
            <span>Switch / Re-link Root</span>
          </button>
        </div>
      </div>

      {/* System Drive -> Library OS Intake */}
      {osIntake && osIntake.sources.length > 0 && onUpdateOsIntakeMode && onSweepOsIntakeNow && (
        <div
          className="border rounded-[2px] overflow-hidden"
          style={{
            borderColor: "var(--rule)",
            backgroundColor: "var(--bg-surface)",
          }}
        >
          <div
            className="px-4 py-3.5 border-b flex flex-wrap items-center justify-between gap-3"
            style={{ borderColor: "var(--rule)" }}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Inbox
                  className="w-3.5 h-3.5 stroke-[1.35] shrink-0"
                  style={{ color: "var(--accent)" }}
                />
                <span
                  className="text-[12.5px] font-normal"
                  style={{ color: "var(--ink-primary)" }}
                >
                  System Drive → Library Intake
                </span>
                {osIntake.autoActiveCount > 0 && (
                  <span
                    className="font-mono-tech text-[9.5px] px-1.5 py-0.5 rounded-[2px]"
                    style={{
                      backgroundColor: "var(--accent-soft)",
                      color: "var(--accent)",
                    }}
                  >
                    {osIntake.autoActiveCount} AUTO
                  </span>
                )}
              </div>
              <p
                className="text-[11px] font-light mt-1"
                style={{ color: "var(--ink-faint)" }}
              >
                Move loose media &amp; docs off your system drive into Aterves Library automatically or on demand. Never touches subfolders, installers, or shortcuts.
              </p>
            </div>

            <button
              type="button"
              disabled={intakeBusyId !== null}
              onClick={() => void handleOsIntakeSweep(null)}
              className="h-7 px-3 rounded-[2px] border flex items-center gap-1.5 text-[11px] font-normal hover:bg-[var(--bg-hover)] disabled:opacity-40 cursor-pointer shrink-0"
              style={{
                borderColor: "var(--rule-strong)",
                color: "var(--ink-primary)",
              }}
            >
              <ArrowRightLeft className="w-3 h-3 stroke-[1.35]" style={{ color: "var(--accent)" }} />
              <span>
                {intakeBusyId === "__all__"
                  ? "Sweeping..."
                  : `Sweep Enabled${osIntake.totalPendingEnabled > 0 ? ` (${osIntake.totalPendingEnabled})` : ""}`}
              </span>
            </button>
          </div>

          <div className="divide-y" style={{ borderColor: "var(--rule)" }}>
            {osIntake.sources.map((src) => {
              const disabled = !src.exists || src.insideAtervesRoot;
              const modes: { id: OsIntakeMode; label: string }[] = [
                { id: "off", label: "Off" },
                { id: "manual", label: "Manual" },
                { id: "auto", label: "Auto" },
              ];
              return (
                <div
                  key={src.id}
                  className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3"
                  style={{ borderColor: "var(--rule)", opacity: disabled ? 0.55 : 1 }}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span
                        className="text-[12px] font-normal"
                        style={{ color: "var(--ink-primary)" }}
                      >
                        {src.label}
                      </span>
                      {src.pendingCount > 0 && (
                        <span
                          className="font-mono-tech text-[9.5px] px-1.5 py-[1px] rounded-[2px]"
                          style={{
                            backgroundColor: "var(--bg-active)",
                            color: "var(--ink-secondary)",
                          }}
                        >
                          {src.pendingCount} waiting
                        </span>
                      )}
                      {src.insideAtervesRoot && (
                        <span
                          className="font-mono-tech text-[9.5px]"
                          style={{ color: "var(--ink-faint)" }}
                        >
                          ALREADY IN ATERVES ROOT
                        </span>
                      )}
                      {!src.exists && (
                        <span
                          className="font-mono-tech text-[9.5px]"
                          style={{ color: "var(--ink-faint)" }}
                        >
                          NOT FOUND
                        </span>
                      )}
                    </div>
                    <div
                      className="font-mono-tech text-[10px] truncate mt-0.5"
                      style={{ color: "var(--ink-faint)" }}
                      title={src.path}
                    >
                      {src.path || "—"} · {src.targetHint}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div
                      className="flex items-center border rounded-[2px] overflow-hidden"
                      style={{ borderColor: "var(--rule-strong)" }}
                    >
                      {modes.map((m) => {
                        const active = src.mode === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            disabled={disabled}
                            onClick={() => void onUpdateOsIntakeMode(src.id, m.id)}
                            className="h-6 px-2 text-[10px] font-mono-tech uppercase cursor-pointer disabled:cursor-not-allowed transition-colors"
                            style={{
                              backgroundColor: active
                                ? m.id === "auto"
                                  ? "var(--accent)"
                                  : "var(--bg-active)"
                                : "transparent",
                              color: active
                                ? m.id === "auto"
                                  ? "var(--bg-canvas)"
                                  : "var(--ink-primary)"
                                : "var(--ink-muted)",
                            }}
                          >
                            {m.label}
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      disabled={disabled || intakeBusyId !== null || src.pendingCount === 0}
                      onClick={() => void handleOsIntakeSweep(src.id, src.label)}
                      className="h-6 px-2 rounded-[2px] border text-[10px] font-mono-tech uppercase hover:bg-[var(--bg-hover)] disabled:opacity-35 cursor-pointer"
                      style={{
                        borderColor: "var(--rule)",
                        color: "var(--ink-secondary)",
                      }}
                      title={`Sweep loose files from ${src.label} into Library now`}
                    >
                      {intakeBusyId === src.id ? "..." : "Sweep"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div
            className="px-4 py-2 border-t flex items-center gap-2 text-[11px] font-light"
            style={{
              borderColor: "var(--rule)",
              backgroundColor: "var(--bg-canvas)",
              color: "var(--ink-faint)",
            }}
          >
            <ShieldCheck className="w-3.5 h-3.5 stroke-[1.35] shrink-0" style={{ color: "var(--accent)" }} />
            <span>
              Windows <strong className="font-normal">Documents</strong> is intentionally excluded from Auto-Intake so app &amp; game folders stay safe — browse it manually in <strong className="font-normal">This PC</strong>.
            </span>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between gap-4">
        <p className="text-[12px] font-light" style={{ color: "var(--ink-muted)" }}>
          Workspaces are created inside your Aterves Root. Enable AUTO-SORT on any workspace to automatically move dumped files into your shared Library by format.
        </p>

        <button
          onClick={onAddWorkspace}
          className="h-8 px-3.5 rounded-[2px] border shrink-0 flex items-center gap-2 text-[11.5px] font-normal hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
          style={{
            borderColor: "var(--rule-strong)",
            backgroundColor: "var(--bg-surface)",
            color: "var(--ink-primary)",
          }}
        >
          <FolderPlus className="w-3.5 h-3.5 stroke-[1.3]" />
          <span>New Workspace</span>
        </button>
      </div>

      {/* Workspace List */}
      <div
        className="border rounded-[2px] divide-y"
        style={{
          borderColor: "var(--rule)",
          backgroundColor: "var(--bg-surface)",
        }}
      >
        {workspaces.length === 0 ? (
          <div
            className="px-4 py-8 text-center text-[12px] font-light"
            style={{ color: "var(--ink-muted)" }}
          >
            No watched folders yet.
          </div>
        ) : (
          workspaces.map((ws) => {
            const isActive = ws.id === activeWorkspaceId;
            const isConfirming = confirmId === ws.id;
            return (
              <div
                key={ws.id}
                className="px-4 py-3.5 flex items-center justify-between gap-4"
                style={{ borderColor: "var(--rule)" }}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{
                        backgroundColor: isActive
                          ? "var(--accent)"
                          : "var(--ink-faint)",
                        opacity: isActive ? 1 : 0.4,
                      }}
                    />
                    <span
                      className="text-[13px] font-normal truncate"
                      style={{ color: "var(--ink-primary)" }}
                    >
                      {ws.name}
                    </span>
                    {isActive && (
                      <span
                        className="font-mono-tech text-[9.5px] px-1.5 py-[1px] rounded-[2px]"
                        style={{
                          backgroundColor: "var(--accent-soft)",
                          color: "var(--accent)",
                        }}
                      >
                        ACTIVE
                      </span>
                    )}
                    {ws.isProjectFolder && (
                      <span
                        className="font-mono-tech text-[9px] px-1.5 py-[1px] rounded-[2px]"
                        style={{
                          backgroundColor: "var(--bg-elevated)",
                          color: "var(--ink-faint)",
                        }}
                        title="Project folder detected (.git / package.json / Cargo.toml) — auto-tag defaults to OFF"
                      >
                        PROJECT
                      </span>
                    )}
                  </div>
                  <div
                    className="font-mono-tech text-[10.5px] truncate mt-0.5 pl-3.5"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    {ws.path}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {(() => {
                    const mode: WorkspaceOrganizationMode = ws.organizationMode ?? "folder";
                    const isVirtual = mode === "virtual";
                    return (
                      <div
                        className="h-7 rounded-[2px] border flex items-center overflow-hidden"
                        style={{ borderColor: "var(--rule-strong)" }}
                        title={
                          isVirtual
                            ? "Virtual mode: folders are metadata-only in SQLite; files remain intact on disk"
                            : "Folder mode: mirrors real OS directories (recommended for code/project workspaces)"
                        }
                      >
                        <button
                          type="button"
                          onClick={() => onChangeOrganizationMode(ws.id, "folder")}
                          className="h-full px-2 flex items-center gap-1 font-mono-tech text-[9.5px] tracking-[0.06em] cursor-pointer transition-colors"
                          style={{
                            backgroundColor: !isVirtual ? "var(--bg-active)" : "transparent",
                            color: !isVirtual ? "var(--ink-primary)" : "var(--ink-faint)",
                          }}
                        >
                          <Folder className="w-2.5 h-2.5 stroke-[1.4]" />
                          <span>FOLDER</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onChangeOrganizationMode(ws.id, "virtual")}
                          className="h-full px-2 flex items-center gap-1 font-mono-tech text-[9.5px] tracking-[0.06em] border-l cursor-pointer transition-colors"
                          style={{
                            borderColor: "var(--rule)",
                            backgroundColor: isVirtual ? "var(--accent-soft)" : "transparent",
                            color: isVirtual ? "var(--accent)" : "var(--ink-faint)",
                          }}
                        >
                          <Layers className="w-2.5 h-2.5 stroke-[1.4]" />
                          <span>VIRTUAL</span>
                        </button>
                      </div>
                    );
                  })()}

                  <button
                    type="button"
                    onClick={() => onToggleAutoSort(ws.id, !ws.autoSortEnabled)}
                    className="h-7 px-2 rounded-[2px] border flex items-center gap-1 font-mono-tech text-[9.5px] tracking-[0.06em] hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                    style={{
                      borderColor: ws.autoSortEnabled ? "var(--accent)" : "var(--rule-strong)",
                      backgroundColor: ws.autoSortEnabled ? "var(--accent-soft)" : "transparent",
                      color: ws.autoSortEnabled ? "var(--accent)" : "var(--ink-muted)",
                    }}
                    title={
                      ws.autoSortEnabled
                        ? "Auto-sort ON: files dropped in this workspace root automatically move into Library (Documents / Pictures / Audio / Videos)"
                        : "Auto-sort OFF: files remain in this workspace"
                    }
                  >
                    <ArrowRightLeft className="w-2.5 h-2.5 stroke-[1.4]" />
                    <span>AUTO-SORT {ws.autoSortEnabled ? "ON" : "OFF"}</span>
                  </button>

                  <button
                    type="button"
                    disabled={sortingId !== null}
                    onClick={() => void handleSortNow(ws)}
                    className="h-7 px-2 rounded-[2px] border font-mono-tech text-[9.5px] tracking-[0.06em] hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-45"
                    style={{
                      borderColor: "var(--rule-strong)",
                      color: "var(--ink-secondary)",
                    }}
                    title="Immediately sort eligible files from this workspace root into Library"
                  >
                    {sortingId === ws.id ? "SORTING..." : "SORT NOW"}
                  </button>

                  <button
                    type="button"
                    onClick={() => onToggleAutoTag(ws.id, !ws.autoTagEnabled)}
                    className="h-7 px-2 rounded-[2px] border flex items-center gap-1 font-mono-tech text-[9.5px] tracking-[0.06em] hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                    style={{
                      borderColor: ws.autoTagEnabled ? "var(--accent)" : "var(--rule-strong)",
                      backgroundColor: ws.autoTagEnabled ? "var(--accent-soft)" : "transparent",
                      color: ws.autoTagEnabled ? "var(--accent)" : "var(--ink-muted)",
                    }}
                    title={
                      ws.autoTagEnabled
                        ? "Background AI auto-tagging is ON for untagged files in this workspace"
                        : "Background AI auto-tagging is OFF for this workspace"
                    }
                  >
                    <Sparkles className="w-2.5 h-2.5 stroke-[1.4]" />
                    <span>AUTO-TAG {ws.autoTagEnabled ? "ON" : "OFF"}</span>
                  </button>

                  {!isActive && (
                    <button
                      onClick={() => onSelectWorkspace(ws.id)}
                      className="h-7 px-2.5 rounded-[2px] border text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
                      style={{
                        borderColor: "var(--rule-strong)",
                        color: "var(--ink-secondary)",
                      }}
                    >
                      Switch
                    </button>
                  )}

                  {isConfirming ? (
                    <button
                      onClick={() => {
                        onRemoveWorkspace(ws.id);
                        setConfirmId(null);
                      }}
                      className="h-7 px-2.5 rounded-[2px] flex items-center gap-1 text-[11px] font-normal cursor-pointer"
                      style={{
                        backgroundColor: "var(--accent)",
                        color: "var(--accent-ink)",
                      }}
                    >
                      <Check className="w-3 h-3 stroke-[1.5]" />
                      <span>Confirm</span>
                    </button>
                  ) : (
                    <button
                      onClick={() => setConfirmId(ws.id)}
                      className="w-7 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                      style={{ color: "var(--ink-muted)" }}
                      title="Unwatch folder (files on disk are untouched)"
                    >
                      <Trash2 className="w-3.5 h-3.5 stroke-[1.3]" />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Portable Workspace Metadata Export / Backup */}
      <div
        className="border rounded-[2px] p-4 space-y-3"
        style={{
          borderColor: "var(--rule)",
          backgroundColor: "var(--bg-surface)",
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[12.5px] font-normal" style={{ color: "var(--ink-primary)" }}>
              Workspace Metadata Backup &amp; Restore
            </div>
            <div className="text-[11px] font-light mt-0.5" style={{ color: "var(--ink-muted)" }}>
              Export or import SQLite metadata (file tags/notes, Notes, Moodboards, YouTube, Tasks, Swatches, Bookmarks, Focus &amp; Ledger) as portable .aterves.json or .zip.
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={backupBusy}
            onClick={() => void handleExportBackup("all", "zip")}
            className="h-8 px-3 rounded-[2px] border flex items-center gap-1.5 text-[11.5px] hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-50"
            style={{ borderColor: "var(--rule-strong)", color: "var(--ink-primary)" }}
          >
            <Download className="w-3.5 h-3.5 stroke-[1.35]" />
            <span>Export All (.zip)</span>
          </button>
          <button
            type="button"
            disabled={backupBusy}
            onClick={() => void handleExportBackup("active", "json")}
            className="h-8 px-3 rounded-[2px] border flex items-center gap-1.5 text-[11.5px] hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-50"
            style={{ borderColor: "var(--rule-strong)", color: "var(--ink-secondary)" }}
          >
            <Download className="w-3.5 h-3.5 stroke-[1.35]" />
            <span>Export Active (.aterves.json)</span>
          </button>
          <button
            type="button"
            disabled={backupBusy}
            onClick={() => void handleImportBackup()}
            className="h-8 px-3 rounded-[2px] border flex items-center gap-1.5 text-[11.5px] hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-50"
            style={{
              borderColor: "var(--accent)",
              backgroundColor: "var(--accent-soft)",
              color: "var(--accent)",
            }}
          >
            <Upload className="w-3.5 h-3.5 stroke-[1.35]" />
            <span>Import Backup…</span>
          </button>
        </div>
      </div>
    </div>
  );
}
