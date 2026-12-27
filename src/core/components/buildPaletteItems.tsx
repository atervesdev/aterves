import { dictionaries } from "../i18n";
import type { PaletteItem } from "./CommandPalette";
import {
  buildFileItems,
  buildFolderItems,
  buildSelectionItems,
} from "./palette/fileItems";
import { buildNavigationItems } from "./palette/navigationItems";
import {
  buildPluginCommandItems,
  buildPluginTabItems,
} from "./palette/pluginItems";
import {
  buildAppearanceItems,
  buildSettingsPageAndUpdateItems,
} from "./palette/settingsItems";
import type { BuildPaletteParams, PaletteBuilderContext } from "./palette/types";
import {
  buildWorkspacePrimaryCommands,
  buildWorkspaceSecondaryCommands,
  buildWorkspaceSwitcherItems,
} from "./palette/workspaceItems";

export type { BuildPaletteParams };

export function buildPaletteItems(p: BuildPaletteParams): PaletteItem[] {
  const otherDict = dictionaries[p.locale === "en" ? "ja" : "en"];
  const inWorkspace = p.screen === "workspace" && Boolean(p.activeWorkspace);
  const inExplorer =
    inWorkspace &&
    !p.homeOpen &&
    !p.ashtrayOpen &&
    !p.notesOpen &&
    !p.moduleCtx.activePluginId &&
    !p.editingItemId;

  const ctx: PaletteBuilderContext = {
    p,
    otherDict,
    inWorkspace,
    inExplorer,
  };

  const result: PaletteItem[] = [
    ...buildSelectionItems(ctx),
    ...buildWorkspacePrimaryCommands(ctx),
    ...buildPluginCommandItems(ctx),
    ...buildWorkspaceSecondaryCommands(ctx),
    ...buildNavigationItems(ctx),
    ...buildSettingsPageAndUpdateItems(ctx),
    ...buildWorkspaceSwitcherItems(ctx),
    ...buildFolderItems(ctx),
    ...buildFileItems(ctx),
    ...buildAppearanceItems(ctx),
  ];

  result.push(...buildPluginTabItems(ctx, result));

  return result;
}
