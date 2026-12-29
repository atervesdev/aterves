import { useState } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { ArrowRightLeft, FolderOpen, ShieldCheck, Trash2 } from "lucide-react";
import { isTauriRuntime } from "../../../ipc";
import { notifyError, notifyInfo, notifySuccess } from "../../../notifications";
import { Dropdown } from "../../../ui";
import { revealInExplorer } from "../../../../modules/explorer/api";
import type {
  OsIntakeMode,
  OsIntakeSnapshot,
  OsIntakeSweepResult,
} from "../../../../modules/library/api";
import {
  SettingRow,
  SettingSection,
  SettingSegment,
} from "../SettingsPrimitives";
import { formatSortBreakdown } from "./workspaceHelpers";

interface RootAndIntakeSectionProps {
  rootDir: string | null;
  roots: string[];
  onChangeRoot: () => void;
  onAddRoot: (path: string) => Promise<void>;
  onSelectRoot: (path: string) => Promise<void>;
  onRemoveRoot: (path: string) => Promise<void>;
  osIntake?: OsIntakeSnapshot;
  onUpdateOsIntakeMode?: (
    sourceId: string,
    mode: OsIntakeMode
  ) => Promise<OsIntakeSnapshot>;
  onSweepOsIntakeNow?: (
    sourceId?: string | null
  ) => Promise<OsIntakeSweepResult>;
}

export function RootAndIntakeSection({
  rootDir,
  roots,
  onChangeRoot,
  onAddRoot,
  onSelectRoot,
  onRemoveRoot,
  osIntake,
  onUpdateOsIntakeMode,
  onSweepOsIntakeNow,
}: RootAndIntakeSectionProps) {
  const [rootBusy, setRootBusy] = useState(false);
  const [intakeBusyId, setIntakeBusyId] = useState<string | null>(null);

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

  const handleRemoveRoot = async (path: string) => {
    if (!path || path === rootDir) return;
    setRootBusy(true);
    try {
      await onRemoveRoot(path);
      notifySuccess("Aterves root removed", { message: path });
    } catch (err) {
      notifyError("Could not remove Aterves root", err);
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
        const breakdown = formatSortBreakdown(res);
        const srcTag = label ? ` from ${label}` : "";
        const msg = `Moved ${res.movedCount} file${
          res.movedCount > 1 ? "s" : ""
        }${srcTag} → Aterves Library (${breakdown})`;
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

  return (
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

        {roots.length > 0 && (
          <div className="px-4 py-2.5 space-y-1.5 border-t" style={{ borderColor: "var(--rule)" }}>
            <div
              className="font-mono-tech text-[9.5px] uppercase tracking-[0.12em]"
              style={{ color: "var(--ink-faint)" }}
            >
              Saved roots ({roots.length})
            </div>
            <div className="space-y-1">
              {roots.map((path) => {
                const isActiveRoot =
                  Boolean(rootDir) &&
                  rootDir!.replace(/[\\/]+$/, "").toLowerCase() ===
                    path.replace(/[\\/]+$/, "").toLowerCase();
                return (
                  <div
                    key={path}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 border rounded-[2px]"
                    style={{
                      borderColor: isActiveRoot ? "var(--accent)" : "var(--rule)",
                      backgroundColor: "var(--bg-canvas)",
                    }}
                  >
                    <span
                      className="font-mono-tech text-[10.5px] truncate min-w-0 flex-1"
                      style={{
                        color: isActiveRoot ? "var(--ink-primary)" : "var(--ink-secondary)",
                      }}
                      title={path}
                    >
                      {path}
                    </span>
                    {isActiveRoot ? (
                      <span
                        className="font-mono-tech text-[9px] uppercase tracking-[0.1em] px-1.5 py-[1px] rounded-[2px] shrink-0"
                        style={{
                          backgroundColor: "var(--accent-soft)",
                          color: "var(--accent)",
                        }}
                      >
                        Active
                      </span>
                    ) : (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={rootBusy}
                          onClick={() => void handleSelectRoot(path)}
                          className="h-6 px-2 border text-[10px] font-light hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-40"
                          style={{
                            borderRadius: "var(--ui-radius, 2px)",
                            borderColor: "var(--rule-strong)",
                            color: "var(--ink-secondary)",
                          }}
                        >
                          Switch
                        </button>
                        <button
                          type="button"
                          disabled={rootBusy}
                          onClick={() => void handleRemoveRoot(path)}
                          className="w-6 h-6 border flex items-center justify-center hover:bg-[var(--accent-soft)] cursor-pointer disabled:opacity-40"
                          style={{
                            borderRadius: "var(--ui-radius, 2px)",
                            borderColor: "var(--rule)",
                            color: "var(--accent)",
                          }}
                          title={`Remove ${path} from saved roots`}
                          aria-label={`Remove ${path}`}
                        >
                          <Trash2 className="w-3 h-3 stroke-[1.4]" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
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
                  Windows <strong className="font-normal">Documents</strong> is
                  intentionally excluded from Auto-Intake so app &amp; game
                  folders stay safe — browse it manually in{" "}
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
                      onChange={(m) => void onUpdateOsIntakeMode(src.id, m)}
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
  );
}
