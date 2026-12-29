import { describe, expect, test } from "bun:test";
import { suggestUniqueFilename, validateFilename } from "../filenameValidation";

describe("validateFilename", () => {
  test("accepts normal and Unicode filenames", () => {
    expect(validateFilename("report.md").valid).toBe(true);
    expect(validateFilename("仕様書 v2.pdf").valid).toBe(true);
    expect(validateFilename(".gitignore").valid).toBe(true);
  });

  test("rejects empty, dot, illegal chars, trailing dots/spaces, and reserved names", () => {
    expect(validateFilename("   ").valid).toBe(false);
    expect(validateFilename(".").valid).toBe(false);
    expect(validateFilename("..").valid).toBe(false);
    expect(validateFilename("a<b.txt").valid).toBe(false);
    expect(validateFilename("a:b.txt").valid).toBe(false);
    expect(validateFilename("a/b.txt").valid).toBe(false);
    expect(validateFilename("a\\b.txt").valid).toBe(false);
    expect(validateFilename("a?b.txt").valid).toBe(false);
    expect(validateFilename("a*b.txt").valid).toBe(false);
    expect(validateFilename("trailing.").valid).toBe(false);
    expect(validateFilename("trailing ").valid).toBe(false);
    expect(validateFilename("CON").valid).toBe(false);
    expect(validateFilename("nul.txt").valid).toBe(false);
    expect(validateFilename("COM1.log").valid).toBe(false);
  });
});

describe("suggestUniqueFilename", () => {
  test("appends incrementing suffix case-insensitively", () => {
    expect(
      suggestUniqueFilename("Report.md", ["report.md", "Report (1).md"])
    ).toBe("Report (2).md");
    expect(suggestUniqueFilename("notes", ["notes"])).toBe("notes (1)");
  });
});
