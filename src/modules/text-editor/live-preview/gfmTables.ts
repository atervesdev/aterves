import { type EditorView, WidgetType } from "@codemirror/view";
import { setFocusEffect } from "./focusState";
import { renderInlineMarkdownToDom } from "./linksAndSlugs";

export type ColumnAlign = "left" | "center" | "right";

export interface ParsedTable {
  headers: string[];
  alignments: ColumnAlign[];
  rows: string[][];
  lineOffsets: number[];
}

export function splitTableRow(line: string): string[] {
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

export function parseGfmTable(raw: string): ParsedTable | null {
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

export class TableWidget extends WidgetType {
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
