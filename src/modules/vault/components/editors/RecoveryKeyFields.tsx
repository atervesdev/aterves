import { Input } from "../../../../core/ui";
import type { VaultItemPayload } from "../../types";
import { VaultRecoveryEditor } from "../VaultRecoveryEditor";

export interface RecoveryKeyFieldsProps {
  draftKey: string;
  payload: VaultItemPayload;
  onPatchPayload: (patch: Partial<VaultItemPayload>) => void;
  onToast: (msg: string) => void;
}

export function RecoveryKeyFields({
  draftKey,
  payload,
  onPatchPayload,
  onToast,
}: RecoveryKeyFieldsProps) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <label
            className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
            style={{ color: "var(--ink-muted)" }}
          >
            Platform / Service
          </label>
          <Input
            className="w-full"
            value={payload.provider}
            onChange={(e) => onPatchPayload({ provider: e.target.value })}
            placeholder="Apple ID, BitLocker, Ledger, GitHub..."
          />
        </div>
        <div>
          <label
            className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
            style={{ color: "var(--ink-muted)" }}
          >
            Account / Device Identifier
          </label>
          <Input
            className="w-full"
            value={payload.registeredEmail}
            onChange={(e) => onPatchPayload({ registeredEmail: e.target.value })}
            placeholder="user@example.com or Device / Key ID"
          />
        </div>
      </div>

      <VaultRecoveryEditor
        key={draftKey}
        recoveryKey={payload.recoveryKey}
        recoveryCodes={payload.recoveryCodes}
        standalone
        onChangeRecoveryKey={(val) => onPatchPayload({ recoveryKey: val })}
        onChangeRecoveryCodes={(entries) =>
          onPatchPayload({ recoveryCodes: entries })
        }
        onToast={onToast}
      />
    </div>
  );
}
