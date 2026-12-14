import type { AtelierModule } from "../../core/types";
import { QuickNoteModal } from "./QuickNoteModal";

export const QUICK_NOTE_MODAL_ID = "notes:quick-note";

interface QuickNotePayload {
  title?: string;
  content?: string;
}

export const notesModule: AtelierModule = {
  id: "notes",
  code: "MOD.10",
  order: 10,
  category: "studio",
  name: "Notes",
  jpName: "ノート",
  enabled: true,
  docs: {
    summary: "Workspace-scoped Markdown scratchpad and notes library with pinning, quick capture, and .md export.",
    capabilities: [
      "Create, pin, search, and edit Markdown notes per workspace",
      "Quick Note capture modal from anywhere via Alt+N",
      "Export any note as a Markdown file into the workspace",
    ],
    shortcuts: ["Alt+N"],
    aiContext: "Per-workspace Markdown notes library with pinning, Alt+N quick capture, and export to workspace files.",
  },
  contextActions: [],
  quickActions: [
    {
      id: "add-quick-note",
      moduleId: "notes",
      labelKey: "notesQuickAdd",
      descriptionKey: "notesQuickAddDesc",
      shortcut: "alt+n",
      icon: "note",
      accent: true,
      order: 10,
    },
  ],
  onQuickAction: (action, ctx) => {
    if (action.id === "add-quick-note") {
      ctx.openModal(QUICK_NOTE_MODAL_ID);
    }
  },
  onKeyDown: (e, inInput, ctx) => {
    if (
      !inInput &&
      e.altKey &&
      !e.ctrlKey &&
      !e.shiftKey &&
      !e.metaKey &&
      !ctx.activeModal &&
      (e.code === "KeyN" || e.key.toLowerCase() === "n")
    ) {
      if (ctx.screen === "workspace" && ctx.activeWorkspaceId) {
        e.preventDefault();
        ctx.openModal(QUICK_NOTE_MODAL_ID);
        return true;
      }
    }
    return false;
  },
  renderModal: (ctx) => {
    if (ctx.activeModal?.id !== QUICK_NOTE_MODAL_ID) return null;
    const payload = (ctx.activeModal.payload ?? {}) as QuickNotePayload;

    return (
      <QuickNoteModal
        t={ctx.t}
        initialTitle={payload.title}
        initialContent={payload.content}
        onClose={ctx.closeModal}
        onSave={async (title, content, openAfter) => {
          const created = await ctx.addQuickNote(title, content);
          if (openAfter) {
            ctx.openNotes(created?.id ?? null);
          }
        }}
      />
    );
  },
};
