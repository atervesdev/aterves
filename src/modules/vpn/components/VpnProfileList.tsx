import { Radio, RefreshCw, Shield } from "lucide-react";
import { Button, SectionLabel } from "../../../core/ui";
import type { VpnPingResult, VpnProfile } from "../types";
import { getProviderBadge } from "../vpnHelpers";

interface VpnProfileListProps {
  bilingual: boolean;
  profiles: VpnProfile[];
  selectedId: string | null;
  wireguardFound: boolean;
  busyAction: string | null;
  pings: Record<string, VpnPingResult>;
  pingingId: string | null;
  onRefresh: () => void;
  onSelectProfile: (profileId: string) => void;
  onImportFile: () => void;
  onOpenPasteModal: () => void;
  onPing: (profile: VpnProfile) => void;
  onConnect: (profileId: string) => void;
  onDisconnect: (profileId: string) => void;
}

export function VpnProfileList({
  bilingual,
  profiles,
  selectedId,
  wireguardFound,
  busyAction,
  pings,
  pingingId,
  onRefresh,
  onSelectProfile,
  onImportFile,
  onOpenPasteModal,
  onPing,
  onConnect,
  onDisconnect,
}: VpnProfileListProps) {
  return (
    <div
      className="border rounded-[2px] flex flex-col min-h-0 overflow-hidden"
      style={{
        borderColor: "var(--rule)",
        backgroundColor: "var(--bg-surface)",
      }}
    >
      <div
        className="px-3.5 py-2.5 border-b flex items-center justify-between"
        style={{ borderColor: "var(--rule)" }}
      >
        <SectionLabel bilingualSub={bilingual ? "プロファイル" : undefined}>
          Profiles ({profiles.length})
        </SectionLabel>
        <button
          type="button"
          onClick={onRefresh}
          className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
          style={{ color: "var(--ink-muted)" }}
          title="Refresh tunnel states"
        >
          <RefreshCw className="w-3 h-3" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
        {profiles.length === 0 ? (
          <div className="p-6 text-center space-y-3">
            <Shield
              className="w-8 h-8 mx-auto stroke-[1.2]"
              style={{ color: "var(--ink-faint)" }}
            />
            <div className="text-[12px]" style={{ color: "var(--ink-secondary)" }}>
              No VPN profiles yet
            </div>
            <p
              className="text-[11px] font-light leading-relaxed"
              style={{ color: "var(--ink-faint)" }}
            >
              Import any standard WireGuard <span className="font-mono-tech">.conf</span>{" "}
              file (Oracle Cloud, Proton Free, Cloudflare WARP, Mullvad, or self-hosted
              VPS).
            </p>
            <div className="flex justify-center gap-2 pt-1">
              <Button size="sm" variant="primary" onClick={onImportFile}>
                Import .conf
              </Button>
              <Button size="sm" variant="outline" onClick={onOpenPasteModal}>
                Paste
              </Button>
            </div>
          </div>
        ) : (
          profiles.map((prof) => {
            const selected = prof.id === selectedId;
            const ping = pings[prof.id];
            const badge = getProviderBadge(prof.provider);

            return (
              <div
                key={prof.id}
                onClick={() => onSelectProfile(prof.id)}
                className="p-3 border rounded-[2px] cursor-pointer transition-colors space-y-2"
                style={{
                  borderColor: prof.connected
                    ? "var(--accent)"
                    : selected
                    ? "var(--rule-strong)"
                    : "var(--rule)",
                  backgroundColor: selected ? "var(--bg-elevated)" : "transparent",
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{
                          backgroundColor: prof.connected
                            ? "var(--accent)"
                            : "var(--ink-faint)",
                        }}
                      />
                      <span
                        className="text-[12.5px] font-medium truncate"
                        style={{ color: "var(--ink-primary)" }}
                      >
                        {prof.name}
                      </span>
                    </div>
                    <div
                      className="font-mono-tech text-[10px] truncate mt-0.5"
                      style={{ color: "var(--ink-faint)" }}
                    >
                      {prof.endpoint || "No endpoint"}
                    </div>
                  </div>

                  <span
                    className="font-mono-tech text-[9px] px-1.5 py-[1px] rounded-[2px] shrink-0"
                    style={{
                      backgroundColor: "var(--bg-active)",
                      color: "var(--ink-secondary)",
                    }}
                  >
                    {badge}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <div className="flex items-center gap-1.5 font-mono-tech text-[9.5px]">
                    {prof.regionLabel && (
                      <span style={{ color: "var(--ink-secondary)" }}>
                        {prof.regionLabel}
                      </span>
                    )}
                    <span
                      className="px-1 py-[1px] rounded-[2px]"
                      style={{
                        backgroundColor: prof.aclGranted
                          ? "var(--bg-active)"
                          : "transparent",
                        color: prof.aclGranted
                          ? "var(--ink-muted)"
                          : "var(--ink-faint)",
                      }}
                      title={
                        prof.aclGranted
                          ? "Service registered with non-admin start/stop ACL"
                          : "Will ask for UAC once on first connect"
                      }
                    >
                      {prof.connected
                        ? "ACTIVE"
                        : prof.aclGranted
                        ? "NO-UAC"
                        : prof.serviceInstalled
                        ? "SVC READY"
                        : "1x SETUP"}
                    </span>
                    {ping && (
                      <span
                        style={{
                          color: ping.reachable ? "var(--accent)" : "var(--ink-faint)",
                        }}
                      >
                        {ping.reachable && ping.latencyMs !== null
                          ? `${ping.latencyMs}ms`
                          : "n/a"}
                      </span>
                    )}
                  </div>

                  <div
                    className="flex items-center gap-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => onPing(prof)}
                      disabled={!prof.endpoint || pingingId === prof.id}
                      className="h-6 px-1.5 rounded-[2px] hover:bg-[var(--bg-hover)] flex items-center gap-1 font-mono-tech text-[9.5px] cursor-pointer disabled:opacity-40"
                      style={{ color: "var(--ink-muted)" }}
                      title="Ping endpoint latency"
                    >
                      <Radio
                        className={`w-2.5 h-2.5 ${
                          pingingId === prof.id ? "animate-pulse" : ""
                        }`}
                      />
                    </button>
                    <button
                      type="button"
                      disabled={
                        busyAction !== null || (!prof.connected && !wireguardFound)
                      }
                      onClick={() =>
                        prof.connected ? onDisconnect(prof.id) : onConnect(prof.id)
                      }
                      className="h-6 px-2 rounded-[2px] border font-mono-tech text-[9.5px] uppercase cursor-pointer disabled:opacity-40"
                      style={{
                        borderColor: prof.connected
                          ? "var(--accent)"
                          : "var(--rule-strong)",
                        backgroundColor: prof.connected
                          ? "var(--accent)"
                          : "transparent",
                        color: prof.connected
                          ? "var(--accent-ink)"
                          : "var(--ink-primary)",
                      }}
                    >
                      {prof.connected ? "Stop" : "Connect"}
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
