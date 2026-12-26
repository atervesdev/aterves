import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Code2,
  Download,
  ExternalLink,
  Eye,
  FolderOpen,
  Palette,
  PictureInPicture2,
  Pin,
  Plus,
  Search,
  Trash2,
  X,
  History,
} from "lucide-react";
import { EditorState, type Extension } from "@codemirror/state";
import {
  EditorView,
  drawSelection,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  placeholder,
  ViewPlugin,
  Decoration,
  type DecorationSet,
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
import type { Dictionary, Locale } from "../../core/i18n";
import { getSubLabel } from "../../core/i18n";
import type { NoteItem, WorkspaceItem } from "../../core/types";
import { ZineEmptyArt, ZineKanjiStamp } from "../../core/components/ZineArt";
import { useMultiSelect } from "../../core/hooks/useMultiSelect";
import { revealInExplorer } from "../explorer/api";
import {
  createAtervesTheme,
  getLanguageExtension,
} from "../text-editor/atervesTheme";
import { EditorFindBar } from "../text-editor/EditorFindBar";
import { markdownLivePreview } from "../text-editor/markdownLivePreview";
import {
  NOTE_COLORS,
  getLastNoteColor,
  getNoteColor,
  setLastNoteColor,
} from "./colors";
import { deleteNoteHistory, listNoteHistory, restoreNoteHistory, type NoteHistoryItem } from "./api";
import { spawnStickyNote } from "./stickyStore";
import { computeLineDiff } from "../../core/diff";

function createRevisionDiffExtension(otherText: string, side: "old" | "new"): Extension {
  return ViewPlugin.fromClass(class {
    decorations: DecorationSet;
    constructor(view: EditorView) { this.decorations = this.build(view); }
    update(update: { view: EditorView; docChanged: boolean }) {
      if (update.docChanged) this.decorations = this.build(update.view);
    }
    build(view: EditorView): DecorationSet {
      const current = view.state.doc.toString();
      const diff = side === "old" ? computeLineDiff(current, otherText) : computeLineDiff(otherText, current);
      const changed = new Set<number>();
      diff.split.forEach((row) => {
        if (side === "old" && row.leftKind === "del" && row.leftNum) changed.add(row.leftNum);
        if (side === "new" && row.rightKind === "add" && row.rightNum) changed.add(row.rightNum);
      });
      const ranges = [...changed].map((lineNo) => {
        const line = view.state.doc.line(lineNo);
        const color = side === "old" ? "rgba(217, 56, 41, 0.13)" : "rgba(34, 160, 107, 0.13)";
        return Decoration.line({ attributes: { style: `background-color:${color}` } }).range(line.from);
      });
      return Decoration.set(ranges, true);
    }
  }, { decorations: (value) => value.decorations });
}

interface NotesPaneProps {
  t: Dictionary;
  locale: Locale;
  bilingual: boolean;
  workspaceName: string;
  activeRelDir: string;
  notes: NoteItem[];
  activeNoteId: string | null;
  onSelectNote: (id: string | null) => void;
  onCreateNote: (title: string, content: string, color?: string) => Promise<NoteItem | null>;
  onUpdateNote: (
    id: string,
    title: string,
    content: string,
    pinned: boolean,
    color?: string
  ) => Promise<void>;
  onDeleteNote: (id: string) => Promise<void>;
  onExportNoteToWorkspace: (note: NoteItem) => Promise<WorkspaceItem | null>;
  onOpenExportedItem?: (item: WorkspaceItem) => void;
  isActive?: boolean;
}

function formatNoteTime(unixSec: number): string {
  if (!unixSec) return "";
  const d = new Date(unixSec * 1000);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const pad = (n: number) => String(n).padStart(2, "0");
  if (sameDay) {
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  return `${pad(d.getMonth() + 1)}.${pad(d.getDate())}`;
}

function noteExcerpt(content: string): string {
  const lines = content
    .split(/\r?\n/)
    .map((l) => l.trim().replace(/^#+\s*/, ""))
    .filter(Boolean);
  if (lines.length === 0) return "—";
  const joined = lines.slice(0, 2).join(" · ");
  return joined.length > 96 ? `${joined.slice(0, 96)}…` : joined;
}

export function NotesPane({
  t,
  locale,
  bilingual,
  workspaceName,
  activeRelDir,
  notes,
  activeNoteId,
  onSelectNote,
  onCreateNote,
  onUpdateNote,
  onDeleteNote,
  onExportNoteToWorkspace,
  onOpenExportedItem,
  isActive = true,
}: NotesPaneProps) {
  const [query, setQuery] = useState("");
  const [mdMode, setMdMode] = useState<"live" | "source">("live");
  const [titleDraft, setTitleDraft] = useState("");
  const [justSaved, setJustSaved] = useState(false);
  const [exported, setExported] = useState(false);
  const [exportNotice, setExportNotice] = useState<{
    displayPath: string;
    item: WorkspaceItem | null;
  } | null>(null);
  const exportNoticeTimerRef = useRef<number | null>(null);
  const [colorPickerOpen, setColorPickerOpen] = useState(false);
  const [confirmBatchDelete, setConfirmBatchDelete] = useState(false);
  const [historyItems, setHistory] = useState<NoteHistoryItem[] | null>(null);
  const [selectedHistory, setSelectedHistory] = useState<NoteHistoryItem | null>(null);
  const [confirmRestoreId, setConfirmRestoreId] = useState<string | null>(null);
  const [confirmDeleteHistoryId, setConfirmDeleteHistoryId] = useState<string | null>(null);
  const [findOpen, setFindOpen] = useState(false);
  const [findReplaceInitial, setFindReplaceInitial] = useState(false);
  const [findFocusNonce, setFindFocusNonce] = useState(0);
  const selection = useMultiSelect<string>();

  const subTitle = getSubLabel("notesTitle", locale, bilingual);

  const filteredNotes = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return notes;
    return notes.filter(
      (n) =>
        n.title.toLowerCase().includes(q) ||
        n.content.toLowerCase().includes(q) ||
        n.id.toLowerCase().includes(q)
    );
  }, [notes, query]);

  const orderedNoteIds = useMemo(() => filteredNotes.map((n) => n.id), [filteredNotes]);
  const selectedNotes = useMemo(
    () => notes.filter((n) => selection.selectedSet.has(n.id)),
    [notes, selection.selectedSet]
  );

  useEffect(() => {
    const valid = new Set(notes.map((n) => n.id));
    if (selection.selectedKeys.some((k) => !valid.has(k))) {
      selection.setSelection(selection.selectedKeys.filter((k) => valid.has(k)));
    }
  }, [notes, selection]);

  const handleBatchDeleteNotes = async () => {
    if (activeNote && selectedNotes.some((n) => n.id === activeNote.id)) await flushSave();
    for (const n of selectedNotes) {
      await onDeleteNote(n.id);
    }
    selection.clearSelection();
    setConfirmBatchDelete(false);
  };

  const exportTargetDir = activeRelDir
    ? `${workspaceName}/${activeRelDir}`
    : workspaceName;

  const showExportNotice = useCallback(
    (displayPath: string, item: WorkspaceItem | null) => {
      setExportNotice({ displayPath, item });
      if (exportNoticeTimerRef.current) {
        window.clearTimeout(exportNoticeTimerRef.current);
      }
      exportNoticeTimerRef.current = window.setTimeout(() => {
        setExportNotice(null);
      }, 6500);
    },
    []
  );

  const handleBatchExportNotes = async () => {
    let count = 0;
    let lastItem: WorkspaceItem | null = null;
    for (const n of selectedNotes) {
      const created = await onExportNoteToWorkspace(n);
      count += 1;
      if (created) lastItem = created;
    }
    selection.clearSelection();
    if (count > 0) {
      showExportNotice(
        count === 1 && lastItem
          ? `${workspaceName}/${lastItem.relPath}`
          : `${count} notes → ${exportTargetDir}`,
        count === 1 ? lastItem : null
      );
    }
  };

  const activeNote = useMemo(() => {
    if (activeNoteId) {
      const found = notes.find((n) => n.id === activeNoteId);
      if (found) return found;
    }
    return filteredNotes[0] ?? notes[0] ?? null;
  }, [activeNoteId, notes, filteredNotes]);

  const containerRef = useRef<HTMLDivElement>(null);
  const historyEditorRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const currentContentRef = useRef<string>("");
  const titleDraftRef = useRef<string>("");
  const activeNoteRef = useRef<NoteItem | null>(null);
  const saveTimerRef = useRef<number | null>(null);

  activeNoteRef.current = activeNote;
  titleDraftRef.current = titleDraft;

  useEffect(() => {
    setHistory(null);
    setSelectedHistory(null);
    if (activeNote) {
      setTitleDraft(activeNote.title);
      currentContentRef.current = activeNote.content;
    } else {
      setTitleDraft("");
      currentContentRef.current = "";
    }
  }, [activeNote?.id]);

  const flushSave = useCallback(
    async (explicitTitle?: string, explicitContent?: string) => {
      const note = activeNoteRef.current;
      if (!note) return;
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      const nextTitle = explicitTitle ?? titleDraftRef.current;
      const nextContent =
        explicitContent ??
        viewRef.current?.state.doc.toString() ??
        currentContentRef.current;

      if (nextTitle === note.title && nextContent === note.content) return;
      await onUpdateNote(note.id, nextTitle, nextContent, note.pinned, note.color);
      setJustSaved(true);
      window.setTimeout(() => setJustSaved(false), 1200);
    },
    [onUpdateNote]
  );

  const flushSaveRef = useRef(flushSave);
  flushSaveRef.current = flushSave;

  const scheduleAutoSave = useCallback(() => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      void flushSaveRef.current();
    }, 550);
  }, []);

  // Mount CodeMirror 6 for the active note
  useEffect(() => {
    if (!activeNote || !containerRef.current) return;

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
      placeholder(t.notesBodyPlaceholder),
      ...getLanguageExtension("md"),
      EditorView.lineWrapping,
      ...(selectedHistory ? [lineNumbers(), highlightActiveLineGutter(), createRevisionDiffExtension(selectedHistory.content, "new")] : []),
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
      extensions.push(
        lineNumbers(),
        highlightActiveLine(),
        highlightActiveLineGutter()
      );
    }

    const state = EditorState.create({
      doc: currentContentRef.current,
      extensions,
    });

    const view = new EditorView({
      state,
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
  }, [activeNote?.id, mdMode, selectedHistory?.id, scheduleAutoSave, t.notesBodyPlaceholder]);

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
      createRevisionDiffExtension(viewRef.current?.state.doc.toString() ?? currentContentRef.current, "old"),
    ];
    if (liveMd) extensions.push(markdownLivePreview);
    const view = new EditorView({
      state: EditorState.create({ doc: selectedHistory.content, extensions }),
      parent: historyEditorRef.current,
    });
    return () => { view.destroy(); };
  }, [selectedHistory, mdMode, activeNote?.id]);

  // Global Ctrl+S fallback when focus is in note title input or note list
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

  const handleCreateBlank = async () => {
    await flushSave();
    const created = await onCreateNote("Untitled Note", "", getLastNoteColor());
    if (created) {
      onSelectNote(created.id);
    }
  };

  const handleTogglePin = async () => {
    if (!activeNote) return;
    await flushSave();
    await onUpdateNote(
      activeNote.id,
      titleDraftRef.current,
      currentContentRef.current,
      !activeNote.pinned,
      activeNote.color
    );
  };

  const handleChangeColor = async (nextColorId: string) => {
    if (!activeNote) return;
    setLastNoteColor(nextColorId);
    setColorPickerOpen(false);
    await onUpdateNote(
      activeNote.id,
      titleDraftRef.current || activeNote.title,
      viewRef.current?.state.doc.toString() ?? currentContentRef.current,
      activeNote.pinned,
      nextColorId
    );
  };

  const handleDelete = async (id: string) => {
    if (activeNote?.id === id) await flushSave();
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const remaining = notes.filter((n) => n.id !== id);
    await onDeleteNote(id);
    if (activeNote?.id === id) {
      onSelectNote(remaining[0]?.id ?? null);
    }
  };

  const openHistory = async () => {
    if (!activeNote) return;
    await flushSave();
    setHistory(await listNoteHistory(activeNote.id));
    setSelectedHistory(null);
    setConfirmRestoreId(null);
    setConfirmDeleteHistoryId(null);
  };

  const confirmRestoreHistory = async (revision: NoteHistoryItem) => {
    if (!activeNote) return;
    await flushSave();
    const restored = await restoreNoteHistory(activeNote.id, revision.id);
    setTitleDraft(restored.title);
    currentContentRef.current = restored.content;
    const view = viewRef.current;
    if (view) view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: restored.content } });
    await onUpdateNote(restored.id, restored.title, restored.content, restored.pinned, restored.color);
    setSelectedHistory(revision);
    setConfirmRestoreId(null);
    setHistory(await listNoteHistory(activeNote.id));
  };

  const confirmDeleteHistory = async (revision: NoteHistoryItem) => {
    if (!activeNote) return;
    await deleteNoteHistory(activeNote.id, revision.id);
    setHistory(await listNoteHistory(activeNote.id));
    if (selectedHistory?.id === revision.id) setSelectedHistory(null);
    setConfirmDeleteHistoryId(null);
  };

  const handleExport = async () => {
    if (!activeNote) return;
    await flushSave();
    const created = await onExportNoteToWorkspace({
      ...activeNote,
      title: titleDraftRef.current || activeNote.title,
      content: currentContentRef.current,
    });
    setExported(true);
    window.setTimeout(() => setExported(false), 1600);
    const displayPath = created?.relPath
      ? `${workspaceName}/${created.relPath}`
      : `${exportTargetDir}/${(titleDraftRef.current || activeNote.title || "note").replace(/\s+/g, "_")}.md`;
    showExportNotice(displayPath, created);
  };

  return (
    <main
      className="flex-1 min-w-0 flex flex-col overflow-hidden"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      {/* Top Bar (46px matching ExplorerPane & EmbeddedYoutubePane) */}
      <div
        className="h-[46px] shrink-0 px-5 border-b grid grid-cols-[1fr_minmax(180px,360px)_1fr] items-center gap-3"
        style={{ borderColor: "var(--rule)" }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className="aterves-title text-[12px] shrink-0"
            style={{ color: "var(--ink-primary)" }}
          >
            {t.notesTitle}
          </span>
          {bilingual && (
            <ZineKanjiStamp
              kanji="記"
              label={subTitle}
              className="hidden md:inline-flex"
            />
          )}
          <span
            className="font-mono-tech text-[10px] shrink-0"
            style={{ color: "var(--ink-faint)" }}
          >
            {String(notes.length).padStart(2, "0")}
          </span>
        </div>

        {/* Center Search */}
        {notes.length > 0 ? (
          <div
            className="flex items-center gap-2 px-3 h-[30px] w-full rounded-[2px]"
            style={{ backgroundColor: "var(--bg-surface)" }}
          >
            <Search
              className="w-3.5 h-3.5 stroke-[1.3] shrink-0"
              style={{ color: "var(--ink-muted)" }}
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.notesSearchPlaceholder}
              className="w-full bg-transparent outline-none text-[12px] font-light placeholder:text-[var(--ink-faint)]"
              style={{ color: "var(--ink-primary)" }}
            />
            {query && (
              <button
                onClick={() => setQuery("")}
                className="w-4 h-4 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                style={{ color: "var(--ink-faint)" }}
              >
                <X className="w-3 h-3 stroke-[1.4]" />
              </button>
            )}
          </div>
        ) : (
          <div />
        )}

        {/* Right: New Note */}
        <div className="flex items-center justify-end gap-2">
          <button
            onClick={() => void handleCreateBlank()}
            className="aterves-btn aterves-btn-accent h-7 px-3 flex items-center gap-1.5 text-[11px] font-normal cursor-pointer"
            style={{
              backgroundColor: "var(--accent)",
              color: "var(--accent-ink)",
            }}
          >
            <Plus className="w-3.5 h-3.5 stroke-[1.5]" />
            <span>{t.notesNew}</span>
          </button>
        </div>
      </div>

      {/* Body */}
      {notes.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center px-8 gap-5 text-center select-none">
          <ZineEmptyArt
            variant="notes"
            title={t.notesEmpty}
            hint={t.notesPasteHint}
            bilingual={bilingual}
          />
          <button
            type="button"
            onClick={() => void handleCreateBlank()}
            className="aterves-btn aterves-btn-accent h-8 px-4 flex items-center gap-2 text-[11.5px] font-normal cursor-pointer"
            style={{
              backgroundColor: "var(--accent)",
              color: "var(--accent-ink)",
            }}
          >
            <Plus className="w-3.5 h-3.5 stroke-[1.5]" />
            <span>{t.notesNew}</span>
          </button>
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex overflow-hidden">
          {/* Left Note List */}
          <div
            className="w-[248px] shrink-0 border-r flex flex-col overflow-y-auto p-2 space-y-1 select-none"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--rule)",
            }}
          >
            {selectedNotes.length > 1 && (
              <div
                className="mb-1 px-2 py-1.5 rounded-[2px] border flex items-center justify-between gap-1.5"
                style={{
                  borderColor: "var(--accent)",
                  backgroundColor: "var(--accent-soft)",
                }}
              >
                <span
                  className="font-mono-tech text-[9.5px] font-medium"
                  style={{ color: "var(--accent)" }}
                >
                  {selectedNotes.length} SEL
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void handleBatchExportNotes()}
                    className="h-5 px-1.5 rounded-[2px] flex items-center gap-1 text-[10px] hover:bg-[var(--bg-hover)] cursor-pointer"
                    style={{ color: "var(--ink-primary)" }}
                    title="Export selected notes to workspace"
                  >
                    <Download className="w-2.5 h-2.5 stroke-[1.5]" />
                  </button>
                  {confirmBatchDelete ? (
                    <button
                      type="button"
                      onClick={() => void handleBatchDeleteNotes()}
                      onBlur={() => setConfirmBatchDelete(false)}
                      className="h-5 px-1.5 rounded-[2px] text-[9.5px] font-normal cursor-pointer"
                      style={{
                        backgroundColor: "var(--accent)",
                        color: "var(--accent-ink)",
                      }}
                    >
                      Confirm
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmBatchDelete(true)}
                      className="h-5 px-1.5 rounded-[2px] flex items-center gap-1 text-[10px] hover:bg-[var(--bg-hover)] cursor-pointer"
                      style={{ color: "var(--ink-primary)" }}
                      title="Delete selected notes"
                    >
                      <Trash2 className="w-2.5 h-2.5 stroke-[1.5]" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      selection.clearSelection();
                      setConfirmBatchDelete(false);
                    }}
                    className="h-5 w-5 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                    style={{ color: "var(--ink-muted)" }}
                    title="Clear selection"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </div>
              </div>
            )}

            {filteredNotes.length === 0 ? (
              <div
                className="py-10 text-center text-[11.5px] font-light"
                style={{ color: "var(--ink-faint)" }}
              >
                {t.paletteEmpty}
              </div>
            ) : (
              filteredNotes.map((note) => {
                const selected = activeNote?.id === note.id;
                const multiSelected =
                  selectedNotes.length > 1 && selection.isSelected(note.id);
                const noteColor = getNoteColor(note.color);
                return (
                  <button
                    key={note.id}
                    onClick={(e) => {
                      if (e.ctrlKey || e.metaKey || e.shiftKey) {
                        selection.handleItemClick(note.id, orderedNoteIds, e);
                        return;
                      }
                      selection.selectOne(note.id);
                      setConfirmBatchDelete(false);
                      setColorPickerOpen(false);
                      if (activeNote?.id !== note.id) {
                        void flushSave();
                        onSelectNote(note.id);
                      }
                    }}
                    className="group w-full text-left px-2.5 py-2 rounded-[2px] border transition-colors cursor-pointer"
                    style={{
                      backgroundColor: multiSelected
                        ? "var(--accent-soft)"
                        : !noteColor.isDefault
                        ? selected
                          ? noteColor.headerBg
                          : noteColor.cardBg
                        : selected
                        ? "var(--bg-active)"
                        : "transparent",
                      borderColor: multiSelected
                        ? "var(--accent)"
                        : selected
                        ? !noteColor.isDefault
                          ? noteColor.border
                          : "var(--rule-strong)"
                        : "transparent",
                      borderLeftWidth: !noteColor.isDefault ? "3px" : undefined,
                      borderLeftColor: !noteColor.isDefault
                        ? noteColor.swatch
                        : undefined,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2 mb-0.5">
                      <span
                        className="text-[12.5px] truncate flex items-center gap-1.5 min-w-0"
                        style={{
                          color: selected
                            ? "var(--ink-primary)"
                            : "var(--ink-secondary)",
                          fontWeight: selected ? 400 : 300,
                        }}
                      >
                        {!noteColor.isDefault && (
                          <span
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                            style={{ backgroundColor: noteColor.swatch }}
                          />
                        )}
                        {note.pinned && (
                          <Pin
                            className="w-2.5 h-2.5 stroke-[1.5] shrink-0"
                            style={{ color: "var(--accent)" }}
                          />
                        )}
                        <span className="truncate">{note.title}</span>
                      </span>
                      <span
                        className="font-mono-tech text-[9.5px] shrink-0"
                        style={{ color: "var(--ink-faint)" }}
                      >
                        {formatNoteTime(note.updatedAt)}
                      </span>
                    </div>
                    <p
                      className="text-[11px] font-light truncate"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      {noteExcerpt(note.content)}
                    </p>
                  </button>
                );
              })
            )}
          </div>

          {/* Right Note Editor */}
          {activeNote ? (() => {
            const activeColor = getNoteColor(activeNote.color);
            return (
            <div
              className="flex-1 min-w-0 flex flex-col overflow-hidden"
              style={{ backgroundColor: activeColor.bodyBg }}
            >
              {!activeColor.isDefault && (
                <div
                  className="h-[3px] w-full shrink-0"
                  style={{ backgroundColor: activeColor.swatch }}
                />
              )}

              {/* Note Toolbar */}
              <div
                className={`h-[42px] shrink-0 px-5 border-b ${selectedHistory ? "grid grid-cols-2" : "flex items-center justify-between"} gap-3 relative`}
                style={{
                  borderColor: "var(--rule)",
                  backgroundColor: activeColor.headerBg,
                }}
              >
                <div className={`flex items-center min-w-0 ${selectedHistory ? "border-r pr-3" : "flex-1"}`} style={selectedHistory ? {borderColor:"var(--rule)"} : undefined}>
                  <input
                    type="text"
                    value={titleDraft}
                    onChange={(e) => { setTitleDraft(e.target.value); scheduleAutoSave(); }}
                    onBlur={() => void flushSave()}
                    placeholder={t.notesTitlePlaceholder}
                    className="flex-1 min-w-0 bg-transparent text-[14px] font-normal outline-none placeholder:text-[var(--ink-faint)]"
                    style={{ color: "var(--ink-primary)" }}
                  />

                <div className={`flex items-center gap-1.5 shrink-0 ${selectedHistory ? "hidden" : ""}`}>
                  {justSaved && (
                    <span
                      className="font-mono-tech text-[10px] flex items-center gap-1 mr-1"
                      style={{ color: "var(--ink-faint)" }}
                    >
                      <Check className="w-3 h-3 stroke-[1.5]" />
                      {t.notesSaved}
                    </span>
                  )}

                  {/* Sticky Note Color Picker */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setColorPickerOpen((v) => !v)}
                      className="h-7 px-2 rounded-[2px] border flex items-center gap-1.5 text-[10.5px] font-light hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                      style={{
                        borderColor: !activeColor.isDefault
                          ? activeColor.border
                          : "var(--rule)",
                        color: "var(--ink-muted)",
                      }}
                      title="Note color"
                      aria-label="Note color"
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: activeColor.swatch }}
                      />
                      <Palette className="w-3 h-3 stroke-[1.35]" />
                    </button>

                    {colorPickerOpen && (
                      <div
                        className="absolute right-0 top-8 z-30 p-1.5 rounded-[3px] border shadow-lg flex items-center gap-1.5 backdrop-blur-xl"
                        style={{
                          backgroundColor: "var(--bg-glass)",
                          borderColor: "var(--rule-strong)",
                        }}
                      >
                        {NOTE_COLORS.map((c) => {
                          const isCurrent = c.id === activeColor.id;
                          return (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => void handleChangeColor(c.id)}
                              title={c.label}
                              aria-label={`${c.label} color`}
                              className="w-5 h-5 rounded-[2px] flex items-center justify-center cursor-pointer transition-transform hover:scale-110"
                              style={{
                                backgroundColor: c.swatch,
                                outline: isCurrent
                                  ? "1.5px solid var(--ink-primary)"
                                  : "none",
                                outlineOffset: "1px",
                              }}
                            >
                              {isCurrent && (
                                <Check
                                  className="w-3 h-3 stroke-[2.2]"
                                  style={{ color: "#1a1a1a" }}
                                />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <button
                    onClick={() => void handleTogglePin()}
                    className="h-7 px-2 rounded-[2px] border flex items-center gap-1 text-[10.5px] font-light hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                    style={{
                      borderColor: activeNote.pinned
                        ? "var(--accent)"
                        : "var(--rule)",
                      color: activeNote.pinned
                        ? "var(--accent)"
                        : "var(--ink-muted)",
                    }}
                    title={activeNote.pinned ? t.notesUnpin : t.notesPin}
                  >
                    <Pin className="w-3 h-3 stroke-[1.35]" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const snapshot = {
                        noteId: activeNote.id,
                        title: titleDraftRef.current || activeNote.title,
                        content: currentContentRef.current,
                        colorId: activeNote.color,
                        pinned: activeNote.pinned,
                      };
                      void flushSave().finally(() => {
                        spawnStickyNote(snapshot);
                      });
                    }}
                    className="h-7 px-2 rounded-[2px] border flex items-center gap-1 text-[10.5px] font-light hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                    style={{
                      borderColor: "var(--rule)",
                      color: "var(--ink-muted)",
                    }}
                    title={
                      locale === "ja"
                        ? "フローティング付箋として開く（元のノートは保持）"
                        : "Detach to floating window (keeps note here)"
                    }
                    aria-label="Detach note to floating window"
                  >
                    <PictureInPicture2 className="w-3 h-3 stroke-[1.35]" />
                  </button>

                  <button
                    onClick={() =>
                      setMdMode((m) => (m === "live" ? "source" : "live"))
                    }
                    className="h-7 px-2 rounded-[2px] border flex items-center gap-1 text-[10.5px] font-light hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                    style={{
                      borderColor: "var(--rule)",
                      color: "var(--ink-muted)",
                    }}
                    title={mdMode === "live" ? "Source mode" : "Live preview"}
                  >
                    {mdMode === "live" ? (
                      <>
                        <Eye className="w-3 h-3 stroke-[1.35]" />
                        <span className="hidden sm:inline">Live</span>
                      </>
                    ) : (
                      <>
                        <Code2 className="w-3 h-3 stroke-[1.35]" />
                        <span className="hidden sm:inline">Source</span>
                      </>
                    )}
                  </button>

                  <button
                    onClick={() => void openHistory()}
                    className="h-7 px-2 rounded-[2px] border flex items-center gap-1 text-[10.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
                    style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
                    title="Note history"
                  ><History className="w-3 h-3" /><span className="hidden sm:inline">History</span></button>
                  <button
                    onClick={() => void handleExport()}
                    className="h-7 px-2 rounded-[2px] border flex items-center gap-1 text-[10.5px] font-light hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                    style={{
                      borderColor: "var(--rule)",
                      color: exported ? "var(--accent)" : "var(--ink-muted)",
                    }}
                    title={`${t.notesExportMd} → ${exportTargetDir}`}
                  >
                    {exported ? (
                      <Check className="w-3 h-3 stroke-[1.4]" />
                    ) : (
                      <Download className="w-3 h-3 stroke-[1.35]" />
                    )}
                    <span className="hidden sm:inline">{t.notesExportMd}</span>
                  </button>

                  <button
                    onClick={() => void handleDelete(activeNote.id)}
                    className="h-7 w-7 rounded-[2px] border flex items-center justify-center hover:bg-[var(--accent-soft)] transition-colors cursor-pointer"
                    style={{
                      borderColor: "var(--rule)",
                      color: "var(--accent)",
                    }}
                    title={t.notesDelete}
                  >
                    <Trash2 className="w-3 h-3 stroke-[1.35]" />
                  </button>
                </div>
                </div>
                {selectedHistory && <div className="min-w-0 flex flex-col justify-center pl-1"><div className="font-mono-tech text-[8px] tracking-[0.08em]" style={{color:"var(--accent)"}}>SELECTED REVISION · {new Date(selectedHistory.createdAt*1000).toLocaleString()}</div><div className="text-[12px] truncate" style={{color:"var(--ink-primary)"}}>{selectedHistory.title || "Untitled Note"}</div></div>}
              </div>

              {/* Export Destination Confirmation Bar */}
              {exportNotice && (
                <div
                  className="px-5 py-1.5 border-b flex items-center justify-between gap-3 shrink-0"
                  style={{
                    borderColor: "var(--rule)",
                    backgroundColor: "var(--accent-soft)",
                  }}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Check
                      className="w-3.5 h-3.5 stroke-[1.8] shrink-0"
                      style={{ color: "var(--accent)" }}
                    />
                    <span
                      className="text-[11px] font-light truncate"
                      style={{ color: "var(--ink-primary)" }}
                    >
                      Exported to{" "}
                      <span className="font-mono-tech text-[10.5px]">
                        {exportNotice.displayPath}
                      </span>
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {exportNotice.item && onOpenExportedItem && (
                      <button
                        type="button"
                        onClick={() => {
                          if (exportNotice.item) {
                            onOpenExportedItem(exportNotice.item);
                          }
                        }}
                        className="h-6 px-2 rounded-[2px] border flex items-center gap-1 text-[10.5px] font-normal hover:bg-[var(--bg-hover)] cursor-pointer"
                        style={{
                          borderColor: "var(--accent)",
                          color: "var(--accent)",
                        }}
                      >
                        <ExternalLink className="w-3 h-3 stroke-[1.4]" />
                        <span>Open</span>
                      </button>
                    )}
                    {exportNotice.item?.path && (
                      <button
                        type="button"
                        onClick={() =>
                          void revealInExplorer(exportNotice.item!.path).catch(
                            console.error
                          )
                        }
                        className="h-6 px-2 rounded-[2px] border flex items-center gap-1 text-[10.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
                        style={{
                          borderColor: "var(--rule-strong)",
                          color: "var(--ink-secondary)",
                        }}
                        title="Reveal in Explorer"
                      >
                        <FolderOpen className="w-3 h-3 stroke-[1.35]" />
                        <span>Reveal</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setExportNotice(null)}
                      className="w-5 h-5 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                      style={{ color: "var(--ink-muted)" }}
                      aria-label="Dismiss"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              )}

              {/* Current note, optional revision comparison, and history sidebar */}
              <div className="flex-1 min-h-0 flex overflow-hidden">
                <div className="flex-1 min-w-0 min-h-0 relative overflow-hidden" style={!activeColor.isDefault ? ({ ["--bg-canvas" as string]: activeColor.bodyBg } as React.CSSProperties) : undefined}>
                  <EditorFindBar
                    viewRef={viewRef}
                    open={findOpen}
                    showReplaceInitial={findReplaceInitial}
                    focusNonce={findFocusNonce}
                    onClose={() => setFindOpen(false)}
                  />
                  <div ref={containerRef} className="w-full h-full overflow-hidden" />
                </div>
                {selectedHistory && <section className="flex-1 min-w-0 min-h-0 border-l overflow-hidden" style={{borderColor:"var(--rule)",backgroundColor:activeColor.bodyBg}}>
                  <div ref={historyEditorRef} className="w-full h-full overflow-hidden" />
                </section>}
                {historyItems && <aside className="w-[280px] shrink-0 min-h-0 border-l flex flex-col overflow-hidden" style={{borderColor:"var(--rule)",backgroundColor:"var(--bg-surface)"}}>
                  <header className="shrink-0 px-3 py-3 border-b flex items-center justify-between" style={{borderColor:"var(--rule)"}}><div><div className="text-[12px] font-medium" style={{color:"var(--ink-primary)"}}>Note history</div><div className="font-mono-tech text-[9px]" style={{color:"var(--ink-faint)"}}>{historyItems.length} SAVED VERSIONS</div></div><button onClick={()=>{setHistory(null);setSelectedHistory(null);}} className="w-6 h-6 flex items-center justify-center" title="Close history"><X className="w-3 h-3"/></button></header>
                  <div className="flex-1 min-h-0 overflow-auto p-2 space-y-1.5">{historyItems.length === 0 ? <div className="px-3 py-6 text-center text-[11px]" style={{color:"var(--ink-faint)"}}>No earlier versions yet.</div> : historyItems.map((rev, index)=><article key={rev.id} className="rounded border p-2.5" style={{borderColor:selectedHistory?.id===rev.id?"var(--accent)":"var(--rule)",backgroundColor:selectedHistory?.id===rev.id?"var(--accent-soft)":"transparent"}}><button onClick={()=>{setSelectedHistory(rev);setConfirmRestoreId(null);setConfirmDeleteHistoryId(null);}} className="w-full text-left"><div className="flex items-center justify-between gap-2"><span className="font-mono-tech text-[9px]" style={{color:"var(--ink-faint)"}}>VERSION {String(historyItems.length-index).padStart(2,"0")}</span><span className="text-[9px]" style={{color:"var(--ink-faint)"}}>{new Date(rev.createdAt*1000).toLocaleString()}</span></div><div className="mt-1 text-[11px] font-medium truncate" style={{color:"var(--ink-primary)"}}>{rev.title || "Untitled Note"}</div><div className="mt-1 text-[10px] line-clamp-2" style={{color:"var(--ink-muted)"}}>{rev.content || "(empty note)"}</div></button>{confirmRestoreId===rev.id ? <div className="mt-2 flex items-center justify-between gap-2"><span className="text-[9px]" style={{color:"var(--ink-muted)"}}>Replace current note with this version?</span><div className="flex gap-1"><button onClick={()=>setConfirmRestoreId(null)} className="h-6 px-2 border rounded text-[9px]" style={{borderColor:"var(--rule)",color:"var(--ink-muted)"}}>Cancel</button><button onClick={()=>void confirmRestoreHistory(rev)} className="h-6 px-2 rounded text-[9px]" style={{backgroundColor:"var(--accent)",color:"var(--accent-ink)"}}>Confirm</button></div></div> : <div className="mt-2 flex items-center justify-between gap-2"><button onClick={()=>{setSelectedHistory(rev);setConfirmRestoreId(rev.id);setConfirmDeleteHistoryId(null);}} className="h-6 px-2 border rounded text-[9px]" style={{borderColor:"var(--rule-strong)",color:"var(--ink-secondary)"}}>Restore</button>{confirmDeleteHistoryId===rev.id ? <div className="flex items-center gap-1"><span className="text-[9px]" style={{color:"var(--accent)"}}>Delete forever?</span><button onClick={()=>setConfirmDeleteHistoryId(null)} className="h-6 px-2 border rounded text-[9px]" style={{borderColor:"var(--rule)",color:"var(--ink-muted)"}}>Cancel</button><button onClick={()=>void confirmDeleteHistory(rev)} className="h-6 px-2 rounded text-[9px]" style={{backgroundColor:"var(--accent)",color:"var(--accent-ink)"}}>Confirm</button></div> : <button onClick={()=>setConfirmDeleteHistoryId(rev.id)} className="h-6 px-2 border rounded text-[9px]" style={{borderColor:"var(--rule)",color:"var(--accent)"}}>Delete</button>}</div>}</article>)}</div>
                </aside>}
              </div>
            </div>
            );
          })() : null}
        </div>
      )}
    </main>
  );
}
