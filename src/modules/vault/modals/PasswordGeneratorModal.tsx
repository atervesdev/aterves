import { useEffect, useState } from "react";
import { Check, Copy, Dices, RefreshCw } from "lucide-react";
import { Button, Checkbox, Modal, Slider } from "../../../core/ui";
import { vaultCopySecret, vaultGeneratePassword } from "../api";
import type { PasswordGenOptions } from "../types";

export interface PasswordGeneratorModalProps {
  open: boolean;
  onClose: () => void;
  onUseValue?: (value: string) => void;
  onToast: (msg: string) => void;
}

const DEFAULT_OPTIONS: Required<PasswordGenOptions> = {
  mode: "password",
  length: 22,
  uppercase: true,
  lowercase: true,
  digits: true,
  symbols: true,
  avoidAmbiguous: false,
  wordCount: 5,
  separator: "-",
  capitalize: true,
  includeNumber: true,
};

export function PasswordGeneratorModal({
  open,
  onClose,
  onUseValue,
  onToast,
}: PasswordGeneratorModalProps) {
  const [options, setOptions] = useState<Required<PasswordGenOptions>>(DEFAULT_OPTIONS);
  const [generated, setGenerated] = useState("");
  const [copied, setCopied] = useState(false);

  const updateOption = <K extends keyof Required<PasswordGenOptions>>(
    key: K,
    value: Required<PasswordGenOptions>[K]
  ) => {
    setOptions((prev) => ({ ...prev, [key]: value }));
  };

  const regenerate = async (opts: Required<PasswordGenOptions> = options) => {
    try {
      const val = await vaultGeneratePassword(opts);
      setGenerated(val);
      setCopied(false);
    } catch (err) {
      onToast(err instanceof Error ? err.message : String(err));
    }
  };

  useEffect(() => {
    if (open) {
      void regenerate(options);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, options]);

  const handleCopy = async () => {
    if (!generated) return;
    try {
      const clearSecs = await vaultCopySecret(generated);
      setCopied(true);
      onToast(
        clearSecs > 0
          ? `Copied securely (auto-clears in ${clearSecs}s)`
          : "Copied to clipboard"
      );
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      await navigator.clipboard.writeText(generated);
      setCopied(true);
      onToast("Copied to clipboard");
    }
  };

  if (!open) return null;

  return (
    <Modal
      onClose={onClose}
      title="Password Generator"
      subtitle="CSPRNG · Rust OsRng"
      size="md"
    >
      <div className="p-5 space-y-4">
        <div
          className="p-3 border rounded-[2px] flex items-center justify-between gap-2"
          style={{
            backgroundColor: "var(--bg-base)",
            borderColor: "var(--rule-strong)",
          }}
        >
          <code
            className="font-mono-tech text-[13px] break-all select-all leading-relaxed"
            style={{ color: "var(--ink-primary)" }}
          >
            {generated || "—"}
          </code>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => void regenerate()}
              className="w-7 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ color: "var(--ink-secondary)" }}
              title="Regenerate"
            >
              <RefreshCw className="w-3.5 h-3.5 stroke-[1.4]" />
            </button>
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="w-7 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ color: copied ? "var(--accent)" : "var(--ink-secondary)" }}
              title="Copy securely"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 stroke-[1.6]" />
              ) : (
                <Copy className="w-3.5 h-3.5 stroke-[1.4]" />
              )}
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {(["password", "passphrase"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => updateOption("mode", m)}
              className="flex-1 h-8 rounded-[2px] border font-mono-tech text-[11px] uppercase tracking-[0.12em] cursor-pointer transition-colors"
              style={{
                borderColor: options.mode === m ? "var(--accent)" : "var(--rule)",
                backgroundColor:
                  options.mode === m ? "var(--accent-soft)" : "transparent",
                color: options.mode === m ? "var(--accent)" : "var(--ink-muted)",
              }}
            >
              {m === "password" ? "Random Password" : "Passphrase"}
            </button>
          ))}
        </div>

        {options.mode === "password" ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <span
                className="font-mono-tech text-[10.5px] uppercase tracking-[0.12em]"
                style={{ color: "var(--ink-muted)" }}
              >
                Length: {options.length}
              </span>
              <Slider
                min={8}
                max={64}
                value={options.length}
                onChange={(e) => updateOption("length", Number(e.target.value))}
                className="flex-1"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { label: "Uppercase (A–Z)", key: "uppercase" },
                  { label: "Lowercase (a–z)", key: "lowercase" },
                  { label: "Digits (0–9)", key: "digits" },
                  { label: "Symbols (!@#$)", key: "symbols" },
                  { label: "Avoid ambiguous (0O1lI)", key: "avoidAmbiguous" },
                ] as const
              ).map((opt) => (
                <Checkbox
                  key={opt.key}
                  checked={options[opt.key]}
                  onChange={(e) => updateOption(opt.key, e.target.checked)}
                  className="text-[12px]"
                  label={
                    <span style={{ color: "var(--ink-secondary)" }}>
                      {opt.label}
                    </span>
                  }
                />
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <span
                className="font-mono-tech text-[10.5px] uppercase tracking-[0.12em]"
                style={{ color: "var(--ink-muted)" }}
              >
                Words: {options.wordCount}
              </span>
              <Slider
                min={3}
                max={9}
                value={options.wordCount}
                onChange={(e) => updateOption("wordCount", Number(e.target.value))}
                className="flex-1"
              />
            </div>
            <div className="flex items-center gap-3">
              <span
                className="font-mono-tech text-[10.5px] uppercase tracking-[0.12em]"
                style={{ color: "var(--ink-muted)" }}
              >
                Separator
              </span>
              <div className="flex items-center gap-1">
                {["-", ".", "_", " "].map((sep) => (
                  <button
                    key={sep}
                    type="button"
                    onClick={() => updateOption("separator", sep)}
                    className="px-2.5 h-7 rounded-[2px] border font-mono-tech text-[11px] cursor-pointer"
                    style={{
                      borderColor:
                        options.separator === sep ? "var(--accent)" : "var(--rule)",
                      color:
                        options.separator === sep
                          ? "var(--accent)"
                          : "var(--ink-secondary)",
                    }}
                  >
                    {sep === " " ? "space" : sep}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-4">
              <Checkbox
                checked={options.capitalize}
                onChange={(e) => updateOption("capitalize", e.target.checked)}
                className="text-[12px]"
                label={
                  <span style={{ color: "var(--ink-secondary)" }}>Capitalize</span>
                }
              />
              <Checkbox
                checked={options.includeNumber}
                onChange={(e) => updateOption("includeNumber", e.target.checked)}
                className="text-[12px]"
                label={
                  <span style={{ color: "var(--ink-secondary)" }}>
                    Include number
                  </span>
                }
              />
            </div>
          </div>
        )}

        <div
          className="pt-3 border-t flex items-center justify-end gap-2"
          style={{ borderColor: "var(--rule)" }}
        >
          <Button variant="ghost" size="sm" onClick={onClose}>
            Close
          </Button>
          <Button variant="outline" size="sm" onClick={() => void handleCopy()}>
            <Copy className="w-3 h-3 stroke-[1.4]" />
            Copy
          </Button>
          {onUseValue && (
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                onUseValue(generated);
                onClose();
              }}
            >
              <Dices className="w-3 h-3 stroke-[1.4]" />
              Use Password
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}
