import { useEffect, useRef, useState } from "react";
import type { Dictionary } from "../../core/i18n";
import { Button, Input, Modal } from "../../core/ui";

interface NewFolderModalProps {
  t: Dictionary;
  onClose: () => void;
  onCreate: (folderName: string) => void;
}

export function NewFolderModal({ t, onClose, onCreate }: NewFolderModalProps) {
  const [name, setName] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const trimmed = name.trim();
  const isValid =
    Boolean(trimmed) &&
    trimmed !== "." &&
    trimmed !== ".." &&
    !trimmed.includes("/") &&
    !trimmed.includes("\\");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValid) return;
    onCreate(trimmed);
    onClose();
  };

  return (
    <Modal title={t.newFolderTitle} className="max-w-[400px]" onClose={onClose}>
      <form onSubmit={handleSubmit} className="p-5 space-y-4">
        <Input
          ref={inputRef}
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t.newFolderNamePlaceholder}
          className="w-full"
        />

        <div className="flex items-center justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={onClose}>
            {t.newFileCancel}
          </Button>
          <Button type="submit" variant="primary" disabled={!isValid} className="px-4">
            {t.newFileCreate}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
