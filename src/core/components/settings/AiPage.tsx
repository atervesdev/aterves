import { useCallback, useEffect, useState } from "react";
import { fetchAiModels } from "../../../modules/ai/api";
import { ATERVES_AI_TOOLS } from "../../../modules/ai/tools";
import type { AiModelInfo, AiSettingsConfig } from "../../../modules/ai/types";
import type { RequestedSubTab } from "../SettingsView";
import { SettingsSubTabs } from "./SettingsPrimitives";
import { AiConnectionSection } from "./ai/AiConnectionSection";
import {
  resolveAiSubTab,
  type AiConnectionStatus,
  type AiSubTab,
} from "./ai/aiHelpers";
import { AiParametersSection } from "./ai/AiParametersSection";
import { AiPersonalizationSection } from "./ai/AiPersonalizationSection";
import { AiToolsSection } from "./ai/AiToolsSection";

interface AiPageProps {
  requestedSubTab?: RequestedSubTab;
  aiSettings: AiSettingsConfig;
  onUpdateAiSettings: (patch: Partial<AiSettingsConfig>) => void;
}

export function AiPage({
  requestedSubTab,
  aiSettings,
  onUpdateAiSettings,
}: AiPageProps) {
  const [subTab, setSubTab] = useState<AiSubTab>("connection");
  const [testing, setTesting] = useState(false);
  const [models, setModels] = useState<AiModelInfo[]>([]);
  const [status, setStatus] = useState<AiConnectionStatus | null>(null);

  useEffect(() => {
    const resolved = resolveAiSubTab(requestedSubTab?.tab);
    if (resolved) setSubTab(resolved);
  }, [requestedSubTab]);

  const testAndFetch = useCallback(async () => {
    setTesting(true);
    try {
      const res = await fetchAiModels(
        aiSettings.baseUrl,
        aiSettings.apiKey,
        aiSettings.providerMode
      );
      setStatus({ ok: res.ok, latencyMs: res.latencyMs, error: res.error });
      setModels(res.models);
      if (res.ok && res.models.length > 0 && !aiSettings.defaultModel) {
        onUpdateAiSettings({ defaultModel: res.models[0].id });
      }
    } catch (err) {
      setStatus({
        ok: false,
        latencyMs: 0,
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setTesting(false);
    }
  }, [
    aiSettings.baseUrl,
    aiSettings.apiKey,
    aiSettings.providerMode,
    aiSettings.defaultModel,
    onUpdateAiSettings,
  ]);

  useEffect(() => {
    void testAndFetch();
  }, [aiSettings.baseUrl, aiSettings.providerMode]);

  return (
    <div>
      <SettingsSubTabs<AiSubTab>
        activeTab={subTab}
        onChange={setSubTab}
        tabs={[
          { id: "connection", label: "Connection" },
          { id: "personalization", label: "Personalization" },
          {
            id: "tools",
            label: "Tools",
            count: `${aiSettings.enabledTools.length}/${ATERVES_AI_TOOLS.length}`,
          },
          { id: "parameters", label: "Parameters" },
        ]}
      />

      {subTab === "connection" && (
        <AiConnectionSection
          aiSettings={aiSettings}
          onUpdateAiSettings={onUpdateAiSettings}
          models={models}
          status={status}
          testing={testing}
          onTestAndFetch={() => void testAndFetch()}
        />
      )}

      {subTab === "personalization" && (
        <AiPersonalizationSection
          aiSettings={aiSettings}
          onUpdateAiSettings={onUpdateAiSettings}
        />
      )}

      {subTab === "tools" && (
        <AiToolsSection
          aiSettings={aiSettings}
          onUpdateAiSettings={onUpdateAiSettings}
        />
      )}

      {subTab === "parameters" && (
        <AiParametersSection
          aiSettings={aiSettings}
          onUpdateAiSettings={onUpdateAiSettings}
        />
      )}
    </div>
  );
}
