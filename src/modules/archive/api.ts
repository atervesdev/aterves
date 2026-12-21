import { tauriInvoke } from "../../core/ipc";

export interface ArchiveEntryDto {
  path: string;
  name: string;
  isDir: boolean;
  sizeBytes: number;
  compressedBytes: number;
  modified: string;
}

export interface ArchiveInspectResult {
  format: string;
  archivePath: string;
  archiveSizeBytes: number;
  totalEntries: number;
  totalUncompressedBytes: number;
  entries: ArchiveEntryDto[];
}

export interface ArchiveExtractResult {
  destDir: string;
  extractedCount: number;
}

export interface ArchiveCompressResult {
  zipPath: string;
  fileCount: number;
  sizeBytes: number;
}

export function isArchiveFileName(name: string, ext: string): boolean {
  const lowerName = name.toLowerCase();
  const lowerExt = ext.toLowerCase();
  return (
    lowerExt === "zip" ||
    lowerExt === "tar" ||
    lowerExt === "tgz" ||
    lowerExt === "rar" ||
    lowerName.endsWith(".tar.gz")
  );
}

export async function inspectArchive(path: string): Promise<ArchiveInspectResult> {
  return tauriInvoke<ArchiveInspectResult>("inspect_archive", { path });
}

export async function extractArchive(
  path: string,
  destDir?: string,
  selectedEntries?: string[],
  createSubfolder = true
): Promise<ArchiveExtractResult> {
  return tauriInvoke<ArchiveExtractResult>("extract_archive", {
    path,
    destDir: destDir ?? null,
    selectedEntries: selectedEntries && selectedEntries.length > 0 ? selectedEntries : null,
    createSubfolder,
  });
}

export async function compressToZip(
  sourcePaths: string[],
  destDir?: string,
  archiveName?: string
): Promise<ArchiveCompressResult> {
  return tauriInvoke<ArchiveCompressResult>("compress_to_zip", {
    sourcePaths,
    destDir: destDir ?? null,
    archiveName: archiveName?.trim() || null,
  });
}
