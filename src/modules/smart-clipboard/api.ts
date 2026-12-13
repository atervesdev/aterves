import { tauriInvoke } from "../../core/ipc";
import type { WorkspaceItem } from "../../core/types";

export async function createFileWithContent(
  workspaceId: string,
  relDir: string,
  filename: string,
  content: string
): Promise<WorkspaceItem> {
  return tauriInvoke<WorkspaceItem>("create_file_with_content", {
    workspaceId,
    relDir,
    filename,
    content,
  });
}

export async function saveClipboardImage(
  workspaceId: string,
  relDir: string,
  filename: string,
  base64Data: string
): Promise<WorkspaceItem> {
  return tauriInvoke<WorkspaceItem>("save_clipboard_image", {
    workspaceId,
    relDir,
    filename,
    base64Data,
  });
}

export async function downloadUrlToFile(
  workspaceId: string,
  relDir: string,
  url: string,
  filename: string
): Promise<WorkspaceItem> {
  return tauriInvoke<WorkspaceItem>("download_url_to_file", {
    workspaceId,
    relDir,
    url,
    filename,
  });
}
