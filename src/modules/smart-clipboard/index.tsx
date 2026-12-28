import { isTauriRuntime } from "../../core/ipc";
import type {
  AtervesModule,
  ModuleRuntimeContext,
  WorkspaceItem,
} from "../../core/types";
import { notifyError, notifyInfo, notifySuccess } from "../../core/notifications";
import { isModuleEnabled } from "../../core/registry";
import {
  createFileWithContent,
  downloadUrlToFile,
  saveClipboardImage,
} from "./api";
import { classifyClipboard, type SmartClipboardPayload } from "./classifier";
import { SmartClipboardModal } from "./SmartClipboardModal";
import { ClipboardHistoryModal } from "./ClipboardHistoryModal";
import { recordClipboardEntry } from "./historyApi";

export const SMART_CLIPBOARD_MODAL_ID = "smart-clipboard:paste";
export const CLIPBOARD_HISTORY_MODAL_ID = "smart-clipboard:history";

export async function handleSmartPasteEvent(
  e: ClipboardEvent,
  ctx: ModuleRuntimeContext
): Promise<void> {
  if (ctx.screen !== "workspace" || !ctx.activeWorkspaceId) return;
  if (
    ctx.activeModal ||
    ctx.editingItemId ||
    (!ctx.explorerOpen && !ctx.notesOpen && ctx.activePluginId !== "aterves.youtube")
  ) {
    return;
  }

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

  // Smart check: if Aterves has copied/cut files in its internal clipboard and the
  // system clipboard hasn't been overwritten by an image or different external text,
  // paste those files/folders directly into the current directory.
  if (
    ctx.explorerOpen &&
    ctx.fileClipboard &&
    ctx.fileClipboard.items.length > 0
  ) {
    const dataItems = Array.from(e.clipboardData?.items ?? []);
    const hasImageBinary = dataItems.some(
      (it) => it.kind === "file" && it.type.startsWith("image/")
    );
    const plainText = e.clipboardData?.getData("text/plain") ?? "";
    const normalize = (s: string) => s.replace(/\r\n?/g, "\n").trim();
    const normalizedPlain = normalize(plainText);
    const clipboardOverwritten =
      hasImageBinary ||
      (normalizedPlain.length > 0 &&
        normalizedPlain !== normalize(ctx.fileClipboard.copiedPathsText));

    if (!clipboardOverwritten) {
      e.preventDefault();
      await ctx.pasteFileClipboard();
      return;
    }

    // External content was copied since last Ctrl+C/X inside Aterves
    ctx.clearFileClipboard();
  }

  const payload = await classifyClipboard(e.clipboardData);
  if (!payload) return;

  // Persist into local SQLite Clipboard History
  if (payload.kind === "text") {
    void recordClipboardEntry({
      workspaceId: ctx.activeWorkspaceId,
      content: payload.content,
    });
  } else if (payload.kind === "url") {
    void recordClipboardEntry({
      workspaceId: ctx.activeWorkspaceId,
      kind: "url",
      content: payload.url,
    });
  } else if (payload.kind === "youtube") {
    void recordClipboardEntry({
      workspaceId: ctx.activeWorkspaceId,
      kind: "url",
      content: payload.url,
      preview: `YouTube: ${payload.videoId}`,
    });
  } else if (payload.kind === "image") {
    void recordClipboardEntry({
      workspaceId: ctx.activeWorkspaceId,
      kind: "image",
      content: payload.suggestedName,
      preview: `Image (${payload.suggestedName})`,
      imageBase64: payload.base64Data,
    });
  }

  // When already on the Notes page, pasting text/URL captures a Quick Note instantly
  if (ctx.notesOpen && (payload.kind === "text" || payload.kind === "url")) {
    e.preventDefault();
    const body = payload.kind === "url" ? payload.url : payload.content;
    const title = payload.kind === "url" ? payload.host : "";
    const created = await ctx.addQuickNote(title, body);
    if (created) {
      ctx.openNotes(created.id);
    }
    return;
  }

  e.preventDefault();
  ctx.openModal(SMART_CLIPBOARD_MODAL_ID, payload);
}

