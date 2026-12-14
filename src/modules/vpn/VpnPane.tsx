import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  FilePlus2,
  Globe,
  HardDriveUpload,
  KeyRound,
  Power,
  Radio,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Wrench,
} from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import { notifyError, notifySuccess } from "../../core/notifications";
import {
  Button,
  Input,
  Modal,
  SectionLabel,
  SegmentedButton,
  Select,
  Textarea,
} from "../../core/ui";
import {
  EMPTY_VPN_STATUS,
  formatBytes,
  formatRate,
  formatUptime,
  vpnAuthorizeProfile,
  vpnCheckIp,
  vpnConnect,
  vpnDeleteProfile,
  vpnDisconnect,
  vpnExportConfig,
  vpnGetRuntimeStatus,
  vpnImportConfig,
  vpnPickConfFile,
  vpnPickExportPath,
  vpnPingEndpoint,
  vpnReadConfig,
  vpnUninstallService,
  vpnUpdateProfile,
} from "./api";
import { VpnServerGuide } from "./VpnServerGuide";
import type {
  VpnIpInfo,
  VpnPingResult,
  VpnProfile,
  VpnRuntimeStatus,
} from "./types";

interface VpnPaneProps {
  t: Dictionary;
  bilingual: boolean;
  status: VpnRuntimeStatus | null;
  onStatusChange: (next: VpnRuntimeStatus) => void;
  wireguardPathPref: string;
  onWireguardPathChange: (val: string) => void;
}

type DetailTab = "overview" | "config" | "guide";

const PROVIDER_OPTIONS = [
  { value: "oracle", label: "Oracle Cloud (OCI)" },
  { value: "proton", label: "Proton VPN" },
  { value: "warp", label: "Cloudflare WARP" },
  { value: "mullvad", label: "Mullvad" },
  { value: "vps", label: "Self-Hosted VPS" },
  { value: "custom", label: "Custom WireGuard" },
];

const PROVIDER_BADGE: Record<string, string> = {
  oracle: "OCI",
  proton: "PROTON",
  warp: "WARP",
  mullvad: "MULLVAD",
  vps: "VPS",
  custom: "WG",
};

function maskWireguardSecrets(raw: string): string {
  return raw
    .split("\n")
    .map((line) => {
      const m = line.match(/^(\s*(?:PrivateKey|PresharedKey)\s*=\s*)(.+)$/i);
      if (!m) return line;
      return `${m[1]}••••••••••••••••••••••••••••••••••••••••••••`;
    })
    .join("\n");
}

