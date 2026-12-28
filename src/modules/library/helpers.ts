import type { FileConflictChoice } from "../../core/components/FileConflictModal";
import type { LibraryBucket } from "../../core/types";
import { libraryItemToWorkspaceItem } from "../../core/file-browser";

export { libraryItemToWorkspaceItem };

export interface PendingConflictPrompt {
  existingName: string;
  suggestedName: string;
  targetLabel?: string;
  remainingCount: number;
  resolve: (decision: { choice: FileConflictChoice; applyToAll: boolean } | null) => void;
}

export interface LibraryBucketMeta {
  title: string;
  jpLabel: string;
  hint: string;
}

export const BUCKET_META: Record<LibraryBucket, LibraryBucketMeta> = {
  documents: {
    title: "Documents",
    jpLabel: "文書",
    hint: "PDF, MARKDOWN, TEXT, CSV & OFFICE DOCUMENTS LIVE HERE",
  },
  pictures: {
    title: "Pictures",
    jpLabel: "画像",
    hint: "PNG, JPG, WEBP, GIF & SVG IMAGES LIVE HERE",
  },
  audio: {
    title: "Audio",
    jpLabel: "音声",
    hint: "MP3, WAV, FLAC, OGG & M4A AUDIO FILES LIVE HERE",
  },
  videos: {
    title: "Videos",
    jpLabel: "映像",
    hint: "MP4, MKV, MOV & WEBM VIDEO FILES LIVE HERE",
  },
};

export function getBucketMeta(bucket: LibraryBucket): LibraryBucketMeta {
  return (
    BUCKET_META[bucket as keyof typeof BUCKET_META] ?? {
      title: bucket,
      jpLabel: "",
      hint: `FILES IN ${bucket.toUpperCase()}`,
    }
  );
}

export function isCustomLibraryBucket(bucket: LibraryBucket): boolean {
  return !["documents", "pictures", "audio", "videos"].includes(bucket.toLowerCase());
}
