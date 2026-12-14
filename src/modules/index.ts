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
import { mediaModule } from "./media";
import { notesModule } from "./notes";
import { moodboardModule } from "./moodboard";
import { youtubeModule } from "./youtube";
import { aiModule } from "./ai";
import { downloadsModule } from "./downloads";
import { calculatorModule } from "./calculator";

let initialized = false;

/**
 * Single registration point for all Atelier feature modules (MOD.01 → MOD.13).
 * Display order is controlled by `order`, and editor precedence by `editorPriority`.
 * To add a new feature module:
 *   1. Create `src/modules/<feature>/index.ts(x)` exporting an `AtelierModule`.
 *   2. Add it to the array below.
 */
export function registerBuiltinModules(): void {
  if (initialized) return;
  initialized = true;

  registerModules([
    // Core Workspace (MOD.01 – MOD.05)
    explorerModule,
    quickCreateModule,
    metadataModule,
    smartClipboardModule,
    ashtrayModule,
    // Editors & Media (MOD.06 – MOD.09, MOD.14)
    textEditorModule,
    csvEditorModule,
    imageEditorModule,
    videoPlayerModule,
    mediaModule,
    // Studio Tools (MOD.10 – MOD.13, MOD.15 – MOD.16)
    notesModule,
    moodboardModule,
    youtubeModule,
    aiModule,
    downloadsModule,
    calculatorModule,
  ]);
}
