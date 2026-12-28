import {
  FileKey2,
  FilePlus2,
  KeyRound,
  ShieldCheck,
  Terminal,
  Upload,
} from "lucide-react";
import { Button } from "../../../core/ui";
import type { VaultItemType } from "../types";

export interface VaultEmptyDetailProps {
  onCreateItem: (type: Exclude<VaultItemType, "file">) => void;
  onImportFiles: () => void;
  onNewTextFile: () => void;
}

export function VaultEmptyDetail({
  onCreateItem,
  onImportFiles,
  onNewTextFile,
}: VaultEmptyDetailProps) {
  return (
    <div className="h-full flex flex-col items-center justify-center text-center max-w-[420px] mx-auto space-y-3">
      <div
        className="w-11 h-11 rounded-[2px] border flex items-center justify-center"
        style={{
          borderColor: "var(--rule-strong)",
          backgroundColor: "var(--bg-surface)",
          color: "var(--accent)",
        }}
      >
        <ShieldCheck className="w-5 h-5 stroke-[1.3]" />
      </div>
      <h3
        className="aterves-title text-[15px]"
        style={{ color: "var(--ink-primary)" }}
      >
        Vault Unlocked
      </h3>
      <p
        className="text-[12px] leading-relaxed"
        style={{ color: "var(--ink-muted)" }}
      >
        Select an item to inspect or create a new encrypted login, API secret,
        recovery key, note, license, or locked file. Secrets copied from Vault
        bypass Windows Win+V history and auto-clear automatically.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
        <Button variant="outline" size="sm" onClick={() => onCreateItem("login")}>
          <KeyRound className="w-3.5 h-3.5 stroke-[1.35]" />
          New Login
        </Button>
        <Button variant="outline" size="sm" onClick={() => onCreateItem("api_key")}>
          <Terminal className="w-3.5 h-3.5 stroke-[1.35]" />
          New API / .env
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => onCreateItem("recovery_key")}
        >
          <FileKey2 className="w-3.5 h-3.5 stroke-[1.35]" />
          New Recovery Key
        </Button>
        <Button variant="outline" size="sm" onClick={onImportFiles}>
          <Upload className="w-3.5 h-3.5 stroke-[1.35]" />
          Encrypt File
        </Button>
        <Button variant="outline" size="sm" onClick={onNewTextFile}>
          <FilePlus2 className="w-3.5 h-3.5 stroke-[1.35]" />
          New Text File
        </Button>
      </div>
    </div>
  );
}
