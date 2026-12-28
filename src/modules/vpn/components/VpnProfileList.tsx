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
      className="border rounded-[2px] flex flex-col self-start overflow-hidden"
      style={{
        borderColor: "var(--rule)",
        backgroundColor: "var(--bg-surface)",
      }}
    >
      <div
        className="px-4 py-3 border-b flex items-center justify-between"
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
          title="Refresh profiles"
        >
          <RefreshCw className="w-3 h-3" />
        </button>
      </div>

      <div className="p-2 space-y-1.5 max-h-[520px] overflow-y-auto">
        {profiles.length === 0 ? (
          <div className="px-4 py-8 text-center space-y-3">
            <Shield
              className="w-7 h-7 mx-auto stroke-[1.2]"
              style={{ color: "var(--ink-faint)" }}
            />
            <div className="text-[12.5px]" style={{ color: "var(--ink-secondary)" }}>
              No profiles yet
            </div>
            <p
              className="text-[11.5px] font-light leading-relaxed"
              style={{ color: "var(--ink-faint)" }}
            >
              Add a WireGuard <span className="font-mono-tech">.conf</span> file to get
              started. Tested with Cloudflare WARP.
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
                className="p-3 border rounded-[2px] cursor-pointer transition-colors space-y-2.5"
                style={{
                  borderColor: prof.connected
                    ? "var(--accent)"
                    : selected
                    ? "var(--rule-strong)"
                    : "transparent",
                  backgroundColor: selected ? "var(--bg-elevated)" : "transparent",
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{
                        backgroundColor: prof.connected
                          ? "var(--accent)"
                          : "var(--ink-faint)",
                      }}
                    />
                    <span
                      className="text-[13px] font-medium truncate"
                      style={{ color: "var(--ink-primary)" }}
                    >
                      {prof.name}
                    </span>
                  </div>
                  <span
                    className="font-mono-tech text-[9.5px] px-1.5 py-[1px] rounded-[2px] shrink-0"
                    style={{
                      backgroundColor: "var(--bg-active)",
                      color: "var(--ink-secondary)",
                    }}
                  >
                    {badge}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 pl-4">
                  <div
                    className="font-mono-tech text-[10px] truncate"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    {prof.connected
                      ? "Active"
                      : ping
                      ? ping.reachable && ping.latencyMs !== null
                        ? `${ping.latencyMs}ms`
                        : "No ping reply"
                      : prof.regionLabel || prof.endpoint || "Ready"}
                  </div>

                  <div
                    className="flex items-center gap-1 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => onPing(prof)}
                      disabled={!prof.endpoint || pingingId === prof.id}
                      className="h-6 w-6 rounded-[2px] hover:bg-[var(--bg-hover)] flex items-center justify-center cursor-pointer disabled:opacity-40"
                      style={{ color: "var(--ink-muted)" }}
                      title="Check latency"
                    >
                      <Radio
                        className={`w-3 h-3 ${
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
                      className="h-6 px-2.5 rounded-[2px] text-[10.5px] font-medium transition-opacity hover:opacity-85 cursor-pointer disabled:opacity-40"
                      style={{
                        backgroundColor: prof.connected
                          ? "var(--bg-active)"
                          : "var(--accent-soft)",
                        color: prof.connected ? "var(--ink-primary)" : "var(--accent)",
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
