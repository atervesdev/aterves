import { useState } from "react";
import { Check, Folder, FolderOpen, Layers, Sparkles, Trash2 } from "lucide-react";
import type { Dictionary } from "../../i18n";
import type { WorkspaceEntry, WorkspaceOrganizationMode } from "../../types";

interface WorkspacesPageProps {
  t: Dictionary;
  workspaces: WorkspaceEntry[];
  activeWorkspaceId: string;
  onSelectWorkspace: (id: string) => void;
  onAddWorkspace: () => void;
  onRemoveWorkspace: (id: string) => void;
  onToggleAutoTag: (id: string, enabled: boolean) => void;
  onChangeOrganizationMode: (id: string, mode: WorkspaceOrganizationMode) => void;
}

export function WorkspacesPage({
  t,
  workspaces,
  activeWorkspaceId,
  onSelectWorkspace,
  onAddWorkspace,
  onRemoveWorkspace,
  onToggleAutoTag,
  onChangeOrganizationMode,
}: WorkspacesPageProps) {
  const [confirmId, setConfirmId] = useState<string | null>(null);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <p className="text-[12px] font-light" style={{ color: "var(--ink-muted)" }}>
          {t.onboardingNote}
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
          <FolderOpen className="w-3.5 h-3.5 stroke-[1.3]" />
          <span>{t.settingsChangeFolder}</span>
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
    </div>
  );
}
