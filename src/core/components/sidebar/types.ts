import type { ComponentType, CSSProperties } from "react";
import type { Dictionary } from "../../i18n";
import type {
  DragState,
  FolderNode,
  LibraryBucket,
  LibraryCounts,
  WorkspaceEntry,
} from "../../types";

export interface SidebarProps {
  t: Dictionary;
  bilingual: boolean;
  workspaces: WorkspaceEntry[];
  activeWorkspaceId: string;
  onSelectWorkspace: (id: string) => void;
  onAddWorkspace: () => void;
  onCloneWorkspace?: () => void;
  showGitIndicators?: boolean;
  folderTree: FolderNode[];
  activeRelDir: string;
  onNavigateDir: (relDir: string) => void;
  homeOpen: boolean;
  onOpenHome: () => void;
  thisPcOpen: boolean;
  onOpenThisPc: () => void;
  activeLibraryBucket: LibraryBucket | null;
  libraryCounts: LibraryCounts;
  libraryFolders: string[];
  onAddLibraryFolder: (name: string) => Promise<string>;
  onOpenLibraryBucket: (bucket: LibraryBucket) => void;
  vaultUnlocked: boolean;
  vpnConnected: boolean;
  ashtrayOpen: boolean;
  ashtrayCount: number;
  onOpenAshtray: () => void;
  onOpenExplorer: () => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  dragState: DragState | null;
  activePluginId?: string | null;
  onOpenPlugin?: (pluginId: string) => void;
  pluginCounts?: Record<string, number>;
}

export type CategoryId = "organize" | "tools";

export interface SidebarNavItem {
  key: string;
  active: boolean;
  count: number;
  label: string;
  onClick: () => void;
  icon: ComponentType<{ className?: string; style?: CSSProperties }>;
}

export interface LibraryNavItem extends SidebarNavItem {
  bucket: LibraryBucket;
}

export interface SidebarCategory {
  id: CategoryId;
  label: string;
  jpLabel: string;
  icon: ComponentType<{ className?: string; style?: CSSProperties }>;
  items: SidebarNavItem[];
}
