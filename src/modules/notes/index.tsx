import { useEffect, useState } from "react";
import type { AtervesModule, ModuleRuntimeContext } from "../../core/types";
import { NotesPane } from "./NotesPane";
import { QuickNoteModal } from "./QuickNoteModal";
import {
  bringStickyNoteToFront,
  closeStickyNote,
  getStickyNotes,
  spawnStickyNote,
  subscribeStickyNotes,
  updateStickyNoteBounds,
  type StickyNoteInstance,
  type StickyNotePayload,
} from "./stickyStore";

export const QUICK_NOTE_MODAL_ID = "notes:quick-note";
export { spawnStickyNote };

function StickyNotesLayer({ ctx }: { ctx: ModuleRuntimeContext }) {
  const [notes, setNotes] = useState<StickyNoteInstance[]>(() => getStickyNotes());

  useEffect(() => {
    return subscribeStickyNotes(setNotes);
  }, []);

  // Forward legacy openModal(QUICK_NOTE_MODAL_ID, payload) calls into multi-sticky store
  useEffect(() => {
    if (ctx.activeModal?.id === QUICK_NOTE_MODAL_ID) {
      const payload = (ctx.activeModal.payload ?? {}) as StickyNotePayload;
      ctx.closeModal();
      spawnStickyNote(payload);
    }
  }, [ctx.activeModal, ctx.closeModal]);

  if (notes.length === 0) return null;

  const maxZ = notes.reduce((m, n) => Math.max(m, n.zIndex), 0);

  return (
    <>
      {notes.map((inst) => (
        <QuickNoteModal
          key={inst.instanceId}
          t={ctx.t}
          instance={inst}
          isTopmost={inst.zIndex === maxZ}
          onFocus={() => bringStickyNoteToFront(inst.instanceId)}
          onMoveResize={(patch) => updateStickyNoteBounds(inst.instanceId, patch)}
          onClose={() => closeStickyNote(inst.instanceId)}
          onCreateNote={ctx.addQuickNote}
          onUpdateNote={ctx.saveNoteItem}
          onOpenInNotes={(noteId) => ctx.openNotes(noteId)}
        />
      ))}
    </>
  );
}

export const notesModule: AtervesModule = {
  id: "notes",
  code: "PLG.11",
  order: 11,
  category: "workspace",
  name: "Notes",
  jpName: "記録",
  enabled: true,
  tab: {
    title: "Notes",
    jpTitle: "記録",
    titleKey: "notesTitle",
    icon: "sticky-note",
    singleton: true,
  },
  sidebar: {
    section: "pillars",
    label: "Notes",
    jpLabel: "記録",
    labelKey: "notesTitle",
    icon: "sticky-note",
    order: 20,
  },
  renderPane: ({ ctx, isActive }) => {
    const s = ctx.shell;
    if (!ctx.activeWorkspace || !s) return null;
    return (
      <NotesPane
        t={ctx.t}
        locale={ctx.locale}
        bilingual={ctx.bilingual}
        workspaceName={ctx.activeWorkspace.name}
        activeRelDir={ctx.activeRelDir}
        notes={ctx.notes}
        activeNoteId={s.activeNoteId}
        onSelectNote={s.setActiveNoteId}
        onCreateNote={ctx.addQuickNote}
        onUpdateNote={ctx.saveNoteItem}
        onDeleteNote={s.removeNoteItem}
        onExportNoteToWorkspace={s.exportNoteToWorkspace}
        onOpenExportedItem={ctx.openInEditor}
        isActive={isActive}
      />
    );
  },
  docs: {
    summary:
      "Fast workspace-scoped Markdown notes with live preview, pinning, floating sticky notes, and export to .md.",
    capabilities: [
      "Per-workspace Markdown notes library with search and pinning",
      "Obsidian-style live preview and raw source toggle",
      "Multiple floating sticky notes from anywhere via Alt+N",
      "One-click export from Notes into workspace .md files",
    ],
    shortcuts: ["Alt+N"],
    aiContext:
      "Per-workspace Markdown notes library with pinning, Alt+N floating sticky notes, and export to workspace files.",
  },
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
  onQuickAction: (action) => {
    if (action.id === "add-quick-note") {
      spawnStickyNote();
    }
  },
  onKeyDown: (e, inInput, ctx) => {
    const targetEl = e.target as HTMLElement | null;
    const inStickyNote = Boolean(targetEl?.closest('[data-sticky-note="true"]'));

    if (
      (!inInput || inStickyNote) &&
      e.altKey &&
      !e.ctrlKey &&
      !e.shiftKey &&
      !e.metaKey &&
      !ctx.activeModal &&
      (e.code === "KeyN" || e.key.toLowerCase() === "n")
    ) {
      if (ctx.screen === "workspace" && ctx.activeWorkspaceId) {
        e.preventDefault();
        spawnStickyNote();
        return true;
      }
    }
    return false;
  },
  renderModal: (ctx) => <StickyNotesLayer ctx={ctx} />,
};
