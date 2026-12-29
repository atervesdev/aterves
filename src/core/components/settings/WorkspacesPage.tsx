import { useEffect, useState } from "react";
import type { Dictionary } from "../../i18n";
import type { WorkspaceEntry, WorkspaceOrganizationMode } from "../../types";
import type {
  OsIntakeMode,
  OsIntakeSnapshot,
  OsIntakeSweepResult,
  SortWorkspaceResult,
} from "../../../modules/library/api";
import type { RequestedSubTab } from "../SettingsView";
import { SettingsSubTabs } from "./SettingsPrimitives";
import { BackupRestoreSection } from "./workspaces/BackupRestoreSection";
import { RootAndIntakeSection } from "./workspaces/RootAndIntakeSection";
import { WatchedWorkspacesSection } from "./workspaces/WatchedWorkspacesSection";
import {
  resolveWorkspacesSubTab,
  type WorkspacesSubTab,
} from "./workspaces/workspaceHelpers";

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
  onRemoveRoot: (path: string) => Promise<void>;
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
  onRemoveRoot,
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

  useEffect(() => {
    const resolved = resolveWorkspacesSubTab(requestedSubTab?.tab);
    if (resolved) setSubTab(resolved);
  }, [requestedSubTab]);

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
        <WatchedWorkspacesSection
          workspaces={workspaces}
          activeWorkspaceId={activeWorkspaceId}
          onSelectWorkspace={onSelectWorkspace}
          onAddWorkspace={onAddWorkspace}
          onRemoveWorkspace={onRemoveWorkspace}
          onToggleAutoTag={onToggleAutoTag}
          onToggleAutoSort={onToggleAutoSort}
          onSortWorkspaceNow={onSortWorkspaceNow}
          onChangeOrganizationMode={onChangeOrganizationMode}
        />
      )}

      {subTab === "intake" && (
        <RootAndIntakeSection
          rootDir={rootDir}
          roots={roots}
          onChangeRoot={onChangeRoot}
          onAddRoot={onAddRoot}
          onSelectRoot={onSelectRoot}
          onRemoveRoot={onRemoveRoot}
          osIntake={osIntake}
          onUpdateOsIntakeMode={onUpdateOsIntakeMode}
          onSweepOsIntakeNow={onSweepOsIntakeNow}
        />
      )}

      {subTab === "backup" && (
        <BackupRestoreSection activeWorkspaceId={activeWorkspaceId} />
      )}
    </div>
  );
}
