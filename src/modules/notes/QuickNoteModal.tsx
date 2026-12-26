import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  Bold,
  Check,
  CheckSquare,
  ExternalLink,
  Italic,
  List,
  Palette,
  X,
} from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import type { NoteItem } from "../../core/types";
import {
  NOTE_COLORS,
  getLastNoteColor,
  getNoteColor,
  setLastNoteColor,
} from "./colors";
import type { StickyNoteInstance } from "./stickyStore";

interface QuickNoteModalProps {
  t: Dictionary;
  instance: StickyNoteInstance;
  isTopmost: boolean;
  onFocus: () => void;
  onMoveResize: (patch: Partial<Pick<StickyNoteInstance, "x" | "y" | "w" | "h">>) => void;
  onClose: () => void;
  onCreateNote: (
    title: string,
    content: string,
    color: string
  ) => Promise<NoteItem | null>;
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

  const dragRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);
  const resizeRef = useRef<{
    startX: number;
    startY: number;
    origW: number;
    origH: number;
  } | null>(null);

  const color = getNoteColor(colorId);

  const flushSave = useCallback(async (): Promise<string | null> => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }

    const { title: curTitle, content: curContent, colorId: curColor } = latestRef.current;
    const hasContent = curTitle.trim().length > 0 || curContent.trim().length > 0;
    if (!hasContent && !noteIdRef.current) {
      return null;
    }

    const snap = `${curTitle}\u0000${curContent}\u0000${curColor}`;
    if (snap === lastSavedSnapRef.current && noteIdRef.current) {
      return noteIdRef.current;
    }

    setSaveState("saving");
    try {
      if (!noteIdRef.current && creatingPromiseRef.current) {
        await creatingPromiseRef.current;
      }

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

      await onUpdateNote(
        noteIdRef.current,
        curTitle.trim(),
        curContent,
        pinnedRef.current,
        curColor
      );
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
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
    }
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

  // Esc closes only the topmost sticky note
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
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest("button")) return;
    e.preventDefault();
    onFocus();
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: instance.x,
      origY: instance.y,
    };

    const onMove = (ev: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const next = clampPosition(
        d.origX + (ev.clientX - d.startX),
        d.origY + (ev.clientY - d.startY),
        instance.w,
        instance.h
      );
      onMoveResize(next);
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
    resizeRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origW: instance.w,
      origH: instance.h,
    };

    const onMove = (ev: PointerEvent) => {
      const r = resizeRef.current;
      if (!r) return;
      const w = Math.max(260, Math.min(560, r.origW + (ev.clientX - r.startX)));
      const h = Math.max(240, Math.min(640, r.origH + (ev.clientY - r.startY)));
      onMoveResize({ w, h });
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
    if (
      noteIdRef.current ||
      latestRef.current.title.trim() ||
      latestRef.current.content.trim()
    ) {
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
      {/* Colored top accent strip */}
      <div
        className="h-[3px] w-full shrink-0"
        style={{ backgroundColor: color.swatch }}
      />

      {/* Draggable Sticky Header */}
      <div
        onPointerDown={handleHeaderPointerDown}
        className="h-[32px] shrink-0 px-2.5 flex items-center justify-between gap-2 select-none cursor-grab active:cursor-grabbing border-b"
        style={{
          backgroundColor: color.headerBg,
          borderColor: "var(--rule)",
        }}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: color.swatch }}
          />
          <span
            className="font-mono-tech text-[9.5px] tracking-[0.14em] uppercase truncate"
            style={{ color: "var(--ink-secondary)" }}
          >
            {t.notesQuickAdd}
          </span>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setPaletteOpen((v) => !v)}
            className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
            style={{
              color: paletteOpen ? "var(--ink-primary)" : "var(--ink-muted)",
            }}
            title="Note color"
            aria-label="Note color"
          >
            <Palette className="w-3.5 h-3.5 stroke-[1.4]" />
          </button>

          <button
            type="button"
            onClick={handleOpenInNotes}
            className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
            style={{ color: "var(--ink-muted)" }}
            title={`Open in ${t.notesTitle}`}
            aria-label={`Open in ${t.notesTitle}`}
          >
            <ExternalLink className="w-3.5 h-3.5 stroke-[1.4]" />
          </button>

          <button
            type="button"
            onClick={handleClose}
            className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
            style={{ color: "var(--ink-muted)" }}
            title="Close (Esc)"
            aria-label="Close sticky note"
          >
            <X className="w-3.5 h-3.5 stroke-[1.5]" />
          </button>
        </div>
      </div>

      {/* Expandable Color Swatch Strip */}
      {paletteOpen && (
        <div
          className="px-3 py-2 flex items-center justify-between gap-2 border-b shrink-0"
          style={{
            backgroundColor: color.headerBg,
            borderColor: "var(--rule)",
          }}
        >
          {NOTE_COLORS.map((c) => {
            const selected = c.id === color.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => selectColor(c.id)}
                title={c.label}
                aria-label={`${c.label} color`}
                className="flex-1 h-5 rounded-[2px] flex items-center justify-center cursor-pointer transition-transform hover:scale-[1.04]"
                style={{
                  backgroundColor: c.swatch,
                  outline: selected ? "1.5px solid var(--ink-primary)" : "none",
                  outlineOffset: "1px",
                }}
              >
                {selected && (
                  <Check className="w-3 h-3 stroke-[2.2]" style={{ color: "#1a1a1a" }} />
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Title Input */}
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

      {/* Full-bleed Note Body */}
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

      {/* Bottom Sticky Formatting & Live Auto-Save Status Bar */}
      <div
        className="h-[34px] shrink-0 px-2 border-t flex items-center justify-between gap-2 relative select-none"
        style={{
          borderColor: "var(--rule)",
          backgroundColor: color.headerBg,
        }}
      >
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => applyFormat("bold")}
            className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ color: "var(--ink-muted)" }}
            title="Bold (Ctrl+B)"
            aria-label="Bold"
          >
            <Bold className="w-3.5 h-3.5 stroke-[1.6]" />
          </button>
          <button
            type="button"
            onClick={() => applyFormat("italic")}
            className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ color: "var(--ink-muted)" }}
            title="Italic (Ctrl+I)"
            aria-label="Italic"
          >
            <Italic className="w-3.5 h-3.5 stroke-[1.6]" />
          </button>
          <button
            type="button"
            onClick={() => applyFormat("bullet")}
            className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ color: "var(--ink-muted)" }}
            title="Bullet list"
            aria-label="Bullet list"
          >
            <List className="w-3.5 h-3.5 stroke-[1.6]" />
          </button>
          <button
            type="button"
            onClick={() => applyFormat("check")}
            className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ color: "var(--ink-muted)" }}
            title="Checklist"
            aria-label="Checklist"
          >
            <CheckSquare className="w-3.5 h-3.5 stroke-[1.6]" />
          </button>
        </div>

        <span
          className="font-mono-tech text-[9.5px] tracking-[0.06em] flex items-center gap-1 pr-3"
          style={{ color: "var(--ink-faint)" }}
        >
          {saveState === "saving" ? (
            "SAVING…"
          ) : saveState === "saved" ? (
            <>
              <Check className="w-3 h-3 stroke-[1.6]" />
              <span>{t.notesSaved.toUpperCase()}</span>
            </>
          ) : (
            "AUTO-SAVE"
          )}
        </span>

        {/* Bottom-right resize grip */}
        <div
          onPointerDown={handleResizePointerDown}
          title="Drag to resize"
          className="absolute right-0 bottom-0 w-3.5 h-3.5 cursor-nwse-resize flex items-end justify-end p-[2px]"
          style={{ color: "var(--ink-faint)" }}
        >
          <svg viewBox="0 0 8 8" className="w-2 h-2 opacity-60">
            <path
              d="M7 1L1 7M7 4L4 7"
              stroke="currentColor"
              strokeWidth="1.2"
              strokeLinecap="round"
            />
          </svg>
        </div>
      </div>
    </div>
  );
}
