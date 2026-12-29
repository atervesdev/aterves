import type { Dictionary, Locale } from "../i18n";
import type { CursorMode } from "../theme";
import type {
  DragState,
  ModuleRuntimeContext,
  WorkspaceEntry,
  WorkspaceItem,
  WorkspaceTab,
} from "../types";
import type { UnlinkedFileRecord } from "../../modules/explorer/api";
import type { VpnRuntimeStatus } from "../../modules/vpn";
import { getEnabledModules } from "../registry";
import { applyStagedUpdateNow, type UpdaterStoreState } from "../updater";
import { PluginErrorBoundary } from "../components/PluginErrorBoundary";
import { AtervesCursor } from "../components/AtervesCursor";
import { NewWorkspaceModal } from "../components/NewWorkspaceModal";
import { CommandPalette, type PaletteItem } from "../components/CommandPalette";
import { FileConflictModal } from "../components/FileConflictModal";
import type { PendingExplorerConflictPrompt } from "../hooks/workspace/useExplorerDirectory";
import { UnlinkedRecordsModal } from "../../modules/explorer/UnlinkedRecordsModal";
import { Button, Modal } from "../ui";
import { getDragBadgeLabel } from "./useShellDragAndDrop";

interface ShellModalsAndOverlaysProps {
  t: Dictionary;
  locale: Locale;
  bilingual: boolean;
  cursorMode: CursorMode;
  dragState: DragState | null;
  moduleCtx: ModuleRuntimeContext;
  pendingCloseTab: WorkspaceTab | null;
  onCancelCloseTab: () => void;
  onConfirmCloseTab: (tabId: string) => void;
  updateRestartModalOpen: boolean;
  updaterState: UpdaterStoreState;
  dirtyTabsForUpdate: WorkspaceTab[];
  vpnStatus: VpnRuntimeStatus | null;
  onCloseUpdateRestartModal: () => void;
  newWorkspaceModalOpen: boolean;
  rootDir: string | null;
  onCreateWorkspace: (name: string) => Promise<void>;
  onCloseNewWorkspaceModal: () => void;
  unlinkedModalOpen: boolean;
  activeWorkspace: WorkspaceEntry | undefined;
  unlinkedRecords: UnlinkedFileRecord[];
  onCloseUnlinkedModal: () => void;
  onRescanUnlinked: () => Promise<void>;
  onRelinkRecord: (
    fileId: string,
    targetWorkspaceId: string,
    targetRelPath: string,
    mergeIfExists?: boolean
  ) => Promise<void>;
  onDiscardUnlinked: (fileIds: string[]) => Promise<void>;
  paletteOpen: boolean;
  paletteItems: PaletteItem[];
  recentCommandIds: string[];
  selectedIdsCount: number;
  selectedItem: WorkspaceItem | null;
  onExecutePaletteItem: (item: PaletteItem) => void;
  onClosePalette: () => void;
  explorerConflictPrompt?: PendingExplorerConflictPrompt | null;
  onClearExplorerConflictPrompt?: () => void;
}

