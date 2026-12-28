import type { VaultItem } from "../../types";
import { SecretFieldRow } from "../SecretFieldRow";
import { VaultRecoveryViewer } from "../VaultRecoveryViewer";

export interface RecoveryKeyDetailProps {
  item: VaultItem;
  togglingRecoveryIdx: number | null;
  onToggleRecoveryCodeUsed: (index: number) => void;
  onCopySecret: (value: string, label: string) => void;
}

export function RecoveryKeyDetail({
  item,
  togglingRecoveryIdx,
  onToggleRecoveryCodeUsed,
  onCopySecret,
}: RecoveryKeyDetailProps) {
  return (
    <div className="space-y-3">
      {item.payload.provider && (
        <SecretFieldRow
          label="Platform / Service"
          value={item.payload.provider}
          onCopy={() => onCopySecret(item.payload.provider, "Platform")}
        />
      )}
      {item.payload.registeredEmail && (
        <SecretFieldRow
          label="Account / Identifier"
          value={item.payload.registeredEmail}
          onCopy={() => onCopySecret(item.payload.registeredEmail, "Account")}
        />
      )}
      <VaultRecoveryViewer
        itemId={item.id}
        recoveryKey={item.payload.recoveryKey ?? ""}
        recoveryCodes={item.payload.recoveryCodes ?? []}
        togglingIdx={togglingRecoveryIdx}
        onToggleCodeUsed={onToggleRecoveryCodeUsed}
        onCopySecret={onCopySecret}
      />
    </div>
  );
}
