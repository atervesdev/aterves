import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Plus, Search, X } from "lucide-react";
import type { EditorView } from "@codemirror/view";
import type { Dictionary, Locale } from "../../core/i18n";
import { getSubLabel } from "../../core/i18n";
import type { NoteItem, WorkspaceItem } from "../../core/types";
import { ZineEmptyArt, ZineKanjiStamp } from "../../core/components/ZineArt";
import { useMultiSelect } from "../../core/hooks/useMultiSelect";
import { getLastNoteColor, setLastNoteColor } from "./colors";
import {
  deleteNoteHistory,
  listNoteHistory,
  restoreNoteHistory,
  type NoteHistoryItem,
} from "./api";
import { spawnStickyNote } from "./stickyStore";
import { useNoteCodeMirror } from "./useNoteCodeMirror";
import { NoteEditorCanvas } from "./components/NoteEditorCanvas";
import { NoteHistoryDrawer } from "./components/NoteHistoryDrawer";
import { NotesListRail } from "./components/NotesListRail";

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

  const activeNote = useMemo(() => {
    if (activeNoteId) {
      const found = notes.find((n) => n.id === activeNoteId);
      if (found) return found;
    }
    return filteredNotes[0] ?? notes[0] ?? null;
  }, [activeNoteId, notes, filteredNotes]);

  const exportTargetDir = activeRelDir ? `${workspaceName}/${activeRelDir}` : workspaceName;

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
        explicitContent ?? viewRef.current?.state.doc.toString() ?? currentContentRef.current;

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
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      void flushSaveRef.current();
    }, 550);
  }, []);

  const showExportNotice = useCallback((displayPath: string, item: WorkspaceItem | null) => {
    setExportNotice({ displayPath, item });
    if (exportNoticeTimerRef.current) window.clearTimeout(exportNoticeTimerRef.current);
    exportNoticeTimerRef.current = window.setTimeout(() => setExportNotice(null), 6500);
  }, []);

  const handleBatchDeleteNotes = async () => {
    if (activeNote && selectedNotes.some((n) => n.id === activeNote.id)) await flushSave();
    for (const n of selectedNotes) await onDeleteNote(n.id);
    selection.clearSelection();
    setConfirmBatchDelete(false);
  };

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

  const handleOpenFind = useCallback((replace: boolean) => {
    setFindReplaceInitial(replace);
    setFindOpen(true);
    setFindFocusNonce((n) => n + 1);
  }, []);

  useNoteCodeMirror({
    activeNoteId: activeNote?.id ?? null,
    mdMode,
    selectedHistory,
    placeholderText: t.notesBodyPlaceholder,
    isActive,
    containerRef,
    historyEditorRef,
    viewRef,
    currentContentRef,
    flushSaveRef,
    saveTimerRef,
    scheduleAutoSave,
    onOpenFind: handleOpenFind,
  });

  const handleCreateBlank = async () => {
    await flushSave();
    const created = await onCreateNote("Untitled Note", "", getLastNoteColor());
    if (created) onSelectNote(created.id);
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
    if (activeNote?.id === id) onSelectNote(remaining[0]?.id ?? null);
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
    if (view) {
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: restored.content },
      });
    }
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
      {/* Top Bar */}
      <div
        className="h-[46px] shrink-0 px-5 border-b grid grid-cols-[1fr_minmax(180px,360px)_1fr] items-center gap-3"
        style={{ borderColor: "var(--rule)" }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="aterves-title text-[12px] shrink-0" style={{ color: "var(--ink-primary)" }}>
            {t.notesTitle}
          </span>
          {bilingual && (
            <ZineKanjiStamp kanji="記" label={subTitle} className="hidden md:inline-flex" />
          )}
          <span className="font-mono-tech text-[10px] shrink-0" style={{ color: "var(--ink-faint)" }}>
            {String(notes.length).padStart(2, "0")}
          </span>
        </div>

        {notes.length > 0 ? (
          <div
            className="flex items-center gap-2 px-3 h-[30px] w-full rounded-[2px]"
            style={{ backgroundColor: "var(--bg-surface)" }}
          >
            <Search className="w-3.5 h-3.5 stroke-[1.3] shrink-0" style={{ color: "var(--ink-muted)" }} />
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

        <div className="flex items-center justify-end gap-2">
          <button
            onClick={() => void handleCreateBlank()}
            className="aterves-btn aterves-btn-accent h-7 px-3 flex items-center gap-1.5 text-[11px] font-normal cursor-pointer"
            style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}
          >
            <Plus className="w-3.5 h-3.5 stroke-[1.5]" />
            <span>{t.notesNew}</span>
          </button>
        </div>
      </div>

      {/* Body */}
      {notes.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center px-8 gap-5 text-center select-none">
          <ZineEmptyArt variant="notes" title={t.notesEmpty} hint={t.notesPasteHint} bilingual={bilingual} />
          <button
            type="button"
            onClick={() => void handleCreateBlank()}
            className="aterves-btn aterves-btn-accent h-8 px-4 flex items-center gap-2 text-[11.5px] font-normal cursor-pointer"
            style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}
          >
            <Plus className="w-3.5 h-3.5 stroke-[1.5]" />
            <span>{t.notesNew}</span>
          </button>
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex overflow-hidden">
          <NotesListRail
            t={t}
            filteredNotes={filteredNotes}
            activeNoteId={activeNote?.id ?? null}
            selectedNotesCount={selectedNotes.length}
            confirmBatchDelete={confirmBatchDelete}
            isSelected={selection.isSelected}
            onBatchExport={() => void handleBatchExportNotes()}
            onBatchDelete={() => void handleBatchDeleteNotes()}
            onSetConfirmBatchDelete={setConfirmBatchDelete}
            onClearSelection={selection.clearSelection}
            onNoteClick={(note, e) => {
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
          />

          {activeNote ? (
            <NoteEditorCanvas
              t={t}
              locale={locale}
              activeNote={activeNote}
              titleDraft={titleDraft}
              justSaved={justSaved}
              exported={exported}
              exportTargetDir={exportTargetDir}
              exportNotice={exportNotice}
              colorPickerOpen={colorPickerOpen}
              mdMode={mdMode}
              selectedHistory={selectedHistory}
              findOpen={findOpen}
              findReplaceInitial={findReplaceInitial}
              findFocusNonce={findFocusNonce}
              containerRef={containerRef}
              historyEditorRef={historyEditorRef}
              viewRef={viewRef}
              onTitleChange={(val) => {
                setTitleDraft(val);
                scheduleAutoSave();
              }}
              onTitleBlur={() => void flushSave()}
              onToggleColorPicker={() => setColorPickerOpen((v) => !v)}
              onChangeColor={(id) => void handleChangeColor(id)}
              onTogglePin={() => void handleTogglePin()}
              onDetachSticky={() => {
                const snapshot = {
                  noteId: activeNote.id,
                  title: titleDraftRef.current || activeNote.title,
                  content: currentContentRef.current,
                  colorId: activeNote.color,
                  pinned: activeNote.pinned,
                };
                void flushSave().finally(() => spawnStickyNote(snapshot));
              }}
              onToggleMdMode={() => setMdMode((m) => (m === "live" ? "source" : "live"))}
              onOpenHistory={() => void openHistory()}
              onExport={() => void handleExport()}
              onDelete={() => void handleDelete(activeNote.id)}
              onOpenExportedItem={onOpenExportedItem}
              onDismissExportNotice={() => setExportNotice(null)}
              onCloseFind={() => setFindOpen(false)}
              historySidebar={
                historyItems ? (
                  <NoteHistoryDrawer
                    historyItems={historyItems}
                    selectedHistory={selectedHistory}
                    confirmRestoreId={confirmRestoreId}
                    confirmDeleteHistoryId={confirmDeleteHistoryId}
                    onClose={() => {
                      setHistory(null);
                      setSelectedHistory(null);
                    }}
                    onSelectRevision={(rev) => {
                      setSelectedHistory(rev);
                      setConfirmRestoreId(null);
                      setConfirmDeleteHistoryId(null);
                    }}
                    onRequestRestore={(rev) => {
                      setSelectedHistory(rev);
                      setConfirmRestoreId(rev.id);
                      setConfirmDeleteHistoryId(null);
                    }}
                    onCancelRestore={() => setConfirmRestoreId(null)}
                    onConfirmRestore={(rev) => void confirmRestoreHistory(rev)}
                    onRequestDelete={(id) => setConfirmDeleteHistoryId(id)}
                    onCancelDelete={() => setConfirmDeleteHistoryId(null)}
                    onConfirmDelete={(rev) => void confirmDeleteHistory(rev)}
                  />
                ) : null
              }
            />
          ) : null}
        </div>
      )}
    </main>
  );
}
