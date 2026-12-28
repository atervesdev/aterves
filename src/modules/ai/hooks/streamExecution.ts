import {
  notifySuccess,
  notifyWarning,
} from "../../../core/notifications";
import { generateAiChatTitle, saveAiMessage } from "../api";
import { formatToolLabel } from "../formatters";
import {
  ATERVES_AI_TOOLS,
  buildAiToolsSystemAddendum,
  executeAiToolCall,
  getEffectiveAiTools,
} from "../tools";
import {
  composeEffectiveSystemPrompt,
  parseAiAttachments,
  parseAiToolCalls,
  type AiAttachment,
  type AiChatDto,
  type AiGenParams,
  type AiMessageDto,
  type AiSettingsConfig,
  type AiToolCall,
  type AiToolDefinition,
} from "../types";

export interface StreamWorkingMessage {
  role: string;
  content: string;
  attachments: AiAttachment[];
  toolCalls?: AiToolCall[];
  toolCallId?: string;
  toolName?: string;
}

export function buildWorkingMessages(opts: {
  sysPrompt: string;
  aiSettings: AiSettingsConfig;
  useTools: boolean;
  workspaceName: string;
  activeRelDir: string;
  supportsVision: boolean;
  historyMessages: AiMessageDto[];
}): StreamWorkingMessage[] {
  const baseSystemPrompt = composeEffectiveSystemPrompt(
    opts.sysPrompt,
    opts.aiSettings
  );
  const effectiveSystemPrompt = opts.useTools
    ? [
        baseSystemPrompt,
        buildAiToolsSystemAddendum({
          workspaceName: opts.workspaceName,
          activeRelDir: opts.activeRelDir,
          supportsVision: opts.supportsVision,
        }),
      ]
        .filter(Boolean)
        .join("\n\n")
    : baseSystemPrompt;

  const working: StreamWorkingMessage[] = [];
  if (effectiveSystemPrompt) {
    working.push({
      role: "system",
      content: effectiveSystemPrompt,
      attachments: [],
    });
  }

  for (const m of opts.historyMessages) {
    const rawAtts = parseAiAttachments(m.attachmentsJson);
    const filteredAtts = opts.supportsVision
      ? rawAtts
      : rawAtts.filter((a) => a.kind !== "image");
    working.push({
      role: m.role,
      content: m.content,
      attachments: filteredAtts,
      toolCalls: parseAiToolCalls(m.toolCallsJson),
      toolCallId: m.toolCallId || undefined,
      toolName: m.toolName || undefined,
    });
  }
  return working;
}

export function resolveEnabledToolsList(
  useTools: boolean,
  enabledTools: string[]
): AiToolDefinition[] {
  if (!useTools) return [];
  return getEffectiveAiTools().filter(
    (tool) =>
      enabledTools.includes(tool.function.name) ||
      !ATERVES_AI_TOOLS.some((core) => core.function.name === tool.function.name)
  );
}

