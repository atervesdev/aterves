import { describe, expect, test } from "bun:test";
import {
  applyCropHandleDrag,
  computeAspectPresetCrop,
  computeCropDrawRect,
  computeCropPercent,
  cropToTrimEdges,
  stemOf,
  trimEdgesToCrop,
} from "../cropMath";

describe("image-editor crop math", () => {
  test("stemOf extracts filename without last extension", () => {
    expect(stemOf("photo.final.png")).toBe("photo.final");
    expect(stemOf("README")).toBe("README");
  });

  test("round-trips crop rect and trim edges", () => {
    const crop = { x: 100, y: 50, w: 600, h: 400 };
    const trim = cropToTrimEdges(crop, 1000, 800);
    expect(trim).toEqual({ t: 50, l: 100, b: 350, r: 300 });
    expect(trimEdgesToCrop(trim, 1000, 800)).toEqual(crop);
    expect(trimEdgesToCrop({ t: 0, l: 0, b: 0, r: 0 }, 1000, 800)).toBeNull();
  });

  test("computes centered aspect preset crops and percentages", () => {
    expect(computeAspectPresetCrop(1, 1000, 600)).toEqual({
      x: 200,
      y: 0,
      w: 600,
      h: 600,
    });
    expect(computeCropPercent({ x: 250, y: 100, w: 500, h: 200 }, 1000, 500)).toEqual({
      left: 25,
      top: 20,
      width: 50,
      height: 40,
    });
  });

  test("clamps move, resize, and draw operations within image bounds", () => {
    expect(
      applyCropHandleDrag({
        mode: "move",
        startCrop: { x: 100, y: 100, w: 200, h: 200 },
        dx: 900,
        dy: -500,
        natW: 500,
        natH: 500,
        aspectLock: null,
      })
    ).toEqual({ x: 300, y: 0, w: 200, h: 200 });

    const drawn = computeCropDrawRect({
      origin: { x: 200, y: 200 },
      current: { x: 100, y: 100 },
      natW: 500,
      natH: 500,
      aspectLock: null,
    });
    expect(drawn).toEqual({ x: 100, y: 100, w: 100, h: 100 });
  });
});
