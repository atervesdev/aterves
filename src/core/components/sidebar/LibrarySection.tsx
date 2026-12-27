import { useState } from "react";
import {
  FileText,
  Film,
  Folder,
  Image as ImageIcon,
  Music,
  Plus,
} from "lucide-react";
import type { Dictionary } from "../../i18n";
import type { DragState, LibraryBucket, LibraryCounts } from "../../types";
import { Button, Input, Modal } from "../../ui";
import {
  filterCustomLibraryFolders,
  findDuplicateLibraryFolder,
} from "./sidebarStorage";
import type { LibraryNavItem } from "./types";

export function buildLibraryNavItems({
  t,
  activeLibraryBucket,
  libraryCounts,
  libraryFolders,
  onOpenLibraryBucket,
}: {
  t: Dictionary;
  activeLibraryBucket: LibraryBucket | null;
  libraryCounts: LibraryCounts;
  libraryFolders: string[];
  onOpenLibraryBucket: (bucket: LibraryBucket) => void;
}): LibraryNavItem[] {
  return [
    {
      key: "library-documents",
      bucket: "documents",
      active: activeLibraryBucket === "documents",
      count: libraryCounts.documents,
      label: t.libraryDocuments,
      onClick: () => onOpenLibraryBucket("documents"),
      icon: FileText,
    },
    {
      key: "library-pictures",
      bucket: "pictures",
      active: activeLibraryBucket === "pictures",
      count: libraryCounts.pictures,
      label: t.libraryPictures,
      onClick: () => onOpenLibraryBucket("pictures"),
      icon: ImageIcon,
    },
    {
      key: "library-audio",
      bucket: "audio",
      active: activeLibraryBucket === "audio",
      count: libraryCounts.audio,
      label: t.libraryAudio,
      onClick: () => onOpenLibraryBucket("audio"),
      icon: Music,
    },
    {
      key: "library-videos",
      bucket: "videos",
      active: activeLibraryBucket === "videos",
      count: libraryCounts.videos,
      label: t.libraryVideos,
      onClick: () => onOpenLibraryBucket("videos"),
      icon: Film,
    },
    ...filterCustomLibraryFolders(libraryFolders).map((name) => ({
      key: `library-${name}`,
      bucket: name,
      active: activeLibraryBucket === name,
      count: libraryCounts[name] ?? 0,
      label: name,
      onClick: () => onOpenLibraryBucket(name),
      icon: Folder,
    })),
  ];
}

interface LibrarySectionProps {
  t: Dictionary;
  bilingual: boolean;
  libraryItems: LibraryNavItem[];
  dragState: DragState | null;
  collapsed: boolean;
  onOpenNewLibraryModal: () => void;
}

