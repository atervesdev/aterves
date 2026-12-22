import type { AtelierModule } from "../../core/types";
import { DevToolsPane } from "./DevToolsPane";

export const devToolsModule: AtelierModule = {
  id: "devtools",
  code: "PLG.29",
  name: "Dev Utility Belt",
  jpName: "工具",
  category: "studio",
  order: 24,
  enabled: true,
  tab: {
    title: "Dev Tools",
    jpTitle: "工具",
    titleKey: "devToolsTitle",
    icon: "wrench",
    singleton: true,
  },
  sidebar: {
    section: "tools",
    label: "Dev Tools",
    jpLabel: "工具",
    labelKey: "devToolsTitle",
    icon: "wrench",
    order: 60,
  },
  renderPane: ({ ctx }) => <DevToolsPane t={ctx.t} />,
  docs: {
    summary: "Offline developer & creator utilities: JSON/YAML formatter & tree, Regex tester, Base64/URL/JWT decoder, UUIDv7/Hash, and Timestamps.",
    capabilities: [
      "JSON/YAML formatter, minifier, converter, and interactive tree explorer",
      "Regex tester with live capture groups and replacement preview",
      "Base64/URL encoder, offline JWT inspector, UUIDv7/SHA hash generator, and multi-zone Timestamp converter",
    ],
    shortcuts: ["Alt+U"],
    aiContext: "PLG.29 Dev Utility Belt provides offline JSON/YAML, Regex, Base64/URL/JWT, UUIDv7/Hash, and Timestamp tools.",
  },
  onKeyDown: (e, inInput, ctx) => {
    if (inInput) return false;
    if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.key.toLowerCase() === "u") {
      e.preventDefault();
      ctx.openDevTools();
      return true;
    }
    return false;
  },
};

export { DevToolsPane };
