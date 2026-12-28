import { describe, expect, test } from "bun:test";
import { Text } from "@codemirror/state";
import { slugifyHeading } from "../live-preview/linksAndSlugs";
import { parseGfmTable, splitTableRow } from "../live-preview/gfmTables";
import { parseFrontmatter } from "../live-preview/frontmatter";

describe("markdownLivePreview helpers", () => {
  test("slugifyHeading strips markdown syntax and normalizes spaces", () => {
    expect(slugifyHeading("## Hello `World`!")).toBe("hello-world");
    expect(slugifyHeading("### [Docs](https://example.com) Guide")).toBe("docs-guide");
    expect(slugifyHeading("# 日本語 Heading")).toBe("日本語-heading");
  });

  test("splitTableRow respects escaped pipes and inline code", () => {
    expect(splitTableRow("| a | `x|y` | c\\|d |")).toEqual(["a", "`x|y`", "c\\|d"]);
  });

  test("parseGfmTable parses headers, alignments, and padded body rows", () => {
    const raw = [
      "| Name | Score | Side |",
      "| :--- | :---: | ---: |",
      "| Alice | 10 | left |",
      "| Bob | 20 |",
    ].join("\n");
    const parsed = parseGfmTable(raw);
    expect(parsed).not.toBeNull();
    expect(parsed!.headers).toEqual(["Name", "Score", "Side"]);
    expect(parsed!.alignments).toEqual(["left", "center", "right"]);
    expect(parsed!.rows).toEqual([
      ["Alice", "10", "left"],
      ["Bob", "20", ""],
    ]);
  });

  test("parseFrontmatter parses key/value pairs and inline/block lists", () => {
    const doc = Text.of([
      "---",
      "title: My Note",
      "tags: [alpha, beta]",
      "authors:",
      "  - Alice",
      "  - Bob",
      "---",
      "Body text",
    ]);
    const fm = parseFrontmatter(doc);
    expect(fm).not.toBeNull();
    expect(fm!.entries).toEqual([
      { key: "title", value: "My Note" },
      { key: "tags", value: "", list: ["alpha", "beta"] },
      { key: "authors", value: "", list: ["Alice", "Bob"] },
    ]);
  });

  test("parseFrontmatter returns null when missing closing delimiter", () => {
    const doc = Text.of(["---", "title: Broken", "Body text"]);
    expect(parseFrontmatter(doc)).toBeNull();
  });
});
