import type { AtelierModule } from "../../core/types";
import { AiChatPane } from "./AiChatPane";

export const aiModule: AtelierModule = {
  id: "ai",
  code: "PLG.13",
  order: 13,
  category: "studio",
  name: "AI Chat",
  jpName: "人工知能",
  enabled: true,
  tab: {
    title: "AI Chat",
    jpTitle: "人工知能",
    titleKey: "aiTitle",
    icon: "sparkles",
    singleton: true,
  },
  sidebar: {
    section: "pillars",
    label: "AI Chat",
    jpLabel: "人工知能",
    labelKey: "aiTitle",
    icon: "sparkles",
    order: 10,
  },
  renderPane: ({ ctx, isActive }) => {
    const s = ctx.shell;
    if (!ctx.activeWorkspace || !s) return null;
    return (
      <AiChatPane
        t={ctx.t}
        locale={ctx.locale}
        bilingual={ctx.bilingual}
        aiSettings={s.aiSettings}
        workspaceId={ctx.activeWorkspace.id}
        workspaceName={ctx.activeWorkspace.name}
        activeRelDir={ctx.activeRelDir}
        chats={s.aiChats}
        activeChatId={s.activeAiChatId}
        workspaceItems={ctx.items}
        onWorkspaceMutated={() => void ctx.refreshWorkspace()}
        onStreamingChange={s.setAiChatStreaming}
        onSelectChat={s.setActiveAiChatId}
        onCreateChat={s.createNewAiChat}
        onUpdateChat={s.saveAiChat}
        onDeleteChat={s.removeAiChat}
        onRefreshChats={s.refreshAiChats}
        onSaveToNote={async (title, content) => {
          await ctx.addQuickNote(title, content);
        }}
        onExportChatToWorkspace={s.exportAiChatToWorkspace}
        onSaveDefaults={s.updateAiSettingsPersisted}
        onOpenAiSettings={() => s.openSettings("ai")}
        onOpenWorkspaceFile={ctx.openWorkspaceRelPath}
        onLocateWorkspaceFile={s.locateWorkspaceRelPath}
        onRevealWorkspaceFile={s.revealWorkspaceRelPath}
        isActive={isActive}
        onFocusAiTab={(chatId) => ctx.openAi(chatId)}
      />
    );
  },
  docs: {
    summary: "Local Ollama & OpenAI-compatible AI assistant with live streaming, thinking traces, file/image attachments, and personalization.",
    capabilities: [
      "Native Ollama streaming with thinking traces, vision, and Qwen 3.5 presets",
      "Attach workspace files or images, save replies to Notes, or export .md transcripts",
      "Automatic background chat title summarization and user personalization",
    ],
    shortcuts: ["Ctrl+Shift+A"],
    aiContext: "Built-in streaming AI chat (Ollama & OpenAI-compatible) with thinking traces, file/image attachments, and Notes/Markdown export.",
  },
  quickActions: [
    {
      id: "open-ai-chat",
      moduleId: "ai",
      labelKey: "aiQuickActionLabel",
      descriptionKey: "aiQuickActionDesc",
      shortcut: "Ctrl+Shift+A",
      icon: "sparkles",
      accent: false,
      order: 15,
    },
  ],
  onQuickAction: (action, ctx) => {
    if (action.id === "open-ai-chat") {
      ctx.openAi();
    }
  },
  onKeyDown: (e, inInput, ctx) => {
    if (
      !inInput &&
      (e.ctrlKey || e.metaKey) &&
      e.shiftKey &&
      !e.altKey &&
      e.key.toLowerCase() === "a"
    ) {
      e.preventDefault();
      ctx.openAi();
      return true;
    }
    return false;
  },
};
