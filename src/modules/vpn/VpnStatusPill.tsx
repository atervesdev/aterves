import { Power, ShieldCheck } from "lucide-react";
import { formatRate } from "./api";
import type { VpnRuntimeStatus } from "./types";

interface VpnStatusPillProps {
  status: VpnRuntimeStatus | null;
  onOpenVpn: () => void;
  onDisconnect: () => void;
}

export function VpnStatusPill({
  status,
  onOpenVpn,
  onDisconnect,
}: VpnStatusPillProps) {
  if (!status || status.connectionState === "disconnected") return null;

  const isConnected = status.connectionState === "connected";
  const label =
    status.activeRegionLabel?.trim() ||
    status.activeProfileName ||
    status.activeTunnelName ||
    "VPN";

  return (
    <div
      className="px-2.5 py-1 border rounded-[3px] backdrop-blur-xl flex items-center gap-2 font-mono-tech text-[10px] whitespace-nowrap tabular-nums"
      style={{
        backgroundColor: "var(--bg-glass)",
        borderColor: isConnected ? "var(--accent)" : "var(--rule-strong)",
        color: "var(--ink-secondary)",
      }}
    >
      <button
        type="button"
        onClick={onOpenVpn}
        className="flex items-center gap-1.5 hover:opacity-80 cursor-pointer"
        title="Open VPN (Alt+V)"
      >
        <ShieldCheck
          className={`w-3 h-3 stroke-[1.6] shrink-0 ${!isConnected ? "animate-pulse" : ""}`}
          style={{ color: "var(--accent)" }}
        />
        <span className="truncate max-w-[120px]" style={{ color: "var(--ink-primary)" }}>
          VPN · {label}
        </span>
        {isConnected ? (
          <span
            className="inline-flex items-center gap-1.5"
            style={{ color: "var(--ink-muted)" }}
          >
            <span className="inline-block w-[66px] text-right">
              ↓{formatRate(status.rxBytesPerSec)}
            </span>
            <span className="inline-block w-[66px] text-right">
              ↑{formatRate(status.txBytesPerSec)}
            </span>
          </span>
        ) : (
          <span style={{ color: "var(--accent)" }}>
            {status.connectionState.toUpperCase()}
          </span>
        )}
      </button>
      <button
        type="button"
        onClick={onDisconnect}
        className="h-4 px-1.5 rounded-[2px] flex items-center gap-1 shrink-0 hover:bg-[var(--bg-hover)] cursor-pointer"
        style={{ color: "var(--accent)" }}
        title="Disconnect VPN"
      >
        <Power className="w-2.5 h-2.5 stroke-[1.6]" />
        <span>OFF</span>
      </button>
    </div>
  );
}
