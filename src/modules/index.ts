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
import { mediaModule } from "./media";
import { waifu2xModule } from "./waifu2x";
import { notesModule } from "./notes";
import { moodboardModule } from "./moodboard";
import { youtubeModule } from "./youtube";
import { aiModule } from "./ai";
import { downloadsModule } from "./downloads";
import { calculatorModule } from "./calculator";
import { globalSearchModule } from "./global-search";
import { focusModule } from "./focus";
import { expensesModule } from "./expenses";
import { pdfReaderModule } from "./pdf-reader";
import { docxViewerModule } from "./docx-viewer";
import { compareModule } from "./compare";
import { archiveModule } from "./archive";
import { tasksModule } from "./tasks";
import { storageModule } from "./storage";
import { gitModule } from "./git";
import { swatchesModule } from "./swatches";
import { bookmarksModule } from "./bookmarks";
import { devToolsModule } from "./devtools";
import { libraryModule } from "./library";
import { thisPcModule } from "./this-pc";
import { vaultModule } from "./vault";
import { vpnModule } from "./vpn";

let initialized = false;

/**
 * Single registration point for all Atelier feature modules (MOD.01 → MOD.29).
 * Display order is controlled by `order`, and editor precedence by `editorPriority`.
 * To add a new feature module:
 *   1. Create `src/modules/<feature>/index.ts(x)` exporting an `AtelierModule`.
 *   2. Add it to the array below.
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
    // Optional Built-in Workspace Plugins
    { ...archiveModule, core: true },
    storageModule,
    gitModule,
    vaultModule,
    // Editors & Media (MOD.06 – MOD.09, MOD.14, MOD.17, MOD.21 – MOD.22)
    { ...textEditorModule, core: true },
    { ...csvEditorModule, core: true },
    { ...imageEditorModule, core: true },
    { ...videoPlayerModule, core: true },
    { ...audioPlayerModule, core: true },
    mediaModule,
    waifu2xModule,
    { ...pdfReaderModule, core: true },
    { ...docxViewerModule, core: true },
    compareModule,
    // Studio Tools (MOD.10 – MOD.13, MOD.15 – MOD.16, MOD.19 – MOD.20, MOD.24, MOD.27 – MOD.29)
    { ...notesModule, core: true },
    { ...moodboardModule, core: true },
    youtubeModule,
    { ...aiModule, core: true },
    { ...downloadsModule, core: true },
    calculatorModule,
    focusModule,
    expensesModule,
    tasksModule,
    swatchesModule,
    bookmarksModule,
    devToolsModule,
    vpnModule,
  ]);
}
