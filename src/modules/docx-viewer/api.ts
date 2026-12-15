import { isTauriRuntime, tauriInvoke } from "../../core/ipc";

export interface DocxMetadata {
  title?: string | null;
  creator?: string | null;
  lastModifiedBy?: string | null;
  subject?: string | null;
  description?: string | null;
  created?: string | null;
  modified?: string | null;
  pages?: number | null;
  application?: string | null;
}

export interface DocxInfo {
  text: string;
  paragraphs: string[];
  wordCount: number;
  charCount: number;
  paragraphCount: number;
  metadata: DocxMetadata;
}

export async function readDocxBase64(path: string): Promise<string> {
  if (!isTauriRuntime()) {
    throw new Error("DOCX reading requires Tauri runtime");
  }
  return tauriInvoke<string>("read_docx_base64", { path });
}

export async function extractDocxInfo(path: string): Promise<DocxInfo> {
  if (!isTauriRuntime()) {
    return {
      text: "",
      paragraphs: [],
      wordCount: 0,
      charCount: 0,
      paragraphCount: 0,
      metadata: {},
    };
  }
  return tauriInvoke<DocxInfo>("extract_docx_info", { path });
}
