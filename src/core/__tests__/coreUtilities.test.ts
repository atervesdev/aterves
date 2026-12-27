import { describe, expect, test } from "bun:test";
import {
  columnIndexToLetter,
  compareCellValues,
  detectDelimiter,
  normalizeGrid,
  parseCsv,
  serializeCsv,
} from "../../modules/csv-editor/csvParser";
import {
  buildSmoothSvgPath,
  computeStrokeGeometry,
  filterPointsByDistance,
} from "../../modules/moodboard/drawing";
import {
  countRecoveryCodes,
  parseRecoveryCodesBlock,
} from "../../modules/vault/recovery";
import { formatDateTime, timeZoneForCity } from "../formatting";

describe("CSV parser and serializer", () => {
  test("detects comma, semicolon, tab, and pipe delimiters", () => {
    expect(detectDelimiter("a,b,c\n1,2,3")).toBe(",");
    expect(detectDelimiter("a;b;c\n1;2;3")).toBe(";");
    expect(detectDelimiter("a\tb\tc\n1\t2\t3")).toBe("\t");
    expect(detectDelimiter("a|b|c\n1|2|3")).toBe("|");
    expect(detectDelimiter("a,b\n1,2", "tsv")).toBe("\t");
  });

  test("round-trips RFC 4180 quoted values, escaped quotes, and embedded newlines", () => {
    const raw = '\uFEFFname,note,amount\r\n"Alice ""A""","line1\nline2",42\r\nBob,plain,7';
    const parsed = parseCsv(raw, ",");
    expect(parsed).toHaveLength(3);
    expect(parsed[0]).toEqual(["name", "note", "amount"]);
    expect(parsed[1]).toEqual(['Alice "A"', "line1\nline2", "42"]);
    expect(parsed[2]).toEqual(["Bob", "plain", "7"]);

    const serialized = serializeCsv(parsed, ",");
    expect(parseCsv(serialized, ",")).toEqual(parsed);
  });

  test("normalizes jagged rows and maps column indexes to Excel letters", () => {
    expect(normalizeGrid([["a"], ["b", "c", "d"]])).toEqual([
      ["a", "", ""],
      ["b", "c", "d"],
    ]);
    expect(columnIndexToLetter(0)).toBe("A");
    expect(columnIndexToLetter(25)).toBe("Z");
    expect(columnIndexToLetter(26)).toBe("AA");
    expect(compareCellValues("2", "10")).toBeLessThan(0);
    expect(compareCellValues("", "a")).toBeGreaterThan(0);
  });
});

describe("Moodboard stroke geometry", () => {
  test("filters nearby points while keeping endpoints", () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 0.2, y: 0.2 },
      { x: 10, y: 0 },
      { x: 20, y: 0 },
    ];
    expect(filterPointsByDistance(pts, 2)).toEqual([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 20, y: 0 },
    ]);
  });

  test("computes bounded normalized stroke geometry and smooth SVG path", () => {
    const geom = computeStrokeGeometry(
      [
        { x: 10, y: 20 },
        { x: 50, y: 20 },
        { x: 50, y: 60 },
      ],
      4
    );
    expect(geom.width).toBeGreaterThan(40);
    expect(geom.height).toBeGreaterThan(40);
    expect(geom.normalizedPoints[0]).toEqual([0, 0]);
    expect(geom.normalizedPoints[geom.normalizedPoints.length - 1]).toEqual([1, 1]);

    const svg = buildSmoothSvgPath([
      [0, 0],
      [10, 5],
      [20, 0],
    ]);
    expect(svg.startsWith("M 0.00 0.00")).toBe(true);
    expect(svg).toContain("Q 10.00 5.00");
  });
});

describe("Vault recovery code parser", () => {
  test("parses numbered, bulleted, and markdown checkbox blocks while preserving spaced codes", () => {
    const raw = `
      # Recovery codes
      ===
      1. 1234 5678
      - [x] ABCD-EFGH
      [02] WXYZ-9999
      • [ ] 0000 1111
    `;
    const parsed = parseRecoveryCodesBlock(raw);
    expect(parsed).toEqual([
      { code: "1234 5678", used: false },
      { code: "ABCD-EFGH", used: true },
      { code: "WXYZ-9999", used: false },
      { code: "0000 1111", used: false },
    ]);
    expect(countRecoveryCodes(parsed)).toEqual({ total: 4, unused: 3, used: 1 });
  });
});

describe("Regional date/time formatting", () => {
  test("formats deterministic ymd/dmy/mdy dates in configured timezone", () => {
    const utcMs = Date.UTC(2026, 0, 15, 5, 30);
    expect(timeZoneForCity("tokyo")).toBe("Asia/Tokyo");
    expect(formatDateTime(utcMs, "en", "tokyo", "ymd", false)).toBe("2026-01-15");
    expect(formatDateTime(utcMs, "en", "tokyo", "dmy", false)).toBe("15/01/2026");
    expect(formatDateTime(utcMs, "en", "tokyo", "mdy", false)).toBe("01/15/2026");
  });
});
