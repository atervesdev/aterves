import type { AtelierModule } from "../../core/types";
import { VpnPane } from "./VpnPane";
import { VpnStatusPill } from "./VpnStatusPill";

export const vpnModule: AtelierModule = {
  id: "vpn",
  code: "PLG.33",
  name: "VPN",
  jpName: "通信",
  category: "studio",
  order: 25,
  enabled: true,
  tab: {
    title: "VPN",
    jpTitle: "通信",
    titleKey: "vpnTitle",
    icon: "shield",
    singleton: true,
  },
  sidebar: {
    section: "tools",
    label: "VPN",
    jpLabel: "通信",
    labelKey: "vpnTitle",
    icon: "shield",
    order: 70,
  },
  renderPane: ({ ctx }) => (
    <VpnPane
      t={ctx.t}
      bilingual={ctx.bilingual}
      status={ctx.shell?.vpnStatus ?? null}
      onStatusChange={(s) => ctx.shell?.setVpnStatus?.(s)}
      wireguardPathPref={ctx.shell?.wireguardPath ?? ""}
      onWireguardPathChange={(v) => ctx.shell?.setWireguardPath?.(v)}
    />
  ),
  docs: {
    summary:
      "System-wide WireGuard VPN controller with .conf profile management, zero-UAC daily toggling, live Rx/Tx telemetry, IP check, and server script generator.",
    capabilities: [
      "Import, paste, edit, and export standard WireGuard (.conf) profiles from Oracle Cloud, Proton VPN, Cloudflare WARP, Mullvad, or any VPS",
      "One-time elevated Windows service ACL setup so daily Connect/Disconnect runs with zero UAC prompts while keeping Atelier unelevated",
      "Live Rx/Tx bandwidth sparkline via native Windows adapter stats, endpoint latency ping, and public IP/geolocation verification",
      "Built-in Ubuntu/Oracle Cloud WireGuard bash script generator and local Curve25519 keypair generator",
    ],
    shortcuts: ["Alt+V — Open VPN"],
    aiContext:
      "PLG.33 VPN manages WireGuard (.conf) tunnel profiles, Windows tunnel services, live bandwidth telemetry, and public IP checks.",
  },
  onKeyDown: (e, inInput, ctx) => {
    if (inInput) return false;
    if (
      e.altKey &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.shiftKey &&
      e.key.toLowerCase() === "v"
    ) {
      e.preventDefault();
      ctx.openVpn();
      return true;
    }
    return false;
  },
};

export { VpnPane, VpnStatusPill };
export { vpnDisconnect, vpnGetRuntimeStatus } from "./api";
export type { VpnProfile, VpnRuntimeStatus } from "./types";
