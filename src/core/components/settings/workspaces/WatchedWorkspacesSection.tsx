import { useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Folder,
  FolderPlus,
  Layers,
  Trash2,
} from "lucide-react";
import { notifyError, notifyInfo, notifySuccess } from "../../../notifications";
import type { WorkspaceEntry, WorkspaceOrganizationMode } from "../../../types";
import type { SortWorkspaceResult } from "../../../../modules/library/api";
import {
  SettingSection,
  SettingSegment,
  SettingSwitch,
  StatusDot,
} from "../SettingsPrimitives";
import {
  formatSortBreakdown,
  getWorkspaceSummaryFlags,
} from "./workspaceHelpers";

interface WatchedWorkspacesSectionProps {
  workspaces: WorkspaceEntry[];
  activeWorkspaceId: string;
  onSelectWorkspace: (id: string) => void;
  onAddWorkspace: () => void;
  onRemoveWorkspace: (id: string) => void;
  onToggleAutoTag: (id: string, enabled: boolean) => void;
  onToggleAutoSort: (id: string, enabled: boolean) => void;
  onSortWorkspaceNow: (id: string) => Promise<SortWorkspaceResult>;
  onChangeOrganizationMode: (
    id: string,
    mode: WorkspaceOrganizationMode
  ) => void;
}

export function WatchedWorkspacesSection({
  workspaces,
  activeWorkspaceId,
  onSelectWorkspace,
  onAddWorkspace,
  onRemoveWorkspace,
  onToggleAutoTag,
  onToggleAutoSort,
  onSortWorkspaceNow,
  onChangeOrganizationMode,
}: WatchedWorkspacesSectionProps) {
  const [expandedId, setExpandedId] = useState<string | null>(
    activeWorkspaceId || null
  );
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [sortingId, setSortingId] = useState<string | null>(null);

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
        const breakdown = formatSortBreakdown(res);
        const msg = `Sorted ${res.movedCount} file${
          res.movedCount > 1 ? "s" : ""
        } from "${ws.name}" → Library (${breakdown})`;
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

  return (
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
          const summaryFlags = getWorkspaceSummaryFlags(ws);

          return (
            <div key={ws.id}>
              {/* Primary Workspace Row */}
              <div
                role="button"
                tabIndex={0}
                onClick={() => setExpandedId(isExpanded ? null : ws.id)}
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
                      {isActive && <StatusDot tone="accent" label="Active" />}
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
                      onChange={(next) => onChangeOrganizationMode(ws.id, next)}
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
                        Automatically move dropped media &amp; docs into your
                        shared Library by format.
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
                        Automatically tag untagged documents and images in this
                        workspace.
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
  );
}
