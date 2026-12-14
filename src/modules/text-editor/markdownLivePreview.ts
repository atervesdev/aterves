import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
} from "@codemirror/view";
import {
  type EditorState,
  type Extension,
  type Range,
  StateEffect,
  StateField,
} from "@codemirror/state";
import { ensureSyntaxTree, syntaxTree } from "@codemirror/language";
import { convertFileSrc } from "@tauri-apps/api/core";
import { isTauriRuntime } from "../../core/ipc";
import { openInBrowser } from "../explorer/api";

export interface MarkdownLivePreviewOptions {
  /** Directory of the open Markdown file (or workspace root) for resolving relative image paths */
  baseDir?: string;
}

/* ============================================================================
   Focus State Tracking (for StateField block decorations)
   ============================================================================ */

const setFocusEffect = StateEffect.define<boolean>();

const focusField = StateField.define<boolean>({
  create: () => false,
  update(val, tr) {
    for (const e of tr.effects) {
      if (e.is(setFocusEffect)) return e.value;
    }
    return val;
  },
});

/* ============================================================================
   Shared Helpers: Slugs, Link Opening, Path Resolution, Inline Cell Rendering
   ============================================================================ */

function slugifyHeading(rawHeading: string): string {
  const stripped = rawHeading
    .replace(/^#{1,6}\s+/, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[`*_~]/g, "")
    .trim()
    .toLowerCase();
  return stripped
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/\s/g, "-");
}

function jumpToHeadingSlug(view: EditorView, slug: string): boolean {
  const target = decodeURIComponent(slug.replace(/^#/, "")).toLowerCase();
  const doc = view.state.doc;
  for (let ln = 1; ln <= doc.lines; ln++) {
    const line = doc.line(ln);
    const trimmed = line.text.trim();
    let headingText: string | null = null;
    if (/^#{1,6}\s+/.test(trimmed)) {
      headingText = trimmed;
    } else if (
      ln < doc.lines &&
      trimmed.length > 0 &&
      /^(=+|-+)\s*$/.test(doc.line(ln + 1).text.trim())
    ) {
      headingText = trimmed;
    }
    if (headingText && slugifyHeading(headingText) === target) {
      view.dispatch({
        effects: EditorView.scrollIntoView(line.from, { y: "start", yMargin: 24 }),
      });
      return true;
    }
  }
  return false;
}

function openMarkdownHref(href: string, view: EditorView): void {
  const clean = href.trim();
  if (!clean) return;
  if (clean.startsWith("#")) {
    jumpToHeadingSlug(view, clean);
    return;
  }
  if (/^(https?:\/\/|mailto:)/i.test(clean)) {
    if (isTauriRuntime()) {
      void openInBrowser(clean).catch(() => {
        window.open(clean, "_blank", "noopener,noreferrer");
      });
    } else {
      window.open(clean, "_blank", "noopener,noreferrer");
    }
  }
}

function resolveImageSource(rawSrc: string, baseDir?: string): string {
  const src = rawSrc.trim().replace(/^<|>$/g, "");
  if (!src) return "";
  if (/^(https?:\/\/|data:image\/|blob:|asset:)/i.test(src)) {
    return src;
  }
  if (!isTauriRuntime()) {
    return src;
  }
  if (/^file:\/\//i.test(src)) {
    const local = decodeURIComponent(src.replace(/^file:\/\/\/?/i, ""));
    return convertFileSrc(local);
  }
  // Windows absolute path (e.g. D:\foo\bar.png or D:/foo/bar.png) or POSIX absolute
  if (/^[a-zA-Z]:[\\/]/.test(src) || src.startsWith("/")) {
    return convertFileSrc(src);
  }
  if (baseDir) {
    const baseParts = baseDir.replace(/\\/g, "/").replace(/\/+$/, "").split("/");
    const relParts = decodeURIComponent(src).replace(/\\/g, "/").split("/");
    const merged = [...baseParts];
    for (const part of relParts) {
      if (!part || part === ".") continue;
      if (part === "..") {
        if (merged.length > 1) merged.pop();
      } else {
        merged.push(part);
      }
    }
    return convertFileSrc(merged.join("/"));
  }
  return src;
}

/**
 * Safely renders inline Markdown formatting (bold, italic, inline code, strike,
 * highlight, kbd, links, autolinks) into a DOM container without innerHTML.
 */
function renderInlineMarkdownToDom(
  text: string,
  container: HTMLElement,
  view: EditorView
): void {
  const tokenRegex =
    /(`[^`]+`|\[([^\]]+)\]\(([^)\s]+(?:\s+"[^"]*")?)\)|<(https?:\/\/[^>]+)>|<kbd>([^<]+)<\/kbd>|<sub>([^<]+)<\/sub>|<sup>([^<]+)<\/sup>|\*\*\*([^*]+)\*\*\*|\*\*([^*]+)\*\*|__([^_]+)__|\*([^*]+)\*|_([^_]+)_|~~([^~]+)~~|==([^=]+)==|\\([\\`*_{}[\]()#+\-.!|]))/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      container.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
    }

    const full = match[0];
    if (full.startsWith("`")) {
      const code = document.createElement("code");
      code.className = "cm-md-inline-code";
      code.textContent = full.slice(1, -1);
      container.appendChild(code);
    } else if (match[2] !== undefined && match[3] !== undefined) {
      const href = match[3].split(/\s+/)[0];
      const a = document.createElement("a");
      a.className = "cm-md-link";
      a.dataset.mdHref = href;
      a.title = href.startsWith("#") ? `Jump to ${href}` : `${href} (Click to open)`;
      renderInlineMarkdownToDom(match[2], a, view);
      a.addEventListener("mousedown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        openMarkdownHref(href, view);
      });
      container.appendChild(a);
    } else if (match[4] !== undefined) {
      const href = match[4];
      const a = document.createElement("a");
      a.className = "cm-md-link";
      a.dataset.mdHref = href;
      a.textContent = href;
      a.title = `${href} (Click to open)`;
      a.addEventListener("mousedown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        openMarkdownHref(href, view);
      });
      container.appendChild(a);
    } else if (match[5] !== undefined) {
      const kbd = document.createElement("kbd");
      kbd.className = "cm-md-kbd";
      kbd.textContent = match[5];
      container.appendChild(kbd);
    } else if (match[6] !== undefined) {
      const sub = document.createElement("sub");
      sub.className = "cm-md-sub";
      sub.textContent = match[6];
      container.appendChild(sub);
    } else if (match[7] !== undefined) {
      const sup = document.createElement("sup");
      sup.className = "cm-md-sup";
      sup.textContent = match[7];
      container.appendChild(sup);
    } else if (match[8] !== undefined) {
      const strong = document.createElement("strong");
      strong.className = "cm-md-bold cm-md-italic";
      renderInlineMarkdownToDom(match[8], strong, view);
      container.appendChild(strong);
    } else if (match[9] !== undefined || match[10] !== undefined) {
      const strong = document.createElement("strong");
      strong.className = "cm-md-bold";
      renderInlineMarkdownToDom(match[9] ?? match[10], strong, view);
      container.appendChild(strong);
    } else if (match[11] !== undefined || match[12] !== undefined) {
      const em = document.createElement("em");
      em.className = "cm-md-italic";
      renderInlineMarkdownToDom(match[11] ?? match[12], em, view);
      container.appendChild(em);
    } else if (match[13] !== undefined) {
      const del = document.createElement("del");
      del.className = "cm-md-strike";
      renderInlineMarkdownToDom(match[13], del, view);
      container.appendChild(del);
    } else if (match[14] !== undefined) {
      const mark = document.createElement("mark");
      mark.className = "cm-md-highlight";
      renderInlineMarkdownToDom(match[14], mark, view);
      container.appendChild(mark);
    } else if (match[15] !== undefined) {
      container.appendChild(document.createTextNode(match[15]));
    }

    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    container.appendChild(document.createTextNode(text.slice(lastIndex)));
  }
}

