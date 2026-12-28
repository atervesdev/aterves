import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import type { Dictionary } from "../../core/i18n";
import type { NoteItem } from "../../core/types";
import { getLastNoteColor, getNoteColor, setLastNoteColor } from "./colors";
import { QuickNoteFooter, QuickNoteHeader } from "./components/QuickNoteChrome";
import type { StickyNoteInstance } from "./stickyStore";

interface QuickNoteModalProps {
  t: Dictionary;
  instance: StickyNoteInstance;
  isTopmost: boolean;
  onFocus: () => void;
  onMoveResize: (patch: Partial<Pick<StickyNoteInstance, "x" | "y" | "w" | "h">>) => void;
  onClose: () => void;
  onCreateNote: (title: string, content: string, color: string) => Promise<NoteItem | null>;
  onUpdateNote: (
    id: string,
    title: string,
    content: string,
    pinned: boolean,
    color: string
  ) => Promise<void>;
  onOpenInNotes: (noteId: string | null) => void;
}

function clampPosition(x: number, y: number, w: number, h: number) {
  const maxX = Math.max(12, window.innerWidth - w - 12);
  const maxY = Math.max(36, window.innerHeight - h - 12);
  return {
    x: Math.max(12, Math.min(maxX, x)),
    y: Math.max(36, Math.min(maxY, y)),
  };
}

