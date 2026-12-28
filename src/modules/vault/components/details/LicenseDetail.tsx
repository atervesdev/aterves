import type { VaultItem } from "../../types";
import { SecretFieldRow } from "../SecretFieldRow";

export interface LicenseDetailProps {
  item: VaultItem;
  revealSecret: boolean;
  onToggleRevealSecret: () => void;
  onCopySecret: (value: string, label: string) => void;
}

export function LicenseDetail({
  item,
  revealSecret,
  onToggleRevealSecret,
  onCopySecret,
}: LicenseDetailProps) {
  return (
    <div className="space-y-3">
      {item.payload.licenseKey && (
        <SecretFieldRow
          label="License Key"
          value={item.payload.licenseKey}
          masked={!revealSecret}
          onToggleReveal={onToggleRevealSecret}
          onCopy={() => onCopySecret(item.payload.licenseKey, "License Key")}
        />
      )}
      {item.payload.registeredEmail && (
        <SecretFieldRow
          label="Registered Email"
          value={item.payload.registeredEmail}
          onCopy={() => onCopySecret(item.payload.registeredEmail, "Email")}
        />
      )}
      {item.payload.expiresAt && (
        <SecretFieldRow
          label="Expires / Renewal"
          value={item.payload.expiresAt}
          onCopy={() => onCopySecret(item.payload.expiresAt, "Expiry")}
        />
      )}
    </div>
  );
}
