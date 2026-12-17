import { buildAtelierModulesContext } from "../../core/registry";

export type AiProviderMode = "ollama" | "openai" | "openai-extended";

export interface AiProviderPreset {
  id: string;
  label: string;
  jpLabel: string;
  providerMode: AiProviderMode;
  baseUrl: string;
  requiresKey: boolean;
  note: string;
}

export const AI_PROVIDER_PRESETS: AiProviderPreset[] = [
  {
    id: "ollama",
    label: "Ollama Local",
    jpLabel: "ローカル",
    providerMode: "ollama",
    baseUrl: "http://localhost:11434/v1",
    requiresKey: false,
    note: "Native num_ctx, top_k, repeat_penalty, vision & think toggle",
  },
  {
    id: "openai",
    label: "OpenAI API",
    jpLabel: "標準API",
    providerMode: "openai",
    baseUrl: "https://api.openai.com/v1",
    requiresKey: true,
    note: "Standard OpenAI Chat Completions (/v1/chat/completions)",
  },
  {
    id: "lmstudio",
    label: "LM Studio",
    jpLabel: "ローカル",
    providerMode: "openai-extended",
    baseUrl: "http://localhost:1234/v1",
    requiresKey: false,
    note: "OpenAI-compatible + extended samplers (top_k, min_p, repeat_penalty)",
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    jpLabel: "クラウド",
    providerMode: "openai-extended",
    baseUrl: "https://openrouter.ai/api/v1",
    requiresKey: true,
    note: "Multi-model OpenAI-compatible gateway",
  },
  {
    id: "custom",
    label: "Custom OpenAI",
    jpLabel: "カスタム",
    providerMode: "openai-extended",
    baseUrl: "http://localhost:8080/v1",
    requiresKey: false,
    note: "Any llama.cpp / vLLM / OpenAI-compatible endpoint",
  },
];

export interface AiGenParams {
  temperature: number;
  topP: number;
  topK: number;
  minP: number;
  maxTokens: number;
  numCtx: number;
  repeatPenalty: number;
  presencePenalty: number;
  frequencyPenalty: number;
  seed: number | null;
  think: boolean;
  keepAlive: string;
  stop: string[];
}

export const DEFAULT_AI_GEN_PARAMS: AiGenParams = {
  temperature: 1.0,
  topP: 0.95,
  topK: 20,
  minP: 0.0,
  maxTokens: 4096,
  numCtx: 4096,
  repeatPenalty: 1.0,
  presencePenalty: 1.5,
  frequencyPenalty: 0.0,
  seed: null,
  think: true,
  keepAlive: "5m",
  stop: [],
};

export interface AiSettingsConfig {
  providerMode: AiProviderMode;
  baseUrl: string;
  apiKey: string;
  defaultModel: string;
  defaultSystemPrompt: string;
  customInstruction: string;
  userNickname: string;
  userOccupation: string;
  userAbout: string;
  includeAtelierContext: boolean;
  autoTagIncludeCode: boolean;
  defaultParams: AiGenParams;
  enabledTools: string[];
  parameterPresets: Array<{ id: string; name: string; params: AiGenParams }>;
  defaultPresetId: string;
}

export const DEFAULT_AI_SETTINGS: AiSettingsConfig = {
  providerMode: "ollama",
  baseUrl: "http://localhost:11434/v1",
  apiKey: "",
  defaultModel: "qwen3.5:9b",
  defaultSystemPrompt:
    "You are a helpful, concise, and thoughtful assistant. Use clean Markdown when formatting code, tables, or structured notes.",
  customInstruction: "",
  userNickname: "",
  userOccupation: "",
  userAbout: "",
  includeAtelierContext: false,
  autoTagIncludeCode: false,
  defaultParams: { ...DEFAULT_AI_GEN_PARAMS },
  enabledTools: [],
  parameterPresets: [],
  defaultPresetId: "",
};

export function composeEffectiveSystemPrompt(
  systemPrompt: string,
  personalization?: Pick<
    AiSettingsConfig,
    | "customInstruction"
    | "userNickname"
    | "userOccupation"
    | "userAbout"
    | "includeAtelierContext"
  >
): string {
  const sections: string[] = [];
  const base = systemPrompt.trim();
  if (base) {
    sections.push(base);
  }

  if (personalization) {
    if (personalization.includeAtelierContext) {
      const atelierContext = buildAtelierModulesContext();
      if (atelierContext) {
        sections.push(atelierContext);
      }
    }

    const custom = personalization.customInstruction.trim();
    if (custom) {
      sections.push(`[Custom Instructions from User]\n${custom}`);
    }

    const profileLines: string[] = [];
    const nickname = personalization.userNickname.trim();
    const occupation = personalization.userOccupation.trim();
    const about = personalization.userAbout.trim();

    if (nickname) {
      profileLines.push(`- Nickname: ${nickname}`);
    }
    if (occupation) {
      profileLines.push(`- Occupation: ${occupation}`);
    }
    if (about) {
      profileLines.push(`- More about the user: ${about}`);
    }

    if (profileLines.length > 0) {
      sections.push(`[About the User]\n${profileLines.join("\n")}`);
    }
  }

  return sections.join("\n\n");
}

export interface AiAttachment {
  kind: "file" | "image";
  name: string;
  path: string;
}

export interface AiUsageInfo {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
  tokensPerSec?: number;
}

export interface AiChatDto {
  id: string;
  workspaceId: string;
  title: string;
  model: string;
  systemPrompt: string;
  paramsJson: string;
  pinned: boolean;
  messageCount: number;
  lastPreview: string;
  createdAt: number;
  updatedAt: number;
}

