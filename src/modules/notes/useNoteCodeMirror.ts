import { useEffect, type RefObject } from "react";
import { EditorState, type Extension } from "@codemirror/state";
import {
  EditorView,
  drawSelection,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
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
import { highlightSelectionMatches, search, searchKeymap } from "@codemirror/search";
import {
  createAtervesTheme,
  getLanguageExtension,
} from "../text-editor/atervesTheme";
import { markdownLivePreview } from "../text-editor/markdownLivePreview";
import { createRevisionDiffExtension } from "./noteEditorExtensions";
import type { NoteHistoryItem } from "./api";

interface UseNoteCodeMirrorOptions {
  activeNoteId: string | null;
  mdMode: "live" | "source";
  selectedHistory: NoteHistoryItem | null;
  placeholderText: string;
  isActive: boolean;
  containerRef: RefObject<HTMLDivElement | null>;
  historyEditorRef: RefObject<HTMLDivElement | null>;
  viewRef: RefObject<EditorView | null>;
  currentContentRef: RefObject<string>;
  flushSaveRef: RefObject<() => Promise<void>>;
  saveTimerRef: RefObject<number | null>;
  scheduleAutoSave: () => void;
  onOpenFind: (replace: boolean) => void;
}

export function useNoteCodeMirror({
  activeNoteId,
  mdMode,
  selectedHistory,
  placeholderText,
  isActive,
  containerRef,
  historyEditorRef,
  viewRef,
  currentContentRef,
  flushSaveRef,
  saveTimerRef,
  scheduleAutoSave,
  onOpenFind,
}: UseNoteCodeMirrorOptions) {
  // Mount CodeMirror 6 for the active note
  useEffect(() => {
    if (!activeNoteId || !containerRef.current) return;
    const liveMd = mdMode === "live";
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
            void flushSaveRef.current();
            return true;
          },
        },
        {
          key: "Mod-f",
          run: () => {
            onOpenFind(false);
            return true;
          },
        },
        {
          key: "Mod-h",
          run: () => {
            onOpenFind(true);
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
      placeholder(placeholderText),
      ...getLanguageExtension("md"),
      EditorView.lineWrapping,
      ...(selectedHistory
        ? [
            lineNumbers(),
            highlightActiveLineGutter(),
            createRevisionDiffExtension(selectedHistory.content, "new"),
          ]
        : []),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) {
          currentContentRef.current = update.state.doc.toString();
          scheduleAutoSave();
        }
      }),
    ];

    if (liveMd) {
      extensions.push(markdownLivePreview);
    } else {
      extensions.push(lineNumbers(), highlightActiveLine(), highlightActiveLineGutter());
    }

    const view = new EditorView({
      state: EditorState.create({ doc: currentContentRef.current, extensions }),
      parent: containerRef.current,
    });
    viewRef.current = view;

    return () => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
        void flushSaveRef.current();
      }
      currentContentRef.current = view.state.doc.toString();
      view.destroy();
      viewRef.current = null;
    };
  }, [activeNoteId, mdMode, selectedHistory?.id, scheduleAutoSave, placeholderText, onOpenFind]);

  // Mount read-only revision diff editor
  useEffect(() => {
    if (!selectedHistory || !historyEditorRef.current) return;
    const liveMd = mdMode === "live";
    const extensions: Extension[] = [
      createAtervesTheme(liveMd),
      EditorState.readOnly.of(true),
      EditorView.editable.of(false),
      lineNumbers(),
      highlightActiveLineGutter(),
      ...getLanguageExtension("md"),
      EditorView.lineWrapping,
      createRevisionDiffExtension(
        viewRef.current?.state.doc.toString() ?? currentContentRef.current,
        "old"
      ),
    ];
    if (liveMd) extensions.push(markdownLivePreview);
    const view = new EditorView({
      state: EditorState.create({ doc: selectedHistory.content, extensions }),
      parent: historyEditorRef.current,
    });
    return () => view.destroy();
  }, [selectedHistory, mdMode, activeNoteId]);

  // Global Ctrl+S fallback
  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void flushSaveRef.current();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isActive]);
}
