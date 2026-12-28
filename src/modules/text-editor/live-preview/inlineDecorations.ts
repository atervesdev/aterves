import type { Range } from "@codemirror/state";
import { Decoration, type DecorationSet, type EditorView } from "@codemirror/view";
import { syntaxTree } from "@codemirror/language";
import { parseFrontmatter } from "./frontmatter";
import { resolveImageSource } from "./linksAndSlugs";
import {
  BulletWidget,
  CALLOUT_TONE_MAP,
  CalloutBadgeWidget,
  CheckboxWidget,
  CodeHeaderWidget,
  HrWidget,
  ImageWidget,
} from "./widgets";

export function getActiveLineNumbers(view: EditorView): Set<number> {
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

export function buildInlineDecorations(
  view: EditorView,
  baseDir?: string
): DecorationSet {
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

        if (fmEnd > 0 && nFrom < fmEnd && !isRangeActive(0, fmEnd)) {
          return false;
        }
        if (name === "Table") {
          if (!isRangeActive(nFrom, nTo)) {
            excludedCodeSpans.push([nFrom, nTo]);
            return false;
          }
          return;
        }
        if (
          name === "ATXHeading1" ||
          name === "ATXHeading2" ||
          name === "ATXHeading3" ||
          name === "ATXHeading4" ||
          name === "ATXHeading5" ||
          name === "ATXHeading6"
        ) {
          const level = name.slice(-1);
          ranges.push(
            Decoration.line({ class: `cm-md-h${level}` }).range(doc.lineAt(nFrom).from)
          );
          return;
        }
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
              Decoration.line({ class: "cm-md-setext-underline-hidden" }).range(
                underlineLine.from
              )
            );
            addReplace(underlineLine.from, underlineLine.to, Decoration.replace({}));
          }
          return;
        }
        if (name === "HeaderMark") {
          if (
            node.node.parent?.name === "SetextHeading1" ||
            node.node.parent?.name === "SetextHeading2"
          ) {
            return;
          }
          if (!isRangeActive(nFrom, nTo)) {
            const afterChar = doc.sliceString(nTo, Math.min(doc.length, nTo + 1));
            addReplace(
              nFrom,
              afterChar === " " ? nTo + 1 : nTo,
              Decoration.replace({})
            );
          }
          return;
        }
        if (name === "StrongEmphasis") {
          ranges.push(Decoration.mark({ class: "cm-md-bold" }).range(nFrom, nTo));
          return;
        }
        if (name === "Emphasis") {
          ranges.push(Decoration.mark({ class: "cm-md-italic" }).range(nFrom, nTo));
          return;
        }
        if (name === "Strikethrough") {
          ranges.push(Decoration.mark({ class: "cm-md-strike" }).range(nFrom, nTo));
          return;
        }
        if (name === "InlineCode") {
          excludedCodeSpans.push([nFrom, nTo]);
          ranges.push(Decoration.mark({ class: "cm-md-inline-code" }).range(nFrom, nTo));
          return;
        }
        if (
          name === "EmphasisMark" ||
          name === "CodeMark" ||
          name === "StrikethroughMark"
        ) {
          if (name === "CodeMark" && node.node.parent?.name === "FencedCode") return;
          if (!isRangeActive(nFrom, nTo)) {
            addReplace(nFrom, nTo, Decoration.replace({}));
          }
          return;
        }
        if (name === "Escape") {
          if (!isRangeActive(nFrom, nTo) && nTo - nFrom >= 2) {
            addReplace(nFrom, nFrom + 1, Decoration.replace({}));
          }
          return;
        }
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
              ranges.push(
                Decoration.line({ class: "cm-md-quote-line" }).range(doc.line(ln).from)
              );
            }
          }
          return;
        }
        if (name === "QuoteMark") {
          if (!isRangeActive(nFrom, nTo)) {
            const after = doc.sliceString(nTo, Math.min(doc.length, nTo + 1));
            addReplace(nFrom, after === " " ? nTo + 1 : nTo, Decoration.replace({}));
          }
          return;
        }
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
        if (name === "HorizontalRule") {
          if (!isRangeActive(nFrom, nTo)) {
            addReplace(nFrom, nTo, Decoration.replace({ widget: new HrWidget() }));
          }
          return;
        }
        if (name === "Image") {
          excludedCodeSpans.push([nFrom, nTo]);
          if (!isRangeActive(nFrom, nTo)) {
            const raw = doc.sliceString(nFrom, nTo);
            const m = raw.match(/^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)$/);
            if (m) {
              const alt = m[1];
              const rawSrc = m[2];
              addReplace(
                nFrom,
                nTo,
                Decoration.replace({
                  widget: new ImageWidget(alt, resolveImageSource(rawSrc, baseDir), rawSrc, nFrom),
                })
              );
              return false;
            }
          }
          return;
        }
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
