import { Dices, X } from "lucide-react";
import { Input } from "../../../../core/ui";
import type { VaultItemPayload } from "../../types";

export interface EnvFieldsProps {
  payload: VaultItemPayload;
  onPatchPayload: (patch: Partial<VaultItemPayload>) => void;
  onUpdateEnvRow: (index: number, patch: { key?: string; value?: string }) => void;
  onRemoveEnvRow: (index: number) => void;
  onAddEnvRow: () => void;
  onPasteEnvBlock: (raw: string) => void;
  onGenerateApiKey: () => void;
  onToast: (msg: string) => void;
}

export function EnvFields({
  payload,
  onPatchPayload,
  onUpdateEnvRow,
  onRemoveEnvRow,
  onAddEnvRow,
  onPasteEnvBlock,
  onGenerateApiKey,
  onToast,
}: EnvFieldsProps) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <label
            className="block font-mono-tech text-[10px] uppercase tracking-[0.14em] mb-1"
            style={{ color: "var(--ink-muted)" }}
          >
            Provider / Service
          </label>
          <Input
            className="w-full"
            value={payload.provider}
            onChange={(e) => onPatchPayload({ provider: e.target.value })}
            placeholder="OpenAI, Stripe, AWS, Cloudflare..."
          />
        </div>
        <div>
          <div className="flex items-center justify-between mb-1">
            <label
              className="font-mono-tech text-[10px] uppercase tracking-[0.14em]"
              style={{ color: "var(--ink-muted)" }}
            >
              Primary API Key / Token
            </label>
            <button
              type="button"
              onClick={onGenerateApiKey}
              className="font-mono-tech text-[10px] flex items-center gap-1 cursor-pointer"
              style={{ color: "var(--accent)" }}
            >
              <Dices className="w-3 h-3" />
              Generate
            </button>
          </div>
          <Input
            value={payload.apiKey}
            onChange={(e) => onPatchPayload({ apiKey: e.target.value })}
            placeholder="sk-..."
            className="w-full font-mono-tech text-[11.5px]"
          />
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <label
            className="font-mono-tech text-[10px] uppercase tracking-[0.14em]"
            style={{ color: "var(--ink-muted)" }}
          >
            .env Key-Value Pairs
          </label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                try {
                  const txt = await navigator.clipboard.readText();
                  onPasteEnvBlock(txt);
                } catch {
                  onToast("Could not read clipboard.");
                }
              }}
              className="font-mono-tech text-[10px] cursor-pointer hover:underline"
              style={{ color: "var(--ink-muted)" }}
            >
              Paste .env from Clipboard
            </button>
            <button
              type="button"
              onClick={onAddEnvRow}
              className="font-mono-tech text-[10px] cursor-pointer hover:underline"
              style={{ color: "var(--accent)" }}
            >
              + Add Row
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          {payload.envEntries.map((entry, idx) => (
            <div key={idx} className="flex items-center gap-1.5">
              <Input
                value={entry.key}
                onChange={(e) => onUpdateEnvRow(idx, { key: e.target.value })}
                placeholder="DATABASE_URL"
                className="w-[42%] font-mono-tech text-[11.5px]"
              />
              <Input
                value={entry.value}
                onChange={(e) => onUpdateEnvRow(idx, { value: e.target.value })}
                placeholder="value"
                className="flex-1 font-mono-tech text-[11.5px]"
              />
              <button
                type="button"
                onClick={() => onRemoveEnvRow(idx)}
                className="w-7 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
                style={{ color: "var(--ink-faint)" }}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
