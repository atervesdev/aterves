import { tauriInvoke } from "../../core/ipc";

export async function getVideoThumbnail(path: string): Promise<string> {
  return tauriInvoke<string>("get_video_thumbnail", { path });
}

export async function saveVideoFrame(
  sourcePath: string,
  timecodeLabel: string,
  dataBase64: string
): Promise<string> {
  return tauriInvoke<string>("save_video_frame", {
    sourcePath,
    timecodeLabel,
    dataBase64,
  });
}
