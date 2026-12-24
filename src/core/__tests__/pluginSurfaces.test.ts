import { describe, expect, test } from "bun:test";
import {
  getContextActionsFor,
  getDisabledModuleIds,
  getEnabledModules,
  getOptionalModuleIds,
  getQuickActions,
  getStatusBarItems,
  getTitleBarActions,
  hydrateDisabledModules,
  isModuleEnabled,
  registerModules,
  setModuleEnabled,
} from "../registry";
import type { AtelierModule, ModuleRuntimeContext } from "../types";

const OPTIONAL_IDS = [
  "storage",
  "git",
  "package-runner",
  "vault",
  "media",
  "waifu2x",
  "compare",
  "youtube",
  "calculator",
  "focus",
  "expenses",
  "tasks",
  "swatches",
  "bookmarks",
  "devtools",
  "vpn",
] as const;

function makeModule(id: string, core: boolean): AtelierModule {
  return {
    id,
    code: `MOD.${id.toUpperCase()}`,
    name: id,
    jpName: "",
    core,
    enabled: true,
    sidebar: {
      section: "tools",
      label: id,
      icon: "sparkles",
    },
    titleBarActions: [
      {
        id: `${id}:tb`,
        order: id === "focus" ? 1 : 50,
        render: () => null,
      },
    ],
    statusBarItems: [
      {
        id: `${id}:sb`,
        align: id === "git" ? "left" : "right",
        order: id === "vpn" ? 1 : 50,
        render: () => null,
      },
    ],
    contextActions: [
      {
        id: `${id}:ctx`,
        moduleId: id,
        label: `${id} action`,
        group: "metadata",
        target: "both",
      },
    ],
    quickActions: [
      {
        id: `${id}:quick`,
        moduleId: id,
        label: `${id} quick`,
      },
    ],
  };
}

describe("Plugin registry surface contract", () => {
  registerModules([
    makeModule("explorer", true),
    makeModule("notes", true),
    ...OPTIONAL_IDS.map((id) => makeModule(id, false)),
  ]);

  test("getOptionalModuleIds excludes core modules and lists all optional plugins", () => {
    const optional = getOptionalModuleIds();
    expect(optional).not.toContain("explorer");
    expect(optional).not.toContain("notes");
    for (const id of OPTIONAL_IDS) {
      expect(optional).toContain(id);
    }
  });

  test("disabling all optional plugins removes their context actions, quick actions, and enabled state", () => {
    const optional = getOptionalModuleIds();
    hydrateDisabledModules(optional);

    const enabledIds = getEnabledModules().map((m) => m.id);
    expect(enabledIds).toContain("explorer");
    expect(enabledIds).toContain("notes");
    for (const id of OPTIONAL_IDS) {
      expect(enabledIds).not.toContain(id);
      expect(isModuleEnabled(id)).toBe(false);
    }

    const itemCtxIds = getContextActionsFor("item").map((a) => a.moduleId);
    const bgCtxIds = getContextActionsFor("background").map((a) => a.moduleId);
    const quickIds = getQuickActions().map((a) => a.moduleId);
    for (const id of OPTIONAL_IDS) {
      expect(itemCtxIds).not.toContain(id);
      expect(bgCtxIds).not.toContain(id);
      expect(quickIds).not.toContain(id);
    }
  });

  test("enabling one optional plugin leaves all others disabled and persists cleanly", () => {
    hydrateDisabledModules(getOptionalModuleIds());
    setModuleEnabled("vault", true);

    expect(isModuleEnabled("vault")).toBe(true);
    expect(isModuleEnabled("calculator")).toBe(false);

    const saved = getDisabledModuleIds();
    expect(saved).not.toContain("vault");
    expect(saved).toContain("calculator");
    expect(saved.length).toBe(OPTIONAL_IDS.length - 1);

    // Simulate restart hydration from saved disabledPlugins
    hydrateDisabledModules(saved);
    expect(isModuleEnabled("vault")).toBe(true);
    expect(isModuleEnabled("calculator")).toBe(false);
    expect(getContextActionsFor("item").some((a) => a.moduleId === "vault")).toBe(true);
    expect(getContextActionsFor("item").some((a) => a.moduleId === "calculator")).toBe(false);
  });

  test("core modules cannot be disabled", () => {
    setModuleEnabled("explorer", false);
    expect(isModuleEnabled("explorer")).toBe(true);
  });

  test("titleBarActions and statusBarItems respect enabled state and order", () => {
    hydrateDisabledModules(getOptionalModuleIds());
    expect(getTitleBarActions().map((e) => e.module.id)).not.toContain("calculator");
    expect(getStatusBarItems("right").map((e) => e.module.id)).not.toContain("vpn");
    expect(getStatusBarItems("left").map((e) => e.module.id)).not.toContain("git");

    setModuleEnabled("calculator", true);
    setModuleEnabled("focus", true);
    setModuleEnabled("vpn", true);
    setModuleEnabled("git", true);

    const tbIds = getTitleBarActions()
      .filter((e) => !e.module.core)
      .map((e) => e.module.id);
    expect(tbIds[0]).toBe("focus");
    expect(tbIds).toContain("calculator");

    expect(getStatusBarItems("left").map((e) => e.module.id)).toContain("git");
    const rightIds = getStatusBarItems("right")
      .filter((e) => !e.module.core)
      .map((e) => e.module.id);
    expect(rightIds[0]).toBe("vpn");
  });

  test("setModuleEnabled forwards ctx to onActivate and calls onDeactivate", () => {
    let receivedCtx: ModuleRuntimeContext | undefined;
    let deactivated = false;
    registerModules([
      {
        ...makeModule("lifecycle-probe", false),
        onActivate: (ctx) => {
          receivedCtx = ctx;
        },
        onDeactivate: () => {
          deactivated = true;
        },
      },
    ]);
    setModuleEnabled("lifecycle-probe", false);
    expect(deactivated).toBe(true);

    const fakeCtx = { activeWorkspaceId: "ws-1" } as ModuleRuntimeContext;
    setModuleEnabled("lifecycle-probe", true, fakeCtx);
    expect(receivedCtx?.activeWorkspaceId).toBe("ws-1");
  });
});
