export interface ExplorerFileBadge {
  label: string;
  title?: string;
  tone?: "accent" | "warning" | "muted";
}

export interface ExplorerBanner {
  id: string;
  title: string;
  badge?: string;
  subtitle?: string;
  tone?: "warning" | "info" | "accent";
  actionLabel?: string;
  actionTitle?: string;
  onAction?: () => void;
}

export interface RenderedExplorerBadge extends ExplorerFileBadge {
  pluginId: string;
}

export interface RenderedExplorerBanner extends ExplorerBanner {
  pluginId: string;
}

interface PluginDecorations {
  workspaceId: string;
  badges: Record<string, ExplorerFileBadge>;
  banner: ExplorerBanner | null;
}

const byPlugin = new Map<string, PluginDecorations>();
const listeners = new Set<() => void>();
let revision = 0;

function emit() {
  revision += 1;
  for (const fn of listeners) {
    fn();
  }
}

export function subscribeExplorerDecorations(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getExplorerDecorationsRevision(): number {
  return revision;
}

export function setPluginExplorerBadges(
  pluginId: string,
  workspaceId: string,
  badges: Record<string, ExplorerFileBadge>
): void {
  const existing = byPlugin.get(pluginId);
  byPlugin.set(pluginId, {
    workspaceId,
    badges,
    banner: existing && existing.workspaceId === workspaceId ? existing.banner : null,
  });
  emit();
}

export function setPluginExplorerBanner(
  pluginId: string,
  workspaceId: string,
  banner: ExplorerBanner | null
): void {
  const existing = byPlugin.get(pluginId);
  byPlugin.set(pluginId, {
    workspaceId,
    badges: existing && existing.workspaceId === workspaceId ? existing.badges : {},
    banner,
  });
  emit();
}

export function clearPluginExplorerDecorations(pluginId: string): void {
  if (byPlugin.delete(pluginId)) {
    emit();
  }
}

export function getExplorerBadgesForWorkspace(
  workspaceId: string
): Record<string, RenderedExplorerBadge[]> {
  const merged: Record<string, RenderedExplorerBadge[]> = {};
  for (const [pluginId, dec] of byPlugin.entries()) {
    if (dec.workspaceId !== workspaceId) continue;
    for (const [relPath, badge] of Object.entries(dec.badges)) {
      if (!merged[relPath]) merged[relPath] = [];
      merged[relPath].push({ ...badge, pluginId });
    }
  }
  return merged;
}

export function getExplorerBannersForWorkspace(
  workspaceId: string
): RenderedExplorerBanner[] {
  const out: RenderedExplorerBanner[] = [];
  for (const [pluginId, dec] of byPlugin.entries()) {
    if (dec.workspaceId !== workspaceId || !dec.banner) continue;
    out.push({ ...dec.banner, pluginId });
  }
  return out;
}
