import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fetchAiModels, inspectAiModel } from "../api";
import { dedupeModelChoices } from "../formatters";
import { ATERVES_AI_TOOLS } from "../tools";
import type {
  AiChatDto,
  AiGenParams,
  AiModelCapabilities,
  AiModelInfo,
  AiSettingsConfig,
} from "../types";

export interface UseAiModelStateOptions {
  aiSettings: AiSettingsConfig;
  activeChat: AiChatDto | null;
  onUpdateChat: (
    id: string,
    title: string,
    model: string,
    systemPrompt: string,
    params: AiGenParams,
    pinned: boolean
  ) => Promise<void>;
  onSaveDefaults: (patch: Partial<AiSettingsConfig>) => void;
}

export function useAiModelState({
  aiSettings,
  activeChat,
  onUpdateChat,
  onSaveDefaults,
}: UseAiModelStateOptions) {
  const [models, setModels] = useState<AiModelInfo[]>([]);
  const [modelsOk, setModelsOk] = useState<boolean | null>(null);
  const [loadingModels, setLoadingModels] = useState(false);
  const [chatModel, setChatModel] = useState(aiSettings.defaultModel);
  const [modelCaps, setModelCaps] = useState<AiModelCapabilities | null>(null);
  const [toolsEnabled, setToolsEnabled] = useState(true);
  const saveConfigTimerRef = useRef<number | null>(null);

  const systemPrompt = aiSettings.defaultSystemPrompt;
  const params = aiSettings.defaultParams;

  const modelChoices = useMemo(
    () => dedupeModelChoices(models, chatModel),
    [models, chatModel]
  );

  // Fetch available models from provider
  const refreshModels = useCallback(async () => {
    setLoadingModels(true);
    try {
      const res = await fetchAiModels(
        aiSettings.baseUrl,
        aiSettings.apiKey,
        aiSettings.providerMode
      );
      setModelsOk(res.ok);
      setModels(res.models);
      if (res.ok && res.models.length > 0) {
        setChatModel((prev) =>
          prev && res.models.some((m) => m.id === prev)
            ? prev
            : res.models.some((m) => m.id === aiSettings.defaultModel)
              ? aiSettings.defaultModel
              : res.models[0].id
        );
      }
    } catch {
      setModelsOk(false);
    } finally {
      setLoadingModels(false);
    }
  }, [
    aiSettings.baseUrl,
    aiSettings.apiKey,
    aiSettings.providerMode,
    aiSettings.defaultModel,
  ]);

  useEffect(() => {
    void refreshModels();
  }, [refreshModels]);

  // Inspect active model capabilities
  useEffect(() => {
    const target = (chatModel || aiSettings.defaultModel).trim();
    if (!target) {
      setModelCaps(null);
      return;
    }
    let cancelled = false;
    void inspectAiModel(
      aiSettings.baseUrl,
      aiSettings.apiKey,
      aiSettings.providerMode,
      target
    ).then((caps) => {
      if (!cancelled) setModelCaps(caps);
    });
    return () => {
      cancelled = true;
    };
  }, [
    chatModel,
    aiSettings.defaultModel,
    aiSettings.baseUrl,
    aiSettings.apiKey,
    aiSettings.providerMode,
  ]);

  // Clear pending debounce on unmount
  useEffect(() => {
    return () => {
      if (saveConfigTimerRef.current) {
        window.clearTimeout(saveConfigTimerRef.current);
        saveConfigTimerRef.current = null;
      }
    };
  }, []);

  // Debounced per-chat config persistence
  const persistChatConfig = useCallback(
    (nextModel: string, nextSys: string, nextParams: AiGenParams) => {
      if (!activeChat) return;
      if (saveConfigTimerRef.current) {
        window.clearTimeout(saveConfigTimerRef.current);
      }
      const chatSnapshot = activeChat;
      saveConfigTimerRef.current = window.setTimeout(() => {
        saveConfigTimerRef.current = null;
        void onUpdateChat(
          chatSnapshot.id,
          chatSnapshot.title,
          nextModel,
          nextSys,
          nextParams,
          chatSnapshot.pinned
        );
      }, 320);
    },
    [activeChat, onUpdateChat]
  );

  const handleModelChange = useCallback(
    (nextModel: string) => {
      setChatModel(nextModel);
      persistChatConfig(nextModel, systemPrompt, params);
    },
    [persistChatConfig, systemPrompt, params]
  );

  const handleToggleTools = useCallback(() => {
    const currentlyActive = toolsEnabled && aiSettings.enabledTools.length > 0;
    if (currentlyActive) {
      setToolsEnabled(false);
      onSaveDefaults({ enabledTools: [] });
    } else {
      setToolsEnabled(true);
      onSaveDefaults({
        enabledTools: ATERVES_AI_TOOLS.map((tool) => tool.function.name),
      });
    }
  }, [toolsEnabled, aiSettings.enabledTools.length, onSaveDefaults]);

  return {
    models,
    modelsOk,
    loadingModels,
    modelChoices,
    chatModel,
    setChatModel,
    modelCaps,
    toolsEnabled,
    refreshModels,
    handleModelChange,
    handleToggleTools,
  };
}
