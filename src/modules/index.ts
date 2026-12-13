import { registerModules } from "../core/registry";
import { ashtrayModule } from "./ashtray";
import { explorerModule } from "./explorer";
import { imageEditorModule } from "./image-editor";
import { mediaModule } from "./media";
import { metadataModule } from "./metadata";
import { quickCreateModule } from "./quick-create";
import { textEditorModule } from "./text-editor";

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
    textEditorModule,
    imageEditorModule,
    explorerModule,
    quickCreateModule,
    mediaModule,
    metadataModule,
    ashtrayModule,
  ]);
}