export interface AiToolCall {
  id: string;
  name: string;
  arguments: string;
}

export interface AiModelCapabilities {
  model: string;
  vision: boolean;
  tools: boolean;
  thinking: boolean;
  detected: boolean;
}

export interface AiToolDefinition {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export interface AiMessageDto {
  id: string;
  chatId: string;
  role: "user" | "assistant" | "system" | "tool";
  content: string;
  reasoning: string;
  attachmentsJson: string;
  model: string;
  usageJson: string;
  toolCallsJson?: string;
  toolCallId?: string;
  toolName?: string;
  createdAt: number;
}

export interface AiModelInfo {
  id: string;
  ownedBy: string;
  sizeBytes?: number | null;
  parameterSize?: string | null;
  quantization?: string | null;
}

export interface AiModelsResult {
  ok: boolean;
  latencyMs: number;
  models: AiModelInfo[];
  error?: string | null;
}

export interface AiStreamEventPayload {
  streamId: string;
  kind: "delta" | "done" | "error";
  contentDelta?: string | null;
  reasoningDelta?: string | null;
  usage?: AiUsageInfo | null;
  error?: string | null;
}

export interface AiStreamDonePayload {
  streamId: string;
  content: string;
  reasoning: string;
  usage: AiUsageInfo;
  aborted: boolean;
  toolCalls?: AiToolCall[];
}

export function parseAiParams(jsonStr: string, fallback: AiGenParams = DEFAULT_AI_GEN_PARAMS): AiGenParams {
  if (!jsonStr || jsonStr.trim() === "" || jsonStr.trim() === "{}") {
    return { ...fallback };
  }
  try {
    const parsed = JSON.parse(jsonStr) as Partial<AiGenParams>;
    return {
      ...fallback,
      ...parsed,
      stop: Array.isArray(parsed.stop) ? parsed.stop : fallback.stop,
    };
  } catch {
    return { ...fallback };
  }
}

export function parseAiAttachments(jsonStr: string): AiAttachment[] {
  if (!jsonStr) return [];
  try {
    const parsed = JSON.parse(jsonStr);
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((item): AiAttachment[] => {
      if (!item || typeof item !== "object") return [];
      const kind = item.kind === "image" ? "image" : item.kind === "file" ? "file" : null;
      if (!kind || typeof item.name !== "string" || typeof item.path !== "string" || !item.path) return [];
      return [{ kind, name: item.name, path: item.path }];
    });
  } catch {
    return [];
  }
}

export function parseAiUsage(jsonStr: string): AiUsageInfo {
  if (!jsonStr) return {};
  try {
    const parsed = JSON.parse(jsonStr);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const safeNumber = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? value : undefined;
    return {
      promptTokens: safeNumber(parsed.promptTokens),
      completionTokens: safeNumber(parsed.completionTokens),
      totalTokens: safeNumber(parsed.totalTokens),
      tokensPerSec: safeNumber(parsed.tokensPerSec),
    };
  } catch {
    return {};
  }
}

export function parseAiToolCalls(jsonStr?: string): AiToolCall[] {
  if (!jsonStr) return [];
  try {
    const parsed = JSON.parse(jsonStr);
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((item, index): AiToolCall[] => {
      if (!item || typeof item !== "object") return [];
      if (typeof item.name !== "string") return [];
      return [{
        id: typeof item.id === "string" && item.id ? item.id : `tool-call-${index}`,
        name: item.name,
        arguments: typeof item.arguments === "string" ? item.arguments : "",
      }];
    });
  } catch {
    return [];
  }
}

export function parseAiSettingsFromPrefs(prefs: Record<string, string>): AiSettingsConfig {
  const mode = prefs.aiProviderMode;
  const providerMode: AiProviderMode =
    mode === "ollama" || mode === "openai" || mode === "openai-extended"
      ? mode
      : DEFAULT_AI_SETTINGS.providerMode;

  return {
    providerMode,
    baseUrl: prefs.aiBaseUrl || DEFAULT_AI_SETTINGS.baseUrl,
    apiKey: prefs.aiApiKey || "",
    defaultModel: prefs.aiDefaultModel || DEFAULT_AI_SETTINGS.defaultModel,
    defaultSystemPrompt:
      prefs.aiSystemPrompt !== undefined
        ? prefs.aiSystemPrompt
        : DEFAULT_AI_SETTINGS.defaultSystemPrompt,
    customInstruction: prefs.aiCustomInstruction ?? "",
    userNickname: prefs.aiUserNickname ?? "",
    userOccupation: prefs.aiUserOccupation ?? "",
    userAbout: prefs.aiUserAbout ?? "",
    includeAtelierContext: prefs.aiIncludeAtelierContext === "true",
    autoTagIncludeCode: prefs.aiAutoTagIncludeCode === "true",
    defaultParams: parseAiParams(prefs.aiDefaultParams || "", DEFAULT_AI_GEN_PARAMS),
    enabledTools: (() => { try { const value = JSON.parse(prefs.aiEnabledTools || "[]"); return Array.isArray(value) ? value.filter((x): x is string => typeof x === "string") : []; } catch { return []; } })(),
    parameterPresets: (() => { try { const value = JSON.parse(prefs.aiParameterPresets || "[]"); return Array.isArray(value) ? value.filter((x) => x && typeof x.id === "string" && typeof x.name === "string" && x.params).map((x) => ({ id: x.id, name: x.name, params: parseAiParams(JSON.stringify(x.params)) })) : []; } catch { return []; } })(),
    defaultPresetId: prefs.aiDefaultPresetId || "",
  };
}
