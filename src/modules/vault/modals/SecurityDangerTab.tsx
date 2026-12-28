import { useEffect, useState } from "react";
import { AlertTriangle, Trash2 } from "lucide-react";
import { Button, Input } from "../../../core/ui";
import { vaultWipe } from "../api";
import type { VaultStatus } from "../types";

export interface SecurityDangerTabProps {
  open: boolean;
  onWiped: (next: VaultStatus) => void;
}

export function SecurityDangerTab({ open, onWiped }: SecurityDangerTabProps) {
  const [wipeText, setWipeText] = useState("");
  const [wipeBusy, setWipeBusy] = useState(false);
  const [wipeError, setWipeError] = useState("");

  useEffect(() => {
    if (open) {
      setWipeText("");
      setWipeError("");
    }
  }, [open]);

  const handleWipe = async () => {
    setWipeBusy(true);
    setWipeError("");
    try {
      const next = await vaultWipe(wipeText);
      onWiped(next);
    } catch (err) {
      setWipeError(err instanceof Error ? err.message : String(err));
    } finally {
      setWipeBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <div
        className="p-3 border rounded-[2px] flex items-start gap-2.5"
        style={{
          borderColor: "rgba(220,38,38,0.45)",
          backgroundColor: "rgba(220,38,38,0.06)",
        }}
      >
        <AlertTriangle
          className="w-4 h-4 shrink-0 mt-0.5"
          style={{ color: "#dc2626" }}
        />
        <div
          className="text-[11.5px] leading-relaxed"
          style={{ color: "var(--ink-primary)" }}
        >
          Permanently deletes every encrypted login, API key, note, license,
          encrypted file blob, and recovery key in this Vault. This cannot be
          undone.
        </div>
      </div>
      <div>
        <label
          className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
          style={{ color: "var(--ink-muted)" }}
        >
          Type WIPE VAULT to confirm
        </label>
        <Input
          className="w-full"
          value={wipeText}
          onChange={(e) => setWipeText(e.target.value)}
          placeholder="WIPE VAULT"
        />
        {wipeError && (
          <p className="text-[11.5px] mt-1" style={{ color: "#dc2626" }}>
            {wipeError}
          </p>
        )}
      </div>
      <div className="flex justify-end">
        <Button
          variant="danger"
          size="sm"
          disabled={wipeBusy || wipeText.trim() !== "WIPE VAULT"}
          onClick={() => void handleWipe()}
        >
          <Trash2 className="w-3.5 h-3.5 stroke-[1.4]" />
          {wipeBusy ? "Wiping..." : "Permanently Wipe Vault"}
        </Button>
      </div>
    </div>
  );
}
