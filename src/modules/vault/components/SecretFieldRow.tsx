import { Copy, Eye, EyeOff } from "lucide-react";

interface SecretFieldRowProps {
  label: string;
  value: string;
  masked?: boolean;
  onToggleReveal?: () => void;
  onCopy: () => void;
}

export function SecretFieldRow({
  label,
  value,
  masked = false,
  onToggleReveal,
  onCopy,
}: SecretFieldRowProps) {
  return (
    <div
      className="p-3 border rounded-[2px] flex items-center justify-between gap-3"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--rule)",
      }}
    >
      <div className="min-w-0 flex-1">
        <div
          className="font-mono-tech text-[9.5px] uppercase tracking-[0.14em]"
          style={{ color: "var(--ink-faint)" }}
        >
          {label}
        </div>
        <div
          className="font-mono-tech text-[12.5px] mt-0.5 break-all"
          style={{ color: "var(--ink-primary)" }}
        >
          {masked ? "••••••••••••••••" : value}
        </div>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        {onToggleReveal && (
          <button
            type="button"
            onClick={onToggleReveal}
            className="w-7 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ color: "var(--ink-muted)" }}
            title={masked ? "Reveal" : "Hide"}
          >
            {masked ? (
              <Eye className="w-3.5 h-3.5 stroke-[1.4]" />
            ) : (
              <EyeOff className="w-3.5 h-3.5 stroke-[1.4]" />
            )}
          </button>
        )}
        <button
          type="button"
          onClick={onCopy}
          className="w-7 h-7 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
          style={{ color: "var(--ink-secondary)" }}
          title={`Copy ${label}`}
        >
          <Copy className="w-3.5 h-3.5 stroke-[1.4]" />
        </button>
      </div>
    </div>
  );
}
