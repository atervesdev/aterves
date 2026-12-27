import { useCallback, useEffect, useState } from "react";
import { notifyError, notifyInfo } from "../notifications";
import {
  vpnDisconnect,
  vpnGetRuntimeStatus,
  type VpnRuntimeStatus,
} from "../../modules/vpn";

interface UseVpnBridgeOptions {
  vpnEnabled: boolean;
  vpnOpen: boolean;
  rootDir: string | null;
}

export function useVpnBridge({ vpnEnabled, vpnOpen, rootDir }: UseVpnBridgeOptions) {
  const [vpnStatus, setVpnStatus] = useState<VpnRuntimeStatus | null>(null);

  useEffect(() => {
    if (!vpnEnabled) {
      setVpnStatus(null);
      return;
    }
    let active = true;
    void vpnGetRuntimeStatus()
      .then((s) => {
        if (active) setVpnStatus(s);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [rootDir, vpnEnabled]);

  useEffect(() => {
    if (
      !vpnEnabled ||
      !vpnStatus ||
      vpnStatus.connectionState === "disconnected" ||
      vpnOpen
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      void vpnGetRuntimeStatus()
        .then((s) => setVpnStatus(s))
        .catch(() => {});
    }, 3000);
    return () => window.clearInterval(timer);
  }, [vpnEnabled, vpnStatus?.connectionState, vpnOpen]);

  const disconnectVpn = useCallback(() => {
    void vpnDisconnect(null)
      .then((next) => {
        setVpnStatus(next);
        notifyInfo("VPN disconnected", {
          category: "vpn",
          source: "PLG.33 VPN",
        });
      })
      .catch((err) => {
        console.error(err);
        notifyError("Failed to disconnect VPN", err, {
          category: "vpn",
          source: "PLG.33 VPN",
        });
      });
  }, []);

  return {
    vpnStatus,
    setVpnStatus,
    disconnectVpn,
  };
}
