import { useEffect, useRef, type RefObject } from "react";
import { EditorState, type Extension } from "@codemirror/state";
import {
  EditorView,
  keymap,
  lineNumbers,
  highlightActiveLine,
  highlightActiveLineGutter,
  drawSelection,
  placeholder,
} from "@codemirror/view";
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
} from "@codemirror/commands";
import { bracketMatching, indentOnInput } from "@codemirror/language";
import { closeBrackets, closeBracketsKeymap } from "@codemirror/autocomplete";
import { search, searchKeymap, highlightSelectionMatches } from "@codemirror/search";
import { createAtervesTheme, getLanguageExtension } from "./atervesTheme";
import { createMarkdownLivePreview } from "./markdownLivePreview";

export interface UseCodeMirrorViewOptions {
  enabled: boolean;
  containerRef: RefObject<HTMLDivElement | null>;
  initialDocRef: RefObject<string>;
  ext: string;
  isMarkdown: boolean;
  liveMd: boolean;
  itemPath: string;
  autoFocus?: boolean;
  onSave: () => void;
  onOpenFind: (replace: boolean) => void;
  onDocChange: (text: string, sourceView: EditorView) => void;
  onCursorChange?: (cursor: { ln: number; col: number }) => void;
  onFocus?: (view: EditorView) => void;
}

export function useCodeMirrorView({
  enabled,
  containerRef,
  initialDocRef,
  ext,
  isMarkdown,
  liveMd,
  itemPath,
  autoFocus = false,
  onSave,
  onOpenFind,
  onDocChange,
  onCursorChange,
  onFocus,
}: UseCodeMirrorViewOptions): RefObject<EditorView | null> {
  const viewRef = useRef<EditorView | null>(null);
  const saveRef = useRef(onSave);
  const openFindRef = useRef(onOpenFind);
  const docChangeRef = useRef(onDocChange);
  const cursorChangeRef = useRef(onCursorChange);
  const focusRef = useRef(onFocus);

  saveRef.current = onSave;
  openFindRef.current = onOpenFind;
  docChangeRef.current = onDocChange;
  cursorChangeRef.current = onCursorChange;
  focusRef.current = onFocus;

  useEffect(() => {
    if (!enabled || !containerRef.current) return;

    const extensions: Extension[] = [
      history(),
      drawSelection(),
      EditorState.allowMultipleSelections.of(true),
      indentOnInput(),
      bracketMatching(),
      closeBrackets(),
      search(),
      highlightSelectionMatches(),
      keymap.of([
        {
          key: "Mod-s",
          run: () => {
            saveRef.current();
            return true;
          },
        },
        {
          key: "Mod-f",
          run: () => {
            openFindRef.current(false);
            return true;
          },
        },
        {
          key: "Mod-h",
          run: () => {
            openFindRef.current(true);
            return true;
          },
        },
        indentWithTab,
        ...closeBracketsKeymap,
        ...defaultKeymap,
        ...historyKeymap,
        ...searchKeymap.filter((b) => b.key !== "Mod-f" && b.key !== "Mod-h"),
      ]),
      createAtervesTheme(liveMd),
      placeholder(isMarkdown ? "Start writing in Markdown…" : "Start typing…"),
      ...getLanguageExtension(ext),
      EditorView.domEventHandlers({
        focus: (_e, view) => {
          focusRef.current?.(view);
        },
      }),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) {
          docChangeRef.current(update.state.doc.toString(), update.view);
        }
        if (update.selectionSet || update.docChanged) {
          const head = update.state.selection.main.head;
          const line = update.state.doc.lineAt(head);
          cursorChangeRef.current?.({ ln: line.number, col: head - line.from + 1 });
        }
      }),
    ];

    if (liveMd) {
      const normalizedPath = itemPath.replace(/\\/g, "/");
      const lastSlash = normalizedPath.lastIndexOf("/");
      const baseDir = lastSlash > 0 ? normalizedPath.slice(0, lastSlash) : undefined;
      extensions.push(EditorView.lineWrapping, createMarkdownLivePreview({ baseDir }));
    } else {
      extensions.push(
        lineNumbers(),
        highlightActiveLine(),
        highlightActiveLineGutter()
      );
      if (isMarkdown || ext === "txt") {
        extensions.push(EditorView.lineWrapping);
      }
    }

    const state = EditorState.create({
      doc: initialDocRef.current ?? "",
      extensions,
    });

    const view = new EditorView({
      state,
      parent: containerRef.current,
    });
    viewRef.current = view;

    if (autoFocus) {
      view.focus();
    }

    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, [enabled, containerRef, initialDocRef, ext, isMarkdown, liveMd, itemPath, autoFocus]);

  return viewRef;
}

/**
 * Replaces the full document content of `target` while keeping scroll & cursor clamped.
 */
export function syncEditorDoc(target: EditorView | null, nextDoc: string) {
  if (!target) return;
  const current = target.state.doc.toString();
  if (current === nextDoc) return;
  const clampedAnchor = Math.min(target.state.selection.main.anchor, nextDoc.length);
  const clampedHead = Math.min(target.state.selection.main.head, nextDoc.length);
  target.dispatch({
    changes: { from: 0, to: current.length, insert: nextDoc },
    selection: { anchor: clampedAnchor, head: clampedHead },
  });
}
