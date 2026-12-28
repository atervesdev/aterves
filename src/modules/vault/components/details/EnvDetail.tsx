import { Copy, Eye, EyeOff } from "lucide-react";
import { Button } from "../../../../core/ui";
import type { VaultItem } from "../../types";
import { SecretFieldRow } from "../SecretFieldRow";

export interface EnvDetailProps {
  item: VaultItem;
  revealSecret: boolean;
  onToggleRevealSecret: () => void;
  revealedEnvIdx: Record<number, boolean>;
  onToggleEnvReveal: (index: number) => void;
  onCopySecret: (value: string, label: string) => void;
}

export function EnvDetail({
  item,
  revealSecret,
  onToggleRevealSecret,
  revealedEnvIdx,
  onToggleEnvReveal,
  onCopySecret,
}: EnvDetailProps) {
  return (
    <div className="space-y-3">
      {item.payload.provider && (
        <SecretFieldRow
          label="Provider"
          value={item.payload.provider}
          onCopy={() => onCopySecret(item.payload.provider, "Provider")}
        />
      )}
      {item.payload.apiKey && (
        <SecretFieldRow
          label="API Key / Token"
          value={item.payload.apiKey}
          masked={!revealSecret}
          onToggleReveal={onToggleRevealSecret}
          onCopy={() => onCopySecret(item.payload.apiKey, "API Key")}
        />
      )}
      {item.payload.envEntries.length > 0 && (
        <div
          className="border rounded-[2px] overflow-hidden"
          style={{
            backgroundColor: "var(--bg-surface)",
            borderColor: "var(--rule)",
          }}
        >
          <div
            className="px-3 py-2 border-b flex items-center justify-between"
            style={{ borderColor: "var(--rule)" }}
          >
            <span
              className="font-mono-tech text-[9.5px] uppercase tracking-[0.14em]"
              style={{ color: "var(--ink-faint)" }}
            >
              Environment Variables ({item.payload.envEntries.length})
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                const envBlock = item.payload.envEntries
                  .map((e) => `${e.key}=${e.value}`)
                  .join("\n");
                onCopySecret(envBlock, ".env block");
              }}
            >
              <Copy className="w-3 h-3" />
              Copy as .env
            </Button>
          </div>
          <div className="divide-y" style={{ borderColor: "var(--rule)" }}>
            {item.payload.envEntries.map((env, idx) => {
              const shown = Boolean(revealedEnvIdx[idx]);
              return (
                <div
                  key={idx}
                  className="px-3 py-2 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0 flex-1 font-mono-tech text-[11.5px]">
                    <span style={{ color: "var(--accent)" }}>{env.key}</span>
                    <span style={{ color: "var(--ink-faint)" }}>=</span>
                    <span
                      className="break-all"
                      style={{ color: "var(--ink-primary)" }}
                    >
                      {shown ? env.value : "••••••••••••"}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onToggleEnvReveal(idx)}
                      className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      {shown ? (
                        <EyeOff className="w-3 h-3" />
                      ) : (
                        <Eye className="w-3 h-3" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onCopySecret(env.value, env.key)}
                      className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
