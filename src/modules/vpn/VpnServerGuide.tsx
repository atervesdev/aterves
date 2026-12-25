import { useState } from "react";
import { Check, Copy, KeyRound, Server, Terminal } from "lucide-react";
import { Button, Input } from "../../core/ui";
import { savePreference } from "../preferences/api";
import { vpnGenerateKeypair } from "./api";
import type { VpnKeypair, VpnRuntimeStatus } from "./types";

interface VpnServerGuideProps {
  status: VpnRuntimeStatus;
  wireguardPathPref: string;
  onWireguardPathChange: (val: string) => void;
  onRescan: () => void;
}

export function VpnServerGuide({
  status,
  wireguardPathPref,
  onWireguardPathChange,
  onRescan,
}: VpnServerGuideProps) {
  const [port, setPort] = useState("51820");
  const [subnet, setSubnet] = useState("10.66.66");
  const [dns, setDns] = useState("1.1.1.1, 8.8.8.8");
  const [clientFile, setClientFile] = useState("aterves-vpn.conf");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [generatedKeys, setGeneratedKeys] = useState<VpnKeypair | null>(null);
  const [keyError, setKeyError] = useState<string | null>(null);

  const copyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(id);
      setTimeout(() => setCopiedKey((cur) => (cur === id ? null : cur)), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleGenerateKeys = async () => {
    setKeyError(null);
    try {
      const kp = await vpnGenerateKeypair();
      setGeneratedKeys(kp);
    } catch (err) {
      setKeyError(String(err));
    }
  };

  const cleanPort = port.replace(/[^0-9]/g, "") || "51820";
  const cleanSubnet = subnet.trim().replace(/\.+$/, "") || "10.66.66";
  const cleanDns = dns.trim() || "1.1.1.1, 8.8.8.8";
  const cleanFile = clientFile.trim().replace(/[^a-zA-Z0-9._-]/g, "") || "aterves-vpn.conf";

  const linuxSetupScript = `sudo apt update && sudo apt install -y wireguard
echo "net.ipv4.ip_forward=1" | sudo tee /etc/sysctl.d/99-wireguard.conf
sudo sysctl --system

sudo bash -c '
set -e
umask 077

WAN_IF=$(ip -4 route list default | awk "{print \\$5; exit}")
PUB_IP=$(curl -4 -s https://ifconfig.me)

SERVER_PRIV=$(wg genkey)
SERVER_PUB=$(echo "$SERVER_PRIV" | wg pubkey)
CLIENT_PRIV=$(wg genkey)
CLIENT_PUB=$(echo "$CLIENT_PRIV" | wg pubkey)
PSK=$(wg genpsk)

cat > /etc/wireguard/wg0.conf <<EOF
[Interface]
Address = ${cleanSubnet}.1/24
ListenPort = ${cleanPort}
PrivateKey = \${SERVER_PRIV}
PostUp = iptables -I INPUT 1 -p udp --dport ${cleanPort} -j ACCEPT; iptables -I FORWARD 1 -i %i -j ACCEPT; iptables -I FORWARD 1 -o %i -j ACCEPT; iptables -t nat -A POSTROUTING -s ${cleanSubnet}.0/24 -o \${WAN_IF} -j MASQUERADE
PostDown = iptables -D INPUT -p udp --dport ${cleanPort} -j ACCEPT; iptables -D FORWARD -i %i -j ACCEPT; iptables -D FORWARD -o %i -j ACCEPT; iptables -t nat -D POSTROUTING -s ${cleanSubnet}.0/24 -o \${WAN_IF} -j MASQUERADE

[Peer]
PublicKey = \${CLIENT_PUB}
PresharedKey = \${PSK}
AllowedIPs = ${cleanSubnet}.2/32
EOF

cat > "$HOME/${cleanFile}" <<EOF
[Interface]
PrivateKey = \${CLIENT_PRIV}
Address = ${cleanSubnet}.2/32
DNS = ${cleanDns}

[Peer]
PublicKey = \${SERVER_PUB}
PresharedKey = \${PSK}
Endpoint = \${PUB_IP}:${cleanPort}
AllowedIPs = 0.0.0.0/0
PersistentKeepalive = 25
EOF
chmod 600 "$HOME/${cleanFile}"
'

sudo systemctl enable --now wg-quick@wg0
sudo wg show`;

  return (
    <div className="space-y-4">
      {/* Step 1: Windows Client */}
      <div
        className="p-4 border rounded-[2px] space-y-3"
        style={{
          borderColor: "var(--rule)",
          backgroundColor: "var(--bg-surface)",
        }}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Terminal className="w-3.5 h-3.5 stroke-[1.5]" style={{ color: "var(--accent)" }} />
            <span className="font-mono-tech text-[11px] uppercase tracking-[0.08em]" style={{ color: "var(--ink-primary)" }}>
              01 // Windows WireGuard Engine
            </span>
          </div>
          <span
            className="font-mono-tech text-[9.5px] px-1.5 py-[1px] rounded-[2px]"
            style={{
              backgroundColor: status.wireguardFound ? "var(--bg-active)" : "var(--accent-soft)",
              color: status.wireguardFound ? "var(--ink-secondary)" : "var(--accent)",
            }}
          >
            {status.wireguardFound ? "INSTALLED" : "NOT FOUND"}
          </span>
        </div>

        <p className="text-[11.5px] font-light leading-relaxed" style={{ color: "var(--ink-muted)" }}>
          Aterves wraps the official native <span className="font-mono-tech">WireGuardNT</span> driver so Aterves never needs to run as Administrator. Install WireGuard once on Windows, then each profile only asks for UAC once to register its tunnel service.
        </p>

        <div
          className="flex items-center justify-between gap-2 px-3 py-2 border rounded-[2px] font-mono-tech text-[11px]"
          style={{
            borderColor: "var(--rule-strong)",
            backgroundColor: "var(--bg-elevated)",
            color: "var(--ink-primary)",
          }}
        >
          <span className="truncate">winget install WireGuard.WireGuard</span>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => void copyText("winget", "winget install WireGuard.WireGuard")}
          >
            {copiedKey === "winget" ? (
              <Check className="w-3 h-3" />
            ) : (
              <Copy className="w-3 h-3" />
            )}
            <span>{copiedKey === "winget" ? "Copied" : "Copy"}</span>
          </Button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-2 items-end pt-1">
          <div className="space-y-1">
            <label className="font-mono-tech text-[9.5px] uppercase tracking-[0.08em]" style={{ color: "var(--ink-faint)" }}>
              Custom wireguard.exe path (optional)
            </label>
            <Input
              value={wireguardPathPref}
              onChange={(e) => {
                onWireguardPathChange(e.target.value);
                void savePreference("wireguardPath", e.target.value);
              }}
              placeholder={status.wireguardPath || "C:\\Program Files\\WireGuard\\wireguard.exe"}
            />
          </div>
          <Button variant="outline" onClick={onRescan}>
            Re-scan
          </Button>
        </div>
      </div>

      {/* Step 2: Free / Commercial Config Sources */}
      <div
        className="p-4 border rounded-[2px] space-y-2.5"
        style={{
          borderColor: "var(--rule)",
          backgroundColor: "var(--bg-surface)",
        }}
      >
        <div className="font-mono-tech text-[11px] uppercase tracking-[0.08em]" style={{ color: "var(--ink-primary)" }}>
          02 // Compatible WireGuard Sources (No VPS Needed or Self-Hosted)
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11.5px] font-light" style={{ color: "var(--ink-muted)" }}>
          <div className="p-2.5 border rounded-[2px]" style={{ borderColor: "var(--rule)", backgroundColor: "var(--bg-elevated)" }}>
            <div className="font-mono-tech text-[10.5px] mb-1" style={{ color: "var(--ink-primary)" }}>
              PROTON VPN (FREE TIER)
            </div>
            Download a standard WireGuard <span className="font-mono-tech">.conf</span> from Proton Account → Downloads → WireGuard configuration, then import it here.
          </div>
          <div className="p-2.5 border rounded-[2px]" style={{ borderColor: "var(--rule)", backgroundColor: "var(--bg-elevated)" }}>
            <div className="font-mono-tech text-[10.5px] mb-1" style={{ color: "var(--ink-primary)" }}>
              CLOUDFLARE WARP (WGCF)
            </div>
            Generate a free Cloudflare WARP WireGuard <span className="font-mono-tech">.conf</span> using <span className="font-mono-tech">wgcf</span> and import it straight into Aterves.
          </div>
          <div className="p-2.5 border rounded-[2px]" style={{ borderColor: "var(--rule)", backgroundColor: "var(--bg-elevated)" }}>
            <div className="font-mono-tech text-[10.5px] mb-1" style={{ color: "var(--ink-primary)" }}>
              ORACLE CLOUD / ANY LINUX VPS
            </div>
            Ubuntu/Debian VM (Oracle Always Free, Hetzner, DigitalOcean, Vultr, Lightsail). Use the script generator below and open UDP <span className="font-mono-tech">{cleanPort}</span>.
          </div>
          <div className="p-2.5 border rounded-[2px]" style={{ borderColor: "var(--rule)", backgroundColor: "var(--bg-elevated)" }}>
            <div className="font-mono-tech text-[10.5px] mb-1" style={{ color: "var(--ink-primary)" }}>
              MULLVAD / IVPN / WORK WG
            </div>
            Any standard WireGuard <span className="font-mono-tech">.conf</span> profile works directly with instant profile switching.
          </div>
        </div>
      </div>

      {/* Step 3: Self-Hosted Ubuntu / OCI Server Script Generator */}
      <div
        className="p-4 border rounded-[2px] space-y-3"
        style={{
          borderColor: "var(--rule)",
          backgroundColor: "var(--bg-surface)",
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Server className="w-3.5 h-3.5 stroke-[1.5]" style={{ color: "var(--accent)" }} />
            <span className="font-mono-tech text-[11px] uppercase tracking-[0.08em]" style={{ color: "var(--ink-primary)" }}>
              03 // Ubuntu / Oracle Cloud Server Script Generator
            </span>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void copyText("script", linuxSetupScript)}
          >
            {copiedKey === "script" ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
            <span>{copiedKey === "script" ? "Copied Script" : "Copy Bash Script"}</span>
          </Button>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          <div className="space-y-1">
            <label className="font-mono-tech text-[9.5px] uppercase" style={{ color: "var(--ink-faint)" }}>
              UDP Port
            </label>
            <Input value={port} onChange={(e) => setPort(e.target.value)} placeholder="51820" />
          </div>
          <div className="space-y-1">
            <label className="font-mono-tech text-[9.5px] uppercase" style={{ color: "var(--ink-faint)" }}>
              Tunnel Subnet
            </label>
            <Input value={subnet} onChange={(e) => setSubnet(e.target.value)} placeholder="10.66.66" />
          </div>
          <div className="space-y-1">
            <label className="font-mono-tech text-[9.5px] uppercase" style={{ color: "var(--ink-faint)" }}>
              Client DNS
            </label>
            <Input value={dns} onChange={(e) => setDns(e.target.value)} placeholder="1.1.1.1, 8.8.8.8" />
          </div>
          <div className="space-y-1">
            <label className="font-mono-tech text-[9.5px] uppercase" style={{ color: "var(--ink-faint)" }}>
              Output File
            </label>
            <Input value={clientFile} onChange={(e) => setClientFile(e.target.value)} placeholder="aterves-vpn.conf" />
          </div>
        </div>

        <pre
          className="p-3 border rounded-[2px] font-mono-tech text-[10.5px] leading-relaxed overflow-x-auto max-h-[260px] select-text"
          style={{
            borderColor: "var(--rule-strong)",
            backgroundColor: "var(--bg-elevated)",
            color: "var(--ink-secondary)",
          }}
        >
          {linuxSetupScript}
        </pre>
      </div>

      {/* Step 4: Local Curve25519 Keypair Generator */}
      <div
        className="p-4 border rounded-[2px] space-y-3"
        style={{
          borderColor: "var(--rule)",
          backgroundColor: "var(--bg-surface)",
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="w-3.5 h-3.5 stroke-[1.5]" style={{ color: "var(--accent)" }} />
            <span className="font-mono-tech text-[11px] uppercase tracking-[0.08em]" style={{ color: "var(--ink-primary)" }}>
              04 // WireGuard Keypair Generator
            </span>
          </div>
          <Button
            size="sm"
            variant="outline"
            disabled={!status.wgFound}
            onClick={() => void handleGenerateKeys()}
          >
            Generate Keys
          </Button>
        </div>

        {!status.wgFound && (
          <p className="text-[11px] font-light" style={{ color: "var(--ink-faint)" }}>
            Install WireGuard for Windows to enable local <span className="font-mono-tech">wg.exe</span> Curve25519 key generation.
          </p>
        )}
        {keyError && (
          <p className="text-[11px] font-mono-tech" style={{ color: "var(--accent)" }}>
            {keyError}
          </p>
        )}
        {generatedKeys && (
          <div className="space-y-2 font-mono-tech text-[10.5px]">
            {(
              [
                ["PrivateKey", generatedKeys.privateKey, "priv"],
                ["PublicKey", generatedKeys.publicKey, "pub"],
                ["PresharedKey", generatedKeys.presharedKey, "psk"],
              ] as const
            ).map(([label, val, keyId]) => (
              <div
                key={keyId}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 border rounded-[2px]"
                style={{
                  borderColor: "var(--rule)",
                  backgroundColor: "var(--bg-elevated)",
                }}
              >
                <div className="truncate">
                  <span style={{ color: "var(--ink-faint)" }}>{label}: </span>
                  <span style={{ color: "var(--ink-primary)" }}>{val}</span>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => void copyText(keyId, val)}
                >
                  {copiedKey === keyId ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