export const smartClipboardModule: AtervesModule = {
  id: "smart-clipboard",
  code: "PLG.04",
  order: 4,
  category: "workspace",
  name: "Smart Clipboard",
  jpName: "貼付解析",
  enabled: true,
  docs: {
    summary: "Intercepts Ctrl+V pastes to save clipboard images, text snippets, URLs, or YouTube links straight into the workspace.",
    capabilities: [
      "Paste screenshots/images directly as PNG files",
      "Paste text/code into a new file or Quick Note",
      "Detect YouTube URLs or direct asset URLs to save/download",
      "Searchable local Clipboard History (Ctrl+Shift+V) with pinning and Quick Note send",
    ],
    shortcuts: ["Ctrl+V", "Ctrl+Shift+V"],
    aiContext: "Parses Ctrl+V clipboard pastes to save images, code/text files, Quick Notes, URLs, and maintains a local Clipboard History (Ctrl+Shift+V).",
  },
  contextActions: [],
  onKeyDown: (e, inInput, ctx) => {
    if (inInput) return false;
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === "v") {
      e.preventDefault();
      ctx.openModal(CLIPBOARD_HISTORY_MODAL_ID);
      return true;
    }
    return false;
  },
  renderModal: (ctx) => {
    if (ctx.activeModal?.id === CLIPBOARD_HISTORY_MODAL_ID) {
      return <ClipboardHistoryModal ctx={ctx} onClose={ctx.closeModal} />;
    }
    if (ctx.activeModal?.id !== SMART_CLIPBOARD_MODAL_ID) return null;
    const payload = ctx.activeModal.payload as SmartClipboardPayload | undefined;
    if (!payload || !ctx.activeWorkspace) return null;

    const wsId = ctx.activeWorkspace.id;
    const relDir = ctx.activeRelDir;

    const handleSaveTextFile = async (filename: string, content: string) => {
      if (isTauriRuntime()) {
        try {
          const created = await createFileWithContent(wsId, relDir, filename, content);
          await ctx.refreshWorkspace();
          ctx.setSelectedId(created.id);
          notifySuccess(`Created "${filename}" from clipboard`, {
            category: "downloads",
            source: "PLG.04 Clipboard",
            workspaceId: wsId,
          });
        } catch (err) {
          notifyError(`Failed to save "${filename}"`, err, {
            category: "downloads",
            source: "PLG.04 Clipboard",
            workspaceId: wsId,
          });
          throw err;
        }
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
        try {
          const created = await saveClipboardImage(wsId, relDir, filename, base64Data);
          await ctx.refreshWorkspace();
          ctx.setSelectedId(created.id);
          notifySuccess(`Saved clipboard image "${filename}"`, {
            category: "downloads",
            source: "PLG.04 Clipboard",
            workspaceId: wsId,
          });
        } catch (err) {
          notifyError(`Failed to save clipboard image "${filename}"`, err, {
            category: "downloads",
            source: "PLG.04 Clipboard",
            workspaceId: wsId,
          });
          throw err;
        }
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
      if (!isModuleEnabled("aterves.youtube")) {
        notifyInfo("YouTube plugin not installed", {
          category: "downloads",
          source: "Smart Clipboard",
          workspaceId: wsId,
          message: "Install Embedded YouTube from Settings → Plugins → Catalog to download via yt-dlp.",
        });
        return;
      }
      ctx.events.emit("youtube:download", {
        workspaceId: wsId,
        relDir,
        url,
        format,
      });
    };

    const handleEmbedYoutube = async (
      videoId: string,
      url: string,
      title: string
    ) => {
      if (!isModuleEnabled("aterves.youtube")) {
        notifyInfo("YouTube plugin not installed", {
          category: "module",
          source: "Smart Clipboard",
          workspaceId: wsId,
          message: "Install Embedded YouTube from Settings → Plugins → Catalog to save YouTube embeds.",
        });
        return;
      }
      ctx.events.emit("youtube:embed", {
        workspaceId: wsId,
        videoId,
        url,
        title,
      });
      ctx.openPluginTab("aterves.youtube");
    };

    const handleSaveQuickNote = async (title: string, content: string) => {
      const created = await ctx.addQuickNote(title, content);
      ctx.openNotes(created?.id ?? null);
    };

    return (
      <SmartClipboardModal
        t={ctx.t}
        payload={payload}
        onClose={ctx.closeModal}
        onSaveTextFile={handleSaveTextFile}
        onSaveQuickNote={handleSaveQuickNote}
        onSaveClipboardImage={handleSaveClipboardImage}
        onDownloadUrl={handleDownloadUrl}
        onDownloadYoutube={handleDownloadYoutube}
        onEmbedYoutube={handleEmbedYoutube}
      />
    );
  },
};
