import { useCallback, useMemo, useRef, useState } from "react";
import type { Dictionary, Locale } from "../../core/i18n";
import type { WorkspaceItem } from "../../core/types";
import { readWorkspaceFilePreview } from "../explorer/api";
import { AiComposer } from "./components/AiComposer";
import { AiMessageList } from "./components/AiMessageList";
import { AiThreadSidebar } from "./components/AiThreadSidebar";
import { AiTopBar } from "./components/AiTopBar";
import { IMAGE_EXTS } from "./formatters";
import { useAiStreamSession } from "./hooks/useAiStreamSession";
import type {
  AiAttachment,
  AiChatDto,
  AiGenParams,
  AiSettingsConfig,
} from "./types";

export interface AiChatPaneProps {
  t: Dictionary;
  locale: Locale;
  bilingual: boolean;
  aiSettings: AiSettingsConfig;
  workspaceId: string;
  workspaceName: string;
  activeRelDir: string;
  chats: AiChatDto[];
  activeChatId: string | null;
  workspaceItems: WorkspaceItem[];
  onWorkspaceMutated: () => void;
  onStreamingChange?: (streaming: boolean) => void;
  onSelectChat: (id: string | null) => void;
  onCreateChat: (
    title?: string,
    model?: string,
    systemPrompt?: string,
    params?: AiGenParams
  ) => Promise<AiChatDto | null>;
  onUpdateChat: (
    id: string,
    title: string,
    model: string,
    systemPrompt: string,
    params: AiGenParams,
    pinned: boolean
  ) => Promise<void>;
  onDeleteChat: (id: string) => Promise<void>;
  onRefreshChats: () => Promise<void>;
  onSaveToNote: (title: string, content: string) => Promise<void>;
  onExportChatToWorkspace: (title: string, markdown: string) => Promise<void>;
  onSaveDefaults: (patch: Partial<AiSettingsConfig>) => void;
  onOpenAiSettings: () => void;
  onOpenWorkspaceFile?: (relPath: string) => void;
  onLocateWorkspaceFile?: (relPath: string) => void;
  onRevealWorkspaceFile?: (relPath: string) => void;
  isActive?: boolean;
  onFocusAiTab?: (chatId: string) => void;
}

