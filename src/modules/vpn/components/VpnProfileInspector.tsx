import { useEffect, useState } from "react";
import {
  Activity,
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Trash2,
} from "lucide-react";
import {
  Button,
  Dropdown,
  Input,
  SegmentedButton,
  Textarea,
} from "../../../core/ui";
import { vpnReadConfig } from "../api";
import { VpnServerGuide } from "../VpnServerGuide";
import type { VpnProfile, VpnRuntimeStatus } from "../types";
import { maskWireguardSecrets, PROVIDER_OPTIONS } from "../vpnHelpers";

export type VpnDetailTab = "overview" | "config" | "guide";

export interface VpnProfileMetaPatch {
  name: string;
  provider: string;
  regionLabel: string;
  note: string;
}

interface VpnProfileInspectorProps {
  status: VpnRuntimeStatus;
  selectedProfile: VpnProfile | null;
  detailTab: VpnDetailTab;
  busyAction: string | null;
  wireguardPathPref: string;
  onWireguardPathChange: (val: string) => void;
  onDetailTabChange: (tab: VpnDetailTab) => void;
  onRescan: () => void;
  onExportConfig: () => void;
  onDeleteProfile: (profile: VpnProfile) => void;
  onAuthorize: (profileId: string) => void;
  onUninstallService: (profileId: string) => void;
  onSaveMeta: (profile: VpnProfile, patch: VpnProfileMetaPatch) => Promise<boolean>;
  onSaveRawConfig: (profile: VpnProfile, rawConfig: string) => Promise<boolean>;
}

export function VpnProfileInspector({
  status,
  selectedProfile,
  detailTab,
  busyAction,
  wireguardPathPref,
  onWireguardPathChange,
  onDetailTabChange,
  onRescan,
  onExportConfig,
  onDeleteProfile,
  onAuthorize,
  onUninstallService,
  onSaveMeta,
  onSaveRawConfig,
}: VpnProfileInspectorProps) {
  const [editName, setEditName] = useState("");
  const [editProvider, setEditProvider] = useState("custom");
  const [editRegion, setEditRegion] = useState("");
  const [editNote, setEditNote] = useState("");
  const [metaDirty, setMetaDirty] = useState(false);

  const [rawConfig, setRawConfig] = useState("");
  const [rawConfigDirty, setRawConfigDirty] = useState(false);
  const [revealSecrets, setRevealSecrets] = useState(false);
  const [copiedConf, setCopiedConf] = useState(false);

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

  const handleSaveMetaClick = async () => {
    if (!selectedProfile) return;
    const ok = await onSaveMeta(selectedProfile, {
      name: editName.trim() || selectedProfile.name,
      provider: editProvider,
      regionLabel: editRegion.trim(),
      note: editNote.trim(),
    });
    if (ok) setMetaDirty(false);
  };

  const handleSaveRawClick = async () => {
    if (!selectedProfile) return;
    const ok = await onSaveRawConfig(selectedProfile, rawConfig);
    if (ok) setRawConfigDirty(false);
  };

  return (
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
            onClick={() => onDetailTabChange("overview")}
            disabled={!selectedProfile}
          >
            Overview
          </SegmentedButton>
          <SegmentedButton
            active={detailTab === "config"}
            onClick={() => onDetailTabChange("config")}
            disabled={!selectedProfile}
          >
            Config (.conf)
          </SegmentedButton>
          <SegmentedButton
            active={detailTab === "guide"}
            onClick={() => onDetailTabChange("guide")}
          >
            Setup Guide
          </SegmentedButton>
        </div>

        {selectedProfile && detailTab !== "guide" && (
          <div className="flex items-center gap-1.5">
            <Button size="sm" variant="ghost" onClick={onExportConfig}>
              <Download className="w-3 h-3" />
              <span>Export</span>
            </Button>
            <Button
              size="sm"
              variant="danger"
              disabled={busyAction !== null}
              onClick={() => onDeleteProfile(selectedProfile)}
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
            onRescan={onRescan}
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
              <KeyRound
                className="w-3.5 h-3.5 shrink-0"
                style={{ color: "var(--ink-faint)" }}
              />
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
                    : "Authorize once (1 UAC prompt) so Aterves can toggle this tunnel cleanly without running as Administrator."}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busyAction !== null || !status.wireguardFound}
                  onClick={() => onAuthorize(selectedProfile.id)}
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
                    onClick={() => onUninstallService(selectedProfile.id)}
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
                  onClick={() => void handleSaveMetaClick()}
                >
                  Save Details
                </Button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="space-y-1">
                  <label
                    className="font-mono-tech text-[9.5px] uppercase"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    Display Name
                  </label>
                  <Input
                    size="sm"
                    value={editName}
                    onChange={(e) => {
                      setEditName(e.target.value);
                      setMetaDirty(true);
                    }}
                  />
                </div>
                <div className="space-y-1 min-w-0">
                  <label
                    className="font-mono-tech text-[9.5px] uppercase"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    Provider
                  </label>
                  <Dropdown
                    variant="field"
                    size="md"
                    value={editProvider}
                    options={PROVIDER_OPTIONS.map((opt) => ({
                      value: opt.value,
                      label: opt.label,
                    }))}
                    onChange={(v) => {
                      setEditProvider(v);
                      setMetaDirty(true);
                    }}
                  />
                </div>
                <div className="space-y-1 min-w-0">
                  <label
                    className="font-mono-tech text-[9.5px] uppercase"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    Region Tag
                  </label>
                  <Input
                    size="sm"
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
                <label
                  className="font-mono-tech text-[9.5px] uppercase"
                  style={{ color: "var(--ink-faint)" }}
                >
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
              <div
                className="font-mono-tech text-[10.5px]"
                style={{ color: "var(--ink-muted)" }}
              >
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
                  {copiedConf ? (
                    <Check className="w-3 h-3" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  <span>{copiedConf ? "Copied" : "Copy"}</span>
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  disabled={!rawConfigDirty || !revealSecrets || busyAction !== null}
                  onClick={() => void handleSaveRawClick()}
                  title={
                    !revealSecrets
                      ? "Click Reveal Keys to edit raw config"
                      : "Save changes"
                  }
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
              <p
                className="font-mono-tech text-[10px]"
                style={{ color: "var(--ink-faint)" }}
              >
                PrivateKey & PresharedKey are masked for screen safety. Click "Reveal Keys"
                to edit directly.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
