import type { Dictionary } from "../i18n";
import { dispatchModuleAction, getContextActionsFor } from "../registry";
import { notify, notifyError } from "../notifications";
import type {
  ModuleRuntimeContext,
  WorkspaceEntry,
  WorkspaceItem,
} from "../types";
import { ContextMenu } from "../components/ContextMenu";
import { transferWorkspaceItem } from "../../modules/explorer/api";

export interface ShellContextMenuState {
  x: number;
  y: number;
  item: WorkspaceItem | null;
}

interface ShellContextMenuProps {
  t: Dictionary;
  state: ShellContextMenuState;
  activeWorkspace: WorkspaceEntry | undefined;
  activeWorkspaceId: string;
  workspaces: WorkspaceEntry[];
  items: WorkspaceItem[];
  selectedIds: string[];
  moduleCtx: ModuleRuntimeContext;
  onClose: () => void;
}

export function ShellContextMenu({
  t,
  state,
  activeWorkspace,
  activeWorkspaceId,
  workspaces,
  items,
  selectedIds,
  moduleCtx,
  onClose,
}: ShellContextMenuProps) {
  const effectiveCount = state.item
    ? selectedIds.includes(state.item.id)
      ? selectedIds.length
      : 1
    : 0;

  const baseActions = getContextActionsFor(
    state.item ? "item" : "background",
    state.item?.category,
    state.item?.ext,
    effectiveCount,
    state.item?.name,
    moduleCtx
  );

  const destinations =
    state.item && activeWorkspaceId
      ? workspaces.filter((w) => w.id !== activeWorkspaceId)
      : [];

  const actions =
    destinations.length > 0
      ? [
          ...baseActions,
          {
            id: "transfer-to-workspace",
            moduleId: "explorer",
            label: "Transfer to workspace",
            target: "item" as const,
            secondary: true,
            group: "transfer" as const,
            children: destinations.map((workspace) => ({
              id: `transfer-to-workspace:${workspace.id}`,
              moduleId: "explorer",
              label: `${workspace.name} · ${workspace.path}`,
              target: "item" as const,
              group: "transfer" as const,
            })),
          },
        ]
      : baseActions;

  return (
    <ContextMenu
      t={t}
      x={state.x}
      y={state.y}
      item={state.item}
      actions={actions}
      onClose={onClose}
      onAction={(action, item) => {
        if (action.id.startsWith("transfer-to-workspace:")) {
          const destinationId = action.id.slice("transfer-to-workspace:".length);
          const destination = workspaces.find((w) => w.id === destinationId);
          const selected =
            item && selectedIds.includes(item.id) && selectedIds.length > 1
              ? items.filter((candidate) => selectedIds.includes(candidate.id))
              : item
              ? [item]
              : [];
          onClose();
          if (!activeWorkspace || !destination || selected.length === 0) return;

          void (async () => {
            let moved = 0;
            const errors: string[] = [];
            for (const candidate of selected) {
              try {
                await transferWorkspaceItem(
                  activeWorkspace.id,
                  candidate.relPath,
                  destination.id
                );
                moved += 1;
              } catch (error) {
                errors.push(`${candidate.name}: ${String(error)}`);
              }
            }
            await moduleCtx.refreshWorkspace();
            if (moved > 0) {
              notify({
                title: `Transferred ${moved} item${moved === 1 ? "" : "s"}`,
                message: `Moved to ${destination.name}${
                  errors.length ? `; ${errors.length} failed` : ""
                }`,
                category: "files",
                source: "Explorer",
                workspaceId: activeWorkspace.id,
              });
            }
            if (errors.length > 0) {
              notifyError("Some items could not be transferred", errors.join("\n"), {
                category: "files",
                source: "Explorer",
                workspaceId: activeWorkspace.id,
              });
            }
          })();
          return;
        }
        dispatchModuleAction(action, item, moduleCtx);
      }}
    />
  );
}
