import { isTauriRuntime, tauriInvoke } from "../../core/ipc";

export interface PdfTextResult {
  pageCount: number;
  text: string;
  pages: string[];
}

export interface PdfOperationResult {
  outputPath: string;
  pageCount: number;
  sizeBytes: number;
}

export async function readPdfBase64(path: string): Promise<string> {
  if (!isTauriRuntime()) throw new Error("PDF reading requires Tauri runtime");
  return tauriInvoke<string>("read_pdf_base64", { path });
}

export async function extractPdfText(path: string): Promise<PdfTextResult> {
  if (!isTauriRuntime()) {
    return { pageCount: 0, text: "", pages: [] };
  }
  return tauriInvoke<PdfTextResult>("extract_pdf_text", { path });
}

export async function extractPdfPages(
  sourcePath: string,
  pagesSpec: string,
  outputName?: string
): Promise<PdfOperationResult> {
  return tauriInvoke<PdfOperationResult>("extract_pdf_pages", {
    sourcePath,
    pagesSpec,
    outputName: outputName?.trim() || null,
  });
}

export async function mergePdfFiles(
  sourcePaths: string[],
  outputDir?: string,
  outputName?: string
): Promise<PdfOperationResult> {
  return tauriInvoke<PdfOperationResult>("merge_pdf_files", {
    sourcePaths,
    outputDir: outputDir?.trim() || null,
    outputName: outputName?.trim() || null,
  });
}
