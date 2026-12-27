import { useCallback, useState } from "react";
import { isTauriRuntime } from "../../ipc";
import { createFileWithContent } from "../../../modules/smart-clipboard/api";
import {
  createAiChat,
  deleteAiChat,
  listAiChats,
  updateAiChat,
} from "../../../modules/ai/api";
import {
  DEFAULT_AI_GEN_PARAMS,
  type AiChatDto,
  type AiGenParams,
} from "../../../modules/ai/types";

interface UseWorkspaceAiChatsOptions {
  activeWorkspaceId: string;
  activeRelDir: string;
  refreshCurrent: () => Promise<void>;
}

export function useWorkspaceAiChats({
  activeWorkspaceId,
  activeRelDir,
  refreshCurrent,
}: UseWorkspaceAiChatsOptions) {
  const [aiChats, setAiChats] = useState<AiChatDto[]>([]);
  const [activeAiChatId, setActiveAiChatId] = useState<string | null>(null);

  const refreshAiChats = useCallback(async () => {
    if (!isTauriRuntime() || !activeWorkspaceId) return;
    const rows = await listAiChats(activeWorkspaceId).catch(() => []);
    setAiChats(rows);
  }, [activeWorkspaceId]);

  const createNewAiChat = useCallback(
    async (
      title = "New Chat",
      model = "",
      systemPrompt = "",
      params: AiGenParams = DEFAULT_AI_GEN_PARAMS
    ): Promise<AiChatDto | null> => {
      if (!activeWorkspaceId) return null;
      const paramsJson = JSON.stringify(params);
      if (isTauriRuntime()) {
        const created = await createAiChat(
          activeWorkspaceId,
          title,
          model,
          systemPrompt,
          paramsJson
        ).catch((err) => {
          console.error("Failed to create AI chat:", err);
          return null;
        });
        if (created) {
          setAiChats((prev) =>
            [created, ...prev].sort(
              (a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt
            )
          );
          setActiveAiChatId(created.id);
        }
        return created;
      }
      const now = Math.floor(Date.now() / 1000);
      const local: AiChatDto = {
        id: `AI-${Date.now().toString().slice(-4)}`,
        workspaceId: activeWorkspaceId,
        title,
        model,
        systemPrompt,
        paramsJson,
        pinned: false,
        messageCount: 0,
        lastPreview: "",
        createdAt: now,
        updatedAt: now,
      };
      setAiChats((prev) => [local, ...prev]);
      setActiveAiChatId(local.id);
      return local;
    },
    [activeWorkspaceId]
  );

  const saveAiChat = useCallback(
    async (
      id: string,
      title: string,
      model: string,
      systemPrompt: string,
      params: AiGenParams,
      pinned: boolean
    ) => {
      const paramsJson = JSON.stringify(params);
      const now = Math.floor(Date.now() / 1000);
      setAiChats((prev) =>
        prev
          .map((c) =>
            c.id === id
              ? { ...c, title, model, systemPrompt, paramsJson, pinned, updatedAt: now }
              : c
          )
          .sort(
            (a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt
          )
      );
      if (isTauriRuntime()) {
        const updated = await updateAiChat(
          id,
          title,
          model,
          systemPrompt,
          paramsJson,
          pinned
        ).catch((err) => {
          console.error(err);
          return null;
        });
        if (updated) {
          setAiChats((prev) =>
            prev
              .map((c) => (c.id === id ? updated : c))
              .sort(
                (a, b) =>
                  Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt
              )
          );
        }
      }
    },
    []
  );

  const removeAiChat = useCallback(async (id: string) => {
    setAiChats((prev) => prev.filter((c) => c.id !== id));
    setActiveAiChatId((prev) => (prev === id ? null : prev));
    if (isTauriRuntime()) {
      await deleteAiChat(id).catch(console.error);
    }
  }, []);

  const exportAiChatToWorkspace = useCallback(
    async (title: string, markdown: string) => {
      if (!activeWorkspaceId) return;
      const safeBase =
        title
          .replace(/[<>:"/\\|?*]/g, "_")
          .replace(/\s+/g, "_")
          .slice(0, 64) || "ai-chat";
      const filename = safeBase.toLowerCase().endsWith(".md")
        ? safeBase
        : `${safeBase}.md`;
      if (isTauriRuntime()) {
        await createFileWithContent(activeWorkspaceId, activeRelDir, filename, markdown);
        await refreshCurrent();
      }
    },
    [activeRelDir, activeWorkspaceId, refreshCurrent]
  );

  return {
    aiChats,
    setAiChats,
    activeAiChatId,
    setActiveAiChatId,
    refreshAiChats,
    createNewAiChat,
    saveAiChat,
    removeAiChat,
    exportAiChatToWorkspace,
  };
}
