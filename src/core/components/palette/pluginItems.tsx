import { Shield, ShieldOff } from "lucide-react";
import {
  getEnabledModules,
  getPluginPaletteCommands,
  isModuleEnabled,
} from "../../registry";
import { resolvePluginIcon } from "../../pluginIcons";
import type { PaletteItem } from "../CommandPalette";
import { PALETTE_ICON_CLS, type PaletteBuilderContext } from "./types";

export function buildPluginCommandItems(
  ctx: PaletteBuilderContext
): PaletteItem[] {
  const { p, inWorkspace } = ctx;
  if (!inWorkspace) return [];

  const result: PaletteItem[] = [];

  // Dynamic declarative palette commands from installed plugins (API v1 `paletteCommands`)
  for (const { module: mod, command } of getPluginPaletteCommands(p.moduleCtx)) {
    const CmdIcon = resolvePluginIcon(
      command.icon ?? mod.tab?.icon ?? mod.sidebar?.icon
    );
    result.push({
      id: `plg:${mod.id}:${command.id}`,
      section: command.section ?? "commands",
      filterKind: command.section === "navigation" ? "place" : "command",
      label: command.label,
      subLabel: command.subLabel,
      keywords: [...(command.keywords ?? []), mod.name, mod.jpName, mod.id],
      badge: command.badge,
      shortcut: command.shortcut,
      icon: <CmdIcon className={PALETTE_ICON_CLS} />,
      run: () => void command.run(),
    });
  }

  if (isModuleEnabled("vpn")) {
    result.push({
      id: "nav:vpn",
      section: "navigation",
      filterKind: "place",
      label: p.vpnConnected ? "VPN (Connected)" : "VPN",
      subLabel: p.bilingual ? "通信" : "WireGuard tunnels & exit IP",
      keywords: [
        "vpn",
        "wireguard",
        "tunnel",
        "oracle",
        "oci",
        "proxy",
        "ip",
        "通信",
      ],
      shortcut: "alt+v",
      icon: <Shield className={PALETTE_ICON_CLS} />,
      run: () => p.onOpenVpn(),
    });

    if (p.vpnConnected && p.onDisconnectVpn) {
      const disconnectVpn = p.onDisconnectVpn;
      result.push({
        id: "cmd:vpn-disconnect",
        section: "commands",
        filterKind: "command",
        label: "Disconnect VPN",
        subLabel: "Stop active WireGuard tunnel",
        keywords: ["vpn", "disconnect", "stop", "wireguard", "通信"],
        icon: <ShieldOff className={PALETTE_ICON_CLS} />,
        run: () => disconnectVpn(),
      });
    }
  }

  return result;
}

export function buildPluginTabItems(
  ctx: PaletteBuilderContext,
  existingItems: readonly PaletteItem[]
): PaletteItem[] {
  const { p } = ctx;
  const result: PaletteItem[] = [];

  for (const mod of getEnabledModules()) {
    if (!mod.tab || !mod.renderPane) continue;
    const itemId = `nav:plugin:${mod.id}`;
    if (
      existingItems.some((r) => r.id === itemId || r.id === `nav:${mod.id}`) ||
      result.some((r) => r.id === itemId || r.id === `nav:${mod.id}`)
    ) {
      continue;
    }
    const PluginIcon = resolvePluginIcon(mod.tab.icon);
    const titleKey = mod.tab.titleKey;
    const localized = titleKey ? p.t[titleKey] : undefined;
    const label =
      (typeof localized === "string" ? localized : undefined) ||
      mod.tab.title ||
      mod.name;
    result.push({
      id: itemId,
      section: "navigation",
      filterKind: "command",
      label: `Open ${label}`,
      subLabel: mod.docs?.summary,
      keywords: [mod.name, mod.jpName, mod.code, mod.id, "plugin"],
      badge: mod.code,
      icon: <PluginIcon className={PALETTE_ICON_CLS} />,
      run: () => p.moduleCtx.openPluginTab(mod.id),
    });
  }

  return result;
}