export function ShellModalsAndOverlays({
  t,
  locale,
  bilingual,
  cursorMode,
  dragState,
  moduleCtx,
  pendingCloseTab,
  onCancelCloseTab,
  onConfirmCloseTab,
  updateRestartModalOpen,
  updaterState,
  dirtyTabsForUpdate,
  vpnStatus,
  onCloseUpdateRestartModal,
  newWorkspaceModalOpen,
  rootDir,
  onCreateWorkspace,
  onCloseNewWorkspaceModal,
  unlinkedModalOpen,
  activeWorkspace,
  unlinkedRecords,
  onCloseUnlinkedModal,
  onRescanUnlinked,
  onRelinkRecord,
  onDiscardUnlinked,
  paletteOpen,
  paletteItems,
  recentCommandIds,
  selectedIdsCount,
  selectedItem,
  onExecutePaletteItem,
  onClosePalette,
  explorerConflictPrompt = null,
  onClearExplorerConflictPrompt,
}: ShellModalsAndOverlaysProps) {
  const dragBadgeLabel = getDragBadgeLabel(dragState, t);
  const enabledModules = getEnabledModules();

  return (
    <>
      {dragState && (
        <div
          className="fixed z-50 pointer-events-none px-3 py-1.5 border rounded-[3px] backdrop-blur-xl flex items-center gap-2.5 select-none"
          style={{
            left: dragState.x + 14,
            top: dragState.y + 12,
            backgroundColor: "var(--bg-glass)",
            borderColor:
              dragState.dropKind !== null ? "var(--accent)" : "var(--rule-strong)",
          }}
        >
          <span
            className="text-[12px] font-light max-w-[180px] truncate"
            style={{ color: "var(--ink-primary)" }}
          >
            {dragState.items.length > 1
              ? `${dragState.item.name} (+${dragState.items.length - 1})`
              : dragState.item.name}
          </span>
          <span
            className="font-mono-tech text-[9.5px] tracking-[0.12em] px-1.5 py-[1px] rounded-[2px]"
            style={{
              backgroundColor:
                dragState.dropKind !== null ? "var(--accent)" : "var(--bg-active)",
              color:
                dragState.dropKind !== null
                  ? "var(--accent-ink)"
                  : "var(--ink-muted)",
            }}
          >
            {dragBadgeLabel}
          </span>
        </div>
      )}

      {enabledModules.map((mod) =>
        mod.renderOverlay ? (
          <PluginErrorBoundary
            key={`overlay:${mod.id}`}
            pluginId={mod.id}
            pluginName={mod.name}
          >
            {mod.renderOverlay(moduleCtx)}
          </PluginErrorBoundary>
        ) : null
      )}

      {enabledModules.map((mod) =>
        mod.renderModal ? (
          <PluginErrorBoundary key={mod.id} pluginId={mod.id} pluginName={mod.name}>
            {mod.renderModal(moduleCtx)}
          </PluginErrorBoundary>
        ) : null
      )}

      {pendingCloseTab && (
        <Modal title="Unsaved Changes" size="sm" onClose={onCancelCloseTab}>
          <div className="p-5 space-y-4">
            <p
              className="text-[12.5px] font-light leading-relaxed"
              style={{ color: "var(--ink-secondary)" }}
            >
              <span style={{ color: "var(--ink-primary)" }}>
                {pendingCloseTab.item?.name ?? "This tab"}
              </span>{" "}
              has unsaved changes. Discard them and close the tab?
            </p>
            <div className="flex items-center justify-end gap-2">
              <Button variant="ghost" onClick={onCancelCloseTab}>
                {t.newFileCancel}
              </Button>
              <Button
                variant="primary"
                onClick={() => onConfirmCloseTab(pendingCloseTab.id)}
              >
                Discard &amp; Close
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {updateRestartModalOpen && (
        <Modal
          title={
            updaterState.status.release
              ? `Restart to Update (v${updaterState.status.release.version})`
              : "Restart to Update"
          }
          size="sm"
          onClose={onCloseUpdateRestartModal}
        >
          <div className="p-5 space-y-4">
            <div
              className="text-[12.5px] font-light leading-relaxed space-y-2.5"
              style={{ color: "var(--ink-secondary)" }}
            >
              <p>
                Aterves will close briefly and reopen automatically on the updated build.
              </p>
              {dirtyTabsForUpdate.length > 0 && (
                <div
                  className="p-2.5 border text-[11.5px] space-y-1"
                  style={{
                    borderRadius: "var(--ui-radius, 2px)",
                    borderColor: "var(--accent)",
                    backgroundColor: "var(--bg-canvas)",
                  }}
                >
                  <div
                    className="font-mono-tech text-[10px] uppercase tracking-[0.08em]"
                    style={{ color: "var(--accent)" }}
                  >
                    Unsaved tabs ({dirtyTabsForUpdate.length})
                  </div>
                  <div className="truncate" style={{ color: "var(--ink-primary)" }}>
                    {dirtyTabsForUpdate
                      .map((tab) => tab.item?.name ?? "Untitled tab")
                      .slice(0, 4)
                      .join(", ")}
                    {dirtyTabsForUpdate.length > 4
                      ? ` +${dirtyTabsForUpdate.length - 4} more`
                      : ""}
                  </div>
                </div>
              )}
              {vpnStatus?.connectionState === "connected" && (
                <div
                  className="p-2.5 border text-[11.5px]"
                  style={{
                    borderRadius: "var(--ui-radius, 2px)",
                    borderColor: "var(--rule-strong)",
                    backgroundColor: "var(--bg-canvas)",
                    color: "var(--ink-primary)",
                  }}
                >
                  WireGuard VPN is currently active — your tunnel remains managed by the
                  Windows service, though monitoring will briefly reconnect after restart.
                </div>
              )}
            </div>
            <div className="flex items-center justify-end gap-2">
              <Button variant="ghost" onClick={onCloseUpdateRestartModal}>
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={() => {
                  onCloseUpdateRestartModal();
                  void applyStagedUpdateNow(true);
                }}
              >
                Restart &amp; Update
              </Button>
            </div>
          </div>
        </Modal>
      )}

      <AtervesCursor
        mode={cursorMode}
        overrideCursor={dragState ? (dragState.copyMode ? "copy" : "grabbing") : null}
      />

      {newWorkspaceModalOpen && (
        <NewWorkspaceModal
          rootDir={rootDir}
          onCreate={onCreateWorkspace}
          onClose={onCloseNewWorkspaceModal}
        />
      )}

      {unlinkedModalOpen && activeWorkspace && (
        <UnlinkedRecordsModal
          workspaceId={activeWorkspace.id}
          workspaceName={activeWorkspace.name}
          records={unlinkedRecords}
          onClose={onCloseUnlinkedModal}
          onRescan={onRescanUnlinked}
          onRelink={onRelinkRecord}
          onDiscard={onDiscardUnlinked}
        />
      )}

      {paletteOpen && (
        <CommandPalette
          t={t}
          locale={locale}
          bilingual={bilingual}
          items={paletteItems}
          recentIds={recentCommandIds}
          selectionLabel={
            selectedIdsCount > 1 && selectedItem
              ? `${selectedItem.name} (+${selectedIdsCount - 1})`
              : selectedItem?.name ?? null
          }
          onExecute={onExecutePaletteItem}
          onClose={onClosePalette}
        />
      )}
      {explorerConflictPrompt && (
        <FileConflictModal
          existingName={explorerConflictPrompt.existingName}
          suggestedName={explorerConflictPrompt.suggestedName}
          targetLabel={explorerConflictPrompt.targetLabel}
          remainingCount={explorerConflictPrompt.remainingCount}
          onResolve={(choice, applyToAll) => {
            const { resolve } = explorerConflictPrompt;
            onClearExplorerConflictPrompt?.();
            resolve({ choice, applyToAll });
          }}
          onCancel={() => {
            const { resolve } = explorerConflictPrompt;
            onClearExplorerConflictPrompt?.();
            resolve(null);
          }}
        />
      )}
    </>
  );
}