function ThroughputSparkline({
  rxHistory,
  txHistory,
}: {
  rxHistory: number[];
  txHistory: number[];
}) {
  const maxVal = Math.max(1024, ...rxHistory, ...txHistory);
  const w = 220;
  const h = 38;
  const toPoints = (arr: number[]) => {
    if (arr.length <= 1) return `0,${h} ${w},${h}`;
    return arr
      .map((v, i) => {
        const x = (i / (arr.length - 1)) * w;
        const y = h - Math.max(1, (v / maxVal) * (h - 4));
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
  };

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="w-[220px] h-[38px] overflow-visible shrink-0"
      aria-label="VPN throughput sparkline"
    >
      <line
        x1="0"
        y1={h - 1}
        x2={w}
        y2={h - 1}
        stroke="var(--rule)"
        strokeWidth="1"
      />
      <polyline
        fill="none"
        stroke="var(--ink-faint)"
        strokeWidth="1.2"
        strokeDasharray="2 2"
        points={toPoints(txHistory)}
      />
      <polyline
        fill="none"
        stroke="var(--accent)"
        strokeWidth="1.5"
        points={toPoints(rxHistory)}
      />
    </svg>
  );
}

export function VpnPane({
  bilingual,
  status: externalStatus,
  onStatusChange,
  wireguardPathPref,
  onWireguardPathChange,
}: VpnPaneProps) {
  const status = externalStatus ?? EMPTY_VPN_STATUS;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<DetailTab>("overview");
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsgState] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const setErrorMsg = useCallback((msg: string | null) => {
    setErrorMsgState(msg);
    if (msg) {
      notifyError("VPN operation failed", msg, {
        category: "vpn",
        source: "MOD.33 VPN",
      });
    }
  }, []);

  // Live IP & Ping
  const [ipInfo, setIpInfo] = useState<VpnIpInfo | null>(null);
  const [checkingIp, setCheckingIp] = useState(false);
  const [pings, setPings] = useState<Record<string, VpnPingResult>>({});
  const [pingingId, setPingingId] = useState<string | null>(null);

  // Live uptime & sparkline history
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));
  const [rxHistory, setRxHistory] = useState<number[]>(() => Array(24).fill(0));
  const [txHistory, setTxHistory] = useState<number[]>(() => Array(24).fill(0));

  // Metadata edit state for selected profile
  const [editName, setEditName] = useState("");
  const [editProvider, setEditProvider] = useState("custom");
  const [editRegion, setEditRegion] = useState("");
  const [editNote, setEditNote] = useState("");
  const [metaDirty, setMetaDirty] = useState(false);

  // Raw .conf editor state
  const [rawConfig, setRawConfig] = useState("");
  const [rawConfigDirty, setRawConfigDirty] = useState(false);
  const [revealSecrets, setRevealSecrets] = useState(false);
  const [copiedConf, setCopiedConf] = useState(false);

  // Paste / Manual import modal
  const [pasteModalOpen, setPasteModalOpen] = useState(false);
  const [pasteName, setPasteName] = useState("");
  const [pasteProvider, setPasteProvider] = useState("oracle");
  const [pasteRegion, setPasteRegion] = useState("");
  const [pasteNote, setPasteNote] = useState("");
  const [pasteRaw, setPasteRaw] = useState("");

  const flashNotice = useCallback((msg: string) => {
    setNoticeMsg(msg);
    notifySuccess(msg, {
      category: "vpn",
      source: "MOD.33 VPN",
    });
    setTimeout(() => {
      setNoticeMsg((cur) => (cur === msg ? null : cur));
    }, 3200);
  }, []);

  const refreshStatus = useCallback(async () => {
    try {
      const next = await vpnGetRuntimeStatus();
      onStatusChange(next);
      return next;
    } catch (err) {
      setErrorMsg(String(err));
      return null;
    }
  }, [onStatusChange]);

  const refreshIp = useCallback(async () => {
    setCheckingIp(true);
    try {
      const info = await vpnCheckIp();
      setIpInfo(info);
    } catch {
      // Keep previous IP info if offline
    } finally {
      setCheckingIp(false);
    }
  }, []);

  // Initial load + IP check
  useEffect(() => {
    void refreshStatus();
    void refreshIp();
  }, [refreshStatus, refreshIp]);

  // Uptime ticker & sparkline recorder
  useEffect(() => {
    const id = window.setInterval(() => {
      setNowSec(Math.floor(Date.now() / 1000));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (status.connectionState === "connected") {
      setRxHistory((prev) => [...prev.slice(1), status.rxBytesPerSec]);
      setTxHistory((prev) => [...prev.slice(1), status.txBytesPerSec]);
    } else {
      setRxHistory((prev) => (prev.some((v) => v > 0) ? Array(24).fill(0) : prev));
      setTxHistory((prev) => (prev.some((v) => v > 0) ? Array(24).fill(0) : prev));
    }
  }, [status.connectionState, status.rxBytesPerSec, status.txBytesPerSec]);

  // Fast 2s polling while pane is open
  useEffect(() => {
    const interval = window.setInterval(() => {
      void refreshStatus();
    }, 2000);
    return () => window.clearInterval(interval);
  }, [refreshStatus]);

  // Auto-select active profile or first profile
  useEffect(() => {
    if (status.profiles.length === 0) {
      setSelectedId(null);
      return;
    }
    if (selectedId && status.profiles.some((p) => p.id === selectedId)) {
      return;
    }
    setSelectedId(status.activeProfileId ?? status.profiles[0].id);
  }, [status.profiles, status.activeProfileId, selectedId]);

  const selectedProfile: VpnProfile | null = useMemo(
    () => status.profiles.find((p) => p.id === selectedId) ?? null,
    [status.profiles, selectedId]
  );

  // Sync edit fields when switching selected profile
  useEffect(() => {
    if (!selectedProfile) {
      setRawConfig("");
      setRawConfigDirty(false);
      setMetaDirty(false);
      return;
    }
    setEditName(selectedProfile.name);
    setEditProvider(selectedProfile.provider || "custom");
    setEditRegion(selectedProfile.regionLabel);
    setEditNote(selectedProfile.note);
    setMetaDirty(false);
    setRevealSecrets(false);
    setRawConfigDirty(false);

    void vpnReadConfig(selectedProfile.id)
      .then((res) => setRawConfig(res.rawConfig))
      .catch(() => setRawConfig(""));
  }, [selectedProfile?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleImportFile = async () => {
    setErrorMsg(null);
    try {
      const filePath = await vpnPickConfFile();
      if (!filePath) return;
      setBusyAction("import");
      const created = await vpnImportConfig({ filePath });
      await refreshStatus();
      setSelectedId(created.id);
      setDetailTab("overview");
      flashNotice(`Imported profile "${created.name}"`);
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleImportPaste = async () => {
    setErrorMsg(null);
    if (!pasteRaw.trim()) {
      setErrorMsg("Paste a valid WireGuard configuration first.");
      return;
    }
    try {
      setBusyAction("import");
      const created = await vpnImportConfig({
        rawConfig: pasteRaw,
        name: pasteName.trim() || undefined,
        provider: pasteProvider,
        regionLabel: pasteRegion.trim(),
        note: pasteNote.trim(),
      });
      await refreshStatus();
      setSelectedId(created.id);
      setDetailTab("overview");
      setPasteModalOpen(false);
      setPasteName("");
      setPasteRegion("");
      setPasteNote("");
      setPasteRaw("");
      flashNotice(`Added profile "${created.name}"`);
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleConnect = async (profileId: string) => {
    setErrorMsg(null);
    setBusyAction(`connect:${profileId}`);
    try {
      const next = await vpnConnect(profileId);
      onStatusChange(next);
      flashNotice("VPN tunnel connected");
      setTimeout(() => void refreshIp(), 1500);
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleDisconnect = async (profileId?: string | null) => {
    setErrorMsg(null);
    setBusyAction("disconnect");
    try {
      const next = await vpnDisconnect(profileId ?? null);
      onStatusChange(next);
      flashNotice("VPN tunnel disconnected");
      setTimeout(() => void refreshIp(), 1200);
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleAuthorize = async (profileId: string) => {
    setErrorMsg(null);
    setBusyAction(`auth:${profileId}`);
    try {
      await vpnAuthorizeProfile(profileId);
      await refreshStatus();
      flashNotice("Tunnel service registered — future toggles require zero UAC.");
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleUninstallService = async (profileId: string) => {
    setErrorMsg(null);
    setBusyAction(`uninst:${profileId}`);
    try {
      await vpnUninstallService(profileId);
      await refreshStatus();
      flashNotice("Windows tunnel service uninstalled.");
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteProfile = async (profile: VpnProfile) => {
    setErrorMsg(null);
    setBusyAction(`delete:${profile.id}`);
    try {
      await vpnDeleteProfile(profile.id, profile.serviceInstalled);
      await refreshStatus();
      flashNotice(`Removed profile "${profile.name}"`);
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveMeta = async () => {
    if (!selectedProfile) return;
    setErrorMsg(null);
    setBusyAction("save-meta");
    try {
      await vpnUpdateProfile({
        id: selectedProfile.id,
        name: editName.trim() || selectedProfile.name,
        provider: editProvider,
        regionLabel: editRegion.trim(),
        note: editNote.trim(),
      });
      await refreshStatus();
      setMetaDirty(false);
      flashNotice("Profile details updated");
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveRawConfig = async () => {
    if (!selectedProfile) return;
    setErrorMsg(null);
    setBusyAction("save-conf");
    try {
      await vpnUpdateProfile({
        id: selectedProfile.id,
        rawConfig,
      });
      await refreshStatus();
      setRawConfigDirty(false);
      flashNotice(
        selectedProfile.connected
          ? "Config saved — disconnect and reconnect to apply changes."
          : "WireGuard configuration saved."
      );
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleExportConfig = async () => {
    if (!selectedProfile) return;
    setErrorMsg(null);
    try {
      const dest = await vpnPickExportPath(selectedProfile.tunnelName);
      if (!dest) return;
      await vpnExportConfig(selectedProfile.id, dest);
      flashNotice("Exported .conf file");
    } catch (err) {
      setErrorMsg(String(err));
    }
  };

  const handlePing = async (profile: VpnProfile) => {
    if (!profile.endpoint) return;
    setPingingId(profile.id);
    try {
      const res = await vpnPingEndpoint(profile.endpoint);
      setPings((prev) => ({ ...prev, [profile.id]: res }));
    } catch (err) {
      setPings((prev) => ({
        ...prev,
        [profile.id]: {
          host: profile.endpoint,
          reachable: false,
          latencyMs: null,
          error: String(err),
        },
      }));
    } finally {
      setPingingId(null);
    }
  };

  const isConnected = status.connectionState === "connected";
  const heroProfile =
    status.profiles.find((p) => p.id === status.activeProfileId) ??
    selectedProfile;

  return (
    <div
      className="h-full flex flex-col overflow-hidden"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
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
              <ShieldCheck className="w-4 h-4 stroke-[1.5]" style={{ color: "var(--accent)" }} />
            ) : (
              <Shield className="w-4 h-4 stroke-[1.4]" style={{ color: "var(--ink-secondary)" }} />
            )}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span
                className="font-mono-tech text-[10px] uppercase tracking-[0.12em]"
                style={{ color: "var(--ink-faint)" }}
              >
                MOD.33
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
              System-wide WireGuard tunnel orchestrator · zero-UAC daily toggle · compatible with any .conf
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => void handleImportFile()}
            disabled={busyAction !== null}
          >
            <HardDriveUpload className="w-3.5 h-3.5 stroke-[1.5]" />
            <span>Import .conf</span>
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setPasteModalOpen(true)}
            disabled={busyAction !== null}
          >
            <FilePlus2 className="w-3.5 h-3.5 stroke-[1.5]" />
            <span>Paste Config</span>
          </Button>
          <Button
            size="sm"
            variant={detailTab === "guide" ? "primary" : "ghost"}
            onClick={() => setDetailTab("guide")}
          >
            <Wrench className="w-3.5 h-3.5 stroke-[1.5]" />
            <span>Setup Guide</span>
          </Button>
        </div>
      </div>

      {/* Banners */}
      {(errorMsg || noticeMsg || !status.wireguardFound) && (
        <div className="px-6 pt-3 space-y-2 shrink-0">
          {!status.wireguardFound && (
            <div
              className="px-3.5 py-2.5 border rounded-[2px] flex flex-wrap items-center justify-between gap-2 text-[11.5px]"
              style={{
                borderColor: "var(--accent)",
                backgroundColor: "var(--accent-soft)",
                color: "var(--ink-primary)",
              }}
            >
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0" style={{ color: "var(--accent)" }} />
                <span>
                  <strong>WireGuard for Windows</strong> was not detected. You can import profiles now, and install WireGuard via{" "}
                  <code className="font-mono-tech">winget install WireGuard.WireGuard</code> to connect.
                </span>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setDetailTab("guide")}
              >
                Open Setup Guide
              </Button>
            </div>
          )}
          {errorMsg && (
            <div
              className="px-3.5 py-2 border rounded-[2px] flex items-center justify-between gap-2 font-mono-tech text-[11px]"
              style={{
                borderColor: "var(--accent)",
                backgroundColor: "var(--bg-surface)",
                color: "var(--accent)",
              }}
            >
              <span className="truncate">{errorMsg}</span>
              <button
                type="button"
                onClick={() => setErrorMsg(null)}
                className="text-[10px] underline cursor-pointer shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}
          {noticeMsg && (
            <div
              className="px-3.5 py-2 border rounded-[2px] font-mono-tech text-[11px]"
              style={{
                borderColor: "var(--rule-strong)",
                backgroundColor: "var(--bg-surface)",
                color: "var(--ink-primary)",
              }}
            >
              {noticeMsg}
            </div>
          )}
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
                  void handleDisconnect(status.activeProfileId);
                } else if (heroProfile) {
                  void handleConnect(heroProfile.id);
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
                  <span className="font-mono-tech text-[11px]" style={{ color: "var(--ink-muted)" }}>
                    · {formatUptime(status.connectedSince, nowSec)}
                  </span>
                )}
              </div>
              <div className="text-[11.5px] font-light mt-0.5" style={{ color: "var(--ink-muted)" }}>
                {heroProfile
                  ? `${heroProfile.name}${heroProfile.regionLabel ? ` · ${heroProfile.regionLabel}` : ""}`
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
            <Globe className="w-3.5 h-3.5 stroke-[1.4] shrink-0" style={{ color: "var(--accent)" }} />
            <div className="font-mono-tech text-[11px] leading-snug">
              <div style={{ color: "var(--ink-primary)" }}>
                {ipInfo?.ip || (checkingIp ? "Checking IP..." : "—")}
                {ipInfo?.countryCode && (
                  <span className="ml-1.5" style={{ color: "var(--accent)" }}>
                    [{ipInfo.countryCode}]
                  </span>
                )}
              </div>
              <div className="text-[10px] truncate max-w-[220px]" style={{ color: "var(--ink-faint)" }}>
                {ipInfo
                  ? [ipInfo.city, ipInfo.country, ipInfo.isp].filter(Boolean).join(" · ") ||
                    `${ipInfo.latencyMs}ms`
                  : "Public exit address"}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void refreshIp()}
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
                <span style={{ color: "var(--ink-faint)" }}>({formatBytes(status.rxBytes)})</span>
              </div>
              <div style={{ color: "var(--ink-secondary)" }}>
                <span style={{ color: "var(--ink-faint)" }}>↑</span>{" "}
                {formatRate(status.txBytesPerSec)}{" "}
                <span style={{ color: "var(--ink-faint)" }}>({formatBytes(status.txBytes)})</span>
              </div>
            </div>
            <div className="hidden xl:block">
              <ThroughputSparkline rxHistory={rxHistory} txHistory={txHistory} />
            </div>
          </div>
        </div>
      </div>

      {/* Main Split Body */}
      <div className="flex-1 min-h-0 px-6 py-4 grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-4 overflow-hidden">
        {/* Left: Profiles List */}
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
              Profiles ({status.profiles.length})
            </SectionLabel>
            <button
              type="button"
              onClick={() => void refreshStatus()}
              className="w-6 h-6 rounded-[2px] flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ color: "var(--ink-muted)" }}
              title="Refresh tunnel states"
            >
              <RefreshCw className="w-3 h-3" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
            {status.profiles.length === 0 ? (
              <div className="p-6 text-center space-y-3">
                <Shield
                  className="w-8 h-8 mx-auto stroke-[1.2]"
                  style={{ color: "var(--ink-faint)" }}
                />
                <div className="text-[12px]" style={{ color: "var(--ink-secondary)" }}>
                  No VPN profiles yet
                </div>
                <p className="text-[11px] font-light leading-relaxed" style={{ color: "var(--ink-faint)" }}>
                  Import any standard WireGuard <span className="font-mono-tech">.conf</span> file (Oracle Cloud, Proton Free, Cloudflare WARP, Mullvad, or self-hosted VPS).
                </p>
                <div className="flex justify-center gap-2 pt-1">
                  <Button size="sm" variant="primary" onClick={() => void handleImportFile()}>
                    Import .conf
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setPasteModalOpen(true)}>
                    Paste
                  </Button>
                </div>
              </div>
            ) : (
              status.profiles.map((prof) => {
                const selected = prof.id === selectedId;
                const ping = pings[prof.id];
                const badge = PROVIDER_BADGE[prof.provider] || "WG";

                return (
                  <div
                    key={prof.id}
                    onClick={() => {
                      setSelectedId(prof.id);
                      if (detailTab === "guide") setDetailTab("overview");
                    }}
                    className="p-3 border rounded-[2px] cursor-pointer transition-colors space-y-2"
                    style={{
                      borderColor: prof.connected
                        ? "var(--accent)"
                        : selected
                        ? "var(--rule-strong)"
                        : "var(--rule)",
                      backgroundColor: selected
                        ? "var(--bg-elevated)"
                        : "transparent",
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

                      <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => void handlePing(prof)}
                          disabled={!prof.endpoint || pingingId === prof.id}
                          className="h-6 px-1.5 rounded-[2px] hover:bg-[var(--bg-hover)] flex items-center gap-1 font-mono-tech text-[9.5px] cursor-pointer disabled:opacity-40"
                          style={{ color: "var(--ink-muted)" }}
                          title="Ping endpoint latency"
                        >
                          <Radio
                            className={`w-2.5 h-2.5 ${pingingId === prof.id ? "animate-pulse" : ""}`}
                          />
                        </button>
                        <button
                          type="button"
                          disabled={busyAction !== null || (!prof.connected && !status.wireguardFound)}
                          onClick={() =>
                            prof.connected
                              ? void handleDisconnect(prof.id)
                              : void handleConnect(prof.id)
                          }
                          className="h-6 px-2 rounded-[2px] border font-mono-tech text-[9.5px] uppercase cursor-pointer disabled:opacity-40"
                          style={{
                            borderColor: prof.connected ? "var(--accent)" : "var(--rule-strong)",
                            backgroundColor: prof.connected ? "var(--accent)" : "transparent",
                            color: prof.connected ? "var(--accent-ink)" : "var(--ink-primary)",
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

        {/* Right: Inspector / Config / Server Setup Guide */}
        <div
          className="border rounded-[2px] flex flex-col min-h-0 overflow-hidden"
          style={{
            borderColor: "var(--rule)",
            backgroundColor: "var(--bg-surface)",
          }}
        >
          <div
            className="px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 shrink-0"
            style={{ borderColor: "var(--rule)" }}
          >
            <div className="flex items-center gap-1.5">
              <SegmentedButton
                active={detailTab === "overview"}
                onClick={() => setDetailTab("overview")}
                disabled={!selectedProfile}
              >
                Overview
              </SegmentedButton>
              <SegmentedButton
                active={detailTab === "config"}
                onClick={() => setDetailTab("config")}
                disabled={!selectedProfile}
              >
                Config (.conf)
              </SegmentedButton>
              <SegmentedButton
                active={detailTab === "guide"}
                onClick={() => setDetailTab("guide")}
              >
                Setup Guide
              </SegmentedButton>
            </div>

            {selectedProfile && detailTab !== "guide" && (
              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => void handleExportConfig()}
                >
                  <Download className="w-3 h-3" />
                  <span>Export</span>
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  disabled={busyAction !== null}
                  onClick={() => void handleDeleteProfile(selectedProfile)}
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Delete</span>
                </Button>
              </div>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-4">
            {detailTab === "guide" || !selectedProfile ? (
              <VpnServerGuide
                status={status}
                wireguardPathPref={wireguardPathPref}
                onWireguardPathChange={onWireguardPathChange}
                onRescan={() => void refreshStatus()}
              />
            ) : detailTab === "overview" ? (
              <div className="space-y-4">
                {/* Parsed WireGuard Specs Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {[
                    ["Endpoint", selectedProfile.endpoint || "—"],
                    ["Tunnel Interface", `WireGuardTunnel$${selectedProfile.tunnelName}`],
                    ["Interface Address", selectedProfile.address || "—"],
                    ["DNS Servers", selectedProfile.dns || "Default"],
                    ["Allowed IPs", selectedProfile.allowedIps || "0.0.0.0/0"],
                    [
                      "Security",
                      selectedProfile.hasPresharedKey
                        ? "Curve25519 + PresharedKey"
                        : "Curve25519 (No PSK)",
                    ],
                  ].map(([label, val]) => (
                    <div
                      key={label}
                      className="p-3 border rounded-[2px]"
                      style={{
                        borderColor: "var(--rule)",
                        backgroundColor: "var(--bg-elevated)",
                      }}
                    >
                      <div
                        className="font-mono-tech text-[9.5px] uppercase tracking-[0.08em]"
                        style={{ color: "var(--ink-faint)" }}
                      >
                        {label}
                      </div>
                      <div
                        className="font-mono-tech text-[11.5px] mt-1 truncate select-text"
                        style={{ color: "var(--ink-primary)" }}
                        title={val}
                      >
                        {val}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Peer Public Key */}
                <div
                  className="p-3 border rounded-[2px] flex items-center justify-between gap-2"
                  style={{
                    borderColor: "var(--rule)",
                    backgroundColor: "var(--bg-elevated)",
                  }}
                >
                  <div className="min-w-0">
                    <div
                      className="font-mono-tech text-[9.5px] uppercase tracking-[0.08em]"
                      style={{ color: "var(--ink-faint)" }}
                    >
                      Peer Public Key
                    </div>
                    <div
                      className="font-mono-tech text-[11px] mt-0.5 truncate select-text"
                      style={{ color: "var(--ink-secondary)" }}
                    >
                      {selectedProfile.publicKey || "—"}
                    </div>
                  </div>
                  <KeyRound className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--ink-faint)" }} />
                </div>

                {/* Windows Service Control Card */}
                <div
                  className="p-3.5 border rounded-[2px] flex flex-wrap items-center justify-between gap-3"
                  style={{
                    borderColor: "var(--rule)",
                    backgroundColor: "var(--bg-elevated)",
                  }}
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <Activity className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
                      <span
                        className="font-mono-tech text-[11px] uppercase tracking-[0.06em]"
                        style={{ color: "var(--ink-primary)" }}
                      >
                        Windows Service: {selectedProfile.serviceState.replace("_", " ")}
                      </span>
                    </div>
                    <p className="text-[11px] font-light" style={{ color: "var(--ink-muted)" }}>
                      {selectedProfile.aclGranted
                        ? "Registered with non-admin start/stop permission. Daily Connect/Disconnect requires zero UAC prompts."
                        : "Authorize once (1 UAC prompt) so Atelier can toggle this tunnel cleanly without running as Administrator."}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyAction !== null || !status.wireguardFound}
                      onClick={() => void handleAuthorize(selectedProfile.id)}
                    >
                      {busyAction === `auth:${selectedProfile.id}`
                        ? "Authorizing..."
                        : selectedProfile.aclGranted
                        ? "Re-authorize"
                        : "Authorize (1x UAC)"}
                    </Button>
                    {selectedProfile.serviceInstalled && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busyAction !== null}
                        onClick={() => void handleUninstallService(selectedProfile.id)}
                      >
                        Uninstall Service
                      </Button>
                    )}
                  </div>
                </div>

                {/* Editable Profile Metadata */}
                <div
                  className="p-4 border rounded-[2px] space-y-3"
                  style={{
                    borderColor: "var(--rule)",
                    backgroundColor: "var(--bg-elevated)",
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className="font-mono-tech text-[10.5px] uppercase tracking-[0.08em]"
                      style={{ color: "var(--ink-secondary)" }}
                    >
                      Profile Metadata
                    </span>
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={!metaDirty || busyAction !== null}
                      onClick={() => void handleSaveMeta()}
                    >
                      Save Details
                    </Button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div className="space-y-1">
                      <label className="font-mono-tech text-[9.5px] uppercase" style={{ color: "var(--ink-faint)" }}>
                        Display Name
                      </label>
                      <Input
                        value={editName}
                        onChange={(e) => {
                          setEditName(e.target.value);
                          setMetaDirty(true);
                        }}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="font-mono-tech text-[9.5px] uppercase" style={{ color: "var(--ink-faint)" }}>
                        Provider
                      </label>
                      <Select
                        value={editProvider}
                        onChange={(e) => {
                          setEditProvider(e.target.value);
                          setMetaDirty(true);
                        }}
                      >
                        {PROVIDER_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <label className="font-mono-tech text-[9.5px] uppercase" style={{ color: "var(--ink-faint)" }}>
                        Region Tag
                      </label>
                      <Input
                        value={editRegion}
                        placeholder="e.g. SGP / NRT / FRA"
                        onChange={(e) => {
                          setEditRegion(e.target.value);
                          setMetaDirty(true);
                        }}
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="font-mono-tech text-[9.5px] uppercase" style={{ color: "var(--ink-faint)" }}>
                      Note
                    </label>
                    <Textarea
                      rows={2}
                      value={editNote}
                      placeholder="Server IP, renewal notes, split-tunnel purpose..."
                      onChange={(e) => {
                        setEditNote(e.target.value);
                        setMetaDirty(true);
                      }}
                    />
                  </div>
                </div>
              </div>
            ) : (
              /* Raw .conf Editor */
              <div className="h-full flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-mono-tech text-[10.5px]" style={{ color: "var(--ink-muted)" }}>
                    {selectedProfile.tunnelName}.conf
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setRevealSecrets((v) => !v)}
                    >
                      {revealSecrets ? (
                        <EyeOff className="w-3 h-3" />
                      ) : (
                        <Eye className="w-3 h-3" />
                      )}
                      <span>{revealSecrets ? "Mask Keys" : "Reveal Keys"}</span>
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={async () => {
                        await navigator.clipboard.writeText(rawConfig);
                        setCopiedConf(true);
                        setTimeout(() => setCopiedConf(false), 1600);
                      }}
                    >
                      {copiedConf ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedConf ? "Copied" : "Copy"}</span>
                    </Button>
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={!rawConfigDirty || !revealSecrets || busyAction !== null}
                      onClick={() => void handleSaveRawConfig()}
                      title={!revealSecrets ? "Click Reveal Keys to edit raw config" : "Save changes"}
                    >
                      Save .conf
                    </Button>
                  </div>
                </div>

                <Textarea
                  className="flex-1 min-h-[280px] font-mono-tech text-[11.5px] leading-relaxed"
                  readOnly={!revealSecrets}
                  value={revealSecrets ? rawConfig : maskWireguardSecrets(rawConfig)}
                  onChange={(e) => {
                    setRawConfig(e.target.value);
                    setRawConfigDirty(true);
                  }}
                />
                {!revealSecrets && (
                  <p className="font-mono-tech text-[10px]" style={{ color: "var(--ink-faint)" }}>
                    PrivateKey & PresharedKey are masked for screen safety. Click "Reveal Keys" to edit directly.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Paste / New WireGuard Config Modal */}
      {pasteModalOpen && (
        <Modal
          onClose={() => setPasteModalOpen(false)}
          title="Add WireGuard Profile"
          subtitle="Paste a standard [Interface] / [Peer] WireGuard .conf"
          size="xl"
        >
          <div className="p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="space-y-1">
              <label className="font-mono-tech text-[9.5px] uppercase" style={{ color: "var(--ink-faint)" }}>
                Profile Name
              </label>
              <Input
                value={pasteName}
                onChange={(e) => setPasteName(e.target.value)}
                placeholder="e.g. Oracle Singapore"
              />
            </div>
            <div className="space-y-1">
              <label className="font-mono-tech text-[9.5px] uppercase" style={{ color: "var(--ink-faint)" }}>
                Provider
              </label>
              <Select
                value={pasteProvider}
                onChange={(e) => setPasteProvider(e.target.value)}
              >
                {PROVIDER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <label className="font-mono-tech text-[9.5px] uppercase" style={{ color: "var(--ink-faint)" }}>
                Region Tag
              </label>
              <Input
                value={pasteRegion}
                onChange={(e) => setPasteRegion(e.target.value)}
                placeholder="e.g. SGP / NRT"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="font-mono-tech text-[9.5px] uppercase" style={{ color: "var(--ink-faint)" }}>
              WireGuard Configuration (.conf)
            </label>
            <Textarea
              rows={10}
              className="font-mono-tech text-[11px]"
              value={pasteRaw}
              onChange={(e) => setPasteRaw(e.target.value)}
              placeholder={`[Interface]\nPrivateKey = ...\nAddress = 10.66.66.2/32\nDNS = 1.1.1.1\n\n[Peer]\nPublicKey = ...\nEndpoint = 203.0.113.10:51820\nAllowedIPs = 0.0.0.0/0\nPersistentKeepalive = 25`}
            />
          </div>

          <div className="space-y-1">
            <label className="font-mono-tech text-[9.5px] uppercase" style={{ color: "var(--ink-faint)" }}>
              Note (optional)
            </label>
            <Input
              value={pasteNote}
              onChange={(e) => setPasteNote(e.target.value)}
              placeholder="Optional memo"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setPasteModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={!pasteRaw.trim() || busyAction !== null}
              onClick={() => void handleImportPaste()}
            >
              Save Profile
            </Button>
          </div>
        </div>
        </Modal>
      )}
    </div>
  );
}
