import { isTauriRuntime } from "../../core/ipc";
import type {
  AtelierModule,
  ModuleRuntimeContext,
  WorkspaceItem,
} from "../../core/types";
import { downloadYoutubeVideo } from "../youtube/api";
import {
  createFileWithContent,
  downloadUrlToFile,
  saveClipboardImage,
} from "./api";
import { classifyClipboard, type SmartClipboardPayload } from "./classifier";
import { SmartClipboardModal } from "./SmartClipboardModal";

export const SMART_CLIPBOARD_MODAL_ID = "smart-clipboard:paste";

export async function handleSmartPasteEvent(
  e: ClipboardEvent,
  ctx: ModuleRuntimeContext
): Promise<void> {
  if (ctx.screen !== "workspace" || !ctx.activeWorkspaceId) return;
  if (ctx.activeModal || ctx.editingItemId || ctx.ashtrayOpen || ctx.moodboardOpen) return;

  const targetEl = e.target as HTMLElement | null;
  const tag = targetEl?.tagName;
  if (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    targetEl?.isContentEditable ||
    Boolean(targetEl?.closest(".cm-editor"))
  ) {
    return;
  }

  // Smart check: if Atelier has copied/cut files in its internal clipboard and the
  // system clipboard hasn't been overwritten by an image or different external text,
  // paste those files/folders directly into the current directory.
  if (
    !ctx.youtubeOpen &&
    ctx.fileClipboard &&
    ctx.fileClipboard.workspaceId === ctx.activeWorkspaceId &&
    ctx.fileClipboard.items.length > 0
  ) {
    const dataItems = Array.from(e.clipboardData?.items ?? []);
    const hasImageBinary = dataItems.some(
      (it) => it.kind === "file" && it.type.startsWith("image/")
    );
    const plainText = e.clipboardData?.getData("text/plain") ?? "";
    const clipboardOverwritten =
      hasImageBinary ||
      (plainText.trim().length > 0 && plainText !== ctx.fileClipboard.copiedPathsText);

    if (!clipboardOverwritten) {
      e.preventDefault();
      await ctx.pasteFileClipboard();
      return;
    }

    // External content was copied since last Ctrl+C/X inside Atelier
    ctx.clearFileClipboard();
  }

  const payload = await classifyClipboard(e.clipboardData);
  if (!payload) return;

  e.preventDefault();
  ctx.openModal(SMART_CLIPBOARD_MODAL_ID, payload);
}

export const smartClipboardModule: AtelierModule = {
  id: "smart-clipboard",
  code: "MOD.08",
  name: "Smart Clipboard",
  jpName: "貼付解析",
  enabled: true,
  contextActions: [],
  renderModal: (ctx) => {
    if (ctx.activeModal?.id !== SMART_CLIPBOARD_MODAL_ID) return null;
    const payload = ctx.activeModal.payload as SmartClipboardPayload | undefined;
    if (!payload || !ctx.activeWorkspace) return null;

    const wsId = ctx.activeWorkspace.id;
    const relDir = ctx.activeRelDir;

    const handleSaveTextFile = async (filename: string, content: string) => {
      if (isTauriRuntime()) {
        const created = await createFileWithContent(wsId, relDir, filename, content);
        await ctx.refreshWorkspace();
        ctx.setSelectedId(created.id);
        return;
      }
      const extRaw = filename.includes(".")
        ? filename.slice(filename.lastIndexOf(".") + 1).toUpperCase()
        : "TXT";
      const previewItem: WorkspaceItem = {
        id: `F-${Date.now()}`,
        index: String(ctx.items.length + 1).padStart(2, "0"),
        name: filename,
        ext: extRaw,
        category: "text",
        path: `${ctx.currentFullPath}\\${filename}`,
        relPath: relDir ? `${relDir}/${filename}` : filename,
        sizeBytes: content.length,
        sizeLabel: `${content.length} B`,
        modified: "now",
        tags: [],
        note: "",
      };
      ctx.setItems((prev) => [previewItem, ...prev]);
      ctx.setSelectedId(previewItem.id);
    };

    const handleSaveClipboardImage = async (filename: string, base64Data: string) => {
      if (isTauriRuntime()) {
        const created = await saveClipboardImage(wsId, relDir, filename, base64Data);
        await ctx.refreshWorkspace();
        ctx.setSelectedId(created.id);
        return;
      }
      ctx.reportJob({
        id: `clip-${Date.now()}`,
        moduleId: "smart-clipboard",
        label: "done",
        targetFile: filename,
        progress: 100,
        status: "done",
        detail: "preview",
      });
    };

    const handleDownloadUrl = async (url: string, filename: string) => {
      if (isTauriRuntime()) {
        const created = await downloadUrlToFile(wsId, relDir, url, filename);
        await ctx.refreshWorkspace();
        ctx.setSelectedId(created.id);
        return;
      }
      ctx.reportJob({
        id: `dl-${Date.now()}`,
        moduleId: "smart-clipboard",
        label: "done",
        targetFile: filename,
        progress: 100,
        status: "done",
        detail: "preview",
      });
    };

    const handleDownloadYoutube = async (url: string, format: "mp4" | "mp3") => {
      if (!isTauriRuntime()) {
        ctx.reportJob({
          id: `yt-${Date.now()}`,
          moduleId: "youtube",
          label: "done",
          targetFile: `yt-dlp (${format})`,
          progress: 100,
          status: "done",
          detail: "preview",
        });
        return;
      }
      await downloadYoutubeVideo(wsId, relDir, url, format);
    };

    const handleEmbedYoutube = async (
      videoId: string,
      url: string,
      title: string
    ) => {
      await ctx.addEmbeddedYoutubeItem(videoId, url, title);
      ctx.openYoutube();
    };

    return (
      <SmartClipboardModal
        t={ctx.t}
        payload={payload}
        onClose={ctx.closeModal}
        onSaveTextFile={handleSaveTextFile}
        onSaveClipboardImage={handleSaveClipboardImage}
        onDownloadUrl={handleDownloadUrl}
        onDownloadYoutube={handleDownloadYoutube}
        onEmbedYoutube={handleEmbedYoutube}
      />
    );
  },
};
