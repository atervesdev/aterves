import { useEffect, useMemo, useRef, useState } from "react";
import type { Dictionary } from "../../core/i18n";
import { selectFileNameStem } from "../../core/formatting";
import {
  suggestUniqueFilename,
  validateFilename,
} from "../../core/file-browser";
import { Button, Input, Modal } from "../../core/ui";

interface RenameModalProps {
  t: Dictionary;
  currentName: string;
  siblingNames?: string[];
  isDir?: boolean;
  onClose: () => void;
  onRename: (newName: string) => Promise<void> | void;
}

export function RenameModal({
  t,
  currentName,
  siblingNames = [],
  isDir = false,
  onClose,
  onRename,
}: RenameModalProps) {
  const [name, setName] = useState(currentName);
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const el = inputRef.current;
    if (el) {
      selectFileNameStem(el, currentName, isDir);
    }
  }, [currentName, isDir]);

  const trimmed = name.trim();
  const isUnchanged = trimmed === currentName;

  const otherSiblingNames = useMemo(
    () =>
      siblingNames.filter(
        (s) => s.toLowerCase() !== currentName.toLowerCase()
      ),
    [siblingNames, currentName]
  );

  const validation = useMemo(
    () => (isUnchanged ? { valid: true, error: null } : validateFilename(name)),
    [isUnchanged, name]
  );

  const hasCollision = useMemo(() => {
    if (!trimmed || isUnchanged || !validation.valid) return false;
    const lower = trimmed.toLowerCase();
    return otherSiblingNames.some((s) => s.toLowerCase() === lower);
  }, [trimmed, isUnchanged, validation.valid, otherSiblingNames]);

  const suggestedName = useMemo(() => {
    if (!hasCollision) return null;
    return suggestUniqueFilename(trimmed, otherSiblingNames);
  }, [hasCollision, trimmed, otherSiblingNames]);

  const canSubmit = Boolean(
    !submitting && !isUnchanged && validation.valid && !hasCollision
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setServerError(null);
    try {
      await onRename(trimmed);
      onClose();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : typeof err === "string" ? err : String(err);
      setServerError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const inlineError = !isUnchanged ? validation.error || serverError : serverError;

  return (
    <Modal title={t.ctxRename} size="sm" onClose={onClose}>
      <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-3.5">
        <div className="space-y-1.5">
          <Input
            ref={inputRef}
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (serverError) setServerError(null);
            }}
            className="w-full"
            aria-invalid={Boolean(inlineError || hasCollision)}
          />

          {inlineError && (
            <p className="text-[11.5px] font-light" style={{ color: "var(--accent)" }}>
              {inlineError}
            </p>
          )}

          {hasCollision && suggestedName && (
            <div
              className="p-2.5 border rounded-[2px] flex items-center justify-between gap-2 text-[11.5px]"
              style={{
                borderColor: "var(--accent)",
                backgroundColor: "var(--bg-canvas)",
                color: "var(--ink-secondary)",
              }}
            >
              <span className="min-w-0 truncate">
                An item named <strong className="font-normal" style={{ color: "var(--ink-primary)" }}>{trimmed}</strong> already exists.
              </span>
              <button
                type="button"
                onClick={() => {
                  setName(suggestedName);
                  setServerError(null);
                  inputRef.current?.focus();
                }}
                className="shrink-0 h-6 px-2 rounded-[2px] border text-[10.5px] font-mono-tech hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{
                  borderColor: "var(--accent)",
                  color: "var(--accent)",
                }}
              >
                Use "{suggestedName}"
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={submitting}>
            {t.newFileCancel}
          </Button>
          <Button type="submit" variant="primary" disabled={!canSubmit} className="px-4">
            {submitting ? "Renaming…" : t.ctxRename}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
