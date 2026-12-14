import type { AtelierModule } from "../../core/types";

export const downloadsModule: AtelierModule = {
  id: "downloads",
  code: "MOD.15",
  order: 15,
  category: "studio",
  name: "Downloads",
  jpName: "受信箱",
  enabled: true,
  docs: {
    summary: "Shared OS Downloads inbox across all workspaces with quick move/copy into the active workspace or Ashtray.",
    capabilities: [
      "Reads directly from the OS Downloads folder without breaking browser links",
      "Move or copy downloaded files straight into the active workspace",
      "Flick unwanted downloads directly to the shared Ashtray",
    ],
    aiContext: "Shared OS Downloads inbox for quickly triaging, moving, copying, or discarding downloaded files.",
  },
  contextActions: [],
};
