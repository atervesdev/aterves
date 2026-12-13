import { isTauriRuntime, tauriInvoke } from "../../core/ipc";

export interface TextFilePayload {
  path: string;
  name: string;
  ext: string;
  content: string;
  sizeBytes: number;
}

const MOCK_CONTENT: Record<string, string> = {
  py: `import subprocess
from pathlib import Path

def calc_video_bitrate(target_mb: float, duration_sec: float) -> int:
    """Two-pass bitrate calculator for Atelier media workflows."""
    total_bits = target_mb * 8 * 1024 * 1024
    audio_bps = 128_000
    return max(int((total_bits / duration_sec) - audio_bps), 250_000)

if __name__ == "__main__":
    print(calc_video_bitrate(8.0, 42.8))
`,
  csv: `ID,Title,Format,Duration,Status,Notes
01,Rain Alley Reel,MP4,00:42.8,RAW,"Handheld 24fps, outside quiet bar"
02,Shibuya Spread 04,PNG,—,FINAL,Print-ready 300dpi master
03,Midnight Matchstick,WAV,03:18.4,MIXED,Stem bounce at 48kHz / 24-bit
04,Cover Typography,SVG,—,DRAFT,"Monospace craft, ember accent"
`,
};

export async function readTextFile(path: string, fallbackName = "untitled.txt"): Promise<TextFilePayload> {
  if (!isTauriRuntime()) {
    const ext = fallbackName.split(".").pop()?.toLowerCase() ?? "txt";
    const content = MOCK_CONTENT[ext] ?? "";
    return {
      path,
      name: fallbackName,
      ext,
      content,
      sizeBytes: content.length,
    };
  }
  return tauriInvoke<TextFilePayload>("read_text_file", { path });
}

export async function writeTextFile(path: string, content: string): Promise<number> {
  if (!isTauriRuntime()) {
    return content.length;
  }
  return tauriInvoke<number>("write_text_file", { path, content });
}
