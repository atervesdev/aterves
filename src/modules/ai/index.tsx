import type { AtelierModule } from "../../core/types";

export const aiModule: AtelierModule = {
  id: "ai",
  code: "MOD.13",
  order: 13,
  category: "studio",
  name: "AI Chat",
  jpName: "人工知能",
  enabled: true,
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
