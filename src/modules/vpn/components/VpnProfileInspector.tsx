import { useEffect, useState } from "react";
import {
  Check,
  ChevronDown,
  Copy,
  Download,
  Eye,
  EyeOff,
  ShieldCheck,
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
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    setConfirmDeleteId(null);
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
      className="border rounded-[2px] flex flex-col self-start overflow-hidden"
      style={{
        borderColor: "var(--rule)",
        backgroundColor: "var(--bg-surface)",
      }}
    >
      <div
        className="px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2"
        style={{ borderColor: "var(--rule)" }}
      >
        <div className="flex items-center gap-1.5">
          <SegmentedButton
            active={detailTab === "overview"}
            onClick={() => onDetailTabChange("overview")}
            disabled={!selectedProfile}
          >
            Details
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
          <div className="flex items-center gap-1">
            <Button size="sm" variant="ghost" onClick={onExportConfig}>
              <Download className="w-3 h-3" />
              <span>Export</span>
            </Button>
            {confirmDeleteId === selectedProfile.id ? (
              <Button
                size="sm"
                variant="danger"
                disabled={busyAction !== null}
                onClick={() => {
                  setConfirmDeleteId(null);
                  onDeleteProfile(selectedProfile);
                }}
              >
                Confirm Delete
              </Button>
            ) : (
              <Button
                size="md"
                variant="icon"
                disabled={busyAction !== null}
                onClick={() => setConfirmDeleteId(selectedProfile.id)}
                title="Delete profile"
              >
                <Trash2 className="w-3.5 h-3.5 stroke-[1.4]" />
              </Button>
            )}
          </div>
        )}
      </div>

      <div className="p-5">
        {detailTab === "guide" || !selectedProfile ? (
          <VpnServerGuide
            status={status}
            wireguardPathPref={wireguardPathPref}
            onWireguardPathChange={onWireguardPathChange}
            onRescan={onRescan}
          />
        ) : detailTab === "overview" ? (
          <div className="space-y-5">
            {/* Friendly Summary Rows */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                ["Server", selectedProfile.endpoint || "—"],
                ["Tunnel IP", selectedProfile.address || "—"],
                ["DNS", selectedProfile.dns || "Automatic"],
                ["Routing", selectedProfile.allowedIps || "All traffic (0.0.0.0/0)"],
              ].map(([label, val]) => (
                <div
                  key={label}
                  className="px-3.5 py-2.5 border rounded-[2px]"
                  style={{
                    borderColor: "var(--rule)",
                    backgroundColor: "var(--bg-elevated)",
                  }}
                >
                  <div
                    className="text-[10.5px] font-light"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    {label}
                  </div>
                  <div
                    className="font-mono-tech text-[12px] mt-0.5 truncate select-text"
                    style={{ color: "var(--ink-primary)" }}
                    title={val}
                  >
                    {val}
                  </div>
                </div>
              ))}
            </div>

            {/* One-time Windows permission card */}
            <div
              className="px-4 py-3 border rounded-[2px] flex flex-wrap items-center justify-between gap-3"
              style={{
                borderColor: "var(--rule)",
                backgroundColor: "var(--bg-elevated)",
              }}
            >
              <div className="space-y-0.5 min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <ShieldCheck
                    className="w-3.5 h-3.5 shrink-0"
                    style={{ color: selectedProfile.aclGranted ? "var(--accent)" : "var(--ink-faint)" }}
                  />
                  <span
                    className="text-[12.5px] font-medium"
                    style={{ color: "var(--ink-primary)" }}
                  >
                    {selectedProfile.aclGranted
                      ? "Ready for quick toggle"
                      : "One-time Windows setup"}
                  </span>
                </div>
                <p className="text-[11.5px] font-light" style={{ color: "var(--ink-muted)" }}>
                  {selectedProfile.aclGranted
                    ? "Connect and disconnect without any admin prompts."
                    : "Approve once so you won’t see an admin prompt every time you connect."}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busyAction !== null || !status.wireguardFound}
                  onClick={() => onAuthorize(selectedProfile.id)}
                >
                  {busyAction === `auth:${selectedProfile.id}`
                    ? "Setting up…"
                    : selectedProfile.aclGranted
                    ? "Re-authorize"
                    : "Authorize"}
                </Button>
                {selectedProfile.serviceInstalled && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busyAction !== null}
                    onClick={() => onUninstallService(selectedProfile.id)}
                  >
                    Remove Service
                  </Button>
                )}
              </div>
            </div>

            {/* Profile Details Form */}
            <div className="space-y-3 pt-1">
              <div className="flex items-center justify-between">
                <span
                  className="text-[12px] font-medium"
                  style={{ color: "var(--ink-secondary)" }}
                >
                  Profile info
                </span>
                {metaDirty && (
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={busyAction !== null}
                    onClick={() => void handleSaveMetaClick()}
                  >
                    Save Changes
                  </Button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label
                    className="text-[10.5px]"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    Name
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
                    className="text-[10.5px]"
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
                    className="text-[10.5px]"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    Label / Region
                  </label>
                  <Input
                    size="sm"
                    value={editRegion}
                    placeholder="e.g. Home / SG / Work"
                    onChange={(e) => {
                      setEditRegion(e.target.value);
                      setMetaDirty(true);
                    }}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label
                  className="text-[10.5px]"
                  style={{ color: "var(--ink-faint)" }}
                >
                  Note
                </label>
                <Textarea
                  rows={2}
                  value={editNote}
                  placeholder="Optional note for this profile…"
                  onChange={(e) => {
                    setEditNote(e.target.value);
                    setMetaDirty(true);
                  }}
                />
              </div>
            </div>

            {/* Collapsible Technical Details (tucked away for casual users) */}
            <details
              className="group border rounded-[2px]"
              style={{ borderColor: "var(--rule)" }}
            >
              <summary
                className="px-3.5 py-2.5 flex items-center justify-between cursor-pointer text-[11.5px] select-none"
                style={{ color: "var(--ink-muted)" }}
              >
                <span>Technical details</span>
                <ChevronDown className="w-3.5 h-3.5 transition-transform group-open:rotate-180" />
              </summary>
              <div
                className="px-3.5 pb-3 pt-1 border-t space-y-2 font-mono-tech text-[11px]"
                style={{ borderColor: "var(--rule)", color: "var(--ink-secondary)" }}
              >
                <div className="flex justify-between gap-4">
                  <span style={{ color: "var(--ink-faint)" }}>Service</span>
                  <span className="truncate select-text">
                    WireGuardTunnel${selectedProfile.tunnelName} ({selectedProfile.serviceState.replace("_", " ")})
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span style={{ color: "var(--ink-faint)" }}>Encryption</span>
                  <span>
                    {selectedProfile.hasPresharedKey
                      ? "Curve25519 + PresharedKey"
                      : "Curve25519"}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span style={{ color: "var(--ink-faint)" }}>Peer Public Key</span>
                  <span className="truncate select-text max-w-[320px]" title={selectedProfile.publicKey}>
                    {selectedProfile.publicKey || "—"}
                  </span>
                </div>
              </div>
            </details>

            <p
              className="text-[11px] font-light"
              style={{ color: "var(--ink-faint)" }}
            >
              Works with any standard WireGuard <code className="font-mono-tech">.conf</code> profile. Currently tested with Cloudflare WARP.
            </p>
          </div>
        ) : (
          /* Raw .conf Editor */
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                className="font-mono-tech text-[11px]"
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
              className="min-h-[320px] font-mono-tech text-[11.5px] leading-relaxed"
              readOnly={!revealSecrets}
              value={revealSecrets ? rawConfig : maskWireguardSecrets(rawConfig)}
              onChange={(e) => {
                setRawConfig(e.target.value);
                setRawConfigDirty(true);
              }}
            />
            {!revealSecrets && (
              <p
                className="text-[11px] font-light"
                style={{ color: "var(--ink-faint)" }}
              >
                Private keys are hidden for safety. Click “Reveal Keys” to edit.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
