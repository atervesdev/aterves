import { useCallback, useEffect, useState } from "react";
import { useAutoTagQueue } from "../hooks/useAutoTagQueue";
import type { BackgroundJob, WorkspaceEntry, WorkspaceItem } from "../types";
import type { AiSettingsConfig } from "../../modules/ai/types";
import { autoTagWorkspaceItem, inspectAiModel } from "../../modules/ai/api";

interface UseAiAutoTagActionOptions {
  activeWorkspace: WorkspaceEntry | undefined;
  activeWorkspaceId: string;
  aiSettings: AiSettingsConfig;
  setItems: React.Dispatch<React.SetStateAction<WorkspaceItem[]>>;
  reportJob: (job: BackgroundJob | null) => void;
}

export function useAiAutoTagAction({
  activeWorkspace,
  activeWorkspaceId,
  aiSettings,
  setItems,
  reportJob,
}: UseAiAutoTagActionOptions) {
  const [aiSupportsVision, setAiSupportsVision] = useState(false);
  const [aiAutoTaggingId, setAiAutoTaggingId] = useState<string | null>(null);
  const [aiChatStreaming, setAiChatStreaming] = useState(false);

  const handleAutoTagItemUpdated = useCallback(
    (
      itemId: string,
      patch: Partial<
        Pick<WorkspaceItem, "tags" | "note" | "aiTagStatus" | "aiTagError" | "aiTagAttempts">
      >
    ) => {
      setItems((prev) =>
        prev.map((it) => (it.id === itemId ? { ...it, ...patch } : it))
      );
    },
    [setItems]
  );

  const autoTagQueue = useAutoTagQueue({
    workspace: activeWorkspace,
    aiSettings,
    aiSupportsVision,
    aiChatBusy: aiChatStreaming,
    onItemUpdated: handleAutoTagItemUpdated,
  });

  useEffect(() => {
    const model = aiSettings.defaultModel.trim();
    if (!model) {
      setAiSupportsVision(false);
      return;
    }
    let cancelled = false;
    void inspectAiModel(
      aiSettings.baseUrl,
      aiSettings.apiKey,
      aiSettings.providerMode,
      model
    ).then((caps) => {
      if (!cancelled) setAiSupportsVision(caps.vision);
    });
    return () => {
      cancelled = true;
    };
  }, [
    aiSettings.baseUrl,
    aiSettings.apiKey,
    aiSettings.providerMode,
    aiSettings.defaultModel,
  ]);

  const aiAutoTagItems = useCallback(
    async (targets: WorkspaceItem[]) => {
      if (!activeWorkspaceId || targets.length === 0) return;
      const jobId = `ai-tag-${Date.now()}`;
      let taggedCount = 0;
      let skippedCount = 0;
      let lastError: string | null = null;

      for (let i = 0; i < targets.length; i++) {
        const target = targets[i];
        setAiAutoTaggingId(target.id);
        reportJob({
          id: jobId,
          moduleId: "ai",
          label: "AI AUTO-TAG",
          targetFile: target.name,
          progress: Math.round((i / targets.length) * 100),
          status: "running",
          detail: targets.length > 1 ? `${i + 1} / ${targets.length}` : undefined,
        });

        const res = await autoTagWorkspaceItem({
          workspaceId: activeWorkspaceId,
          item: target,
          aiSettings,
        });

        if (res.ok && res.skipped) {
          skippedCount++;
        } else if (res.ok) {
          taggedCount++;
          setItems((prev) =>
            prev.map((it) =>
              it.id === target.id
                ? {
                    ...it,
                    tags: res.tags ?? it.tags,
                    note: res.note !== undefined ? res.note : it.note,
                  }
                : it
            )
          );
        } else if (res.error) {
          lastError = res.error;
        }
      }

      setAiAutoTaggingId(null);

      if (lastError && taggedCount === 0) {
        reportJob({
          id: jobId,
          moduleId: "ai",
          label: "AI AUTO-TAG",
          targetFile: targets[0].name,
          progress: 100,
          status: "error",
          detail: lastError,
        });
      } else {
        const detailParts: string[] = [];
        if (taggedCount > 0) detailParts.push(`${taggedCount} tagged`);
        if (skippedCount > 0) detailParts.push(`${skippedCount} skipped`);
        reportJob({
          id: jobId,
          moduleId: "ai",
          label: "AI AUTO-TAG",
          targetFile:
            targets.length === 1 ? targets[0].name : `${targets.length} items`,
          progress: 100,
          status: "done",
          detail: detailParts.join(" · ") || "Done",
        });
      }
    },
    [activeWorkspaceId, aiSettings, reportJob, setItems]
  );

  return {
    aiSupportsVision,
    aiAutoTaggingId,
    setAiChatStreaming,
    autoTagQueue,
    aiAutoTagItems,
  };
}
