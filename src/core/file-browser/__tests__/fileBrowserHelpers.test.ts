import { describe, expect, test } from "bun:test";
import type { AshtrayItem, LibraryItem } from "../../types";
import {
  ashtrayItemToWorkspaceItem,
  buildPathSet,
  computeArrowDelta,
  computeArrowNextIndex,
  computeGridColumns,
  extractParentRelDir,
  isHtmlExtension,
  isTextInputTarget,
  libraryItemToWorkspaceItem,
  normalizePathKey,
  pcEntryToWorkspaceItem,
  resolveConflictStrategy,
  searchHitToWorkspaceItem,
} from "../fileBrowserHelpers";

describe("fileBrowserHelpers — path & conflict utilities", () => {
  test("normalizes mixed Windows/POSIX paths case-insensitively", () => {
    expect(normalizePathKey("D:/Aterves/Library/Pictures/Shot.PNG")).toBe(
      "d:\\aterves\\library\\pictures\\shot.png"
    );
    const set = buildPathSet([
      { path: "C:/Users/Test/Doc.md" },
      { path: "D:\\Work\\App.TSX" },
    ]);
    expect(set.has(normalizePathKey("c:\\users\\test\\doc.md"))).toBe(true);
    expect(set.has(normalizePathKey("d:/work/app.tsx"))).toBe(true);
    expect(buildPathSet(undefined).size).toBe(0);
  });

  test("maps conflict choices and detects HTML extensions", () => {
    expect(resolveConflictStrategy("replace")).toBe("replace");
    expect(resolveConflictStrategy("rename")).toBe("rename");
    expect(resolveConflictStrategy("skip")).toBe("ask");
    expect(resolveConflictStrategy(null)).toBe("ask");

    expect(isHtmlExtension("html")).toBe(true);
    expect(isHtmlExtension(".HTM")).toBe(true);
    expect(isHtmlExtension("tsx")).toBe(false);
  });

  test("extracts parent relative directory safely across separators", () => {
    expect(extractParentRelDir("a/b/c.png")).toBe("a/b");
    expect(extractParentRelDir("nested\\sub\\file.txt")).toBe("nested/sub");
    expect(extractParentRelDir("root.txt")).toBe("");
    expect(extractParentRelDir("")).toBe("");
  });

  test("detects text input targets cleanly", () => {
    expect(isTextInputTarget(null)).toBe(false);
    expect(isTextInputTarget({ tagName: "INPUT" } as unknown as EventTarget)).toBe(true);
    expect(isTextInputTarget({ tagName: "TEXTAREA" } as unknown as EventTarget)).toBe(true);
    expect(
      isTextInputTarget({ tagName: "DIV", isContentEditable: true } as unknown as EventTarget)
    ).toBe(true);
    expect(
      isTextInputTarget({ tagName: "DIV", isContentEditable: false } as unknown as EventTarget)
    ).toBe(false);
  });
});

describe("fileBrowserHelpers — grid columns & arrow navigation", () => {
  test("computes grid columns with gaps and horizontal padding", () => {
    // 600px inner, 148px minCol, 12px gap -> floor((600+12)/(148+12)) = floor(612/160) = 3
    expect(computeGridColumns(632, 148, 12, 32)).toBe(3);
    expect(computeGridColumns(100, 204, 12, 32)).toBe(1);
    expect(computeGridColumns(800, 0, 12, 0)).toBe(1);
    expect(computeGridColumns(1000, 200, 0, 0)).toBe(5);
  });

  test("computes arrow deltas for list vs grid views", () => {
    expect(computeArrowDelta("ArrowDown", false, 4)).toBe(1);
    expect(computeArrowDelta("ArrowUp", false, 4)).toBe(-1);
    expect(computeArrowDelta("ArrowDown", true, 4)).toBe(4);
    expect(computeArrowDelta("ArrowUp", true, 4)).toBe(-4);
    expect(computeArrowDelta("ArrowRight", true, 4)).toBe(1);
    expect(computeArrowDelta("ArrowLeft", true, 4)).toBe(-1);
  });

  test("computes next index with clamping and unselected defaults", () => {
    expect(computeArrowNextIndex(0, 0, "ArrowDown", 1)).toBe(-1);
    expect(computeArrowNextIndex(-1, 5, "ArrowDown", 1)).toBe(0);
    expect(computeArrowNextIndex(-1, 5, "ArrowUp", 1)).toBe(4);
    // List navigation
    expect(computeArrowNextIndex(1, 5, "ArrowDown", 1)).toBe(2);
    expect(computeArrowNextIndex(4, 5, "ArrowDown", 1)).toBe(4);
    expect(computeArrowNextIndex(0, 5, "ArrowUp", 1)).toBe(0);
    // Grid navigation (3 columns, 10 items)
    expect(computeArrowNextIndex(1, 10, "ArrowDown", 3)).toBe(4);
    expect(computeArrowNextIndex(8, 10, "ArrowDown", 3)).toBe(9);
    expect(computeArrowNextIndex(5, 10, "ArrowUp", 3)).toBe(2);
    expect(computeArrowNextIndex(1, 10, "ArrowUp", 3)).toBe(0);
    expect(computeArrowNextIndex(4, 10, "ArrowRight", 3)).toBe(5);
    expect(computeArrowNextIndex(4, 10, "ArrowLeft", 3)).toBe(3);
  });
});

