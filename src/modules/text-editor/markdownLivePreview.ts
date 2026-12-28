import type { Extension } from "@codemirror/state";
import {
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
} from "@codemirror/view";
import { blockDecorationsField } from "./live-preview/blockDecorations";
import { focusField, setFocusEffect } from "./live-preview/focusState";
import { buildInlineDecorations } from "./live-preview/inlineDecorations";
import { openMarkdownHref } from "./live-preview/linksAndSlugs";

export interface MarkdownLivePreviewOptions {
  /** Directory of the open Markdown file (or workspace root) for resolving relative image paths */
  baseDir?: string;
}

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

      const isAnchor = href.startsWith("#");
      if (
        event.ctrlKey ||
        event.metaKey ||
        !view.hasFocus ||
        (isAnchor && !event.shiftKey)
      ) {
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
