import type { EditorState } from "@codemirror/state";
import { type EditorView, WidgetType } from "@codemirror/view";
import { setFocusEffect } from "./focusState";

export interface FrontmatterEntry {
  key: string;
  value: string;
  list?: string[];
}

export function parseFrontmatter(
  doc: EditorState["doc"]
): { to: number; entries: FrontmatterEntry[] } | null {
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
    if (!kvMatch) return null;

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

export class FrontmatterWidget extends WidgetType {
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
