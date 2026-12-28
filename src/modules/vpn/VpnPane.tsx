import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Dictionary } from "../../core/i18n";
import { notifyError, notifySuccess } from "../../core/notifications";
import {
  EMPTY_VPN_STATUS,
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
  vpnUninstallService,
  vpnUpdateProfile,
} from "./api";
import type {
  VpnIpInfo,
  VpnPingResult,
  VpnProfile,
  VpnRuntimeStatus,
} from "./types";
import { VpnConnectionHero } from "./components/VpnConnectionHero";
import { VpnProfileList } from "./components/VpnProfileList";
import {
  VpnProfileInspector,
  type VpnDetailTab,
  type VpnProfileMetaPatch,
} from "./components/VpnProfileInspector";
import {
  VpnConfigModal,
  type VpnPasteProfileInput,
} from "./components/VpnConfigModal";

export interface VpnPaneProps {
  t: Dictionary;
  bilingual: boolean;
  status: VpnRuntimeStatus | null;
  onStatusChange: (next: VpnRuntimeStatus) => void;
  wireguardPathPref: string;
  onWireguardPathChange: (val: string) => void;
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
  const [detailTab, setDetailTab] = useState<VpnDetailTab>("overview");
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [pasteModalOpen, setPasteModalOpen] = useState(false);