export function AiChatPane({
  t,
  aiSettings,
  workspaceId,
  workspaceName,
  activeRelDir,
  chats,
  activeChatId,
  workspaceItems,
  onWorkspaceMutated,
  onStreamingChange,
  onSelectChat,
  onCreateChat,
  onUpdateChat,
  onDeleteChat,
  onRefreshChats,
  onSaveToNote,
  onExportChatToWorkspace,
  onSaveDefaults,
  onOpenAiSettings,
  onOpenWorkspaceFile,
  onLocateWorkspaceFile,
  onRevealWorkspaceFile,
  isActive = true,
  onFocusAiTab,
}: AiChatPaneProps) {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [draft, setDraft] = useState("");
  const [attachments, setAttachments] = useState<AiAttachment[]>([]);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const stickToBottomRef = useRef(true);

  const activeChat = useMemo(() => {
    if (!activeChatId) return null;
    return chats.find((c) => c.id === activeChatId) ?? null;
  }, [activeChatId, chats]);

  const session = useAiStreamSession({
    aiSettings,
    workspaceId,
    workspaceName,
    activeRelDir,
    activeChat,
    isActive,
    onWorkspaceMutated,
    onStreamingChange,
    onSelectChat,
    onCreateChat,
    onUpdateChat,
    onRefreshChats,
    onExportChatToWorkspace,
    onSaveDefaults,
    onOpenAiSettings,
    onFocusAiTab,
  });

  const handleCreateNewChat = useCallback(() => {
    void session.handleNewChat(() => {
      setDraft("");
      setAttachments([]);
      window.setTimeout(() => composerRef.current?.focus(), 40);
    });
  }, [session.handleNewChat]);

  const handleSendMessage = useCallback(
    (explicitText?: string) => {
      stickToBottomRef.current = true;
      const text = explicitText ?? draft;
      void session.handleSend(text, attachments, () => {
        setDraft("");
        setAttachments([]);
      });
    },
    [draft, attachments, session.handleSend]
  );

  const handleAttachWorkspaceFile = useCallback(
    (relPath: string) => {
      void (async () => {
        try {
          const preview = await readWorkspaceFilePreview(
            workspaceId,
            relPath,
            512
          );
          const ext = preview.ext.toLowerCase();
          const kind: "image" | "file" =
            preview.category === "image" || IMAGE_EXTS.has(ext)
              ? "image"
              : "file";
          setAttachments((prev) =>
            prev.some((a) => a.path === preview.path)
              ? prev
              : [...prev, { kind, name: preview.name, path: preview.path }]
          );
          composerRef.current?.focus();
        } catch (err) {
          console.error("Failed to attach workspace file:", err);
        }
      })();
    },
    [workspaceId]
  );

  const params = aiSettings.defaultParams;

  return (
    <section
      className="ai-chat-readable flex-1 min-w-0 flex overflow-hidden"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      <AiThreadSidebar
        open={sidebarOpen}
        t={t}
        chats={chats}
        activeChatId={activeChat?.id ?? null}
        aiSettings={aiSettings}
        modelsOk={session.modelsOk}
        modelCount={session.models.length}
        streaming={session.streaming}
        onNewChat={handleCreateNewChat}
        onSelectChat={onSelectChat}
        onUpdateChat={onUpdateChat}
        onDeleteChat={onDeleteChat}
        onStopStream={session.handleStopStream}
        onOpenAiSettings={onOpenAiSettings}
        onMarkManuallyRenamed={session.markChatManuallyRenamed}
      />

      <div className="flex-1 min-w-0 flex flex-col overflow-hidden relative">
        <AiTopBar
          sidebarOpen={sidebarOpen}
          onToggleSidebar={() => setSidebarOpen((v) => !v)}
          chatModel={session.chatModel}
          modelChoices={session.modelChoices}
          loadingModels={session.loadingModels}
          streaming={session.streaming}
          params={params}
          toolsEnabled={session.toolsEnabled}
          enabledTools={aiSettings.enabledTools}
          modelCaps={session.modelCaps}
          canExport={Boolean(activeChat && session.messages.length > 0)}
          exported={session.exported}
          onModelChange={session.handleModelChange}
          onRefreshModels={() => void session.refreshModels()}
          onToggleThink={() =>
            onSaveDefaults({
              defaultParams: { ...params, think: !params.think },
            })
          }
          onToggleTools={session.handleToggleTools}
          onExportChat={() => void session.handleExportChat()}
          onOpenAiSettings={onOpenAiSettings}
        />

        <AiMessageList
          t={t}
          aiSettings={aiSettings}
          activeChat={activeChat}
          chatModel={session.chatModel}
          modelsOk={session.modelsOk}
          messages={session.messages}
          loadingMessages={session.loadingMessages}
          lastAssistantMsgId={session.lastAssistantMsgId}
          streaming={session.streaming}
          streamingContent={session.streamingContent}
          streamingReasoning={session.streamingReasoning}
          activeToolStatus={session.activeToolStatus}
          streamError={session.streamError}
          stickToBottomRef={stickToBottomRef}
          onDismissError={() => session.setStreamError(null)}
          onRetryLast={() => void session.handleRetryLast()}
          onSendStarterPrompt={(prompt) => handleSendMessage(prompt)}
          onOpenAiSettings={onOpenAiSettings}
          onSaveEditMessage={session.handleSaveEditMessage}
          onRegenerate={(msg) => void session.handleRegenerate(msg)}
          onDeleteMessage={(msg) => void session.handleDeleteMessage(msg)}
          onSaveToNote={onSaveToNote}
          onOpenWorkspaceFile={onOpenWorkspaceFile}
          onLocateWorkspaceFile={onLocateWorkspaceFile}
          onRevealWorkspaceFile={onRevealWorkspaceFile}
          onAttachWorkspaceFile={handleAttachWorkspaceFile}
        />

        <AiComposer
          t={t}
          composerRef={composerRef}
          draft={draft}
          onChangeDraft={setDraft}
          attachments={attachments}
          setAttachments={setAttachments}
          workspaceItems={workspaceItems}
          providerMode={aiSettings.providerMode}
          params={params}
          streaming={session.streaming}
          onSend={() => handleSendMessage()}
          onStopStream={session.handleStopStream}
          onOpenAiSettings={onOpenAiSettings}
        />
      </div>
    </section>
  );
}
