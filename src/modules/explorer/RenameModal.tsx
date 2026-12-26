import { useEffect, useRef, useState } from "react";
import type { Dictionary } from "../../core/i18n";
import { selectFileNameStem } from "../../core/formatting";
import { Button, Input, Modal } from "../../core/ui";

interface RenameModalProps {
  t: Dictionary;
  currentName: string;
  isDir?: boolean;
  onClose: () => void;
  onRename: (newName: string) => void;
}

export function RenameModal({
  t,
  currentName,
  isDir = false,
  onClose,
  onRename,
}: RenameModalProps) {
  const [name, setName] = useState(currentName);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const el = inputRef.current;
    if (el) {
      selectFileNameStem(el, currentName, isDir);
    }
  }, [currentName, isDir]);

  const trimmed = name.trim();
  const canSubmit = Boolean(trimmed && trimmed !== currentName);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    onRename(trimmed);
    onClose();
  };

  return (
    <Modal title={t.ctxRename} size="sm" onClose={onClose}>
      <form onSubmit={handleSubmit} className="p-5 space-y-4">
        <Input
          ref={inputRef}
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="w-full"
        />

        <div className="flex items-center justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            {t.newFileCancel}
          </Button>
          <Button type="submit" variant="primary" disabled={!canSubmit} className="px-4">
            {t.ctxRename}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
