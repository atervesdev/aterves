import type {
  AtelierModule,
  ContextAction,
  FileCategory,
  ModuleRuntimeContext,
  ModuleStatusBarItem,
  ModuleTitleBarAction,
  QuickAction,
  WorkspaceItem,
} from "./types";

const registeredModules: AtelierModule[] = [];
const disabledModuleIds = new Set<string>();
const listeners = new Set<() => void>();
let snapshot: readonly AtelierModule[] = [];

function notifyListeners(): void {
  snapshot = [...registeredModules].sort(
    (a, b) => (a.order ?? 999) - (b.order ?? 999)
  );
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeModules(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getModulesSnapshot(): readonly AtelierModule[] {
  return snapshot;
}

export function hydrateDisabledModules(ids: string[]): void {
  disabledModuleIds.clear();
  for (const id of ids) {
    disabledModuleIds.add(id);
  }
  let changed = false;
  for (const mod of registeredModules) {
    if (mod.core) continue;
    const shouldEnable = !disabledModuleIds.has(mod.id);
    if (mod.enabled !== shouldEnable) {
      mod.enabled = shouldEnable;
      changed = true;
    }
  }
  if (changed) notifyListeners();
}

export function getDisabledModuleIds(): string[] {
  return Array.from(disabledModuleIds);
}

export function setModuleEnabled(
  id: string,
  enabled: boolean,
  ctx?: ModuleRuntimeContext
): void {
  const mod = registeredModules.find((m) => m.id === id);
  if (!mod || mod.core) return;
  if (enabled) {
    disabledModuleIds.delete(id);
  } else {
    disabledModuleIds.add(id);
  }
  if (mod.enabled === enabled) return;
  mod.enabled = enabled;
  if (enabled) {
    void Promise.resolve(mod.onActivate?.(ctx)).catch((err) => {
      console.error(`[plugin:${mod.id}] onActivate failed:`, err);
    });
  } else {
    void Promise.resolve(mod.onDeactivate?.()).catch((err) => {
      console.error(`[plugin:${mod.id}] onDeactivate failed:`, err);
    });
  }
  notifyListeners();
}

export function registerModule(mod: AtelierModule): void {
  const effectiveEnabled = mod.core ? true : !disabledModuleIds.has(mod.id) && mod.enabled;
  const normalized: AtelierModule = { ...mod, enabled: effectiveEnabled };
  const existingIdx = registeredModules.findIndex((m) => m.id === mod.id);
  if (existingIdx >= 0) {
    registeredModules[existingIdx] = normalized;
  } else {
    registeredModules.push(normalized);
  }
  notifyListeners();
}

export function unregisterModule(id: string): void {
  const idx = registeredModules.findIndex((m) => m.id === id);
  if (idx < 0) return;
  const [removed] = registeredModules.splice(idx, 1);
  if (removed?.enabled) {
    void Promise.resolve(removed.onDeactivate?.()).catch((err) => {
      console.error(`[plugin:${removed.id}] onDeactivate failed:`, err);
    });
  }
  notifyListeners();
}

export function registerModules(mods: AtelierModule[]): void {
  for (const mod of mods) {
    const effectiveEnabled = mod.core ? true : !disabledModuleIds.has(mod.id) && mod.enabled;
    const normalized: AtelierModule = { ...mod, enabled: effectiveEnabled };
    const existingIdx = registeredModules.findIndex((m) => m.id === mod.id);
    if (existingIdx >= 0) {
      registeredModules[existingIdx] = normalized;
    } else {
      registeredModules.push(normalized);
    }
  }
  notifyListeners();
}

export function getModules(): AtelierModule[] {
  return [...snapshot];
}

export function getEnabledModules(): AtelierModule[] {
  return snapshot.filter((m) => m.enabled);
}

export function getModuleById(id: string): AtelierModule | undefined {
  return registeredModules.find((m) => m.id === id);
}

export function isModuleEnabled(id: string): boolean {
  const mod = registeredModules.find((m) => m.id === id);
  return Boolean(mod?.enabled);
}

export function getOptionalModuleIds(): string[] {
  return registeredModules.filter((m) => !m.core).map((m) => m.id);
}

const GROUP_ORDER: Record<ContextAction["group"], number> = {
  core: 0,
  create: 1,
  transfer: 2,
  media: 3,
  metadata: 4,
  danger: 5,
};

function filterTree(
  nodes: ContextAction[],
  target: "item" | "background",
  category?: FileCategory,
  ext?: string,
  selectedCount = 1,
  fileName?: string
): ContextAction[] {
  const extLower = ext?.toLowerCase();
  const result: ContextAction[] = [];
  for (const node of nodes) {
    const nodeTarget = node.target ?? "both";
    if (nodeTarget !== "both" && nodeTarget !== target) continue;
    if (target === "item") {
      if (node.minSelection !== undefined && selectedCount < node.minSelection) {
        continue;
      }
      if (node.maxSelection !== undefined && selectedCount > node.maxSelection) {
        continue;
      }
    }
    if (node.categories && (!category || !node.categories.includes(category))) {
      continue;
    }
    if (node.extensions && (!extLower || !node.extensions.includes(extLower))) {
      continue;
    }
    if (node.excludeExtensions && extLower && node.excludeExtensions.includes(extLower)) {
      continue;
    }
    if (node.matchFileName && (!fileName || !node.matchFileName(fileName))) {
      continue;
    }
    if (node.children) {
      const filteredChildren = filterTree(
        node.children,
        target,
        category,
        extLower,
        selectedCount,
        fileName
      );
      if (filteredChildren.length === 0) continue;
      result.push({ ...node, children: filteredChildren });
    } else {
      result.push(node);
    }
  }
  return result;
}

export function getContextActionsFor(
  target: "item" | "background",
  category?: FileCategory,
  ext?: string,
  selectedCount = 1,
  fileName?: string
): ContextAction[] {
  const all = getEnabledModules().flatMap((m) => m.contextActions ?? []);
  const filtered = filterTree(all, target, category, ext, selectedCount, fileName);
  return filtered
    .map((action, index) => ({ action, index }))
    .sort((a, b) => {
      const groupDiff =
        (GROUP_ORDER[a.action.group] ?? 99) - (GROUP_ORDER[b.action.group] ?? 99);
      return groupDiff !== 0 ? groupDiff : a.index - b.index;
    })
    .map((entry) => entry.action);
}

export function dispatchModuleAction(
  action: ContextAction,
  item: WorkspaceItem | null,
  ctx: ModuleRuntimeContext
): void {
  const mod = getModuleById(action.moduleId);
  if (!mod || !mod.enabled || !mod.onAction) return;
  void Promise.resolve(mod.onAction(action, item, ctx)).catch((err) => {
    console.error(`[module:${mod.id}] action "${action.id}" failed:`, err);
  });
}

export function getQuickActions(): QuickAction[] {
  return getEnabledModules()
    .flatMap((m) => m.quickActions ?? [])
    .sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
}

export function dispatchQuickAction(
  action: QuickAction,
  ctx: ModuleRuntimeContext
): void {
  const mod = getModuleById(action.moduleId);
  if (!mod || !mod.enabled) return;
  if (mod.onQuickAction) {
    void Promise.resolve(mod.onQuickAction(action, ctx)).catch((err) => {
      console.error(`[module:${mod.id}] quickAction "${action.id}" failed:`, err);
    });
  }
}

export function resolveEditorModule(
  item: WorkspaceItem | null | undefined
): AtelierModule | null {
  if (!item) return null;
  const candidates = getEnabledModules()
    .filter((mod) => mod.canEdit?.(item) && mod.renderEditor)
    .sort((a, b) => (b.editorPriority ?? 0) - (a.editorPriority ?? 0));
  return candidates[0] ?? null;
}

/**
 * Build a compact, token-efficient summary of Atelier's enabled modules
 * suitable for injecting into AI system context when enabled.
 */
export function buildAtelierModulesContext(): string {
  const mods = getEnabledModules();
  if (mods.length === 0) return "";

  const lines = mods.map((m) => {
    const desc = m.docs?.aiContext || m.docs?.summary || m.name;
    return `- ${m.code} ${m.name}: ${desc}`;
  });

  return [
    "[Atelier Workspace Modules]",
    "The user is working inside Atelier, a modular desktop workspace & creative studio app with these active modules:",
    ...lines,
  ].join("\n");
}

export function dispatchModuleKeyDown(
  e: KeyboardEvent,
  inInput: boolean,
  ctx: ModuleRuntimeContext
): boolean {
  for (const mod of getEnabledModules()) {
    if (mod.onKeyDown?.(e, inInput, ctx) === true) {
      return true;
    }
  }
  return false;
}

export function getTitleBarActions(): Array<{ module: AtelierModule; action: ModuleTitleBarAction }> {
  return getEnabledModules()
    .flatMap((module) =>
      (module.titleBarActions ?? []).map((action) => ({ module, action }))
    )
    .sort((a, b) => (a.action.order ?? 100) - (b.action.order ?? 100));
}

export function getStatusBarItems(
  align: "left" | "right"
): Array<{ module: AtelierModule; item: ModuleStatusBarItem }> {
  return getEnabledModules()
    .flatMap((module) =>
      (module.statusBarItems ?? [])
        .filter((item) => item.align === align)
        .map((item) => ({ module, item }))
    )
    .sort((a, b) => (a.item.order ?? 100) - (b.item.order ?? 100));
}
