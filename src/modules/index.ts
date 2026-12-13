import { registerModules } from "../core/registry";
import { aiModule } from "./ai";
import { ashtrayModule } from "./ashtray";
import { csvEditorModule } from "./csv-editor";
import { explorerModule } from "./explorer";
import { imageEditorModule } from "./image-editor";
import { mediaModule } from "./media";
import { metadataModule } from "./metadata";
import { notesModule } from "./notes";
import { quickCreateModule } from "./quick-create";
import { smartClipboardModule } from "./smart-clipboard";
import { textEditorModule } from "./text-editor";
import { youtubeModule } from "./youtube";

let initialized = false;

/**
 * Single registration point for all Atelier feature modules.
 * To add a new feature module:
 *   1. Create `src/modules/<feature>/index.tsx` exporting an `AtelierModule`.
 *   2. Add it to the array below.
 */
export function registerBuiltinModules(): void {
  if (initialized) return;
  initialized = true;

  registerModules([
    csvEditorModule,
    textEditorModule,
    imageEditorModule,
    explorerModule,
    quickCreateModule,
    mediaModule,
    metadataModule,
    ashtrayModule,
    smartClipboardModule,
    youtubeModule,
    notesModule,
    aiModule,
  ]);
}
