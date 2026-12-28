import { Clock, Copy, Globe } from "lucide-react";
import { Button } from "../../../../core/ui";
import type { TotpCode, VaultItem } from "../../types";
import { SecretFieldRow } from "../SecretFieldRow";
import { VaultRecoveryViewer } from "../VaultRecoveryViewer";

export interface LoginDetailProps {
  item: VaultItem;
  revealSecret: boolean;
  onToggleRevealSecret: () => void;
  totp: TotpCode | null;
  totpError: string;
  togglingRecoveryIdx: number | null;
  onToggleRecoveryCodeUsed: (index: number) => void;
  onCopySecret: (value: string, label: string) => void;
}

export function LoginDetail({
  item,
  revealSecret,
  onToggleRevealSecret,
  totp,
  totpError,
  togglingRecoveryIdx,
  onToggleRecoveryCodeUsed,
  onCopySecret,
}: LoginDetailProps) {
  return (
    <div className="space-y-3">
      {item.payload.username && (
        <SecretFieldRow
          label="Username"
          value={item.payload.username}
          onCopy={() => onCopySecret(item.payload.username, "Username")}
        />
      )}

      {item.payload.password && (
        <SecretFieldRow
          label="Password"
          value={item.payload.password}
          masked={!revealSecret}
          onToggleReveal={onToggleRevealSecret}
          onCopy={() => onCopySecret(item.payload.password, "Password")}
        />
      )}

      {item.payload.totpSecret && (
        <div
          className="p-3 border rounded-[2px] flex items-center justify-between gap-3"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--rule-strong)",
          }}
        >
          <div className="space-y-1">
            <div
              className="font-mono-tech text-[9.5px] uppercase tracking-[0.14em] flex items-center gap-1.5"
              style={{ color: "var(--ink-faint)" }}
            >
              <Clock className="w-3 h-3" />
              <span>Authenticator 2FA (TOTP)</span>
            </div>
            {totp ? (
              <div className="flex items-baseline gap-3">
                <span
                  className="font-mono-tech text-[20px] tracking-[0.22em] font-medium"
                  style={{ color: "var(--accent)" }}
                >
                  {totp.code.length === 6
                    ? `${totp.code.slice(0, 3)} ${totp.code.slice(3)}`
                    : totp.code}
                </span>
                <span
                  className="font-mono-tech text-[10.5px]"
                  style={{
                    color:
                      totp.remainingSeconds <= 5
                        ? "#dc2626"
                        : "var(--ink-muted)",
                  }}
                >
                  {totp.remainingSeconds}s
                </span>
              </div>
            ) : (
              <span className="text-[11.5px]" style={{ color: "#dc2626" }}>
                {totpError || "Invalid TOTP secret"}
              </span>
            )}
            {totp && (
              <div
                className="w-40 h-1 rounded-[1px] overflow-hidden"
                style={{ backgroundColor: "var(--rule)" }}
              >
                <div
                  className="h-full transition-all duration-500"
                  style={{
                    width: `${(totp.remainingSeconds / totp.period) * 100}%`,
                    backgroundColor:
                      totp.remainingSeconds <= 5 ? "#dc2626" : "var(--accent)",
                  }}
                />
              </div>
            )}
          </div>
          {totp && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => onCopySecret(totp.code, "TOTP code")}
            >
              <Copy className="w-3 h-3 stroke-[1.4]" />
              Copy Code
            </Button>
          )}
        </div>
      )}

      <VaultRecoveryViewer
        itemId={item.id}
        recoveryKey={item.payload.recoveryKey ?? ""}
        recoveryCodes={item.payload.recoveryCodes ?? []}
        togglingIdx={togglingRecoveryIdx}
        onToggleCodeUsed={onToggleRecoveryCodeUsed}
        onCopySecret={onCopySecret}
      />

      {item.payload.urls.length > 0 && (
        <div
          className="p-3 border rounded-[2px] space-y-1.5"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--rule)",
          }}
        >
          <div
            className="font-mono-tech text-[9.5px] uppercase tracking-[0.14em]"
            style={{ color: "var(--ink-faint)" }}
          >
            Websites
          </div>
          {item.payload.urls.map((u, idx) => (
            <div
              key={idx}
              className="flex items-center justify-between gap-2 text-[12px]"
            >
              <span
                className="flex items-center gap-1.5 font-mono-tech text-[11.5px] truncate"
                style={{ color: "var(--ink-secondary)" }}
              >
                <Globe className="w-3 h-3 shrink-0" />
                <span className="truncate">{u}</span>
              </span>
              <button
                type="button"
                onClick={() => onCopySecret(u, "URL")}
                className="p-1 rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                style={{ color: "var(--ink-muted)" }}
              >
                <Copy className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
