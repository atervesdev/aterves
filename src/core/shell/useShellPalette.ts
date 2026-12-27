import { useCallback, useMemo, useState } from "react";
import type { Dictionary } from "../i18n";
import type { ModuleRuntimeContext } from "../types";
import type { PaletteItem } from "../components/CommandPalette";
import { buildPaletteItems } from "../components/buildPaletteItems";
import type { usePreferences } from "../hooks/usePreferences";
import type { useWorkspace } from "../hooks/useWorkspace";
import type { useVaultBridge } from "./useVaultBridge";
import type { useVpnBridge } from "./useVpnBridge";
import type { useShellNavigation } from "./useShellNavigation";
import type { UpdaterStoreState } from "../updater";

interface UseShellPaletteOptions {
  screen: "onboarding" | "workspace" | "settings";
  t: Dictionary;
  prefs: ReturnType<typeof usePreferences>;
  ws: ReturnType<typeof useWorkspace>;
  vault: ReturnType<typeof useVaultBridge>;
  vpn: ReturnType<typeof useVpnBridge>;
  nav: ReturnType<typeof useShellNavigation>;
  updaterState: UpdaterStoreState;
  homeOpen: boolean;
  ashtrayOpen: boolean;
  notesOpen: boolean;
  aiOpen: boolean;
  thisPcOpen: boolean;
  vaultOpen: boolean;
  editingItemId: string | null;
  moduleCtx: ModuleRuntimeContext;
  onAddWorkspace: () => void;
}

export function useShellPalette({
  screen,
  t,
  prefs,
  ws,
  vault,
  vpn,
  nav,
  updaterState,
  homeOpen,
  ashtrayOpen,
  notesOpen,
  aiOpen,
  thisPcOpen,
  vaultOpen,
  editingItemId,
  moduleCtx,
  onAddWorkspace,
}: UseShellPaletteOptions) {
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [recentCommandIds, setRecentCommandIds] = useState<string[]>([]);

  const paletteItems = useMemo(() => {
    if (!paletteOpen) return [];
    return buildPaletteItems({
      screen,
      t,
      locale: prefs.locale,
      bilingual: prefs.bilingual,
      theme: prefs.theme,
      accent: prefs.accent,
      fontSize: prefs.fontSize,
      cursorMode: prefs.cursorMode,
      inspectorOpen: prefs.inspectorOpen,
      workspaces: ws.workspaces,
      activeWorkspace: ws.activeWorkspace,
      activeRelDir: ws.activeRelDir,
      folderTree: ws.folderTree,
      items: ws.items,
      selectedItem: ws.selectedItem,
      selectedCount: ws.selectedIds.length,
      homeOpen,
      ashtrayOpen,
      ashtrayCount: ws.ashtrayItems.length,
      notesOpen,
      notesCount: ws.notes.length,
      aiOpen,
      aiCount: ws.aiChats.length,
      vaultOpen,
      vaultUnlocked: Boolean(vault.vaultStatus?.unlocked),
      onOpenVault: nav.openVault,
      onLockVault: vault.lockVault,
      thisPcOpen,
      onOpenThisPc: nav.openThisPc,
      onSweepOsIntake: () => void ws.sweepOsIntakeNow(),
      osIntakePendingCount: ws.osIntake.totalPendingEnabled,
      libraryCounts: ws.libraryCounts,
      editingItemId,
      moduleCtx,
      onSelectWorkspace: ws.selectWorkspace,
      onAddWorkspace,
      onNavigateDir: nav.navigateToDir,
      onNavigateUp: nav.navigateUp,
      onOpenHome: nav.openHome,
      onOpenExplorer: nav.openExplorer,
      onOpenAshtray: nav.openAshtray,
      onOpenNotes: () => nav.openNotes(),
      onOpenAi: () => nav.openAi(),
      onOpenLibraryBucket: nav.openLibraryBucket,
      vpnConnected: vpn.vpnStatus?.connectionState === "connected",
      onOpenVpn: nav.openVpn,
      onDisconnectVpn: vpn.disconnectVpn,
      onOpenSettings: nav.openSettings,
      onEmptyAshtray: () => void ws.emptyAshtray(),
      onRefreshWorkspace: () => void ws.refreshCurrent(),
      onOpenItem: nav.openItem,
      onToggleInspector: prefs.toggleInspector,
      onThemeChange: prefs.setThemePersisted,
      onAccentChange: prefs.setAccentPersisted,
      onFontSizeChange: prefs.setFontSizePersisted,
      onCursorModeChange: prefs.setCursorModePersisted,
      onLocaleChange: prefs.setLocalePersisted,
      onBilingualChange: prefs.setBilingualPersisted,
    });
  }, [
    paletteOpen,
    screen,
    t,
    prefs,
    ws,
    homeOpen,
    ashtrayOpen,
    notesOpen,
    aiOpen,
    thisPcOpen,
    vaultOpen,
    vault.vaultStatus?.unlocked,
    vault.lockVault,
    editingItemId,
    moduleCtx,
    nav,
    onAddWorkspace,
    vpn.vpnStatus?.connectionState,
    vpn.disconnectVpn,
    updaterState.status.phase,
    updaterState.status.release?.version,
  ]);

  const handleExecutePaletteItem = useCallback((item: PaletteItem) => {
    setPaletteOpen(false);
    setRecentCommandIds((prev) =>
      [item.id, ...prev.filter((id) => id !== item.id)].slice(0, 5)
    );
    item.run();
  }, []);

  return {
    paletteOpen,
    setPaletteOpen,
    paletteItems,
    recentCommandIds,
    handleExecutePaletteItem,
  };
}
