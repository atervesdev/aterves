import { useEffect, useState } from "react";
import {
  open as openDialog,
  save as saveDialog,
} from "@tauri-apps/plugin-dialog";
import {
  ArrowRightLeft,
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  Folder,
  FolderOpen,
  FolderPlus,
  Layers,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import type { Dictionary } from "../../i18n";
import { isTauriRuntime } from "../../ipc";
import { Dropdown } from "../../ui";
import { notifyError, notifyInfo, notifySuccess } from "../../notifications";
import type { WorkspaceEntry, WorkspaceOrganizationMode } from "../../types";
import {
  exportWorkspaceBackup,
  importWorkspaceBackup,
} from "../../../modules/workspaces/backupApi";
import { revealInExplorer } from "../../../modules/explorer/api";
import type {
  OsIntakeMode,
  OsIntakeSnapshot,
  OsIntakeSweepResult,
  SortWorkspaceResult,
} from "../../../modules/library/api";
import type { RequestedSubTab } from "../SettingsView";
import {
  SettingRow,
  SettingSection,
  SettingSegment,
  SettingsSubTabs,
  SettingSwitch,
  StatusDot,
} from "./SettingsPrimitives";

type WorkspacesSubTab = "folders" | "intake" | "backup";

interface WorkspacesPageProps {
  t: Dictionary;
  requestedSubTab?: RequestedSubTab;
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
  onChangeOrganizationMode: (
    id: string,
    mode: WorkspaceOrganizationMode
  ) => void;
  osIntake?: OsIntakeSnapshot;
  onUpdateOsIntakeMode?: (
    sourceId: string,
    mode: OsIntakeMode
  ) => Promise<OsIntakeSnapshot>;
  onSweepOsIntakeNow?: (
    sourceId?: string | null
  ) => Promise<OsIntakeSweepResult>;
}

export function WorkspacesPage({
  requestedSubTab,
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
  const [subTab, setSubTab] = useState<WorkspacesSubTab>("folders");
  const [expandedId, setExpandedId] = useState<string | null>(
    activeWorkspaceId || null
  );
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [sortingId, setSortingId] = useState<string | null>(null);
  const [intakeBusyId, setIntakeBusyId] = useState<string | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);
  const [rootBusy, setRootBusy] = useState(false);

  useEffect(() => {
    if (
      requestedSubTab?.tab === "folders" ||
      requestedSubTab?.tab === "intake" ||
      requestedSubTab?.tab === "backup"
    ) {
      setSubTab(requestedSubTab.tab);
    }
  }, [requestedSubTab]);

  const handleAddRoot = async () => {
    if (!isTauriRuntime()) return;
    const selected = await openDialog({
      directory: true,
      multiple: false,
      title: "Select an existing Aterves root",
    });
    if (typeof selected !== "string") return;
    setRootBusy(true);
    try {
      await onAddRoot(selected);
      notifySuccess("Aterves root saved", { message: selected });
    } catch (err) {
      notifyError("Could not save Aterves root", err);
    } finally {
      setRootBusy(false);
    }
  };

  const handleSelectRoot = async (path: string) => {
    if (!path || path === rootDir) return;
    setRootBusy(true);
    try {
      await onSelectRoot(path);
      notifySuccess("Active Aterves root changed", { message: path });
    } catch (err) {
      notifyError("Could not switch Aterves root", err);
    } finally {
      setRootBusy(false);
    }
  };

  const handleOsIntakeSweep = async (
    sourceId?: string | null,
    label?: string
  ) => {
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
        const msg = `Moved ${res.movedCount} file${
          res.movedCount > 1 ? "s" : ""
        }${srcTag} → Aterves Library (${parts.join(", ")})`;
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
        const msg = `Sorted ${res.movedCount} file${
          res.movedCount > 1 ? "s" : ""
        } from "${ws.name}" → Library (${parts.join(", ")})`;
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

  const handleExportBackup = async (
    scope: "active" | "all",
    format: "json" | "zip"
  ) => {
    if (!isTauriRuntime() || backupBusy) return;
    setBackupBusy(true);
    try {
      const dateStamp = new Date().toISOString().slice(0, 10);
      const ext = format === "zip" ? "zip" : "aterves.json";
      const defaultPath = `aterves-backup-${
        scope === "all" ? "all" : "workspace"
      }-${dateStamp}.${ext}`;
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
      const msg = `Exported ${total} metadata records (${(
        res.sizeBytes / 1024
      ).toFixed(1)} KB) → ${res.path.split(/[\\/]/).pop()}`;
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

  const pendingIntakeCount =
    osIntake && osIntake.totalPendingEnabled > 0
      ? osIntake.totalPendingEnabled
      : undefined;

  return (
    <div>
      <SettingsSubTabs<WorkspacesSubTab>
        activeTab={subTab}
        onChange={setSubTab}
        tabs={[
          { id: "folders", label: "Folders", count: workspaces.length },
          {
            id: "intake",
            label: "Root & Intake",
            count: pendingIntakeCount,
          },
          { id: "backup", label: "Backup" },
        ]}
      />

      {subTab === "folders" && (
        <SettingSection
          title="Watched Workspaces"
          description="Click a workspace to configure folder mode, auto-sort to Library, or background AI tagging."
          action={
            <button
              type="button"
              onClick={onAddWorkspace}
              className="h-7 px-3 border flex items-center gap-1.5 text-[11.5px] font-normal hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
              style={{
                borderRadius: "var(--ui-radius, 2px)",
                borderColor: "var(--rule-strong)",
                backgroundColor: "var(--bg-surface)",
                color: "var(--ink-primary)",
              }}
            >
              <FolderPlus className="w-3.5 h-3.5 stroke-[1.35]" />
              <span>New Workspace</span>
            </button>
          }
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
              const isExpanded = expandedId === ws.id;
              const isConfirming = confirmId === ws.id;
              const mode: WorkspaceOrganizationMode =
                ws.organizationMode ?? "folder";
              const isVirtual = mode === "virtual";

              const summaryFlags: string[] = [];
              if (isVirtual) summaryFlags.push("Virtual");
              if (ws.autoSortEnabled) summaryFlags.push("Auto-Sort");
              if (ws.autoTagEnabled) summaryFlags.push("Auto-Tag");

              return (
                <div key={ws.id}>
                  {/* Primary Workspace Row */}
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() =>
                      setExpandedId(isExpanded ? null : ws.id)
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setExpandedId(isExpanded ? null : ws.id);
                      }
                    }}
                    className="px-4 py-3 flex items-center justify-between gap-4 hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                  >
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <span
                        className="mt-1 shrink-0"
                        style={{ color: "var(--ink-faint)" }}
                      >
                        {isExpanded ? (
                          <ChevronDown className="w-3.5 h-3.5 stroke-[1.4]" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 stroke-[1.4]" />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className="text-[12.5px] font-normal truncate"
                            style={{ color: "var(--ink-primary)" }}
                          >
                            {ws.name}
                          </span>
                          {isActive && (
                            <StatusDot tone="accent" label="Active" />
                          )}
                          {ws.isProjectFolder && (
                            <span
                              className="text-[10.5px] font-light"
                              style={{ color: "var(--ink-faint)" }}
                              title="Project folder detected (.git / package.json / Cargo.toml) — auto-tag defaults to OFF"
                            >
                              · Project
                            </span>
                          )}
                          {!isExpanded && summaryFlags.length > 0 && (
                            <span
                              className="text-[10.5px] font-light"
                              style={{ color: "var(--ink-muted)" }}
                            >
                              · {summaryFlags.join(" · ")}
                            </span>
                          )}
                        </div>
                        <div
                          className="font-mono-tech text-[10.5px] truncate mt-0.5"
                          style={{ color: "var(--ink-faint)" }}
                        >
                          {ws.path}
                        </div>
                      </div>
                    </div>

                    <div
                      className="flex items-center gap-1.5 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {!isActive && (
                        <button
                          type="button"
                          onClick={() => onSelectWorkspace(ws.id)}
                          className="h-7 px-2.5 border text-[11px] font-light hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
                          style={{
                            borderRadius: "var(--ui-radius, 2px)",
                            borderColor: "var(--rule-strong)",
                            color: "var(--ink-secondary)",
                          }}
                        >
                          Switch
                        </button>
                      )}

                      {isConfirming ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              onRemoveWorkspace(ws.id);
                              setConfirmId(null);
                            }}
                            className="h-7 px-2.5 flex items-center gap-1 text-[11px] font-normal cursor-pointer"
                            style={{
                              borderRadius: "var(--ui-radius, 2px)",
                              backgroundColor: "var(--accent)",
                              color: "var(--accent-ink)",
                            }}
                          >
                            <Check className="w-3 h-3 stroke-[1.6]" />
                            <span>Unwatch</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmId(null)}
                            className="h-7 px-2 text-[11px] font-light hover:bg-[var(--bg-elevated)] cursor-pointer"
                            style={{
                              borderRadius: "var(--ui-radius, 2px)",
                              color: "var(--ink-muted)",
                            }}
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmId(ws.id)}
                          className="w-7 h-7 flex items-center justify-center hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
                          style={{
                            borderRadius: "var(--ui-radius, 2px)",
                            color: "var(--ink-faint)",
                          }}
                          title="Unwatch folder (files on disk are untouched)"
                        >
                          <Trash2 className="w-3.5 h-3.5 stroke-[1.35]" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Expanded Workspace Configuration Drawer */}
                  {isExpanded && (
                    <div
                      className="border-t divide-y divide-[var(--rule)]"
                      style={{
                        borderColor: "var(--rule)",
                        backgroundColor: "var(--bg-canvas)",
                      }}
                    >
                      <div className="pl-10 pr-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div
                            className="text-[12px] font-normal"
                            style={{ color: "var(--ink-secondary)" }}
                          >
                            Organization mode
                          </div>
                          <div
                            className="text-[10.5px] font-light"
                            style={{ color: "var(--ink-faint)" }}
                          >
                            {isVirtual
                              ? "Virtual folders stored in SQLite; files stay intact on disk."
                              : "Mirrors real OS directories (recommended for code & projects)."}
                          </div>
                        </div>
                        <SettingSegment<WorkspaceOrganizationMode>
                          size="xs"
                          value={mode}
                          onChange={(next) =>
                            onChangeOrganizationMode(ws.id, next)
                          }
                          options={[
                            {
                              value: "folder",
                              label: (
                                <>
                                  <Folder className="w-3 h-3 stroke-[1.4]" />
                                  <span>Folder</span>
                                </>
                              ),
                            },
                            {
                              value: "virtual",
                              label: (
                                <>
                                  <Layers className="w-3 h-3 stroke-[1.4]" />
                                  <span>Virtual</span>
                                </>
                              ),
                              accentWhenActive: true,
                            },
                          ]}
                        />
                      </div>

                      <div className="pl-10 pr-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div
                            className="text-[12px] font-normal"
                            style={{ color: "var(--ink-secondary)" }}
                          >
                            Auto-sort to Library
                          </div>
                          <div
                            className="text-[10.5px] font-light"
                            style={{ color: "var(--ink-faint)" }}
                          >
                            Automatically move dropped media &amp; docs into your shared Library by format.
                          </div>
                        </div>
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            disabled={sortingId !== null}
                            onClick={() => void handleSortNow(ws)}
                            className="h-6 px-2.5 border text-[10.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-40 transition-colors"
                            style={{
                              borderRadius: "var(--ui-radius, 2px)",
                              borderColor: "var(--rule-strong)",
                              color: "var(--ink-secondary)",
                            }}
                          >
                            {sortingId === ws.id ? "Sorting…" : "Sort now"}
                          </button>
                          <SettingSwitch
                            checked={Boolean(ws.autoSortEnabled)}
                            onChange={(next) => onToggleAutoSort(ws.id, next)}
                            ariaLabel={`Auto-sort ${ws.name}`}
                          />
                        </div>
                      </div>

                      <div className="pl-10 pr-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div
                            className="text-[12px] font-normal"
                            style={{ color: "var(--ink-secondary)" }}
                          >
                            Background AI auto-tagging
                          </div>
                          <div
                            className="text-[10.5px] font-light"
                            style={{ color: "var(--ink-faint)" }}
                          >
                            Automatically tag untagged documents and images in this workspace.
                          </div>
                        </div>
                        <SettingSwitch
                          checked={Boolean(ws.autoTagEnabled)}
                          onChange={(next) => onToggleAutoTag(ws.id, next)}
                          ariaLabel={`Auto-tag ${ws.name}`}
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </SettingSection>
      )}

      {subTab === "intake" && (
        <div className="space-y-6">
          {/* Managed Aterves Root */}
          <SettingSection
            title="Aterves Root"
            description="Holds .aterves\ (DB & assets), Library\ (Documents / Pictures / Audio / Videos), and Workspaces\."
          >
            <SettingRow
              label="Active root directory"
              description={rootDir || "Not configured"}
              control={
                <div className="flex items-center gap-2">
                  <Dropdown
                    variant="field"
                    size="sm"
                    fullWidth={false}
                    mono
                    className="max-w-[260px]"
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
                  <button
                    type="button"
                    disabled={rootBusy}
                    onClick={() => void handleAddRoot()}
                    className="h-7 px-2.5 border text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-50"
                    style={{
                      borderRadius: "var(--ui-radius, 2px)",
                      borderColor: "var(--rule-strong)",
                      color: "var(--ink-primary)",
                    }}
                  >
                    Add Root
                  </button>
                </div>
              }
            />

            <SettingRow
              label="Root folder actions"
              description="Reveal the managed directory or run onboarding to re-link."
              control={
                <div className="flex items-center gap-2">
                  {rootDir && (
                    <button
                      type="button"
                      onClick={() => void revealInExplorer(rootDir)}
                      className="h-7 px-2.5 border flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
                      style={{
                        borderRadius: "var(--ui-radius, 2px)",
                        borderColor: "var(--rule-strong)",
                        color: "var(--ink-secondary)",
                      }}
                    >
                      <FolderOpen className="w-3.5 h-3.5 stroke-[1.35]" />
                      <span>Open Root</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onChangeRoot}
                    className="h-7 px-2.5 border text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
                    style={{
                      borderRadius: "var(--ui-radius, 2px)",
                      borderColor: "var(--rule-strong)",
                      color: "var(--ink-primary)",
                    }}
                  >
                    Switch / Re-link
                  </button>
                </div>
              }
            />
          </SettingSection>

          {/* System Drive -> Library Intake */}
          {osIntake &&
            osIntake.sources.length > 0 &&
            onUpdateOsIntakeMode &&
            onSweepOsIntakeNow && (
              <SettingSection
                title="System Drive → Library Intake"
                description="Move loose media & docs off your system drive into Aterves Library. Never touches subfolders, installers, or shortcuts."
                action={
                  <button
                    type="button"
                    disabled={intakeBusyId !== null}
                    onClick={() => void handleOsIntakeSweep(null)}
                    className="h-7 px-2.5 border flex items-center gap-1.5 text-[11px] font-normal hover:bg-[var(--bg-hover)] disabled:opacity-40 cursor-pointer"
                    style={{
                      borderRadius: "var(--ui-radius, 2px)",
                      borderColor: "var(--rule-strong)",
                      backgroundColor: "var(--bg-surface)",
                      color: "var(--ink-primary)",
                    }}
                  >
                    <ArrowRightLeft
                      className="w-3 h-3 stroke-[1.35]"
                      style={{ color: "var(--accent)" }}
                    />
                    <span>
                      {intakeBusyId === "__all__"
                        ? "Sweeping…"
                        : `Sweep Enabled${
                            osIntake.totalPendingEnabled > 0
                              ? ` (${osIntake.totalPendingEnabled})`
                              : ""
                          }`}
                    </span>
                  </button>
                }
                footer={
                  <div className="flex items-center gap-2">
                    <ShieldCheck
                      className="w-3.5 h-3.5 stroke-[1.35] shrink-0"
                      style={{ color: "var(--accent)" }}
                    />
                    <span>
                      Windows <strong className="font-normal">Documents</strong>{" "}
                      is intentionally excluded from Auto-Intake so app &amp;
                      game folders stay safe — browse it manually in{" "}
                      <strong className="font-normal">This PC</strong>.
                    </span>
                  </div>
                }
              >
                {osIntake.sources.map((src) => {
                  const disabled = !src.exists || src.insideAtervesRoot;
                  return (
                    <div
                      key={src.id}
                      className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3"
                      style={{ opacity: disabled ? 0.55 : 1 }}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span
                            className="text-[12.5px] font-normal"
                            style={{ color: "var(--ink-primary)" }}
                          >
                            {src.label}
                          </span>
                          {src.pendingCount > 0 && (
                            <span
                              className="font-mono-tech text-[10px]"
                              style={{ color: "var(--accent)" }}
                            >
                              {src.pendingCount} waiting
                            </span>
                          )}
                          {src.insideAtervesRoot && (
                            <span
                              className="text-[10.5px] font-light"
                              style={{ color: "var(--ink-faint)" }}
                            >
                              · Inside Aterves Root
                            </span>
                          )}
                          {!src.exists && (
                            <span
                              className="text-[10.5px] font-light"
                              style={{ color: "var(--ink-faint)" }}
                            >
                              · Not found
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
                        <SettingSegment<OsIntakeMode>
                          size="xs"
                          disabled={disabled}
                          value={src.mode}
                          onChange={(m) =>
                            void onUpdateOsIntakeMode(src.id, m)
                          }
                          options={[
                            { value: "off", label: "Off" },
                            { value: "manual", label: "Manual" },
                            {
                              value: "auto",
                              label: "Auto",
                              accentWhenActive: true,
                            },
                          ]}
                        />
                        <button
                          type="button"
                          disabled={
                            disabled ||
                            intakeBusyId !== null ||
                            src.pendingCount === 0
                          }
                          onClick={() =>
                            void handleOsIntakeSweep(src.id, src.label)
                          }
                          className="h-6 px-2.5 border text-[10.5px] font-light hover:bg-[var(--bg-hover)] disabled:opacity-35 cursor-pointer"
                          style={{
                            borderRadius: "var(--ui-radius, 2px)",
                            borderColor: "var(--rule)",
                            color: "var(--ink-secondary)",
                          }}
                          title={`Sweep loose files from ${src.label} into Library now`}
                        >
                          {intakeBusyId === src.id ? "…" : "Sweep"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </SettingSection>
            )}
        </div>
      )}

      {subTab === "backup" && (
        <SettingSection
          title="Metadata Backup & Restore"
          description="Export or import SQLite metadata (file tags/notes, Notes, Moodboards, YouTube, Tasks, Swatches, Bookmarks, Focus & Ledger) without touching media files."
        >
          <SettingRow
            label="Export all workspaces"
            description="Saves a portable .zip archive covering every workspace and module."
            control={
              <button
                type="button"
                disabled={backupBusy}
                onClick={() => void handleExportBackup("all", "zip")}
                className="h-7 px-3 border flex items-center gap-1.5 text-[11.5px] font-normal hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-50"
                style={{
                  borderRadius: "var(--ui-radius, 2px)",
                  borderColor: "var(--rule-strong)",
                  color: "var(--ink-primary)",
                }}
              >
                <Download className="w-3.5 h-3.5 stroke-[1.35]" />
                <span>Export .zip</span>
              </button>
            }
          />

          <SettingRow
            label="Export active workspace"
            description="Saves a lightweight .aterves.json snapshot for the current workspace."
            control={
              <button
                type="button"
                disabled={backupBusy}
                onClick={() => void handleExportBackup("active", "json")}
                className="h-7 px-3 border flex items-center gap-1.5 text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-50"
                style={{
                  borderRadius: "var(--ui-radius, 2px)",
                  borderColor: "var(--rule-strong)",
                  color: "var(--ink-secondary)",
                }}
              >
                <Download className="w-3.5 h-3.5 stroke-[1.35]" />
                <span>Export .json</span>
              </button>
            }
          />

          <SettingRow
            label="Import backup"
            description="Restore metadata from an existing .aterves.json or .zip backup."
            control={
              <button
                type="button"
                disabled={backupBusy}
                onClick={() => void handleImportBackup()}
                className="h-7 px-3 border flex items-center gap-1.5 text-[11.5px] font-normal hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-50"
                style={{
                  borderRadius: "var(--ui-radius, 2px)",
                  borderColor: "var(--accent)",
                  backgroundColor: "var(--accent-soft)",
                  color: "var(--accent)",
                }}
              >
                <Upload className="w-3.5 h-3.5 stroke-[1.35]" />
                <span>Import Backup…</span>
              </button>
            }
          />
        </SettingSection>
      )}
    </div>
  );
}