describe("fileBrowserHelpers — pseudo WorkspaceItem conversions", () => {
  test("converts LibraryItem into WorkspaceItem", () => {
    const libItem: LibraryItem = {
      bucket: "pictures",
      name: "cover.webp",
      ext: "webp",
      category: "image",
      path: "D:\\Aterves\\Library\\Pictures\\cover.webp",
      relPath: "shots/cover.webp",
      isDir: false,
      sizeBytes: 2048,
      sizeLabel: "2 KB",
      modified: "2026-04-01",
      modifiedUnix: 1775000000,
    };
    const ws = libraryItemToWorkspaceItem(libItem);
    expect(ws.id).toBe("lib:pictures:shots/cover.webp");
    expect(ws.index).toBe("LIB");
    expect(ws.path).toBe(libItem.path);
    expect(ws.tags).toEqual([]);
  });

  test("converts PcEntry into WorkspaceItem", () => {
    const ws = pcEntryToWorkspaceItem({
      name: "notes.md",
      ext: "md",
      category: "text",
      path: "C:\\Docs\\notes.md",
      sizeBytes: 512,
      sizeLabel: "512 B",
      modified: "2026-04-02",
    });
    expect(ws.id).toBe("pc:C:\\Docs\\notes.md");
    expect(ws.index).toBe("PC");
    expect(ws.relPath).toBe("C:\\Docs\\notes.md");
  });

  test("converts openable AshtrayItem and returns null for folders or missing trash paths", () => {
    const base: AshtrayItem = {
      id: "ash-1",
      fileId: "file-9",
      workspaceId: "ws-1",
      name: "draft.txt",
      ext: "txt",
      category: "text",
      originalRelPath: "docs/draft.txt",
      trashPath: "D:\\Aterves\\.ashtray\\draft.txt",
      sizeBytes: 120,
      sizeLabel: "120 B",
      deletedAt: "2026-04-03 10:00",
      tags: ["WIP"],
      note: "keep",
    };

    const openable = ashtrayItemToWorkspaceItem(base);
    expect(openable).not.toBeNull();
    expect(openable?.id).toBe("file-9");
    expect(openable?.path).toBe(base.trashPath!);
    expect(openable?.tags).toEqual(["WIP"]);

    expect(ashtrayItemToWorkspaceItem({ ...base, category: "folder" })).toBeNull();
    expect(ashtrayItemToWorkspaceItem({ ...base, trashPath: undefined })).toBeNull();
  });

  test("converts SearchHit into WorkspaceItem", () => {
    const ws = searchHitToWorkspaceItem({
      id: "hit-1",
      name: "main.ts",
      ext: "ts",
      category: "code",
      path: "D:\\Ws\\src\\main.ts",
      relPath: "src/main.ts",
      sizeBytes: 900,
      sizeLabel: "900 B",
      modified: "2026-04-04",
      tags: ["CORE"],
      note: "entry",
    });
    expect(ws.index).toBe("SEARCH");
    expect(ws.relPath).toBe("src/main.ts");
    expect(ws.tags).toEqual(["CORE"]);
  });
});
