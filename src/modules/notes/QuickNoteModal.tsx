import { useEffect, useRef, useState } from "react";
import { StickyNote } from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import { Button, Input, Modal } from "../../core/ui";

interface QuickNoteModalProps {
  t: Dictionary;
  initialTitle?: string;
  initialContent?: string;
  onClose: () => void;
  onSave: (title: string, content: string, openAfter: boolean) => Promise<void>;
}

export function QuickNoteModal({
  t,
  initialTitle = "",
  initialContent = "",
  onClose,
  onSave,
}: QuickNoteModalProps) {
  const [title, setTitle] = useState(initialTitle);
  const [content, setContent] = useState(initialContent);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    bodyRef.current?.focus();
    const len = bodyRef.current?.value.length ?? 0;
    bodyRef.current?.setSelectionRange(len, len);
  }, []);

  const canSave = title.trim().length > 0 || content.trim().length > 0;

  const submit = async (openAfter: boolean) => {
    if (!canSave || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onSave(title.trim(), content, openAfter);
      onClose();
    } catch (err) {
      setError(typeof err === "string" ? err : String(err));
      setBusy(false);
    }
  };

  return (
    <Modal
      title={t.notesQuickAdd.toUpperCase()}
      icon={<StickyNote className="w-3.5 h-3.5 stroke-[1.3] text-accent" />}
      size="md"
      onClose={onClose}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit(false);
        }}
        className="p-5 space-y-3.5"
      >
        <Input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={t.notesTitlePlaceholder}
          className="w-full text-[13px]"
        />

        <textarea
          ref={bodyRef}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
              e.preventDefault();
              void submit(e.shiftKey);
            }
          }}
          placeholder={t.notesBodyPlaceholder}
          rows={7}
          className="w-full p-3 rounded-[2px] border text-[12.5px] font-light leading-relaxed outline-none resize-y min-h-[140px] placeholder:text-[var(--ink-faint)]"
          style={{
            borderColor: "var(--rule-strong)",
            backgroundColor: "var(--bg-elevated)",
            color: "var(--ink-primary)",
          }}
        />

        {error && <p className="text-[11px] text-accent">{error}</p>}

        <div className="flex items-center justify-between gap-2 pt-1">
          <span
            className="font-mono-tech text-[10px] tracking-[0.06em]"
            style={{ color: "var(--ink-faint)" }}
          >
            CTRL+ENTER TO SAVE
          </span>

          <div className="flex items-center gap-2">
            <Button variant="ghost" onClick={onClose}>
              {t.newFileCancel}
            </Button>
            <Button
              variant="outline"
              disabled={!canSave || busy}
              onClick={() => void submit(true)}
            >
              {t.notesTitle}
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={!canSave || busy}
              className="px-4"
            >
              {t.notesSaveAction}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
