import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, ExternalLink, PanelRight, Save, Eye, Code2, Globe } from "lucide-react";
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
import type { Dictionary } from "../../core/i18n";
import type { WorkspaceItem } from "../../core/types";
import { readTextFile, writeTextFile } from "./api";
import {
  createAtervesTheme,
  getLanguageExtension,
  getLanguageLabel,
} from "./atervesTheme";
import { EditorFindBar } from "./EditorFindBar";
import { createMarkdownLivePreview } from "./markdownLivePreview";

interface TextEditorPaneProps {
  t: Dictionary;
  item: WorkspaceItem;
  onClose: () => void;
  onOpenExternal: (path: string) => void;
  onOpenInBrowser: (path: string) => void;
  onSaved: () => void;
  inspectorOpen: boolean;
  onToggleInspector: () => void;
  isActive?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
}

export function TextEditorPane({
  t,
  item,
  onClose,
  onOpenExternal,
  onOpenInBrowser,
  onSaved,
  inspectorOpen,
  onToggleInspector,
  isActive = true,
  onDirtyChange,
}: TextEditorPaneProps) {
  const ext = item.ext.toLowerCase();
  const isMarkdown = ext === "md" || ext === "markdown";
  const isHtml = ext === "html" || ext === "htm";

  const [mdMode, setMdMode] = useState<"live" | "source">("live");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [cursor, setCursor] = useState({ ln: 1, col: 1 });
  const [findOpen, setFindOpen] = useState(false);
  const [findReplaceInitial, setFindReplaceInitial] = useState(false);
  const [findFocusNonce, setFindFocusNonce] = useState(0);

  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const savedDocRef = useRef<string>("");
  const currentDocRef = useRef<string>("");
  const saveFnRef = useRef<() => Promise<void>>(async () => {});

  const handleSave = useCallback(async () => {
    if (saving || error || loading) return;
    const view = viewRef.current;
    const text = view ? view.state.doc.toString() : currentDocRef.current;
    setSaving(true);
    try {
      await writeTextFile(item.path, text);
      savedDocRef.current = text;
      setDirty(false);
      setJustSaved(true);
      onSaved();
      window.setTimeout(() => setJustSaved(false), 1500);
    } catch (err) {
      setError(typeof err === "string" ? err : String(err));
    } finally {
      setSaving(false);
    }
  }, [saving, error, loading, item.path, onSaved]);

  saveFnRef.current = handleSave;

  // Load file from disk whenever item.path changes
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setDirty(false);
    setJustSaved(false);

    void readTextFile(item.path, item.name)
      .then((payload) => {
        if (cancelled) return;
        const normalized = payload.content.replace(/\r\n/g, "\n");
        savedDocRef.current = normalized;
        currentDocRef.current = normalized;
        setCursor({ ln: 1, col: 1 });
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(typeof err === "string" ? err : String(err));
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [item.path, item.name]);

  // Mount / reconfigure CodeMirror 6 instance
  useEffect(() => {
    if (loading || error || !containerRef.current) return;

    const liveMd = isMarkdown && mdMode === "live";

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
            void saveFnRef.current();
            return true;
          },
        },
        {
          key: "Mod-f",
          run: () => {
            setFindReplaceInitial(false);
            setFindOpen(true);
            setFindFocusNonce((n) => n + 1);
            return true;
          },
        },
        {
          key: "Mod-h",
          run: () => {
            setFindReplaceInitial(true);
            setFindOpen(true);
            setFindFocusNonce((n) => n + 1);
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
      EditorView.updateListener.of((update) => {
        if (update.docChanged) {
          const text = update.state.doc.toString();
          currentDocRef.current = text;
          setDirty(text !== savedDocRef.current);
        }
        if (update.selectionSet || update.docChanged) {
          const head = update.state.selection.main.head;
          const line = update.state.doc.lineAt(head);
          setCursor({ ln: line.number, col: head - line.from + 1 });
        }
      }),
    ];

    if (liveMd) {
      const normalizedPath = item.path.replace(/\\/g, "/");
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
      doc: currentDocRef.current,
      extensions,
    });

    const view = new EditorView({
      state,
      parent: containerRef.current,
    });
    viewRef.current = view;

    // For code files focus right away; for Markdown Live Preview leave unfocused initially
    // so the whole document renders cleanly as Obsidian preview until the user clicks to edit!
    if (!liveMd) {
      view.focus();
    }

    return () => {
      currentDocRef.current = view.state.doc.toString();
      view.destroy();
      viewRef.current = null;
    };
  }, [loading, error, ext, isMarkdown, mdMode, item.path]);

  // Report dirty state up to the tab bar
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  // Global Ctrl+S fallback when editor isn't focused
  useEffect(() => {
    if (!isActive) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void saveFnRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isActive]);

  return (
    <section
      className="flex-1 flex flex-col min-w-0"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      {/* Editor Top Bar (46px matching ExplorerPane) */}
      <div
        className="h-[46px] shrink-0 border-b px-4 flex items-center justify-between gap-3"
        style={{ borderColor: "var(--rule)" }}
      >
        {/* Left: Back + Filename + Dirty Indicator */}
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            onClick={onClose}
            className="h-7 px-2 flex items-center gap-1.5 rounded-[2px] text-[11.5px] font-light hover:bg-[var(--bg-hover)] transition-colors cursor-pointer shrink-0"
            style={{ color: "var(--ink-secondary)" }}
          >
            <ArrowLeft className="w-3.5 h-3.5 stroke-[1.35]" />
            <span>{t.settingsBack}</span>
          </button>

          <span className="text-[11px]" style={{ color: "var(--ink-faint)" }}>
            /
          </span>

          <div className="flex items-center gap-2 min-w-0">
            <span
              className="text-[13px] font-normal truncate"
              style={{ color: "var(--ink-primary)" }}
            >
              {item.name}
            </span>
            {dirty && (
              <span
                className="w-1.5 h-1.5 rounded-full shrink-0"
                style={{ backgroundColor: "var(--accent)" }}
                title={t.editorUnsaved}
              />
            )}
          </div>
        </div>

        {/* Right: Markdown Live/Source toggle + Save + Open External + Dossier */}
        <div className="flex items-center gap-1.5 shrink-0">
          {isMarkdown && (
            <button
              onClick={() =>
                setMdMode((m) => (m === "live" ? "source" : "live"))
              }
              className="h-7 px-2.5 rounded-[2px] flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
              style={{
                backgroundColor:
                  mdMode === "live" ? "var(--bg-active)" : "transparent",
                color:
                  mdMode === "live"
                    ? "var(--ink-primary)"
                    : "var(--ink-muted)",
              }}
              title="Toggle Obsidian Live Preview / Raw Source"
            >
              {mdMode === "live" ? (
                <Eye className="w-3.5 h-3.5 stroke-[1.3]" />
              ) : (
                <Code2 className="w-3.5 h-3.5 stroke-[1.3]" />
              )}
              <span>{mdMode === "live" ? "Live" : "Source"}</span>
            </button>
          )}

          {isHtml && (
            <button
              onClick={() => onOpenInBrowser(item.path)}
              className="h-7 px-2.5 rounded-[2px] flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
              style={{ color: "var(--ink-secondary)" }}
              title={t.ctxOpenInBrowser}
            >
              <Globe className="w-3.5 h-3.5 stroke-[1.3]" />
              <span>Browser</span>
            </button>
          )}

          <button
            onClick={() => void handleSave()}
            disabled={!dirty && !saving}
            className="h-7 px-3 rounded-[2px] flex items-center gap-1.5 text-[11.5px] font-light transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-default"
            style={{
              backgroundColor: dirty ? "var(--ink-primary)" : "transparent",
              color: dirty
                ? "var(--bg-canvas)"
                : justSaved
                ? "var(--accent)"
                : "var(--ink-muted)",
            }}
            title="Ctrl+S"
          >
            {justSaved ? (
              <Check className="w-3.5 h-3.5 stroke-[1.4]" />
            ) : (
              <Save className="w-3.5 h-3.5 stroke-[1.3]" />
            )}
            <span>{justSaved ? t.editorSaved : t.editorSave}</span>
          </button>

          <button
            onClick={() => onOpenExternal(item.path)}
            className="w-7 h-7 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
            style={{ color: "var(--ink-muted)" }}
            title={t.ctxOpenDefault}
          >
            <ExternalLink className="w-3.5 h-3.5 stroke-[1.3]" />
          </button>

          <button
            onClick={onToggleInspector}
            className="w-7 h-7 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
            style={{
              backgroundColor: inspectorOpen
                ? "var(--bg-active)"
                : "transparent",
              color: inspectorOpen ? "var(--ink-primary)" : "var(--ink-muted)",
            }}
            title={t.inspectorTitle}
          >
            <PanelRight className="w-3.5 h-3.5 stroke-[1.35]" />
          </button>
        </div>
      </div>

      {/* Editor Body */}
      {loading ? (
        <div
          className="flex-1 flex items-center justify-center font-mono-tech text-[11px]"
          style={{ color: "var(--ink-faint)" }}
        >
          ...
        </div>
      ) : error ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-4 p-8 text-center">
          <p
            className="text-[12.5px] font-light"
            style={{ color: "var(--ink-secondary)" }}
          >
            {error}
          </p>
          <button
            onClick={() => onOpenExternal(item.path)}
            className="h-8 px-4 rounded-[2px] border text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{
              borderColor: "var(--rule-strong)",
              color: "var(--ink-primary)",
            }}
          >
            {t.ctxOpenDefault}
          </button>
        </div>
      ) : (
        <>
          <div className="flex-1 min-h-0 relative overflow-hidden">
            <EditorFindBar
              viewRef={viewRef}
              open={findOpen}
              showReplaceInitial={findReplaceInitial}
              focusNonce={findFocusNonce}
              onClose={() => setFindOpen(false)}
            />
            <div
              ref={containerRef}
              className="w-full h-full overflow-hidden"
              onContextMenu={(e) => e.stopPropagation()}
            />
          </div>

          {/* Whisper-quiet Editor Meta Strip */}
          <div
            className="h-[24px] shrink-0 border-t px-4 flex items-center justify-between font-mono-tech text-[10px]"
            style={{
              borderColor: "var(--rule)",
              color: "var(--ink-faint)",
            }}
          >
            <span>
              Ln {cursor.ln}, Col {cursor.col}
            </span>
            <span>
              UTF-8 · {getLanguageLabel(ext)}
              {isMarkdown ? (mdMode === "live" ? " · Live" : " · Source") : ""}
            </span>
          </div>
        </>
      )}
    </section>
  );
}