export function LibrarySection({
  t,
  bilingual,
  libraryItems,
  dragState,
  collapsed,
  onOpenNewLibraryModal,
}: LibrarySectionProps) {
  return (
    <div
      className="pt-2.5 border-t space-y-0.5"
      style={{ borderColor: "var(--rule)" }}
    >
      <div className="px-2 pb-1 flex items-center justify-between gap-2">
        <div className="flex items-baseline gap-1.5 min-w-0">
          <span
            className="font-mono-tech text-[9.5px] uppercase tracking-[0.16em]"
            style={{ color: "var(--ink-faint)" }}
          >
            {t.sidebarLibrary}
          </span>
          {bilingual && t.sidebarLibrary !== "書庫" && (
            <span
              className="font-jp-display text-[9px] font-extralight tracking-[0.12em] truncate"
              style={{ color: "var(--ink-faint)", opacity: 0.75 }}
            >
              書庫
            </span>
          )}
        </div>
        <button
          type="button"
          title="Add Library folder"
          onClick={onOpenNewLibraryModal}
          className="w-5 h-5 rounded hover:bg-[var(--bg-hover)] flex items-center justify-center"
          style={{ color: "var(--ink-muted)" }}
        >
          <Plus className="w-3 h-3" />
        </button>
      </div>

      {libraryItems.map((item) => {
        const Icon = item.icon;
        const isDropTarget =
          dragState?.dropKind === "library" &&
          dragState.dropRelDir === item.bucket;
        return (
          <button
            key={item.key}
            type="button"
            data-drop-kind={!collapsed ? "library" : undefined}
            data-drop-rel={!collapsed ? item.bucket : undefined}
            onClick={item.onClick}
            className="w-full px-2.5 h-8 rounded-[2px] flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
            style={{
              backgroundColor: isDropTarget
                ? "var(--accent-soft)"
                : item.active
                ? "var(--bg-active)"
                : "transparent",
              color: isDropTarget
                ? "var(--accent)"
                : item.active
                ? "var(--ink-primary)"
                : "var(--ink-muted)",
              outline: isDropTarget ? "1px solid var(--accent)" : "none",
            }}
          >
            <span className="flex items-center gap-2 min-w-0">
              <Icon
                className="w-3.5 h-3.5 stroke-[1.25] shrink-0"
                style={{ color: "var(--accent)" }}
              />
              <span
                className="aterves-control text-[11.5px] truncate"
                style={{
                  fontWeight: item.active || isDropTarget ? 500 : 300,
                }}
              >
                {item.label}
              </span>
            </span>

            {item.count > 0 && (
              <span
                className="font-mono-tech text-[10px] shrink-0"
                style={{
                  color: isDropTarget ? "var(--accent)" : "var(--ink-faint)",
                }}
              >
                {String(item.count).padStart(2, "0")}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

interface NewLibraryFolderModalProps {
  t: Dictionary;
  libraryFolders: string[];
  onAddLibraryFolder: (name: string) => Promise<string>;
  onClose: () => void;
}

export function NewLibraryFolderModal({
  t,
  libraryFolders,
  onAddLibraryFolder,
  onClose,
}: NewLibraryFolderModalProps) {
  const [newLibraryName, setNewLibraryName] = useState("");
  const [creatingLibrary, setCreatingLibrary] = useState(false);
  const [libraryCreateError, setLibraryCreateError] = useState<string | null>(null);

  const trimmedLibraryName = newLibraryName.trim();
  const duplicateLibraryMatch = findDuplicateLibraryFolder(
    trimmedLibraryName,
    libraryFolders
  );

  const createLibraryFolder = async () => {
    const name = trimmedLibraryName;
    if (!name || creatingLibrary) return;
    if (duplicateLibraryMatch) {
      setLibraryCreateError(
        `A Library folder named "${duplicateLibraryMatch}" already exists.`
      );
      return;
    }
    setCreatingLibrary(true);
    setLibraryCreateError(null);
    try {
      await onAddLibraryFolder(name);
      onClose();
    } catch (error) {
      setLibraryCreateError(error instanceof Error ? error.message : String(error));
    } finally {
      setCreatingLibrary(false);
    }
  };

  return (
    <Modal
      title="New Library folder"
      size="sm"
      onClose={() => !creatingLibrary && onClose()}
    >
      <form
        className="p-4 space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          void createLibraryFolder();
        }}
      >
        <Input
          autoFocus
          value={newLibraryName}
          onChange={(event) => {
            setNewLibraryName(event.target.value);
            if (libraryCreateError) setLibraryCreateError(null);
          }}
          placeholder="Folder name"
          aria-label="Library folder name"
        />
        {(duplicateLibraryMatch || libraryCreateError) && (
          <p
            className="text-xs px-2.5 py-1.5 border rounded-[2px]"
            style={{
              color: "var(--accent)",
              borderColor: "var(--accent)",
              backgroundColor: "var(--accent-soft)",
            }}
          >
            {duplicateLibraryMatch
              ? `A Library folder named "${duplicateLibraryMatch}" already exists.`
              : libraryCreateError}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" type="button" onClick={onClose}>
            {t.newFileCancel}
          </Button>
          <Button
            variant="primary"
            type="submit"
            disabled={
              !trimmedLibraryName || Boolean(duplicateLibraryMatch) || creatingLibrary
            }
          >
            {creatingLibrary ? "Creating…" : "Create folder"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
