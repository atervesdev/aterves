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
  const isConnecting = status.connectionState === "connecting";
  const isDisconnecting = status.connectionState === "disconnecting";

  const statusHeadline = isConnected
    ? "Protected"
    : isConnecting
    ? "Connecting…"
    : isDisconnecting
    ? "Disconnecting…"
    : "Not connected";

  const locationLine = ipInfo
    ? [ipInfo.city, ipInfo.country, ipInfo.isp].filter(Boolean).join(" · ") ||
      `${ipInfo.latencyMs}ms`
    : "Checking public address…";

  return (
    <div className="space-y-4">
      {/* Clean Slim Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h1
            className="text-[18px] font-normal tracking-tight"
            style={{ color: "var(--ink-primary)" }}
          >
            VPN{bilingual ? " // 通信" : ""}
          </h1>
          <span
            className="font-mono-tech text-[10px] px-2 py-0.5 rounded-[2px]"
            style={{
              backgroundColor: status.wireguardFound
                ? "var(--bg-elevated)"
                : "var(--accent-soft)",
              color: status.wireguardFound ? "var(--ink-muted)" : "var(--accent)",
            }}
          >
            {status.wireguardFound ? "WireGuard ready" : "WireGuard needed"}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="ghost"
            onClick={onImportFile}
            disabled={busyAction !== null}
          >
            <HardDriveUpload className="w-3.5 h-3.5 stroke-[1.5]" />
            <span>Import .conf</span>
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={onOpenPasteModal}
            disabled={busyAction !== null}
          >
            <FilePlus2 className="w-3.5 h-3.5 stroke-[1.5]" />
            <span>Paste</span>
          </Button>
          <Button
            size="sm"
            variant={detailTab === "guide" ? "primary" : "ghost"}
            onClick={onOpenGuide}
          >
            <Wrench className="w-3.5 h-3.5 stroke-[1.5]" />
            <span>Guide</span>
          </Button>
        </div>
      </div>

      {/* Prerequisite Banner (only shown if WireGuard is missing) */}
      {!status.wireguardFound && (
        <div
          className="px-4 py-3 border rounded-[2px] flex flex-wrap items-center justify-between gap-3 text-[12px]"
          style={{
            borderColor: "var(--accent)",
            backgroundColor: "var(--accent-soft)",
            color: "var(--ink-primary)",
          }}
        >
          <div className="flex items-center gap-2.5">
            <ShieldAlert
              className="w-4 h-4 shrink-0"
              style={{ color: "var(--accent)" }}
            />
            <span>
              Install <strong>WireGuard for Windows</strong> to connect your profiles:{" "}
              <code className="font-mono-tech text-[11px]">
                winget install WireGuard.WireGuard
              </code>
            </span>
          </div>
          <Button size="sm" variant="outline" onClick={onOpenGuide}>
            Setup Guide
          </Button>
        </div>
      )}

      {/* Calm Hero Connection Card */}
      <div
        className="p-5 border rounded-[2px] space-y-5 transition-colors"
        style={{
          borderColor: isConnected ? "var(--accent)" : "var(--rule)",
          backgroundColor: "var(--bg-surface)",
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          {/* Status + Icon */}
          <div className="flex items-center gap-4 min-w-0">
            <div
              className="w-10 h-10 rounded-[2px] border flex items-center justify-center shrink-0 transition-colors"
              style={{
                borderColor: isConnected ? "var(--accent)" : "var(--rule-strong)",
                backgroundColor: isConnected
                  ? "var(--accent-soft)"
                  : "var(--bg-elevated)",
              }}
            >
              {isConnected ? (
                <ShieldCheck
                  className="w-5 h-5 stroke-[1.6]"
                  style={{ color: "var(--accent)" }}
                />
              ) : (
                <Shield
                  className="w-5 h-5 stroke-[1.5]"
                  style={{ color: "var(--ink-secondary)" }}
                />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-baseline gap-2.5">
                <h2
                  className="text-[20px] font-normal tracking-tight leading-none"
                  style={{ color: "var(--ink-primary)" }}
                >
                  {statusHeadline}
                </h2>
                {isConnected && (
                  <span
                    className="font-mono-tech text-[11.5px] tabular-nums"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    {formatUptime(status.connectedSince, nowSec)}
                  </span>
                )}
              </div>
              <p
                className="text-[12.5px] font-light mt-1.5 truncate"
                style={{ color: "var(--ink-muted)" }}
              >
                {heroProfile
                  ? `${heroProfile.name}${
                      heroProfile.regionLabel ? ` · ${heroProfile.regionLabel}` : ""
                    }`
                  : "Import a WireGuard .conf file (e.g. Cloudflare WARP or Proton VPN) to start"}
              </p>
            </div>
          </div>

          {/* Primary Action Button */}
          <Button
            variant={isConnected ? "ghost" : "accent"}
            size="lg"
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
            className="min-w-[136px] text-[12.5px]"
            style={
              isConnected ? { backgroundColor: "var(--bg-elevated)", color: "var(--ink-primary)" } : undefined
            }
          >
            <Power className="w-3.5 h-3.5 stroke-[1.7] shrink-0" />
            <span>
              {busyAction?.startsWith("connect:")
                ? "Connecting…"
                : busyAction === "disconnect"
                ? "Stopping…"
                : isConnected
                ? "Disconnect"
                : "Connect"}
            </span>
          </Button>
        </div>

        {/* Bottom Stats Row — stable 2-column grid, zero jitter */}
        <div
          className="pt-4 border-t grid grid-cols-1 md:grid-cols-2 gap-4 items-center"
          style={{ borderColor: "var(--rule)" }}
        >
          {/* Exit IP */}
          <div className="flex items-center gap-3 min-w-0">
            <Globe
              className="w-4 h-4 stroke-[1.5] shrink-0"
              style={{ color: isConnected ? "var(--accent)" : "var(--ink-faint)" }}
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span
                  className="font-mono-tech text-[12.5px] truncate tabular-nums"
                  style={{ color: "var(--ink-primary)" }}
                  title={ipInfo?.ip || undefined}
                >
                  {ipInfo?.ip || (checkingIp ? "Checking IP…" : "—")}
                </span>
                {ipInfo?.countryCode && (
                  <span
                    className="font-mono-tech text-[10px] px-1.5 py-[1px] rounded-[2px] shrink-0"
                    style={{
                      backgroundColor: "var(--bg-elevated)",
                      color: "var(--ink-secondary)",
                    }}
                  >
                    {ipInfo.countryCode}
                  </span>
                )}
              </div>
              <div
                className="text-[11px] font-light truncate mt-0.5"
                style={{ color: "var(--ink-faint)" }}
              >
                {locationLine}
              </div>
            </div>
            <button
              type="button"
              onClick={onRefreshIp}
              disabled={checkingIp}
              className="w-7 h-7 shrink-0 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-40"
              style={{ color: "var(--ink-muted)" }}
              title="Refresh public IP"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checkingIp ? "animate-spin" : ""}`} />
            </button>
          </div>

          {/* Live Transfer */}
          <div className="flex items-center justify-between md:justify-end gap-4 min-w-0">
            <div className="flex items-center gap-5 font-mono-tech text-[11.5px] tabular-nums whitespace-nowrap">
              <div>
                <div className="text-[10px]" style={{ color: "var(--ink-faint)" }}>
                  Download
                </div>
                <div style={{ color: "var(--ink-primary)" }}>
                  {formatRate(status.rxBytesPerSec)}{" "}
                  <span className="text-[10px]" style={{ color: "var(--ink-faint)" }}>
                    · {formatBytes(status.rxBytes)}
                  </span>
                </div>
              </div>
              <div>
                <div className="text-[10px]" style={{ color: "var(--ink-faint)" }}>
                  Upload
                </div>
                <div style={{ color: "var(--ink-primary)" }}>
                  {formatRate(status.txBytesPerSec)}{" "}
                  <span className="text-[10px]" style={{ color: "var(--ink-faint)" }}>
                    · {formatBytes(status.txBytes)}
                  </span>
                </div>
              </div>
            </div>
            {isConnected && (
              <div className="hidden xl:block shrink-0 opacity-85">
                <ThroughputSparkline rxHistory={rxHistory} txHistory={txHistory} />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