/* ============================================================================
   GFM Table Parsing & Block Widget
   ============================================================================ */

type ColumnAlign = "left" | "center" | "right";

interface ParsedTable {
  headers: string[];
  alignments: ColumnAlign[];
  rows: string[][];
  /** Line offsets relative to table start (header is 0, delimiter is 1, body rows start at 2) */
  lineOffsets: number[];
}

function splitTableRow(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith("|")) trimmed = trimmed.slice(1);
  if (trimmed.endsWith("|") && !trimmed.endsWith("\\|")) {
    trimmed = trimmed.slice(0, -1);
  }
  const cells: string[] = [];
  let cur = "";
  let inCode = false;
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (ch === "\\" && i + 1 < trimmed.length && trimmed[i + 1] === "|") {
      cur += "\\|";
      i++;
      continue;
    }
    if (ch === "`") {
      inCode = !inCode;
      cur += ch;
      continue;
    }
    if (ch === "|" && !inCode) {
      cells.push(cur.trim());
      cur = "";
      continue;
    }
    cur += ch;
  }
  cells.push(cur.trim());
  return cells;
}

function parseGfmTable(raw: string): ParsedTable | null {
  const lines = raw.split("\n");
  if (lines.length < 2) return null;

  const lineOffsets: number[] = [];
  let offset = 0;
  for (const l of lines) {
    lineOffsets.push(offset);
    offset += l.length + 1;
  }

  const headers = splitTableRow(lines[0]);
  const delims = splitTableRow(lines[1]);
  if (headers.length === 0 || delims.length === 0) return null;

  const alignments: ColumnAlign[] = headers.map((_, idx) => {
    const d = (delims[idx] ?? "").trim();
    const left = d.startsWith(":");
    const right = d.endsWith(":");
    if (left && right) return "center";
    if (right) return "right";
    return "left";
  });

  const rows: string[][] = [];
  for (let i = 2; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    const cells = splitTableRow(lines[i]);
    while (cells.length < headers.length) cells.push("");
    rows.push(cells.slice(0, headers.length));
  }

  return { headers, alignments, rows, lineOffsets };
}

class TableWidget extends WidgetType {
  constructor(
    readonly raw: string,
    readonly from: number,
    readonly parsed: ParsedTable
  ) {
    super();
  }

  eq(other: TableWidget): boolean {
    return this.raw === other.raw && this.from === other.from;
  }

