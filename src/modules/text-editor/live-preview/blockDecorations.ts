import { type EditorState, type Range, StateField } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView } from "@codemirror/view";
import { ensureSyntaxTree, syntaxTree } from "@codemirror/language";
import { focusField, setFocusEffect } from "./focusState";
import { FrontmatterWidget, parseFrontmatter } from "./frontmatter";
import { parseGfmTable, TableWidget } from "./gfmTables";

export function getActiveLineNumbersFromState(state: EditorState): Set<number> {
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

export function buildBlockDecorations(state: EditorState): DecorationSet {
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

export const blockDecorationsField = StateField.define<DecorationSet>({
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
