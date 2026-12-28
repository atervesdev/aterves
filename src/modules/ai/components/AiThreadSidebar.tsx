import { useMemo, useState } from "react";
import {
  MessageSquarePlus,
  Pencil,
  Pin,
  Search,
  Trash2,
  X,
} from "lucide-react";
import type { Dictionary } from "../../../core/i18n";
import { formatProviderLabel, formatTime } from "../formatters";
import {
  parseAiParams,
  type AiChatDto,
  type AiGenParams,
  type AiSettingsConfig,
} from "../types";

export interface AiThreadSidebarProps {
  open: boolean;
  t: Dictionary;
  chats: AiChatDto[];
  activeChatId: string | null;
  aiSettings: AiSettingsConfig;
  modelsOk: boolean | null;
  modelCount: number;
  streaming: boolean;
  onNewChat: () => void;
  onSelectChat: (id: string) => void;
  onUpdateChat: (
    id: string,
    title: string,
    model: string,
    systemPrompt: string,
    params: AiGenParams,
    pinned: boolean
  ) => Promise<void>;
  onDeleteChat: (id: string) => Promise<void>;
  onStopStream: () => void;
  onOpenAiSettings: () => void;
  onMarkManuallyRenamed: (chatId: string) => void;
}

export function AiThreadSidebar({
  open,
  t,
  chats,
  activeChatId,
  aiSettings,
  modelsOk,
  modelCount,
  streaming,
  onNewChat,
  onSelectChat,
  onUpdateChat,
  onDeleteChat,
  onStopStream,
  onOpenAiSettings,
  onMarkManuallyRenamed,
}: AiThreadSidebarProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [renamingChatId, setRenamingChatId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");

  const filteredChats = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return chats;
    return chats.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.lastPreview.toLowerCase().includes(q) ||
        c.model.toLowerCase().includes(q)
    );
  }, [chats, searchQuery]);

  const handleCommitRename = async (chat: AiChatDto) => {
    const next = renameDraft.trim();
    setRenamingChatId(null);
    if (!next || next === chat.title) return;
    onMarkManuallyRenamed(chat.id);
    await onUpdateChat(
      chat.id,
      next,
      chat.model,
      chat.systemPrompt,
      parseAiParams(chat.paramsJson, aiSettings.defaultParams),
      chat.pinned
    );
  };

  return (
    <aside
      aria-hidden={!open}
      inert={!open || undefined}
      className="aterves-sidebar-shell shrink-0 overflow-hidden"
      style={{ width: open ? 264 : 0 }}
    >
      <div
        className={`w-[264px] h-full border-r flex flex-col overflow-hidden select-none ${
          open
            ? "aterves-sidebar-layer-enter opacity-100 translate-x-0 pointer-events-auto"
            : "aterves-sidebar-layer opacity-0 -translate-x-3 pointer-events-none"
        }`}
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--chat-border)",
        }}
      >
        {/* Sidebar Header */}
        <div
          className="h-[52px] shrink-0 px-3.5 border-b flex items-center justify-between gap-2"
          style={{ borderColor: "var(--chat-border)" }}
        >
          <span
            className="text-[14px] font-semibold tracking-[-0.01em] truncate"
            style={{ color: "var(--chat-ink)" }}
          >
            {t.aiTitle}
          </span>

          <button
            type="button"
            onClick={onNewChat}
            className="h-8 px-2.5 rounded-lg border flex items-center gap-1.5 text-[12px] font-medium hover:opacity-90 cursor-pointer transition-colors shrink-0"
            style={{
              borderColor: "var(--accent)",
              backgroundColor: "var(--accent-soft)",
              color: "var(--accent)",
            }}
            title={t.aiNewChat}
          >
            <MessageSquarePlus className="w-3.5 h-3.5 stroke-[1.8]" />
            <span>{t.aiNewChat}</span>
          </button>
        </div>

        {/* Search Threads */}
        <div
          className="p-3 border-b"
          style={{ borderColor: "var(--chat-border)" }}
        >
          <div
            className="h-9 px-2.5 rounded-lg border flex items-center gap-2"
            style={{
              borderColor: "var(--chat-border-strong)",
              backgroundColor: "var(--bg-elevated)",
            }}
          >
            <Search
              className="w-3.5 h-3.5 stroke-[1.7] shrink-0"
              style={{ color: "var(--chat-ink-muted)" }}
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.aiSearchPlaceholder}
              className="flex-1 min-w-0 bg-transparent text-[12.5px] font-normal outline-none placeholder:text-[var(--chat-ink-muted)]"
              style={{ color: "var(--chat-ink)" }}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="w-5 h-5 flex items-center justify-center rounded-md hover:bg-[var(--bg-hover)] cursor-pointer"
                style={{ color: "var(--chat-ink-muted)" }}
                title="Clear search"
              >
                <X className="w-3.5 h-3.5 stroke-[1.7]" />
              </button>
            )}
          </div>
        </div>

        {/* Thread List */}
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {filteredChats.length === 0 ? (
            <div className="px-3 py-10 text-center">
              <div
                className="text-[12.5px] leading-relaxed"
                style={{ color: "var(--chat-ink-muted)" }}
              >
                {chats.length === 0 ? t.aiEmptyThreads : "No matching chats"}
              </div>
            </div>
          ) : (
            filteredChats.map((chat) => {
              const active = activeChatId === chat.id;
              const isRenaming = renamingChatId === chat.id;
              return (
                <div
                  key={chat.id}
                  onClick={() => {
                    if (!isRenaming && !streaming) onSelectChat(chat.id);
                  }}
                  className="group px-3 py-2.5 rounded-lg border transition-colors cursor-pointer hover:bg-[var(--bg-hover)]"
                  style={{
                    backgroundColor: active
                      ? "var(--bg-elevated)"
                      : "transparent",
                    borderColor: active
                      ? "var(--chat-border-strong)"
                      : "transparent",
                  }}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    {isRenaming ? (
                      <input
                        autoFocus
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        onBlur={() => void handleCommitRename(chat)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") void handleCommitRename(chat);
                          if (e.key === "Escape") setRenamingChatId(null);
                        }}
                        onClick={(e) => e.stopPropagation()}
                        className="flex-1 min-w-0 h-6 px-2 rounded-md border text-[12.5px] font-medium outline-none"
                        style={{
                          borderColor: "var(--accent)",
                          backgroundColor: "var(--bg-canvas)",
                          color: "var(--chat-ink)",
                        }}
                      />
                    ) : (
                      <div className="flex items-center gap-1.5 min-w-0">
                        {chat.pinned && (
                          <Pin
                            className="w-3 h-3 stroke-[1.8] shrink-0"
                            style={{ color: "var(--accent)" }}
                          />
                        )}
                        <span
                          className="text-[13px] leading-snug truncate"
                          style={{
                            color: active
                              ? "var(--chat-ink)"
                              : "var(--chat-ink-secondary)",
                            fontWeight: active ? 600 : 500,
                          }}
                        >
                          {chat.title}
                        </span>
                      </div>
                    )}

                    {!isRenaming && (
                      <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void onUpdateChat(
                              chat.id,
                              chat.title,
                              chat.model,
                              chat.systemPrompt,
                              parseAiParams(
                                chat.paramsJson,
                                aiSettings.defaultParams
                              ),
                              !chat.pinned
                            );
                          }}
                          className="w-6 h-6 flex items-center justify-center rounded-md hover:bg-[var(--bg-active)] cursor-pointer"
                          style={{
                            color: chat.pinned
                              ? "var(--accent)"
                              : "var(--chat-ink-muted)",
                          }}
                          title={chat.pinned ? "Unpin chat" : "Pin chat"}
                        >
                          <Pin className="w-3 h-3 stroke-[1.7]" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setRenamingChatId(chat.id);
                            setRenameDraft(chat.title);
                          }}
                          className="w-6 h-6 flex items-center justify-center rounded-md hover:bg-[var(--bg-active)] cursor-pointer"
                          style={{ color: "var(--chat-ink-muted)" }}
                          title="Rename chat"
                        >
                          <Pencil className="w-3 h-3 stroke-[1.7]" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (streaming && activeChatId === chat.id) {
                              onStopStream();
                            }
                            void onDeleteChat(chat.id);
                          }}
                          className="w-6 h-6 flex items-center justify-center rounded-md hover:bg-[var(--bg-active)] cursor-pointer"
                          style={{ color: "var(--chat-ink-muted)" }}
                          title="Delete chat"
                        >
                          <Trash2 className="w-3 h-3 stroke-[1.7]" />
                        </button>
                      </div>
                    )}
                  </div>

                  {chat.lastPreview && (
                    <div
                      className="text-[11.5px] leading-snug truncate mt-1"
                      style={{ color: "var(--chat-ink-muted)" }}
                    >
                      {chat.lastPreview.replace(/\s+/g, " ").trim()}
                    </div>
                  )}

                  <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px]">
                    <span
                      className="truncate"
                      style={{ color: "var(--chat-ink-muted)" }}
                    >
                      {chat.model || aiSettings.defaultModel}
                    </span>
                    <span
                      className="shrink-0 tabular-nums"
                      style={{ color: "var(--chat-ink-muted)" }}
                    >
                      {formatTime(chat.updatedAt)}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Bottom Connection Strip */}
        <div
          className="px-3.5 py-2.5 border-t flex items-center justify-between gap-2 text-[11.5px]"
          style={{ borderColor: "var(--chat-border)" }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{
                backgroundColor:
                  modelsOk === true
                    ? "var(--syn-string)"
                    : modelsOk === false
                      ? "var(--accent)"
                      : "var(--chat-ink-muted)",
              }}
            />
            <span
              className="truncate"
              style={{ color: "var(--chat-ink-secondary)" }}
            >
              {modelsOk === true
                ? `${formatProviderLabel(aiSettings.providerMode)} · ${modelCount} ${modelCount === 1 ? "model" : "models"}`
                : modelsOk === false
                  ? "Provider offline"
                  : "Checking…"}
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenAiSettings}
            className="text-[11.5px] font-medium hover:underline cursor-pointer shrink-0"
            style={{ color: "var(--chat-ink)" }}
          >
            Configure
          </button>
        </div>
      </div>
    </aside>
  );
}
