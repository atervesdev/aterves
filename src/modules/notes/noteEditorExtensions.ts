import type { Extension } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, ViewPlugin } from "@codemirror/view";
import { computeLineDiff } from "../../core/diff";

export function createRevisionDiffExtension(otherText: string, side: "old" | "new"): Extension {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = this.build(view);
      }
      update(update: { view: EditorView; docChanged: boolean }) {
        if (update.docChanged) this.decorations = this.build(update.view);
      }
      build(view: EditorView): DecorationSet {
        const current = view.state.doc.toString();
        const diff =
          side === "old"
            ? computeLineDiff(current, otherText)
            : computeLineDiff(otherText, current);
        const changed = new Set<number>();
        diff.split.forEach((row) => {
          if (side === "old" && row.leftKind === "del" && row.leftNum) {
            changed.add(row.leftNum);
          }
          if (side === "new" && row.rightKind === "add" && row.rightNum) {
            changed.add(row.rightNum);
          }
        });
        const ranges = [...changed].map((lineNo) => {
          const line = view.state.doc.line(lineNo);
          const color =
            side === "old" ? "rgba(217, 56, 41, 0.13)" : "rgba(34, 160, 107, 0.13)";
          return Decoration.line({
            attributes: { style: `background-color:${color}` },
          }).range(line.from);
        });
        return Decoration.set(ranges, true);
      }
    },
    { decorations: (value) => value.decorations }
  );
}
