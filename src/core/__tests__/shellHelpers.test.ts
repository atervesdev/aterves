import { describe, expect, test } from "bun:test";
import { dictionaries } from "../i18n";
import { getDragBadgeLabel } from "../shell/useShellDragAndDrop";
import { deriveActiveTabState } from "../shell/shellHelpers";
import type { DragState, WorkspaceItem, WorkspaceTab } from "../types";

const sampleItem: WorkspaceItem = {
  id: "F-1",
  index: "01",
  name: "poster.png",
  ext: "png",
  category: "image",
  path: "D:\\Aterves\\Workspaces\\Demo\\poster.png",
  relPath: "poster.png",
  sizeBytes: 1024,
  sizeLabel: "1 KB",
  modified: "2026-01-01",
  tags: [],
  note: "",
};

function makeDrag(overrides: Partial<DragState>): DragState {
  return {
    item: sampleItem,
    items: [sampleItem],
    sourceKind: "workspace",
    x: 100,
    y: 100,
    copyMode: false,
    dropKind: null,
    dropRelDir: null,
    ...overrides,
  };
}

describe("Shell drag badge formatting", () => {
  const t = dictionaries.en;

  test("returns empty string when drag state is null", () => {
    expect(getDragBadgeLabel(null, t)).toBe("");
  });

  test("formats ashtray, vault, library, and move/copy badges", () => {
    expect(getDragBadgeLabel(makeDrag({ dropKind: "ashtray" }), t)).toBe(t.dragAsh);
    expect(getDragBadgeLabel(makeDrag({ dropKind: "vault", copyMode: false }), t)).toBe("MOVE TO VAULT");
    expect(getDragBadgeLabel(makeDrag({ dropKind: "vault", copyMode: true }), t)).toBe("COPY TO VAULT");
    expect(
      getDragBadgeLabel(
        makeDrag({ dropKind: "library", dropBucket: "pictures", copyMode: false }),
        t
      )
    ).toBe(`${t.dragLibrary} · PICTURES`);
    expect(
      getDragBadgeLabel(
        makeDrag({ dropKind: "library-folder", dropRelDir: "shots", copyMode: true }),
        t
      )
    ).toBe(`${t.dragCopy} · SHOTS`);
    expect(getDragBadgeLabel(makeDrag({ copyMode: false }), t)).toBe(t.dragMove);
    expect(getDragBadgeLabel(makeDrag({ copyMode: true }), t)).toBe(t.dragCopy);
  });
});

describe("Shell active tab state derivation", () => {
  test("derives built-in, custom library, plugin, and editor tab flags", () => {
    const libTab: WorkspaceTab = {
      id: "t1",
      kind: "library-pictures",
      workspaceId: "ws-1",
    };
    expect(deriveActiveTabState(libTab).activeLibraryBucket).toBe("pictures");

    const customLibTab: WorkspaceTab = {
      id: "t2",
      kind: "library-custom",
      workspaceId: "ws-1",
      libraryFolder: "Fonts",
    };
    expect(deriveActiveTabState(customLibTab).activeLibraryBucket).toBe("Fonts");

    const pluginTab: WorkspaceTab = {
      id: "t3",
      kind: "plugin",
      workspaceId: "ws-1",
      pluginId: "vault",
    };
    const pluginDerived = deriveActiveTabState(pluginTab);
    expect(pluginDerived.vaultOpen).toBe(true);
    expect(pluginDerived.vpnOpen).toBe(false);

    const editorTab: WorkspaceTab = {
      id: "t4",
      kind: "editor",
      workspaceId: "ws-1",
      item: sampleItem,
    };
    expect(deriveActiveTabState(editorTab).editingItemId).toBe("F-1");
  });
});