export async function runToolCallBatch(opts: {
  chatId: string;
  targetModel: string;
  workspaceId: string;
  supportsVision: boolean;
  toolCalls: AiToolCall[];
  workingMessages: StreamWorkingMessage[];
  cancelRequestedRef: { current: boolean };
  activeChatIdRef: { current: string | null };
  setActiveToolStatus: (status: string | null) => void;
  appendMessageIfActive: (chatId: string, msg: AiMessageDto) => void;
  onWorkspaceMutated: () => void;
}): Promise<{ aborted: boolean }> {
  const pendingImageAttachments: AiAttachment[] = [];

  for (const tc of opts.toolCalls) {
    if (opts.cancelRequestedRef.current) return { aborted: true };
    opts.setActiveToolStatus(`Running ${formatToolLabel(tc.name)}…`);
    const res = await executeAiToolCall(tc, {
      workspaceId: opts.workspaceId,
      supportsVision: opts.supportsVision,
      onWorkspaceMutated: opts.onWorkspaceMutated,
    });
    if (opts.cancelRequestedRef.current) return { aborted: true };

    try {
      const parsedTool = JSON.parse(res.content);
      if (parsedTool && typeof parsedTool.error === "string") {
        notifyWarning(`AI tool error: ${formatToolLabel(tc.name)}`, {
          category: "ai",
          source: "PLG.13 AI",
          workspaceId: opts.workspaceId,
          message: parsedTool.error,
          detail: `Tool: ${tc.name}\nArgs: ${tc.arguments}\nError: ${parsedTool.error}`,
        });
      }
    } catch {
      // ignore non-JSON tool result
    }

    if (res.imageAttachment && opts.supportsVision) {
      pendingImageAttachments.push(res.imageAttachment);
    }

    const savedToolRes = await saveAiMessage(
      opts.chatId,
      "tool",
      res.content,
      "",
      "[]",
      opts.targetModel,
      "{}",
      { toolCallId: tc.id, toolName: tc.name }
    );
    opts.appendMessageIfActive(opts.chatId, savedToolRes);
    opts.workingMessages.push({
      role: "tool",
      content: res.content,
      attachments: [],
      toolCallId: tc.id,
      toolName: tc.name,
    });
  }

  if (pendingImageAttachments.length > 0 && opts.supportsVision) {
    opts.workingMessages.push({
      role: "user",
      content:
        "Here is the attached image returned by read_file so you can visually inspect it for your answer or tagging.",
      attachments: pendingImageAttachments,
    });
  }

  return { aborted: false };
}

export function notifyBackgroundReplyReady(opts: {
  chat: AiChatDto;
  targetModel: string;
  workspaceId: string;
  finalContent: string;
  finalReasoning: string;
  isActive: boolean;
  activeChatId: string | null;
  onFocusAiTab?: (chatId: string) => void;
}) {
  const awayFromAi =
    !opts.isActive || document.hidden || opts.activeChatId !== opts.chat.id;
  if (!awayFromAi) return;

  const snippet = (opts.finalContent || opts.finalReasoning)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 110);

  notifySuccess("AI response ready", {
    category: "ai",
    source: `PLG.13 AI · ${opts.targetModel}`,
    workspaceId: opts.workspaceId,
    message: snippet
      ? `${opts.chat.title || "Chat"}: ${snippet}${snippet.length >= 110 ? "…" : ""}`
      : opts.chat.title || opts.targetModel,
    durationMs: 5500,
    actions: opts.onFocusAiTab
      ? [
          {
            label: "OPEN AI",
            accent: true,
            run: () => opts.onFocusAiTab?.(opts.chat.id),
          },
        ]
      : undefined,
  });
}

export function scheduleAutoTitleSummary(opts: {
  chat: AiChatDto;
  aiSettings: AiSettingsConfig;
  targetModel: string;
  genParams: AiGenParams;
  firstUserText: string;
  finalAssistantText: string;
  manuallyRenamedChatIdsRef: { current: Set<string> };
  onUpdateChat: (
    id: string,
    title: string,
    model: string,
    systemPrompt: string,
    params: AiGenParams,
    pinned: boolean
  ) => Promise<void>;
}) {
  void generateAiChatTitle({
    baseUrl: opts.aiSettings.baseUrl,
    apiKey: opts.aiSettings.apiKey,
    providerMode: opts.aiSettings.providerMode,
    model: opts.targetModel,
    userMessage: opts.firstUserText,
    assistantMessage: opts.finalAssistantText,
  }).then((smartTitle) => {
    if (
      !smartTitle ||
      opts.manuallyRenamedChatIdsRef.current.has(opts.chat.id)
    ) {
      return;
    }
    void opts.onUpdateChat(
      opts.chat.id,
      smartTitle,
      opts.targetModel,
      opts.chat.systemPrompt,
      opts.genParams,
      opts.chat.pinned
    );
  });
}
