import {
  FilePlus2,
  Globe,
  HardDriveUpload,
  Power,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import { Button } from "../../../core/ui";
import type { VpnIpInfo, VpnProfile, VpnRuntimeStatus } from "../types";
import { formatBytes, formatRate, formatUptime } from "../vpnHelpers";
import { ThroughputSparkline } from "./ThroughputSparkline";

interface VpnConnectionHeroProps {
  bilingual: boolean;
  status: VpnRuntimeStatus;
  heroProfile: VpnProfile | null;
  detailTab: "overview" | "config" | "guide";
  busyAction: string | null;
  ipInfo: VpnIpInfo | null;
  checkingIp: boolean;
  nowSec: number;
  rxHistory: number[];
  txHistory: number[];
  onImportFile: () => void;
  onOpenPasteModal: () => void;
  onOpenGuide: () => void;
  onConnect: (profileId: string) => void;
  onDisconnect: (profileId?: string | null) => void;
  onRefreshIp: () => void;
}

export function VpnConnectionHero({
  bilingual,
  status,
  heroProfile,
  detailTab,
  busyAction,
  ipInfo,
  checkingIp,
  nowSec,
  rxHistory,
  txHistory,
  onImportFile,
  onOpenPasteModal,
  onOpenGuide,
  onConnect,
  onDisconnect,
  onRefreshIp,
}: VpnConnectionHeroProps) {
  const isConnected = status.connectionState === "connected";

  return (
    <>
      {/* Top Studio Header */}
      <div
        className="px-6 py-4 border-b flex flex-wrap items-center justify-between gap-3 shrink-0"
        style={{
          borderColor: "var(--rule)",
          backgroundColor: "var(--bg-surface)",
        }}
      >
        <div className="flex items-center gap-3">
          <div
            className="w-8 h-8 rounded-[2px] border flex items-center justify-center"
            style={{
              borderColor: isConnected ? "var(--accent)" : "var(--rule-strong)",
              backgroundColor: isConnected ? "var(--accent-soft)" : "var(--bg-elevated)",
            }}
          >
            {isConnected ? (
              <ShieldCheck
                className="w-4 h-4 stroke-[1.5]"
                style={{ color: "var(--accent)" }}
              />
            ) : (
              <Shield
                className="w-4 h-4 stroke-[1.4]"
                style={{ color: "var(--ink-secondary)" }}
              />
            )}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span
                className="font-mono-tech text-[10px] uppercase tracking-[0.12em]"
                style={{ color: "var(--ink-faint)" }}
              >
                PLG.33
              </span>
              <h1
                className="text-[15px] font-normal tracking-tight"
                style={{ color: "var(--ink-primary)" }}
              >
                VPN{bilingual ? " // 通信" : ""}
              </h1>
              <span
                className="font-mono-tech text-[9.5px] px-1.5 py-[1px] rounded-[2px]"
                style={{
                  backgroundColor: status.wireguardFound
                    ? "var(--bg-active)"
                    : "var(--accent-soft)",
                  color: status.wireguardFound
                    ? "var(--ink-secondary)"
                    : "var(--accent)",
                }}
              >
                {status.wireguardFound ? "WIREGUARD READY" : "WIREGUARD MISSING"}
              </span>
            </div>
            <p className="text-[11.5px] font-light" style={{ color: "var(--ink-muted)" }}>
              System-wide WireGuard tunnel orchestrator · zero-UAC daily toggle · compatible
              with any .conf
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={onImportFile}
            disabled={busyAction !== null}
          >
            <HardDriveUpload className="w-3.5 h-3.5 stroke-[1.5]" />
            <span>Import .conf</span>
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={onOpenPasteModal}
            disabled={busyAction !== null}
          >
            <FilePlus2 className="w-3.5 h-3.5 stroke-[1.5]" />
            <span>Paste Config</span>
          </Button>
          <Button
            size="sm"
            variant={detailTab === "guide" ? "primary" : "ghost"}
            onClick={onOpenGuide}
          >
            <Wrench className="w-3.5 h-3.5 stroke-[1.5]" />
            <span>Setup Guide</span>
          </Button>
        </div>
      </div>

      {/* Setup Prerequisite Banner */}
      {!status.wireguardFound && (
        <div className="px-6 pt-3 shrink-0">
          <div
            className="px-3.5 py-2.5 border rounded-[2px] flex flex-wrap items-center justify-between gap-2 text-[11.5px]"
            style={{
              borderColor: "var(--accent)",
              backgroundColor: "var(--accent-soft)",
              color: "var(--ink-primary)",
            }}
          >
            <div className="flex items-center gap-2">
              <ShieldAlert
                className="w-4 h-4 shrink-0"
                style={{ color: "var(--accent)" }}
              />
              <span>
                <strong>WireGuard for Windows</strong> was not detected. You can import
                profiles now, and install WireGuard via{" "}
                <code className="font-mono-tech">winget install WireGuard.WireGuard</code>{" "}
                to connect.
              </span>
            </div>
            <Button size="sm" variant="outline" onClick={onOpenGuide}>
              Open Setup Guide
            </Button>
          </div>
        </div>
      )}

      {/* Hero Telemetry Strip */}
      <div className="px-6 pt-4 shrink-0">
        <div
          className="p-4 border rounded-[2px] flex flex-wrap items-center justify-between gap-4"
          style={{
            borderColor: isConnected ? "var(--accent)" : "var(--rule)",
            backgroundColor: "var(--bg-surface)",
          }}
        >
          {/* Left: Power button & status */}
          <div className="flex items-center gap-4">
            <button
              type="button"
              disabled={
                busyAction !== null ||
                (!isConnected && (!heroProfile || !status.wireguardFound))
              }
              onClick={() => {
                if (isConnected) {
                  onDisconnect(status.activeProfileId);
                } else if (heroProfile) {
                  onConnect(heroProfile.id);
                }
              }}
              className="h-11 px-4 rounded-[2px] border flex items-center gap-2.5 font-mono-tech text-[11.5px] uppercase tracking-[0.08em] transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              style={{
                backgroundColor: isConnected ? "var(--accent)" : "var(--bg-elevated)",
                borderColor: isConnected ? "var(--accent)" : "var(--rule-strong)",
                color: isConnected ? "var(--accent-ink)" : "var(--ink-primary)",
              }}
              title={
                !status.wireguardFound
                  ? "Install WireGuard for Windows first"
                  : !heroProfile
                  ? "Import a .conf profile first"
                  : isConnected
                  ? "Disconnect active VPN"
                  : `Connect to ${heroProfile.name}`
              }
            >
              <Power className="w-4 h-4 stroke-[1.7]" />
              <span>
                {busyAction?.startsWith("connect:")
                  ? "Connecting..."
                  : busyAction === "disconnect"
                  ? "Stopping..."
                  : isConnected
                  ? "Disconnect"
                  : "Connect"}
              </span>
            </button>

            <div>
              <div className="flex items-center gap-2">
                <span
                  className="w-2 h-2 rounded-full"
                  style={{
                    backgroundColor: isConnected ? "var(--accent)" : "var(--ink-faint)",
                  }}
                />
                <span
                  className="font-mono-tech text-[12px] uppercase tracking-[0.08em]"
                  style={{ color: "var(--ink-primary)" }}
                >
                  {status.connectionState}
                </span>
                {isConnected && (
                  <span
                    className="font-mono-tech text-[11px]"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    · {formatUptime(status.connectedSince, nowSec)}
                  </span>
                )}
              </div>
              <div
                className="text-[11.5px] font-light mt-0.5"
                style={{ color: "var(--ink-muted)" }}
              >
                {heroProfile
                  ? `${heroProfile.name}${
                      heroProfile.regionLabel ? ` · ${heroProfile.regionLabel}` : ""
                    }`
                  : "No profile selected — import a WireGuard .conf to get started"}
              </div>
            </div>
          </div>

          {/* Middle: Public IP & Geo */}
          <div
            className="flex items-center gap-3 px-3.5 py-2 border rounded-[2px]"
            style={{
              borderColor: "var(--rule)",
              backgroundColor: "var(--bg-elevated)",
            }}
          >
            <Globe
              className="w-3.5 h-3.5 stroke-[1.4] shrink-0"
              style={{ color: "var(--accent)" }}
            />
            <div className="font-mono-tech text-[11px] leading-snug">
              <div style={{ color: "var(--ink-primary)" }}>
                {ipInfo?.ip || (checkingIp ? "Checking IP..." : "—")}
                {ipInfo?.countryCode && (
                  <span className="ml-1.5" style={{ color: "var(--accent)" }}>
                    [{ipInfo.countryCode}]
                  </span>
                )}
              </div>
              <div
                className="text-[10px] truncate max-w-[220px]"
                style={{ color: "var(--ink-faint)" }}
              >
                {ipInfo
                  ? [ipInfo.city, ipInfo.country, ipInfo.isp].filter(Boolean).join(" · ") ||
                    `${ipInfo.latencyMs}ms`
                  : "Public exit address"}
              </div>
            </div>
            <button
              type="button"
              onClick={onRefreshIp}
              disabled={checkingIp}
              className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-40"
              style={{ color: "var(--ink-muted)" }}
              title="Refresh public IP & geolocation"
            >
              <RefreshCw className={`w-3 h-3 ${checkingIp ? "animate-spin" : ""}`} />
            </button>
          </div>

          {/* Right: Live Rx/Tx + Sparkline */}
          <div className="flex items-center gap-4">
            <div className="font-mono-tech text-[10.5px] space-y-0.5 text-right tabular-nums">
              <div style={{ color: "var(--ink-primary)" }}>
                <span style={{ color: "var(--accent)" }}>↓</span>{" "}
                {formatRate(status.rxBytesPerSec)}{" "}
                <span style={{ color: "var(--ink-faint)" }}>
                  ({formatBytes(status.rxBytes)})
                </span>
              </div>
              <div style={{ color: "var(--ink-secondary)" }}>
                <span style={{ color: "var(--ink-faint)" }}>↑</span>{" "}
                {formatRate(status.txBytesPerSec)}{" "}
                <span style={{ color: "var(--ink-faint)" }}>
                  ({formatBytes(status.txBytes)})
                </span>
              </div>
            </div>
            <div className="hidden xl:block">
              <ThroughputSparkline rxHistory={rxHistory} txHistory={txHistory} />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
