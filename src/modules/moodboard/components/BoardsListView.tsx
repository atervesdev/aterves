import { useState } from "react";
import { Check, Flame, Pencil, Plus, Trash2 } from "lucide-react";
import type { Dictionary } from "../../../core/i18n";
import type { MoodboardEntry } from "../../../core/types";
import { useMultiSelect } from "../../../core/hooks/useMultiSelect";
import { Button, Input, Modal } from "../../../core/ui";
import { ZineEmptyArt, ZineKanjiStamp } from "../../../core/components/ZineArt";

interface BoardsListViewProps {
  t: Dictionary;
  bilingual: boolean;
  subLabel: string;
  boards: MoodboardEntry[];
  onSelectBoard: (boardId: string) => void;
  onCreateBoard: (name?: string) => Promise<void>;
  onRenameBoard: (boardId: string, name: string) => Promise<void>;
  onDeleteBoard: (boardId: string) => Promise<void>;
}

export function BoardsListView({
  t,
  bilingual,
  subLabel,
  boards,
  onSelectBoard,
  onCreateBoard,
  onRenameBoard,
  onDeleteBoard,
}: BoardsListViewProps) {
  const [confirmDeleteListId, setConfirmDeleteListId] = useState<string | null>(null);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [newBoardName, setNewBoardName] = useState("");
  const [renamingListId, setRenamingListId] = useState<string | null>(null);
  const [listRenameDraft, setListRenameDraft] = useState("");
  const [confirmBatchDeleteBoards, setConfirmBatchDeleteBoards] = useState(false);
  const boardSelection = useMultiSelect<string>();

  const openCreateModal = () => {
    setNewBoardName("");
    setCreateModalOpen(true);
  };

  const submitCreateBoard = async () => {
    const trimmed = newBoardName.trim();
    if (!trimmed) return;
    setCreateModalOpen(false);
    setNewBoardName("");
    await onCreateBoard(trimmed);
  };

  const commitListRename = (boardId: string, originalName: string) => {
    const trimmed = listRenameDraft.trim();
    setRenamingListId(null);
    if (trimmed && trimmed !== originalName) {
      void onRenameBoard(boardId, trimmed);
    }
  };

  return (
    <section
      className="flex-1 flex flex-col min-w-0 select-none"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      <div
        className="h-[46px] shrink-0 border-b px-5 flex items-center justify-between gap-4"
        style={{ borderColor: "var(--rule)" }}
      >
        <div className="flex items-center gap-2.5">
          <span
            className="aterves-title text-[12px]"
            style={{ color: "var(--ink-primary)" }}
          >
            {t.moodboardTitle}
          </span>
          {bilingual && <ZineKanjiStamp kanji="画" label={subLabel} />}
          {boards.length > 0 && (
            <span
              className="font-mono-tech text-[10px]"
              style={{ color: "var(--ink-muted)" }}
            >
              · {String(boards.length).padStart(2, "0")}
            </span>
          )}
        </div>

        <button
          onClick={openCreateModal}
          className="aterves-btn aterves-btn-accent h-7 px-3 flex items-center gap-1.5 text-[11px] font-normal cursor-pointer"
          style={{
            backgroundColor: "var(--accent)",
            color: "var(--accent-ink)",
          }}
        >
          <Plus className="w-3 h-3 stroke-[1.5]" />
          <span>{t.moodboardNew}</span>
        </button>
      </div>

      {boards.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center p-10 gap-5">
          <ZineEmptyArt
            variant="moodboard"
            title={t.moodboardEmptyBoards}
            bilingual={bilingual}
          />
          <button
            onClick={openCreateModal}
            className="aterves-btn aterves-btn-accent h-8 px-4 flex items-center gap-2 text-[11.5px] font-normal cursor-pointer"
            style={{
              backgroundColor: "var(--accent)",
              color: "var(--accent-ink)",
            }}
          >
            <Plus className="w-3.5 h-3.5 stroke-[1.5]" />
            <span>{t.moodboardNew}</span>
          </button>
        </div>
      ) : (
        <div className="flex-1 flex flex-col overflow-hidden">
          {boardSelection.count > 0 && (
            <div
              className="px-5 py-2 border-b flex items-center justify-between gap-3 shrink-0"
              style={{
                borderColor: "var(--rule)",
                backgroundColor: "var(--accent-soft)",
              }}
            >
              <div className="flex items-center gap-2.5">
                <span
                  className="font-mono-tech text-[10.5px] font-medium"
                  style={{ color: "var(--accent)" }}
                >
                  {boardSelection.count} SELECTED
                </span>
                {boardSelection.count < boards.length && (
                  <button
                    type="button"
                    onClick={() => boardSelection.selectAll(boards.map((b) => b.id))}
                    className="font-mono-tech text-[10px] underline cursor-pointer"
                    style={{ color: "var(--ink-secondary)" }}
                  >
                    Select all ({boards.length})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    boardSelection.clearSelection();
                    setConfirmBatchDeleteBoards(false);
                  }}
                  className="font-mono-tech text-[10px] cursor-pointer"
                  style={{ color: "var(--ink-muted)" }}
                >
                  Clear
                </button>
              </div>

              {confirmBatchDeleteBoards ? (
                <button
                  type="button"
                  onClick={async () => {
                    for (const id of boardSelection.selectedKeys) {
                      await onDeleteBoard(id);
                    }
                    boardSelection.clearSelection();
                    setConfirmBatchDeleteBoards(false);
                  }}
                  onBlur={() => setConfirmBatchDeleteBoards(false)}
                  className="h-7 px-2.5 rounded-[2px] flex items-center gap-1.5 text-[11px] font-normal cursor-pointer"
                  style={{
                    backgroundColor: "var(--accent)",
                    color: "var(--accent-ink)",
                  }}
                >
                  <Trash2 className="w-3 h-3 stroke-[1.4]" />
                  <span>Confirm Delete ({boardSelection.count})</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmBatchDeleteBoards(true)}
                  className="h-7 px-2.5 rounded-[2px] border flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
                  style={{
                    borderColor: "var(--rule-strong)",
                    backgroundColor: "var(--bg-surface)",
                    color: "var(--ink-primary)",
                  }}
                >
                  <Trash2 className="w-3 h-3 stroke-[1.35]" />
                  <span>Delete ({boardSelection.count})</span>
                </button>
              )}
            </div>
          )}

          <div
            className="flex-1 overflow-y-auto p-5"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                boardSelection.clearSelection();
                setConfirmBatchDeleteBoards(false);
              }
            }}
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
              {boards.map((b) => {
                const confirming = confirmDeleteListId === b.id;
                const isRenaming = renamingListId === b.id;
                const isBoardSelected = boardSelection.isSelected(b.id);
                const orderedBoardIds = boards.map((x) => x.id);
                return (
                  <div
                    key={b.id}
                    onClick={(e) => {
                      if (isRenaming) return;
                      if (e.ctrlKey || e.metaKey || e.shiftKey) {
                        boardSelection.handleItemClick(b.id, orderedBoardIds, e);
                        return;
                      }
                      if (boardSelection.count > 0) {
                        boardSelection.clearSelection();
                        setConfirmBatchDeleteBoards(false);
                      }
                      onSelectBoard(b.id);
                    }}
                    className="group relative rounded-[3px] border p-4 flex flex-col justify-between min-h-[118px] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                    style={{
                      backgroundColor: isBoardSelected
                        ? "var(--bg-active)"
                        : "var(--bg-elevated)",
                      borderColor:
                        isRenaming || isBoardSelected
                          ? "var(--accent)"
                          : "var(--rule-strong)",
                    }}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        boardSelection.toggleKey(b.id);
                      }}
                      className={`absolute top-2.5 left-2.5 w-4 h-4 rounded-[2px] border flex items-center justify-center transition-opacity cursor-pointer ${
                        isBoardSelected
                          ? "opacity-100"
                          : "opacity-0 group-hover:opacity-85"
                      }`}
                      style={{
                        borderColor: isBoardSelected
                          ? "var(--accent)"
                          : "var(--rule-strong)",
                        backgroundColor: isBoardSelected
                          ? "var(--accent)"
                          : "var(--bg-surface)",
                        color: "var(--accent-ink)",
                      }}
                      aria-label={`Select ${b.name}`}
                    >
                      {isBoardSelected && <Check className="w-2.5 h-2.5 stroke-[2]" />}
                    </button>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        {isRenaming ? (
                          <input
                            autoFocus
                            value={listRenameDraft}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => setListRenameDraft(e.target.value)}
                            onBlur={() => commitListRename(b.id, b.name)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.stopPropagation();
                                commitListRename(b.id, b.name);
                              }
                              if (e.key === "Escape") {
                                e.stopPropagation();
                                setRenamingListId(null);
                              }
                            }}
                            className="w-full h-7 px-2 text-[13px] rounded-[2px] border outline-none select-text"
                            style={{
                              backgroundColor: "var(--bg-canvas)",
                              borderColor: "var(--accent)",
                              color: "var(--ink-primary)",
                            }}
                          />
                        ) : (
                          <div
                            className="text-[13.5px] font-normal truncate"
                            style={{ color: "var(--ink-primary)" }}
                          >
                            {b.name}
                          </div>
                        )}
                        <div
                          className="font-mono-tech text-[10px] mt-1"
                          style={{ color: "var(--ink-faint)" }}
                        >
                          {b.id}
                        </div>
                      </div>

                      {!isRenaming && (
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmDeleteListId(null);
                              setListRenameDraft(b.name);
                              setRenamingListId(b.id);
                            }}
                            className="w-6 h-6 rounded-[2px] flex items-center justify-center opacity-0 group-hover:opacity-100 hover:bg-[var(--bg-active)] transition-opacity cursor-pointer"
                            style={{ color: "var(--ink-muted)" }}
                            title={t.moodboardRename}
                          >
                            <Pencil className="w-3 h-3 stroke-[1.35]" />
                          </button>

                          {confirming ? (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setConfirmDeleteListId(null);
                                void onDeleteBoard(b.id);
                              }}
                              onBlur={() => setConfirmDeleteListId(null)}
                              className="h-6 px-2 rounded-[2px] flex items-center gap-1 text-[10px] font-normal cursor-pointer shrink-0"
                              style={{
                                backgroundColor: "var(--accent)",
                                color: "var(--accent-ink)",
                              }}
                            >
                              <Flame className="w-2.5 h-2.5 stroke-[1.5]" />
                              <span>{t.moodboardDeleteBoard}?</span>
                            </button>
                          ) : (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setConfirmDeleteListId(b.id);
                              }}
                              className="w-6 h-6 rounded-[2px] flex items-center justify-center opacity-0 group-hover:opacity-100 hover:bg-[var(--accent-soft)] transition-opacity cursor-pointer"
                              style={{ color: "var(--ink-faint)" }}
                              title={t.moodboardDeleteBoard}
                            >
                              <Trash2 className="w-3 h-3 stroke-[1.35]" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    <div
                      className="pt-3 mt-3 border-t flex items-center justify-between font-mono-tech text-[10px]"
                      style={{
                        borderColor: "var(--rule)",
                        color: "var(--ink-muted)",
                      }}
                    >
                      <span>
                        {String(b.itemCount).padStart(2, "0")} {t.itemsCount}
                      </span>
                      <span style={{ color: "var(--accent)" }}>OPEN →</span>
                    </div>
                  </div>
                );
              })}

              <button
                onClick={openCreateModal}
                className="rounded-[3px] border border-dashed p-4 flex flex-col items-center justify-center gap-2 min-h-[118px] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                style={{
                  borderColor: "var(--rule-strong)",
                  color: "var(--ink-muted)",
                }}
              >
                <Plus className="w-4 h-4 stroke-[1.35]" />
                <span className="text-[11.5px] font-light">{t.moodboardNew}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {createModalOpen && (
        <Modal
          title={t.moodboardNew}
          size="sm"
          onClose={() => setCreateModalOpen(false)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitCreateBoard();
            }}
            className="p-5 space-y-4"
          >
            <Input
              autoFocus
              type="text"
              value={newBoardName}
              onChange={(e) => setNewBoardName(e.target.value)}
              placeholder="e.g. Color References, UI Ideas..."
              className="select-text"
            />
            <div className="flex items-center justify-end gap-2">
              <Button variant="ghost" onClick={() => setCreateModalOpen(false)}>
                {t.newFileCancel}
              </Button>
              <Button
                type="submit"
                variant="accent"
                disabled={!newBoardName.trim()}
              >
                {t.newFileCreate}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}