  const [ipInfo, setIpInfo] = useState<VpnIpInfo | null>(null);
  const [checkingIp, setCheckingIp] = useState(false);
  const [pings, setPings] = useState<Record<string, VpnPingResult>>({});
  const [pingingId, setPingingId] = useState<string | null>(null);

  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));
  const [rxHistory, setRxHistory] = useState<number[]>(() => Array(24).fill(0));
  const [txHistory, setTxHistory] = useState<number[]>(() => Array(24).fill(0));

  const onStatusChangeRef = useRef(onStatusChange);
  useEffect(() => {
    onStatusChangeRef.current = onStatusChange;
  }, [onStatusChange]);

  const ipInFlightRef = useRef(false);
  const statusInFlightRef = useRef(false);

  const setErrorMsg = useCallback((msg: string | null) => {
    if (msg) {
      notifyError("VPN operation failed", msg, {
        category: "vpn",
        source: "PLG.33 VPN",
      });
    }
  }, []);

  const flashNotice = useCallback((msg: string) => {
    notifySuccess(msg, { category: "vpn", source: "PLG.33 VPN" });
  }, []);

  const refreshStatus = useCallback(async () => {
    if (statusInFlightRef.current) return null;
    statusInFlightRef.current = true;
    try {
      const next = await vpnGetRuntimeStatus();
      onStatusChangeRef.current(next);
      return next;
    } catch (err) {
      setErrorMsg(String(err));
      return null;
    } finally {
      statusInFlightRef.current = false;
    }
  }, [setErrorMsg]);

  const refreshIp = useCallback(async () => {
    if (ipInFlightRef.current) return;
    ipInFlightRef.current = true;
    setCheckingIp(true);
    try {
      const info = await vpnCheckIp();
      setIpInfo(info);
    } catch {
      // Keep previous IP info if offline
    } finally {
      ipInFlightRef.current = false;
      setCheckingIp(false);
    }
  }, []);

  useEffect(() => {
    void refreshStatus();
    void refreshIp();
  }, [refreshStatus, refreshIp]);

  useEffect(() => {
    if (status.connectionState !== "connected") return;
    setNowSec(Math.floor(Date.now() / 1000));
    const id = window.setInterval(() => {
      setNowSec(Math.floor(Date.now() / 1000));
    }, 1000);
    return () => window.clearInterval(id);
  }, [status.connectionState]);

  useEffect(() => {
    if (status.connectionState === "connected") {
      setRxHistory((prev) => [...prev.slice(1), status.rxBytesPerSec]);
      setTxHistory((prev) => [...prev.slice(1), status.txBytesPerSec]);
    } else {
      setRxHistory((prev) => (prev.some((v) => v > 0) ? Array(24).fill(0) : prev));
      setTxHistory((prev) => (prev.some((v) => v > 0) ? Array(24).fill(0) : prev));
    }
  }, [status.connectionState, status.rxBytesPerSec, status.txBytesPerSec]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      void refreshStatus();
    }, 2000);
    return () => window.clearInterval(interval);
  }, [refreshStatus]);

  useEffect(() => {
    if (status.profiles.length === 0) {
      setSelectedId(null);
      return;
    }
    if (selectedId && status.profiles.some((p) => p.id === selectedId)) return;
    setSelectedId(status.activeProfileId ?? status.profiles[0].id);
  }, [status.profiles, status.activeProfileId, selectedId]);

  const selectedProfile: VpnProfile | null = useMemo(
    () => status.profiles.find((p) => p.id === selectedId) ?? null,
    [status.profiles, selectedId]
  );

  const heroProfile =
    status.profiles.find((p) => p.id === status.activeProfileId) ??
    selectedProfile;

  const runAction = async (
    actionKey: string,
    fn: () => Promise<void>
  ): Promise<boolean> => {
    setErrorMsg(null);
    setBusyAction(actionKey);
    try {
      await fn();
      return true;
    } catch (err) {
      setErrorMsg(String(err));
      return false;
    } finally {
      setBusyAction(null);
    }
  };

  const handleImportFile = async () => {
    setErrorMsg(null);
    try {
      const filePath = await vpnPickConfFile();
      if (!filePath) return;
      await runAction("import", async () => {
        const created = await vpnImportConfig({ filePath });
        await refreshStatus();
        setSelectedId(created.id);
        setDetailTab("overview");
        flashNotice(`Imported profile "${created.name}"`);
      });
    } catch (err) {
      setErrorMsg(String(err));
    }
  };

  const handleImportPaste = async (input: VpnPasteProfileInput) => {
    if (!input.rawConfig.trim()) {
      setErrorMsg("Paste a valid WireGuard configuration first.");
      return false;
    }
    return runAction("import", async () => {
      const created = await vpnImportConfig(input);
      await refreshStatus();
      setSelectedId(created.id);
      setDetailTab("overview");
      flashNotice(`Added profile "${created.name}"`);
    });
  };

  const handleConnect = (profileId: string) =>
    void runAction(`connect:${profileId}`, async () => {
      const next = await vpnConnect(profileId);
      onStatusChange(next);
      flashNotice("VPN tunnel connected");
      setTimeout(() => void refreshIp(), 1500);
    });

  const handleDisconnect = (profileId?: string | null) =>
    void runAction("disconnect", async () => {
      const next = await vpnDisconnect(profileId ?? null);
      onStatusChange(next);
      flashNotice("VPN tunnel disconnected");
      setTimeout(() => void refreshIp(), 1200);
    });

  const handleAuthorize = (profileId: string) =>
    void runAction(`auth:${profileId}`, async () => {
      await vpnAuthorizeProfile(profileId);
      await refreshStatus();
      flashNotice("Tunnel service registered — future toggles require zero UAC.");
    });

  const handleUninstallService = (profileId: string) =>
    void runAction(`uninst:${profileId}`, async () => {
      await vpnUninstallService(profileId);
      await refreshStatus();
      flashNotice("Windows tunnel service uninstalled.");
    });

  const handleDeleteProfile = (profile: VpnProfile) =>
    void runAction(`delete:${profile.id}`, async () => {
      await vpnDeleteProfile(profile.id, profile.serviceInstalled);
      await refreshStatus();
      flashNotice(`Removed profile "${profile.name}"`);
    });

  const handleSaveMeta = (profile: VpnProfile, patch: VpnProfileMetaPatch) =>
    runAction("save-meta", async () => {
      await vpnUpdateProfile({ id: profile.id, ...patch });
      await refreshStatus();
      flashNotice("Profile details updated");
    });

  const handleSaveRawConfig = (profile: VpnProfile, rawConfig: string) =>
    runAction("save-conf", async () => {
      await vpnUpdateProfile({ id: profile.id, rawConfig });
      await refreshStatus();
      flashNotice(
        profile.connected
          ? "Config saved — disconnect and reconnect to apply changes."
          : "WireGuard configuration saved."
      );
    });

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

  return (
    <div
      className="flex-1 min-w-0 w-full h-full overflow-y-auto"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      <div className="w-full px-6 py-5 space-y-4">
        <VpnConnectionHero
          bilingual={bilingual}
          status={status}
          heroProfile={heroProfile}
          detailTab={detailTab}
          busyAction={busyAction}
          ipInfo={ipInfo}
          checkingIp={checkingIp}
          nowSec={nowSec}
          rxHistory={rxHistory}
          txHistory={txHistory}
          onImportFile={() => void handleImportFile()}
          onOpenPasteModal={() => setPasteModalOpen(true)}
          onOpenGuide={() => setDetailTab("guide")}
          onConnect={handleConnect}
          onDisconnect={handleDisconnect}
          onRefreshIp={() => void refreshIp()}
        />

        <div className="grid grid-cols-1 lg:grid-cols-[276px_minmax(0,1fr)] gap-4 items-start">
          <VpnProfileList
            bilingual={bilingual}
            profiles={status.profiles}
            selectedId={selectedId}
            wireguardFound={status.wireguardFound}
            busyAction={busyAction}
            pings={pings}
            pingingId={pingingId}
            onRefresh={() => void refreshStatus()}
            onSelectProfile={(id) => {
              setSelectedId(id);
              if (detailTab === "guide") setDetailTab("overview");
            }}
            onImportFile={() => void handleImportFile()}
            onOpenPasteModal={() => setPasteModalOpen(true)}
            onPing={(p) => void handlePing(p)}
            onConnect={handleConnect}
            onDisconnect={handleDisconnect}
          />

          <VpnProfileInspector
            status={status}
            selectedProfile={selectedProfile}
            detailTab={detailTab}
            busyAction={busyAction}
            wireguardPathPref={wireguardPathPref}
            onWireguardPathChange={onWireguardPathChange}
            onDetailTabChange={setDetailTab}
            onRescan={() => void refreshStatus()}
            onExportConfig={() => void handleExportConfig()}
            onDeleteProfile={handleDeleteProfile}
            onAuthorize={handleAuthorize}
            onUninstallService={handleUninstallService}
            onSaveMeta={handleSaveMeta}
            onSaveRawConfig={handleSaveRawConfig}
          />
        </div>
      </div>

      {pasteModalOpen && (
        <VpnConfigModal
          busy={busyAction !== null}
          onClose={() => setPasteModalOpen(false)}
          onSubmit={handleImportPaste}
        />
      )}
    </div>
  );
}