export function QuickNoteModal({
  t,
  instance,
  isTopmost,
  onFocus,
  onMoveResize,
  onClose,
  onCreateNote,
  onUpdateNote,
  onOpenInNotes,
}: QuickNoteModalProps) {
  const initialColor = instance.initialColorId ?? getLastNoteColor();
  const [title, setTitle] = useState(instance.initialTitle);
  const [content, setContent] = useState(instance.initialContent);
  const [colorId, setColorId] = useState(initialColor);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");

  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const noteIdRef = useRef<string | null>(instance.noteId ?? null);
  const pinnedRef = useRef<boolean>(Boolean(instance.initialPinned));
  const creatingPromiseRef = useRef<Promise<NoteItem | null> | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const latestRef = useRef({
    title: instance.initialTitle,
    content: instance.initialContent,
    colorId: initialColor,
  });
  const lastSavedSnapRef = useRef(
    instance.noteId
      ? `${instance.initialTitle}\u0000${instance.initialContent}\u0000${initialColor}`
      : ""
  );

  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const resizeRef = useRef<{ startX: number; startY: number; origW: number; origH: number } | null>(null);
  const color = getNoteColor(colorId);

  const flushSave = useCallback(async (): Promise<string | null> => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }

    const { title: curTitle, content: curContent, colorId: curColor } = latestRef.current;
    const hasContent = curTitle.trim().length > 0 || curContent.trim().length > 0;
    if (!hasContent && !noteIdRef.current) return null;

    const snap = `${curTitle}\u0000${curContent}\u0000${curColor}`;
    if (snap === lastSavedSnapRef.current && noteIdRef.current) return noteIdRef.current;

    setSaveState("saving");
    try {
      if (!noteIdRef.current && creatingPromiseRef.current) await creatingPromiseRef.current;

      if (!noteIdRef.current) {
        const promise = onCreateNote(curTitle.trim(), curContent, curColor);
        creatingPromiseRef.current = promise;
        const created = await promise;
        creatingPromiseRef.current = null;
        if (created) {
          noteIdRef.current = created.id;
          lastSavedSnapRef.current = snap;
          setSaveState("saved");
          return created.id;
        }
        setSaveState("idle");
        return null;
      }

      await onUpdateNote(noteIdRef.current, curTitle.trim(), curContent, pinnedRef.current, curColor);
      lastSavedSnapRef.current = snap;
      setSaveState("saved");
      return noteIdRef.current;
    } catch (err) {
      console.error("Sticky note auto-save failed:", err);
      setSaveState("idle");
      return noteIdRef.current;
    }
  }, [onCreateNote, onUpdateNote]);

  const flushSaveRef = useRef(flushSave);
  flushSaveRef.current = flushSave;

  const scheduleAutoSave = useCallback(() => {
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    setSaveState("saving");
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      void flushSaveRef.current();
    }, 350);
  }, []);

  useEffect(() => {
    bodyRef.current?.focus();
    const len = bodyRef.current?.value.length ?? 0;
    bodyRef.current?.setSelectionRange(len, len);

    if (!instance.noteId && (instance.initialTitle.trim() || instance.initialContent.trim())) {
      void flushSaveRef.current();
    }

    return () => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      void flushSaveRef.current();
    };
  }, [instance.initialTitle, instance.initialContent]);

  const handleClose = useCallback(() => {
    void flushSaveRef.current().finally(() => onClose());
  }, [onClose]);

  const handleOpenInNotes = useCallback(() => {
    void flushSaveRef.current().then((id) => {
      onClose();
      onOpenInNotes(id);
    });
  }, [onClose, onOpenInNotes]);

  useEffect(() => {
    if (!isTopmost) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        handleClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isTopmost, handleClose]);

  const handleHeaderPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || (e.target as HTMLElement | null)?.closest("button")) return;
    e.preventDefault();
    onFocus();
    dragRef.current = { startX: e.clientX, startY: e.clientY, origX: instance.x, origY: instance.y };
    const onMove = (ev: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      onMoveResize(
        clampPosition(d.origX + (ev.clientX - d.startX), d.origY + (ev.clientY - d.startY), instance.w, instance.h)
      );
    };
    const onUp = () => {
      dragRef.current = null;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const handleResizePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    onFocus();
    resizeRef.current = { startX: e.clientX, startY: e.clientY, origW: instance.w, origH: instance.h };
    const onMove = (ev: PointerEvent) => {
      const r = resizeRef.current;
      if (!r) return;
      onMoveResize({
        w: Math.max(260, Math.min(560, r.origW + (ev.clientX - r.startX))),
        h: Math.max(240, Math.min(640, r.origH + (ev.clientY - r.startY))),
      });
    };
    const onUp = () => {
      resizeRef.current = null;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const updateTitle = (next: string) => {
    setTitle(next);
    latestRef.current.title = next;
    scheduleAutoSave();
  };

  const updateContent = (next: string) => {
    setContent(next);
    latestRef.current.content = next;
    scheduleAutoSave();
  };

  const selectColor = (nextColorId: string) => {
    setLastNoteColor(nextColorId);
    setColorId(nextColorId);
    latestRef.current.colorId = nextColorId;
    setPaletteOpen(false);
    if (noteIdRef.current || latestRef.current.title.trim() || latestRef.current.content.trim()) {
      void flushSaveRef.current();
    }
  };

  const applyFormat = (mode: "bold" | "italic" | "bullet" | "check") => {
    const el = bodyRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = content.slice(start, end);

    let nextText = content;
    let nextStart = start;
    let nextEnd = end;

    if (mode === "bold" || mode === "italic") {
      const wrap = mode === "bold" ? "**" : "*";
      const inner = selected || (mode === "bold" ? "bold" : "italic");
      nextText = content.slice(0, start) + wrap + inner + wrap + content.slice(end);
      nextStart = start + wrap.length;
      nextEnd = nextStart + inner.length;
    } else {
      const prefix = mode === "bullet" ? "- " : "- [ ] ";
      const lineStart = content.lastIndexOf("\n", start - 1) + 1;
      nextText = content.slice(0, lineStart) + prefix + content.slice(lineStart);
      nextStart = start + prefix.length;
      nextEnd = end + prefix.length;
    }

    updateContent(nextText);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(nextStart, nextEnd);
    });
  };

  return (
    <div
      role="dialog"
      data-sticky-note="true"
      aria-label={t.notesQuickAdd}
      onMouseDown={onFocus}
      className="fixed flex flex-col rounded-[3px] border shadow-2xl overflow-hidden backdrop-blur-md"
      style={{
        left: instance.x,
        top: instance.y,
        width: instance.w,
        height: instance.h,
        zIndex: instance.zIndex,
        backgroundColor: color.bodyBg,
        borderColor: color.border,
        boxShadow: isTopmost
          ? "0 16px 40px rgba(0,0,0,0.26), 0 2px 8px rgba(0,0,0,0.14)"
          : "0 10px 26px rgba(0,0,0,0.16), 0 1px 4px rgba(0,0,0,0.1)",
      }}
    >
      <QuickNoteHeader
        t={t}
        color={color}
        paletteOpen={paletteOpen}
        onPointerDown={handleHeaderPointerDown}
        onTogglePalette={() => setPaletteOpen((v) => !v)}
        onSelectColor={selectColor}
        onOpenInNotes={handleOpenInNotes}
        onClose={handleClose}
      />

      <input
        type="text"
        value={title}
        onChange={(e) => updateTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            bodyRef.current?.focus();
          }
        }}
        placeholder={t.notesTitlePlaceholder}
        className="w-full px-3.5 pt-2.5 pb-1.5 bg-transparent text-[13.5px] font-medium outline-none placeholder:text-[var(--ink-faint)] shrink-0"
        style={{ color: "var(--ink-primary)" }}
      />

      <textarea
        ref={bodyRef}
        value={content}
        onChange={(e) => updateContent(e.target.value)}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
            e.preventDefault();
            applyFormat("bold");
          } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "i") {
            e.preventDefault();
            applyFormat("italic");
          }
        }}
        placeholder={t.notesBodyPlaceholder}
        className="flex-1 w-full px-3.5 py-1.5 bg-transparent text-[12.5px] font-light leading-relaxed outline-none resize-none placeholder:text-[var(--ink-faint)]"
        style={{ color: "var(--ink-primary)" }}
      />

      <QuickNoteFooter
        t={t}
        color={color}
        saveState={saveState}
        onApplyFormat={applyFormat}
        onResizePointerDown={handleResizePointerDown}
      />
    </div>
  );
}
