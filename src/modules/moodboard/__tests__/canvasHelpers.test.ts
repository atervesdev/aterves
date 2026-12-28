import { describe, expect, it } from "bun:test";
import type { MoodboardItem } from "../../../core/types";
import {
  computeMultiSelectBounds,
  isLikelyUrl,
  isVectorOrTextKind,
  snapValue,
} from "../canvasHelpers";

function makeItem(overrides: Partial<MoodboardItem> = {}): MoodboardItem {
  return {
    id: "m1",
    boardId: "b1",
    workspaceId: "w1",
    kind: "note",
    title: "",
    content: "",
    assetPath: "",
    ext: "NOTE",
    sizeBytes: 0,
    sizeLabel: "0 B",
    x: 100,
    y: 200,
    width: 120,
    height: 80,
    zIndex: 1,
    metaJson: "{}",
    createdAt: 0,
    updatedAt: 0,
    ...overrides,
  };
}

describe("moodboard canvasHelpers", () => {
  it("detects http/https URLs accurately", () => {
    expect(isLikelyUrl("https://example.com/a?b=1")).toBe(true);
    expect(isLikelyUrl("  http://localhost:3000  ")).toBe(true);
    expect(isLikelyUrl("not a url")).toBe(false);
    expect(isLikelyUrl("https://a.com https://b.com")).toBe(false);
  });

  it("classifies vector/text kinds vs binary asset kinds", () => {
    expect(isVectorOrTextKind("text")).toBe(true);
    expect(isVectorOrTextKind("note")).toBe(true);
    expect(isVectorOrTextKind("link")).toBe(true);
    expect(isVectorOrTextKind("draw")).toBe(true);
    expect(isVectorOrTextKind("shape")).toBe(true);
    expect(isVectorOrTextKind("image")).toBe(false);
    expect(isVectorOrTextKind("video")).toBe(false);
    expect(isVectorOrTextKind("file")).toBe(false);
  });

  it("snaps values only when enabled", () => {
    expect(snapValue(37, false, 24)).toBe(37);
    expect(snapValue(37, true, 24)).toBe(48);
    expect(snapValue(35, true, 24)).toBe(24);
  });

  it("computes multi-select bounds and lock eligibility", () => {
    expect(computeMultiSelectBounds([makeItem()])).toBeNull();

    const bounds = computeMultiSelectBounds([
      makeItem({ id: "a", x: 10, y: 20, width: 100, height: 50 }),
      makeItem({ id: "b", x: 150, y: 100, width: 80, height: 40 }),
    ]);
    expect(bounds).not.toBeNull();
    expect(bounds!.x).toBe(4);
    expect(bounds!.y).toBe(14);
    expect(bounds!.width).toBe(232);
    expect(bounds!.height).toBe(132);
    expect(bounds!.canResize).toBe(true);

    const lockedBounds = computeMultiSelectBounds([
      makeItem({ id: "a", metaJson: JSON.stringify({ locked: true }) }),
      makeItem({ id: "b", x: 200 }),
    ]);
    expect(lockedBounds!.canResize).toBe(false);
  });
});
