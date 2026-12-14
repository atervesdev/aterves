import { useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Modal } from "../ui";

export type FileConflictChoice = "rename" | "replace" | "skip";

interface FileConflictModalProps {
  existingName: string;
  suggestedName: string;
  targetLabel: string;
  remainingCount?: number;
  onResolve: (choice: FileConflictChoice, applyToAll: boolean) => void;
  onCancel: () => void;
}

export function FileConflictModal({
  existingName,
  suggestedName,
  targetLabel,
  remainingCount = 1,
  onResolve,
  onCancel,
}: FileConflictModalProps) {
  const [applyToAll, setApplyToAll] = useState(false);
  const isBatch = remainingCount > 1;

  return (
    <Modal
      title="FILE ALREADY EXISTS"
      subtitle={isBatch ? `${targetLabel} · ${remainingCount} remaining` : targetLabel}
      icon={
        <AlertTriangle
          className="w-3.5 h-3.5 stroke-[1.4]"
          style={{ color: "var(--accent)" }}
        />
      }
      size="md"
      onClose={onCancel}
    >
      <div className="px-5 py-4 space-y-4">
        <p
          className="text-[12.5px] font-light leading-relaxed"
          style={{ color: "var(--ink-secondary)" }}
        >
          <span className="font-normal" style={{ color: "var(--ink-primary)" }}>
            {existingName}
          </span>{" "}
          already exists in{" "}
          <span
            className="font-mono-tech text-[11.5px]"
            style={{ color: "var(--ink-primary)" }}
          >
            {targetLabel}
          </span>
          . How would you like to proceed?
        </p>

        {isBatch && (
          <label
            className="flex items-center gap-2 text-[11.5px] font-light cursor-pointer select-none"
            style={{ color: "var(--ink-secondary)" }}
          >
            <input
              type="checkbox"
              checked={applyToAll}
              onChange={(e) => setApplyToAll(e.target.checked)}
              className="accent-[var(--accent)] cursor-pointer"
            />
            <span>Apply this choice to all remaining conflicts</span>
          </label>
        )}

        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => onResolve("rename", applyToAll)}
            className="w-full px-3.5 py-2.5 rounded-[2px] border text-left hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
            style={{
              borderColor: "var(--accent)",
              backgroundColor: "var(--accent-soft)",
            }}
          >
            <div className="text-[12px] font-normal" style={{ color: "var(--accent)" }}>
              Auto-rename (Keep both)
            </div>
            <div
              className="font-mono-tech text-[10.5px] mt-0.5 truncate"
              style={{ color: "var(--ink-muted)" }}
            >
              Save as {suggestedName}
            </div>
          </button>

          <button
            type="button"
            onClick={() => onResolve("replace", applyToAll)}
            className="w-full px-3.5 py-2.5 rounded-[2px] border text-left hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
            style={{
              borderColor: "var(--rule-strong)",
              backgroundColor: "var(--bg-surface)",
            }}
          >
            <div
              className="text-[12px] font-normal"
              style={{ color: "var(--ink-primary)" }}
            >
              Replace existing file
            </div>
            <div
              className="font-mono-tech text-[10.5px] mt-0.5"
              style={{ color: "var(--ink-muted)" }}
            >
              Overwrite {existingName} in {targetLabel}
            </div>
          </button>

          {isBatch && (
            <button
              type="button"
              onClick={() => onResolve("skip", applyToAll)}
              className="w-full h-8 rounded-[2px] border text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
              style={{
                borderColor: "var(--rule)",
                color: "var(--ink-secondary)",
              }}
            >
              Skip this file
            </button>
          )}

          <button
            type="button"
            onClick={onCancel}
            className="w-full h-8 rounded-[2px] text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
            style={{ color: "var(--ink-muted)" }}
          >
            Cancel
          </button>
        </div>
      </div>
    </Modal>
  );
}
