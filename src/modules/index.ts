import { registerModules } from "../core/registry";
import { explorerModule } from "./explorer";
import { quickCreateModule } from "./quick-create";
import { metadataModule } from "./metadata";
import { smartClipboardModule } from "./smart-clipboard";
import { ashtrayModule } from "./ashtray";
import { textEditorModule } from "./text-editor";
import { csvEditorModule } from "./csv-editor";
import { imageEditorModule } from "./image-editor";
import { videoPlayerModule } from "./video-player";
import { audioPlayerModule } from "./audio-player";
import { notesModule } from "./notes";
import { moodboardModule } from "./moodboard";
import { aiModule } from "./ai";
import { downloadsModule } from "./downloads";
import { globalSearchModule } from "./global-search";
import { pdfReaderModule } from "./pdf-reader";
import { docxViewerModule } from "./docx-viewer";
import { archiveModule } from "./archive";
import { libraryModule } from "./library";
import { thisPcModule } from "./this-pc";
import { vaultModule } from "./vault";
import { vpnModule } from "./vpn";

let initialized = false;

/**
 * Single registration point for Aterves core pillars + Tier 3 native plugins (`vault`, `vpn`).
 * Optional Tier 1 & Tier 2 studio/dev/media plugins live in `atervesdev/plugins`
 * and hot-install/update from Settings → Plugins → Catalog.
 */
export function registerBuiltinModules(): void {
  if (initialized) return;
  initialized = true;

  registerModules([
    // Core Workspace (always on)
    { ...explorerModule, core: true },
    { ...quickCreateModule, core: true },
    { ...metadataModule, core: true },
    { ...smartClipboardModule, core: true },
    { ...ashtrayModule, core: true },
    { ...globalSearchModule, core: true },
    { ...libraryModule, core: true },
    { ...thisPcModule, core: true },
    { ...archiveModule, core: true },
    // Core Editors & Media Viewers
    { ...textEditorModule, core: true },
    { ...csvEditorModule, core: true },
    { ...imageEditorModule, core: true },
    { ...videoPlayerModule, core: true },
    { ...audioPlayerModule, core: true },
    { ...pdfReaderModule, core: true },
    { ...docxViewerModule, core: true },
    // Core Studio Pillars
    { ...notesModule, core: true },
    { ...moodboardModule, core: true },
    { ...aiModule, core: true },
    { ...downloadsModule, core: true },
    // Tier 3 Native Security Plugins (optional built-ins)
    vaultModule,
    vpnModule,
  ]);
}