  toDOM(view: EditorView): HTMLElement {
    const wrap = document.createElement("div");
    wrap.className = "cm-md-table-widget";
    wrap.title = "Click to edit table Markdown";

    const table = document.createElement("table");
    table.className = "cm-md-table";

    const focusAtLine = (lineIdx: number) => {
      const relOffset = this.parsed.lineOffsets[lineIdx] ?? 0;
      const anchor = Math.min(view.state.doc.length, this.from + relOffset);
      view.dispatch({
        selection: { anchor },
        effects: setFocusEffect.of(true),
      });
      view.focus();
    };

    // Header
    const thead = document.createElement("thead");
    const headRow = document.createElement("tr");
    headRow.addEventListener("mousedown", (e) => {
      if ((e.target as HTMLElement)?.closest("a")) return;
      e.preventDefault();
      focusAtLine(0);
    });
    this.parsed.headers.forEach((cell, idx) => {
      const th = document.createElement("th");
      th.style.textAlign = this.parsed.alignments[idx] ?? "left";
      renderInlineMarkdownToDom(cell, th, view);
      headRow.appendChild(th);
    });
    thead.appendChild(headRow);
    table.appendChild(thead);

    // Body
    if (this.parsed.rows.length > 0) {
      const tbody = document.createElement("tbody");
      this.parsed.rows.forEach((row, rIdx) => {
        const tr = document.createElement("tr");
        tr.addEventListener("mousedown", (e) => {
          if ((e.target as HTMLElement)?.closest("a")) return;
          e.preventDefault();
          focusAtLine(rIdx + 2);
        });
        row.forEach((cell, cIdx) => {
          const td = document.createElement("td");
          td.style.textAlign = this.parsed.alignments[cIdx] ?? "left";
          renderInlineMarkdownToDom(cell, td, view);
          tr.appendChild(td);
        });
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);
    }

    wrap.appendChild(table);
    return wrap;
  }

  ignoreEvent(): boolean {
    return true;
  }
}

/* ============================================================================
   YAML Frontmatter Parsing & Block Widget
   ============================================================================ */

interface FrontmatterEntry {
  key: string;
  value: string;
  list?: string[];
}

function parseFrontmatter(doc: EditorState["doc"]): { to: number; entries: FrontmatterEntry[] } | null {
  if (doc.lines < 3) return null;
  if (doc.line(1).text.trim() !== "---") return null;

  const maxScan = Math.min(doc.lines, 60);
  let endLineNum = -1;
  for (let ln = 2; ln <= maxScan; ln++) {
    const t = doc.line(ln).text.trim();
    if (t === "---" || t === "...") {
      endLineNum = ln;
      break;
    }
  }
  if (endLineNum <= 2) return null;

  const entries: FrontmatterEntry[] = [];
  let current: FrontmatterEntry | null = null;

  for (let ln = 2; ln < endLineNum; ln++) {
    const rawLine = doc.line(ln).text;
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const listMatch = rawLine.match(/^\s*-\s+(.*)$/);
    if (listMatch && current) {
      if (!current.list) current.list = [];
      current.list.push(listMatch[1].trim().replace(/^["']|["']$/g, ""));
      continue;
    }

    const kvMatch = rawLine.match(/^([A-Za-z0-9_.-]+)\s*:\s*(.*)$/);
    if (!kvMatch) {
      return null;
    }

    const key = kvMatch[1];
    const val = kvMatch[2].trim();
    if (val.startsWith("[") && val.endsWith("]")) {
      const items = val
        .slice(1, -1)
        .split(",")
        .map((s) => s.trim().replace(/^["']|["']$/g, ""))
        .filter(Boolean);
      current = { key, value: "", list: items };
    } else {
      current = { key, value: val.replace(/^["']|["']$/g, "") };
    }
    entries.push(current);
  }

  if (entries.length === 0) return null;
  return { to: doc.line(endLineNum).to, entries };
}

class FrontmatterWidget extends WidgetType {
  constructor(
    readonly raw: string,
    readonly entries: FrontmatterEntry[]
  ) {
    super();
  }

  eq(other: FrontmatterWidget): boolean {
    return this.raw === other.raw;
  }

  toDOM(view: EditorView): HTMLElement {
    const card = document.createElement("div");
    card.className = "cm-md-frontmatter-widget";
    card.title = "Click to edit YAML frontmatter";

    const header = document.createElement("div");
    header.className = "cm-md-frontmatter-header";
    header.textContent = "PROPERTIES // YAML";
    card.appendChild(header);

    const grid = document.createElement("div");
    grid.className = "cm-md-frontmatter-grid";
    for (const entry of this.entries) {
      const keyEl = document.createElement("span");
      keyEl.className = "cm-md-frontmatter-key";
      keyEl.textContent = entry.key;
      grid.appendChild(keyEl);

      const valEl = document.createElement("span");
      valEl.className = "cm-md-frontmatter-val";
      if (entry.list && entry.list.length > 0) {
        for (const chipText of entry.list) {
          const chip = document.createElement("span");
          chip.className = "cm-md-frontmatter-chip";
          chip.textContent = chipText;
          valEl.appendChild(chip);
        }
      } else {
        valEl.textContent = entry.value || "—";
      }
      grid.appendChild(valEl);
    }
    card.appendChild(grid);

    card.addEventListener("mousedown", (e) => {
      e.preventDefault();
      view.dispatch({
        selection: { anchor: 0 },
        effects: setFocusEffect.of(true),
      });
      view.focus();
    });
    return card;
  }

  ignoreEvent(): boolean {
    return true;
  }
}

/* ============================================================================
   Inline Widgets: Bullets, HR, Checkboxes, Code Header/Footer, Callout, Image
   ============================================================================ */

class BulletWidget extends WidgetType {
  toDOM(): HTMLElement {
    const span = document.createElement("span");
    span.className = "cm-md-bullet-widget";
    span.textContent = "•";
    return span;
  }
  ignoreEvent(): boolean {
    return false;
  }
}

class HrWidget extends WidgetType {
  toDOM(): HTMLElement {
    const span = document.createElement("span");
    span.className = "cm-md-hr-widget";
    return span;
  }
  ignoreEvent(): boolean {
    return false;
  }
}

class CheckboxWidget extends WidgetType {
  constructor(
    readonly checked: boolean,
    readonly pos: number
  ) {
    super();
  }

  eq(other: CheckboxWidget): boolean {
    return this.checked === other.checked && this.pos === other.pos;
  }

  toDOM(view: EditorView): HTMLElement {
    const box = document.createElement("button");
    box.type = "button";
    box.className = "cm-md-checkbox-widget";
    box.dataset.checked = String(this.checked);
    box.textContent = this.checked ? "✓" : "";
    box.style.fontSize = "9px";
    box.style.lineHeight = "1";
    box.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const next = this.checked ? "[ ]" : "[x]";
      view.dispatch({
        changes: { from: this.pos, to: this.pos + 3, insert: next },
      });
    });
    return box;
  }

  ignoreEvent(): boolean {
    return true;
  }
}

class CodeHeaderWidget extends WidgetType {
  constructor(
    readonly lang: string,
    readonly code: string,
    readonly pos: number
  ) {
    super();
  }

  eq(other: CodeHeaderWidget): boolean {
    return this.lang === other.lang && this.code === other.code && this.pos === other.pos;
  }

  toDOM(view: EditorView): HTMLElement {
    const bar = document.createElement("span");
    bar.className = "cm-md-code-header";

    const label = document.createElement("span");
    label.className = "cm-md-code-lang";
    label.textContent = this.lang ? this.lang.toUpperCase() : "CODE";
    bar.appendChild(label);

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "cm-md-code-copy-btn";
    copyBtn.textContent = "COPY";
    copyBtn.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      void navigator.clipboard?.writeText(this.code).then(() => {
        copyBtn.textContent = "COPIED ✓";
        copyBtn.dataset.copied = "true";
        window.setTimeout(() => {
          copyBtn.textContent = "COPY";
          delete copyBtn.dataset.copied;
        }, 1400);
      });
    });
    bar.appendChild(copyBtn);

    bar.addEventListener("mousedown", (e) => {
      if ((e.target as HTMLElement)?.closest("button")) return;
      e.preventDefault();
      view.dispatch({
        selection: { anchor: this.pos },
        effects: setFocusEffect.of(true),
      });
      view.focus();
    });

    return bar;
  }

  ignoreEvent(): boolean {
    return true;
  }
}

type CalloutTone = "note" | "tip" | "important" | "warning" | "caution" | "quote";

const CALLOUT_TONE_MAP: Record<string, { tone: CalloutTone; glyph: string }> = {
  NOTE: { tone: "note", glyph: "i" },
  INFO: { tone: "note", glyph: "i" },
  TODO: { tone: "note", glyph: "□" },
  TIP: { tone: "tip", glyph: "✦" },
  SUCCESS: { tone: "tip", glyph: "✓" },
  IMPORTANT: { tone: "important", glyph: "!" },
  WARNING: { tone: "warning", glyph: "▲" },
  CAUTION: { tone: "caution", glyph: "✕" },
  BUG: { tone: "caution", glyph: "✕" },
  EXAMPLE: { tone: "important", glyph: "◇" },
  QUOTE: { tone: "quote", glyph: "“" },
};

class CalloutBadgeWidget extends WidgetType {
  constructor(
    readonly label: string,
    readonly tone: CalloutTone,
    readonly glyph: string
  ) {
    super();
  }

  eq(other: CalloutBadgeWidget): boolean {
    return this.label === other.label && this.tone === other.tone;
  }

  toDOM(): HTMLElement {
    const badge = document.createElement("span");
    badge.className = `cm-md-callout-badge cm-md-callout-badge-${this.tone}`;

    const icon = document.createElement("span");
    icon.className = "cm-md-callout-glyph";
    icon.textContent = this.glyph;
    badge.appendChild(icon);

    const text = document.createElement("span");
    text.textContent = this.label;
    badge.appendChild(text);
    return badge;
  }

  ignoreEvent(): boolean {
    return false;
  }
}

class ImageWidget extends WidgetType {
  constructor(
    readonly alt: string,
    readonly resolvedSrc: string,
    readonly rawSrc: string,
    readonly pos: number
  ) {
    super();
  }

  eq(other: ImageWidget): boolean {
    return (
      this.alt === other.alt &&
      this.resolvedSrc === other.resolvedSrc &&
      this.pos === other.pos
    );
  }

  toDOM(view: EditorView): HTMLElement {
    const wrap = document.createElement("span");
    wrap.className = "cm-md-image-widget";
    wrap.title = `${this.alt || this.rawSrc} (Click to edit Markdown)`;

    const img = document.createElement("img");
    img.src = this.resolvedSrc;
    img.alt = this.alt;
    img.loading = "lazy";
    img.className = "cm-md-image-img";

    img.addEventListener("error", () => {
      wrap.innerHTML = "";
      const fallback = document.createElement("span");
      fallback.className = "cm-md-image-fallback";
      fallback.textContent = `[IMG] ${this.alt || this.rawSrc}`;
      wrap.appendChild(fallback);
    });

    wrap.appendChild(img);

    if (this.alt) {
      const cap = document.createElement("span");
      cap.className = "cm-md-image-caption";
      cap.textContent = this.alt;
      wrap.appendChild(cap);
    }

    wrap.addEventListener("mousedown", (e) => {
      e.preventDefault();
      view.dispatch({
        selection: { anchor: this.pos },
        effects: setFocusEffect.of(true),
      });
      view.focus();
    });

    return wrap;
  }

  ignoreEvent(): boolean {
    return true;
  }
}

/* ============================================================================
   StateField for Multi-Line Block Decorations (GFM Tables & YAML Frontmatter)
   ============================================================================ */

function getActiveLineNumbersFromState(state: EditorState): Set<number> {
  const lines = new Set<number>();
  if (!state.field(focusField, false)) return lines;
  const doc = state.doc;
  for (const range of state.selection.ranges) {
    const startLine = doc.lineAt(range.from).number;
    const endLine = doc.lineAt(range.to).number;
    for (let ln = startLine; ln <= endLine; ln++) {
      lines.add(ln);
    }
  }
  return lines;
}

function buildBlockDecorations(state: EditorState): DecorationSet {
  const doc = state.doc;
  const activeLines = getActiveLineNumbersFromState(state);
  const ranges: Range<Decoration>[] = [];

  const isRangeActive = (from: number, to: number): boolean => {
    const startLn = doc.lineAt(from).number;
    const endLn = doc.lineAt(Math.max(from, to - 1)).number;
    for (let ln = startLn; ln <= endLn; ln++) {
      if (activeLines.has(ln)) return true;
    }
    return false;
  };

  // 1. YAML Frontmatter at top of document
  let fmEnd = -1;
  const fm = parseFrontmatter(doc);
  if (fm) {
    fmEnd = fm.to;
    if (!isRangeActive(0, fm.to)) {
      const raw = doc.sliceString(0, fm.to);
      ranges.push(
        Decoration.replace({
          widget: new FrontmatterWidget(raw, fm.entries),
          block: true,
        }).range(0, fm.to)
      );
    }
  }

  // 2. GFM Tables
  const tree = ensureSyntaxTree(state, doc.length, 40) ?? syntaxTree(state);
  tree.iterate({
    enter(node) {
      if (fmEnd > 0 && node.from < fmEnd) return false;
      if (node.name === "Table") {
        if (!isRangeActive(node.from, node.to)) {
          const raw = doc.sliceString(node.from, node.to);
          const parsed = parseGfmTable(raw);
          if (parsed) {
            ranges.push(
              Decoration.replace({
                widget: new TableWidget(raw, node.from, parsed),
                block: true,
              }).range(node.from, node.to)
            );
          }
        }
        return false;
      }
    },
  });

  return Decoration.set(ranges, true);
}

const blockDecorationsField = StateField.define<DecorationSet>({
  create(state) {
    return buildBlockDecorations(state);
  },
  update(value, tr) {
    if (
      tr.docChanged ||
      tr.selection ||
      tr.effects.some((e) => e.is(setFocusEffect))
    ) {
      return buildBlockDecorations(tr.state);
    }
    return value;
  },
  provide: (field) => EditorView.decorations.from(field),
});

/* ============================================================================
   ViewPlugin for Inline & Line Decorations
   ============================================================================ */

function getActiveLineNumbers(view: EditorView): Set<number> {
  const lines = new Set<number>();
  if (!view.hasFocus) return lines;
  const doc = view.state.doc;
  for (const range of view.state.selection.ranges) {
    const startLine = doc.lineAt(range.from).number;
    const endLine = doc.lineAt(range.to).number;
    for (let ln = startLine; ln <= endLine; ln++) {
      lines.add(ln);
    }
  }
  return lines;
}

function buildInlineDecorations(view: EditorView, baseDir?: string): DecorationSet {
  const doc = view.state.doc;
  const activeLines = getActiveLineNumbers(view);
  const ranges: Range<Decoration>[] = [];
  const replacedSpans: Array<[number, number]> = [];
  const excludedCodeSpans: Array<[number, number]> = [];

  const isRangeActive = (from: number, to: number): boolean => {
    const startLn = doc.lineAt(from).number;
    const endLn = doc.lineAt(Math.max(from, to - 1)).number;
    for (let ln = startLn; ln <= endLn; ln++) {
      if (activeLines.has(ln)) return true;
    }
    return false;
  };

  const addReplace = (from: number, to: number, deco: Decoration) => {
    if (from >= to) return;
    for (const [rFrom, rTo] of replacedSpans) {
      if (from < rTo && to > rFrom) return;
    }
    replacedSpans.push([from, to]);
    ranges.push(deco.range(from, to));
  };

  const isInExcludedCode = (from: number, to: number): boolean => {
    for (const [cFrom, cTo] of excludedCodeSpans) {
      if (from < cTo && to > cFrom) return true;
    }
    return false;
  };

  const fm = parseFrontmatter(doc);
  const fmEnd = fm ? fm.to : -1;

  for (const { from, to } of view.visibleRanges) {
    syntaxTree(view.state).iterate({
      from,
      to,
      enter(node) {
        const name = node.name;
        const nFrom = node.from;
        const nTo = node.to;

        // Skip inactive YAML frontmatter (handled by StateField)
        if (fmEnd > 0 && nFrom < fmEnd && !isRangeActive(0, fmEnd)) {
          return false;
        }

        // Skip inactive tables (handled by StateField block widget)
        if (name === "Table") {
          if (!isRangeActive(nFrom, nTo)) {
            excludedCodeSpans.push([nFrom, nTo]);
            return false;
          }
          return;
        }

        // ATX Headings (H1 - H6)
        if (
          name === "ATXHeading1" ||
          name === "ATXHeading2" ||
          name === "ATXHeading3" ||
          name === "ATXHeading4" ||
          name === "ATXHeading5" ||
          name === "ATXHeading6"
        ) {
          const level = name.slice(-1);
          const line = doc.lineAt(nFrom);
          ranges.push(Decoration.line({ class: `cm-md-h${level}` }).range(line.from));
          return;
        }

        // Setext Headings (`===` / `---` underline)
        if (name === "SetextHeading1" || name === "SetextHeading2") {
          const cls = name === "SetextHeading1" ? "cm-md-h1" : "cm-md-h2";
          const startLn = doc.lineAt(nFrom).number;
          const endLn = doc.lineAt(Math.max(nFrom, nTo - 1)).number;
          for (let ln = startLn; ln < endLn; ln++) {
            ranges.push(Decoration.line({ class: cls }).range(doc.line(ln).from));
          }
          if (!isRangeActive(nFrom, nTo)) {
            const underlineLine = doc.line(endLn);
            ranges.push(
              Decoration.line({ class: "cm-md-setext-underline-hidden" }).range(underlineLine.from)
            );
            addReplace(underlineLine.from, underlineLine.to, Decoration.replace({}));
          }
          return;
        }

        // Hide `# ` heading marks when not editing line
        if (name === "HeaderMark") {
          if (
            node.node.parent?.name === "SetextHeading1" ||
            node.node.parent?.name === "SetextHeading2"
          ) {
            return;
          }
          if (!isRangeActive(nFrom, nTo)) {
            const afterChar = doc.sliceString(nTo, Math.min(doc.length, nTo + 1));
            const hideTo = afterChar === " " ? nTo + 1 : nTo;
            addReplace(nFrom, hideTo, Decoration.replace({}));
          }
          return;
        }

        // Bold
        if (name === "StrongEmphasis") {
          ranges.push(Decoration.mark({ class: "cm-md-bold" }).range(nFrom, nTo));
          return;
        }

        // Italic
        if (name === "Emphasis") {
          ranges.push(Decoration.mark({ class: "cm-md-italic" }).range(nFrom, nTo));
          return;
        }

        // Strikethrough
        if (name === "Strikethrough") {
          ranges.push(Decoration.mark({ class: "cm-md-strike" }).range(nFrom, nTo));
          return;
        }

        // Inline code
        if (name === "InlineCode") {
          excludedCodeSpans.push([nFrom, nTo]);
          ranges.push(Decoration.mark({ class: "cm-md-inline-code" }).range(nFrom, nTo));
          return;
        }

        // Hide formatting markers (`*`, `**`, `` ` ``, `~~`) when line is not active
        if (
          name === "EmphasisMark" ||
          name === "CodeMark" ||
          name === "StrikethroughMark"
        ) {
          if (name === "CodeMark" && node.node.parent?.name === "FencedCode") {
            return;
          }
          if (!isRangeActive(nFrom, nTo)) {
            addReplace(nFrom, nTo, Decoration.replace({}));
          }
          return;
        }

        // Escaped punctuation (`\*`, `\#`, `\|`) -> hide leading backslash
        if (name === "Escape") {
          if (!isRangeActive(nFrom, nTo) && nTo - nFrom >= 2) {
            addReplace(nFrom, nFrom + 1, Decoration.replace({}));
          }
          return;
        }

        // Blockquotes & GitHub/Obsidian Callouts (`> [!NOTE]`)
        if (name === "Blockquote") {
          const startLn = doc.lineAt(nFrom).number;
          const endLn = doc.lineAt(Math.max(nFrom, nTo - 1)).number;
          const firstLine = doc.line(startLn);
          const calloutMatch = firstLine.text.match(
            /^(\s*>\s*)(\[!([A-Za-z]+)\])(?:\s+(.*))?$/
          );
          const calloutKey = calloutMatch?.[3]?.toUpperCase();
          const calloutMeta = calloutKey ? CALLOUT_TONE_MAP[calloutKey] : undefined;

          if (calloutMatch && calloutMeta) {
            for (let ln = startLn; ln <= endLn; ln++) {
              const line = doc.line(ln);
              const parts = ["cm-md-callout", `cm-md-callout-${calloutMeta.tone}`];
              if (ln === startLn) parts.push("cm-md-callout-first");
              if (ln === endLn) parts.push("cm-md-callout-last");
              ranges.push(Decoration.line({ class: parts.join(" ") }).range(line.from));
            }
            if (!activeLines.has(startLn)) {
              const badgeStart = firstLine.from + calloutMatch[1].length;
              const badgeEnd = badgeStart + calloutMatch[2].length;
              addReplace(
                badgeStart,
                badgeEnd,
                Decoration.replace({
                  widget: new CalloutBadgeWidget(
                    calloutKey!,
                    calloutMeta.tone,
                    calloutMeta.glyph
                  ),
                })
              );
              if (calloutMatch[4]) {
                ranges.push(
                  Decoration.mark({ class: "cm-md-callout-title" }).range(
                    Math.min(firstLine.to, badgeEnd + 1),
                    firstLine.to
                  )
                );
              }
            }
          } else {
            for (let ln = startLn; ln <= endLn; ln++) {
              const line = doc.line(ln);
              ranges.push(Decoration.line({ class: "cm-md-quote-line" }).range(line.from));
            }
          }
          return;
        }

        if (name === "QuoteMark") {
          if (!isRangeActive(nFrom, nTo)) {
            const after = doc.sliceString(nTo, Math.min(doc.length, nTo + 1));
            const hideTo = after === " " ? nTo + 1 : nTo;
            addReplace(nFrom, hideTo, Decoration.replace({}));
          }
          return;
        }

        // Unordered list bullets (`- `, `* `, `+ `) & Ordered list markers (`1. `)
        if (name === "ListMark") {
          const text = doc.sliceString(nFrom, nTo);
          if ((text === "-" || text === "*" || text === "+") && !isRangeActive(nFrom, nTo)) {
            const line = doc.lineAt(nFrom);
            const rest = doc.sliceString(nTo, line.to);
            const after = doc.sliceString(nTo, Math.min(doc.length, nTo + 1));
            const hideTo = after === " " ? nTo + 1 : nTo;
            if (/^\s\[[ xX]\]/.test(rest)) {
              addReplace(nFrom, hideTo, Decoration.replace({}));
            } else {
              addReplace(nFrom, hideTo, Decoration.replace({ widget: new BulletWidget() }));
            }
          } else if (/^\d+[.)]$/.test(text)) {
            ranges.push(Decoration.mark({ class: "cm-md-ol-mark" }).range(nFrom, nTo));
          }
          return;
        }

        // Interactive GFM task checkboxes (`[ ]` / `[x]`)
        if (name === "TaskMarker") {
          if (!isRangeActive(nFrom, nTo)) {
            const raw = doc.sliceString(nFrom, nTo);
            const checked = raw.toLowerCase() === "[x]";
            addReplace(
              nFrom,
              nTo,
              Decoration.replace({ widget: new CheckboxWidget(checked, nFrom) })
            );
            if (checked) {
              const line = doc.lineAt(nFrom);
              if (nTo < line.to) {
                ranges.push(Decoration.mark({ class: "cm-md-task-done" }).range(nTo, line.to));
              }
            }
          }
          return;
        }

        // Horizontal rule (`---`, `***`, `___`)
        if (name === "HorizontalRule") {
          if (!isRangeActive(nFrom, nTo)) {
            addReplace(nFrom, nTo, Decoration.replace({ widget: new HrWidget() }));
          }
          return;
        }

        // Images `![alt](src)`
        if (name === "Image") {
          excludedCodeSpans.push([nFrom, nTo]);
          if (!isRangeActive(nFrom, nTo)) {
            const raw = doc.sliceString(nFrom, nTo);
            const m = raw.match(/^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)$/);
            if (m) {
              const alt = m[1];
              const rawSrc = m[2];
              const resolved = resolveImageSource(rawSrc, baseDir);
              addReplace(
                nFrom,
                nTo,
                Decoration.replace({
                  widget: new ImageWidget(alt, resolved, rawSrc, nFrom),
                })
              );
              return false;
            }
          }
          return;
        }

        // Links `[label](url)`
        if (name === "Link") {
          if (!isRangeActive(nFrom, nTo)) {
            const raw = doc.sliceString(nFrom, nTo);
            const closeBracket = raw.indexOf("](");
            if (raw.startsWith("[") && closeBracket > 1 && raw.endsWith(")")) {
              const href = raw.slice(closeBracket + 2, -1).trim().split(/\s+/)[0];
              addReplace(nFrom, nFrom + 1, Decoration.replace({}));
              ranges.push(
                Decoration.mark({
                  class: "cm-md-link",
                  attributes: {
                    "data-md-href": href,
                    title: href.startsWith("#")
                      ? `Jump to ${href} (Ctrl+Click)`
                      : `${href} (Ctrl+Click to open)`,
                  },
                }).range(nFrom + 1, nFrom + closeBracket)
              );
              addReplace(nFrom + closeBracket, nTo, Decoration.replace({}));
            }
          }
          return;
        }

        // Autolinks `<https://...>`
        if (name === "Autolink") {
          const raw = doc.sliceString(nFrom, nTo);
          const href = raw.slice(1, -1).trim();
          if (!isRangeActive(nFrom, nTo) && raw.startsWith("<") && raw.endsWith(">")) {
            addReplace(nFrom, nFrom + 1, Decoration.replace({}));
            ranges.push(
              Decoration.mark({
                class: "cm-md-link",
                attributes: {
                  "data-md-href": href,
                  title: `${href} (Ctrl+Click to open)`,
                },
              }).range(nFrom + 1, nTo - 1)
            );
            addReplace(nTo - 1, nTo, Decoration.replace({}));
          }
          return;
        }

        // Bare GFM URLs (`https://...` outside Link/Autolink/Image)
        if (name === "URL") {
          const parentName = node.node.parent?.name;
          if (parentName !== "Link" && parentName !== "Autolink" && parentName !== "Image") {
            const href = doc.sliceString(nFrom, nTo).trim();
            ranges.push(
              Decoration.mark({
                class: "cm-md-link",
                attributes: {
                  "data-md-href": href,
                  title: `${href} (Ctrl+Click to open)`,
                },
              }).range(nFrom, nTo)
            );
          }
          return;
        }

        // Fenced code blocks (` ``` `) with language header + Copy button
        if (name === "FencedCode") {
          excludedCodeSpans.push([nFrom, nTo]);
          const startLn = doc.lineAt(nFrom).number;
          const endLn = doc.lineAt(Math.max(nFrom, nTo - 1)).number;
          const firstLine = doc.line(startLn);
          const lastLine = doc.line(endLn);
          const openMatch = firstLine.text.trim().match(/^(?:`{3,}|~{3,})\s*([^\s]*)/);
          const lang = openMatch?.[1] ?? "";
          const hasClosingFence =
            endLn > startLn && /^(?:`{3,}|~{3,})\s*$/.test(lastLine.text.trim());
          const bodyStartLn = startLn + 1;
          const bodyEndLn = hasClosingFence ? endLn - 1 : endLn;
          const codeBody =
            bodyStartLn <= bodyEndLn
              ? doc.sliceString(doc.line(bodyStartLn).from, doc.line(bodyEndLn).to)
              : "";

          for (let ln = startLn; ln <= endLn; ln++) {
            const line = doc.line(ln);
            const classes = ["cm-md-codeblock-line"];
            if (ln === startLn) classes.push("cm-md-codeblock-first");
            if (ln === endLn) classes.push("cm-md-codeblock-last");
            if (ln === endLn && hasClosingFence && !activeLines.has(ln)) {
              classes.push("cm-md-codeblock-footer-hidden");
            }
            ranges.push(Decoration.line({ class: classes.join(" ") }).range(line.from));
          }

          if (!activeLines.has(startLn) && firstLine.from < firstLine.to) {
            addReplace(
              firstLine.from,
              firstLine.to,
              Decoration.replace({
                widget: new CodeHeaderWidget(lang, codeBody, firstLine.from),
              })
            );
          }

          if (hasClosingFence && !activeLines.has(endLn) && lastLine.from < lastLine.to) {
            addReplace(lastLine.from, lastLine.to, Decoration.replace({}));
          }
          return;
        }

        // Indented code blocks
        if (name === "CodeBlock") {
          excludedCodeSpans.push([nFrom, nTo]);
          const startLn = doc.lineAt(nFrom).number;
          const endLn = doc.lineAt(Math.max(nFrom, nTo - 1)).number;
          for (let ln = startLn; ln <= endLn; ln++) {
            const line = doc.line(ln);
            const classes = ["cm-md-codeblock-line"];
            if (ln === startLn) classes.push("cm-md-codeblock-first");
            if (ln === endLn) classes.push("cm-md-codeblock-last");
            ranges.push(Decoration.line({ class: classes.join(" ") }).range(line.from));
          }
        }
      },
    });

    // Extra inline syntax not in base Lezer GFM: ==highlight==, <kbd>, <sub>, <sup>
    const startLn = doc.lineAt(from).number;
    const endLn = doc.lineAt(to).number;
    const extraRe =
      /(==)([^=\n]+?)(==)|(<kbd>)([^<\n]+?)(<\/kbd>)|(<sub>)([^<\n]+?)(<\/sub>)|(<sup>)([^<\n]+?)(<\/sup>)/g;

    for (let ln = startLn; ln <= endLn; ln++) {
      const line = doc.line(ln);
      if (fmEnd > 0 && line.from < fmEnd && !isRangeActive(0, fmEnd)) continue;
      const lineActive = activeLines.has(ln);
      extraRe.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = extraRe.exec(line.text)) !== null) {
        const mFrom = line.from + m.index;
        const mTo = mFrom + m[0].length;
        if (isInExcludedCode(mFrom, mTo)) continue;

        let openLen = 0;
        let closeLen = 0;
        let cls = "";
        if (m[1]) {
          openLen = 2;
          closeLen = 2;
          cls = "cm-md-highlight";
        } else if (m[4]) {
          openLen = 5;
          closeLen = 6;
          cls = "cm-md-kbd";
        } else if (m[7]) {
          openLen = 5;
          closeLen = 6;
          cls = "cm-md-sub";
        } else if (m[10]) {
          openLen = 5;
          closeLen = 6;
          cls = "cm-md-sup";
        }

        if (cls) {
          ranges.push(
            Decoration.mark({ class: cls }).range(mFrom + openLen, mTo - closeLen)
          );
          if (!lineActive) {
            addReplace(mFrom, mFrom + openLen, Decoration.replace({}));
            addReplace(mTo - closeLen, mTo, Decoration.replace({}));
          }
        }
      }
    }
  }

  return Decoration.set(ranges, true);
}

/* ============================================================================
   Public Extension Factory
   ============================================================================ */

export function createMarkdownLivePreview(
  options?: MarkdownLivePreviewOptions
): Extension {
  const baseDir = options?.baseDir;

  const inlinePlugin = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;

      constructor(view: EditorView) {
        this.decorations = buildInlineDecorations(view, baseDir);
      }

      update(update: ViewUpdate) {
        if (
          update.docChanged ||
          update.selectionSet ||
          update.viewportChanged ||
          update.focusChanged
        ) {
          this.decorations = buildInlineDecorations(update.view, baseDir);
        }
      }
    },
    {
      decorations: (v) => v.decorations,
    }
  );

  const eventHandlers = EditorView.domEventHandlers({
    focus(_event, view) {
      if (!view.state.field(focusField, false)) {
        view.dispatch({ effects: setFocusEffect.of(true) });
      }
    },
    blur(_event, view) {
      if (view.state.field(focusField, false)) {
        view.dispatch({ effects: setFocusEffect.of(false) });
      }
    },
    mousedown(event, view) {
      const target = event.target as HTMLElement | null;
      const linkEl = target?.closest<HTMLElement>("[data-md-href]");
      if (!linkEl) return false;
      const href = linkEl.dataset.mdHref;
      if (!href) return false;

      // Open on Ctrl/Cmd+Click anytime, or plain click when unfocused or for #anchor jumps
      const isAnchor = href.startsWith("#");
      if (event.ctrlKey || event.metaKey || !view.hasFocus || (isAnchor && !event.shiftKey)) {
        event.preventDefault();
        openMarkdownHref(href, view);
        return true;
      }
      return false;
    },
  });

  return [focusField, blockDecorationsField, inlinePlugin, eventHandlers];
}

export const markdownLivePreview: Extension = createMarkdownLivePreview();
