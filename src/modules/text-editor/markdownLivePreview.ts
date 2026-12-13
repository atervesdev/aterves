import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
} from "@codemirror/view";
import type { Range } from "@codemirror/state";
import { syntaxTree } from "@codemirror/language";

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

function getActiveLineNumbers(view: EditorView): Set<number> {
  const lines = new Set<number>();
  // When editor isn't focused, render the entire document cleanly as formatted Markdown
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

function buildMarkdownDecorations(view: EditorView): DecorationSet {
  const doc = view.state.doc;
  const activeLines = getActiveLineNumbers(view);
  const ranges: Range<Decoration>[] = [];
  const replacedSpans: Array<[number, number]> = [];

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

  for (const { from, to } of view.visibleRanges) {
    syntaxTree(view.state).iterate({
      from,
      to,
      enter(node) {
        const name = node.name;
        const nFrom = node.from;
        const nTo = node.to;

        // Headings (H1 - H3)
        if (name === "ATXHeading1" || name === "ATXHeading2" || name === "ATXHeading3") {
          const cls =
            name === "ATXHeading1"
              ? "cm-md-h1"
              : name === "ATXHeading2"
              ? "cm-md-h2"
              : "cm-md-h3";
          const line = doc.lineAt(nFrom);
          ranges.push(Decoration.line({ class: cls }).range(line.from));
          return;
        }

        // Hide `# ` heading marks when not editing line
        if (name === "HeaderMark") {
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

        // Blockquotes
        if (name === "Blockquote") {
          const startLn = doc.lineAt(nFrom).number;
          const endLn = doc.lineAt(Math.max(nFrom, nTo - 1)).number;
          for (let ln = startLn; ln <= endLn; ln++) {
            const line = doc.line(ln);
            ranges.push(Decoration.line({ class: "cm-md-quote-line" }).range(line.from));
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

        // Unordered list bullets (`- `, `* `)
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
          }
          return;
        }

        // Horizontal rule (`---`)
        if (name === "HorizontalRule") {
          if (!isRangeActive(nFrom, nTo)) {
            addReplace(nFrom, nTo, Decoration.replace({ widget: new HrWidget() }));
          }
          return;
        }

        // Links `[label](url)`
        if (name === "Link") {
          if (!isRangeActive(nFrom, nTo)) {
            const raw = doc.sliceString(nFrom, nTo);
            const closeBracket = raw.indexOf("](");
            if (raw.startsWith("[") && closeBracket > 1 && raw.endsWith(")")) {
              addReplace(nFrom, nFrom + 1, Decoration.replace({}));
              ranges.push(
                Decoration.mark({ class: "cm-md-link" }).range(nFrom + 1, nFrom + closeBracket)
              );
              addReplace(nFrom + closeBracket, nTo, Decoration.replace({}));
            }
          }
          return;
        }

        // Fenced code blocks (` ``` `)
        if (name === "FencedCode") {
          const startLn = doc.lineAt(nFrom).number;
          const endLn = doc.lineAt(Math.max(nFrom, nTo - 1)).number;
          for (let ln = startLn; ln <= endLn; ln++) {
            const line = doc.line(ln);
            ranges.push(Decoration.line({ class: "cm-md-codeblock-line" }).range(line.from));
          }
        }
      },
    });
  }

  return Decoration.set(ranges, true);
}

export const markdownLivePreview = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;

    constructor(view: EditorView) {
      this.decorations = buildMarkdownDecorations(view);
    }

    update(update: ViewUpdate) {
      if (
        update.docChanged ||
        update.selectionSet ||
        update.viewportChanged ||
        update.focusChanged
      ) {
        this.decorations = buildMarkdownDecorations(update.view);
      }
    }
  },
  {
    decorations: (v) => v.decorations,
  }
);
