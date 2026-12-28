import { Dices } from "lucide-react";
import { Input, Textarea } from "../../../../core/ui";
import type { VaultItemPayload } from "../../types";
import { VaultRecoveryEditor } from "../VaultRecoveryEditor";

export interface LoginFieldsProps {
  draftKey: string;
  payload: VaultItemPayload;
  urlsText: string;
  onChangeUrlsText: (value: string) => void;
  onPatchPayload: (patch: Partial<VaultItemPayload>) => void;
  onGeneratePassword: () => void;
  onToast: (msg: string) => void;
}

export function LoginFields({
  draftKey,
  payload,
  urlsText,
  onChangeUrlsText,
  onPatchPayload,
  onGeneratePassword,
  onToast,
}: LoginFieldsProps) {
  return (
    <div className="space-y-3">
      <div>
        <label
          className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
          style={{ color: "var(--ink-muted)" }}
        >
          Username / Email
        </label>
        <Input
          className="w-full"
          value={payload.username}
          onChange={(e) => onPatchPayload({ username: e.target.value })}
          placeholder="user@example.com"
        />
      </div>

      <div>
        <div className="flex items-center justify-between mb-1">
          <label
            className="font-mono-tech text-[10px] uppercase tracking-[0.14em]"
            style={{ color: "var(--ink-muted)" }}
          >
            Password
          </label>
          <button
            type="button"
            onClick={onGeneratePassword}
            className="font-mono-tech text-[10px] flex items-center gap-1 cursor-pointer"
            style={{ color: "var(--accent)" }}
          >
            <Dices className="w-3 h-3" />
            Generate
          </button>
        </div>
        <Input
          value={payload.password}
          onChange={(e) => onPatchPayload({ password: e.target.value })}
          placeholder="Password"
          className="w-full font-mono-tech"
        />
      </div>

      <div>
        <label
          className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
          style={{ color: "var(--ink-muted)" }}
        >
          Authenticator Key (TOTP Secret or otpauth:// URI)
        </label>
        <Input
          value={payload.totpSecret}
          onChange={(e) => onPatchPayload({ totpSecret: e.target.value })}
          placeholder="JBSWY3DPEHPK3PXP or otpauth://totp/..."
          className="w-full font-mono-tech text-[11.5px]"
        />
      </div>

      <VaultRecoveryEditor
        key={draftKey}
        recoveryKey={payload.recoveryKey}
        recoveryCodes={payload.recoveryCodes}
        standalone={false}
        onChangeRecoveryKey={(val) => onPatchPayload({ recoveryKey: val })}
        onChangeRecoveryCodes={(entries) =>
          onPatchPayload({ recoveryCodes: entries })
        }
        onToast={onToast}
      />

      <div>
        <label
          className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
          style={{ color: "var(--ink-muted)" }}
        >
          Website URLs (one per line)
        </label>
        <Textarea
          rows={2}
          value={urlsText}
          onChange={(e) => onChangeUrlsText(e.target.value)}
          placeholder="https://github.com"
          className="font-mono-tech text-[11.5px]"
        />
      </div>
    </div>
  );
}
