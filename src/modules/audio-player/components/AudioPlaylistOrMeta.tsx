import { ListMusic } from "lucide-react";
import type { WorkspaceItem } from "../../../core/types";
import { loadAudioTrack } from "../store";

interface AudioPlaylistOrMetaProps {
  item: WorkspaceItem;
  siblingAudios: WorkspaceItem[];
  onSelectAudio: (item: WorkspaceItem) => void;
}

export function AudioPlaylistOrMeta({
  item,
  siblingAudios,
  onSelectAudio,
}: AudioPlaylistOrMetaProps) {
  if (siblingAudios.length <= 1) return null;

  return (
    <aside
      className="w-[240px] shrink-0 border-l flex flex-col min-h-0"
      style={{
        borderColor: "var(--rule)",
        backgroundColor: "var(--bg-surface)",
      }}
    >
      <div
        className="h-9 px-3 border-b flex items-center justify-between font-mono-tech text-[9.5px] tracking-[0.14em]"
        style={{ borderColor: "var(--rule)", color: "var(--ink-faint)" }}
      >
        <span className="flex items-center gap-1.5">
          <ListMusic className="w-3 h-3 stroke-[1.4]" />
          FOLDER QUEUE
        </span>
        <span>{siblingAudios.length}</span>
      </div>
      <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
        {siblingAudios.map((track, idx) => {
          const active = track.id === item.id;
          return (
            <button
              key={track.id}
              type="button"
              onClick={() => {
                loadAudioTrack(track, siblingAudios, true);
                onSelectAudio(track);
              }}
              className="w-full px-2 py-1.5 rounded-[2px] text-left flex items-center gap-2 hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{
                backgroundColor: active ? "var(--bg-active)" : "transparent",
                color: active ? "var(--ink-primary)" : "var(--ink-secondary)",
              }}
            >
              <span
                className="font-mono-tech text-[9.5px] w-4 shrink-0"
                style={{ color: active ? "var(--accent)" : "var(--ink-faint)" }}
              >
                {String(idx + 1).padStart(2, "0")}
              </span>
              <span className="text-[11.5px] truncate flex-1">{track.name}</span>
            </button>
          );
        })}
      </div>
    </aside>
  );
}
