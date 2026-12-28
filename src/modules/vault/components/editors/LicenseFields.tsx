import { Input, Textarea } from "../../../../core/ui";
import type { VaultItemPayload } from "../../types";

export interface LicenseFieldsProps {
  payload: VaultItemPayload;
  onPatchPayload: (patch: Partial<VaultItemPayload>) => void;
}

export function LicenseFields({ payload, onPatchPayload }: LicenseFieldsProps) {
  return (
    <div className="space-y-3">
      <div>
        <label
          className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
          style={{ color: "var(--ink-muted)" }}
        >
          License / Serial Key
        </label>
        <Textarea
          rows={3}
          value={payload.licenseKey}
          onChange={(e) => onPatchPayload({ licenseKey: e.target.value })}
          placeholder="XXXX-XXXX-XXXX-XXXX"
          className="font-mono-tech text-[11.5px]"
        />
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <label
            className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
            style={{ color: "var(--ink-muted)" }}
          >
            Registered Email
          </label>
          <Input
            className="w-full"
            value={payload.registeredEmail}
            onChange={(e) => onPatchPayload({ registeredEmail: e.target.value })}
            placeholder="owner@studio.dev"
          />
        </div>
        <div>
          <label
            className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
            style={{ color: "var(--ink-muted)" }}
          >
            Expires / Renewal
          </label>
          <Input
            className="w-full"
            value={payload.expiresAt}
            onChange={(e) => onPatchPayload({ expiresAt: e.target.value })}
            placeholder="Lifetime / 2027-12-31"
          />
        </div>
      </div>
    </div>
  );
}
