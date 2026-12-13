import { isTauriRuntime, tauriInvoke } from "../../core/ipc";
import type { MediaSpecs } from "../../core/types";

export async function saveFileMetadata(
  fileId: string,
  tags: string[],
  note: string,
  media: MediaSpecs | null
): Promise<void> {
  if (!isTauriRuntime()) return;
  await tauriInvoke<void>("update_file_metadata", {
    fileId,
    tags,
    note,
    media,
  });
}
