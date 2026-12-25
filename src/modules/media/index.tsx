import { isTauriRuntime } from "../../core/ipc";
import type {
  AtervesModule,
  ModuleRuntimeContext,
  WorkspaceItem,
} from "../../core/types";
import {
  runFfmpegJob,
  runImageJob,
  type FfmpegJobRequest,
  type ImageJobRequest,
} from "./api";
import { ImageStudioModal } from "./ImageStudioModal";
import { MediaStudioModal } from "./MediaStudioModal";

export const MEDIA_STUDIO_MODAL_ID = "media:ffmpeg-studio";
export const IMAGE_STUDIO_MODAL_ID = "media:image-studio";

export interface MediaStudioPayload {
  item: WorkspaceItem;
  items?: WorkspaceItem[];
  targetMb?: number | null;
}

export interface ImageStudioPayload {
  item: WorkspaceItem;
  items?: WorkspaceItem[];
}

export async function executeFfmpegJob(
  req: FfmpegJobRequest,
  ctx: ModuleRuntimeContext
): Promise<void> {
  if (!isTauriRuntime()) {
    ctx.reportJob({
      id: `job-${Date.now()}`,
      moduleId: "media-ffmpeg",
      label: "running",
      targetFile: req.outputFilename,
      progress: 100,
      status: "done",
      detail: "preview",
    });
    return;
  }
  try {
    await runFfmpegJob(req);
  } catch (err) {
    ctx.reportJob({
      id: `err-${Date.now()}`,
      moduleId: "media-ffmpeg",
      label: "error",
      targetFile: req.outputFilename,
      progress: 0,
      status: "error",
      detail: typeof err === "string" ? err : String(err),
    });
  }
}

export async function executeImageJob(
  req: ImageJobRequest,
  ctx: ModuleRuntimeContext
): Promise<void> {
  if (!isTauriRuntime()) {
    ctx.reportJob({
      id: `img-${Date.now()}`,
      moduleId: "media-ffmpeg",
      label: "done",
      targetFile: req.outputFilename,
      progress: 100,
      status: "done",
      detail: "preview",
    });
    return;
  }
  try {
    await runImageJob(req);
  } catch (err) {
    ctx.reportJob({
      id: `err-${Date.now()}`,
      moduleId: "media-ffmpeg",
      label: "error",
      targetFile: req.outputFilename,
      progress: 0,
      status: "error",
      detail: typeof err === "string" ? err : String(err),
    });
  }
}

export function runQuickCompress(
  item: WorkspaceItem,
  targetMb: number,
  ctx: ModuleRuntimeContext
): void {
  const dot = item.name.lastIndexOf(".");
  const stem = dot > 0 ? item.name.slice(0, dot) : item.name;
  void executeFfmpegJob(
    {
      inputPath: item.path,
      outputFilename: `${stem}_${targetMb}mb.mp4`,
      mode: "ui",
      format: "mp4_h264",
      targetMb,
      audioBitrateKbps: 128,
    },
    ctx
  );
}

export const mediaModule: AtervesModule = {
  id: "media-ffmpeg",
  code: "PLG.09",
  order: 9,
  category: "editors",
  name: "FFmpeg Media",
  jpName: "映像圧縮",
  enabled: true,
  docs: {
    summary: "FFmpeg/ffprobe-powered Media & Image Studio for transcoding, target-size compression, and format conversion.",
    capabilities: [
      "One-click auto-compress video to target MB (e.g. 8MB)",
      "FFmpeg Media Studio modal for audio/video transcoding and trimming",
      "Batch/custom image format & quality conversion",
    ],
    aiContext: "FFmpeg-powered video, audio, and image transcoding/compression studio with background job progress.",
  },
  contextActions: [
    {
      id: "cat-media",
      moduleId: "media-ffmpeg",
      labelKey: "ctxMedia",
      accent: true,
      target: "item",
      categories: ["video", "audio", "image"],
      group: "media",
      children: [
        {
          id: "open-ffmpeg-studio",
          moduleId: "media-ffmpeg",
          labelKey: "ctxOpenFfmpegStudio",
          accent: true,
          categories: ["video", "audio"],
          group: "media",
        },
        {
          id: "open-image-studio",
          moduleId: "media-ffmpeg",
          labelKey: "ctxOpenImageStudio",
          accent: true,
          categories: ["image"],
          group: "media",
        },
        {
          id: "cat-compress",
          moduleId: "media-ffmpeg",
          labelKey: "ctxCompress",
          categories: ["video", "audio"],
          group: "media",
          children: [
            {
              id: "compress-8mb",
              moduleId: "media-ffmpeg",
              labelKey: "ctxCompressTarget8mb",
              shortcut: "8mb",
              accent: true,
              group: "media",
            },
            {
              id: "compress-25mb",
              moduleId: "media-ffmpeg",
              labelKey: "ctxCompressTarget25mb",
              shortcut: "25mb",
              group: "media",
            },
            {
              id: "compress-50mb",
              moduleId: "media-ffmpeg",
              labelKey: "ctxCompressTarget50mb",
              shortcut: "50mb",
              group: "media",
            },
          ],
        },
        {
          id: "cat-convert",
          moduleId: "media-ffmpeg",
          labelKey: "ctxConvert",
          categories: ["video", "audio", "image"],
          group: "media",
          children: [
            {
              id: "convert-mp4",
              moduleId: "media-ffmpeg",
              label: "MP4 (H.264)",
              shortcut: ".mp4",
              categories: ["video"],
              group: "media",
            },
            {
              id: "convert-webm",
              moduleId: "media-ffmpeg",
              label: "WebM (VP9)",
              shortcut: ".webm",
              categories: ["video"],
              group: "media",
            },
            {
              id: "convert-mp3",
              moduleId: "media-ffmpeg",
              label: "MP3 Audio",
              shortcut: ".mp3",
              categories: ["video", "audio"],
              group: "media",
            },
            {
              id: "convert-webp",
              moduleId: "media-ffmpeg",
              label: "WebP Image",
              shortcut: ".webp",
              categories: ["image"],
              group: "media",
            },
            {
              id: "convert-jpg",
              moduleId: "media-ffmpeg",
              label: "JPEG Image",
              shortcut: ".jpg",
              categories: ["image"],
              group: "media",
            },
            {
              id: "convert-png",
              moduleId: "media-ffmpeg",
              label: "PNG Lossless",
              shortcut: ".png",
              categories: ["image"],
              group: "media",
            },
          ],
        },
      ],
    },
  ],
  onAction: (action, item, ctx) => {
    if (!item) return;
    const selectedSameCategory =
      ctx.selectedIds.includes(item.id) && ctx.selectedIds.length > 1
        ? ctx.items.filter(
            (it) => ctx.selectedIds.includes(it.id) && it.category === item.category
          )
        : [item];
    const targets = selectedSameCategory.length > 0 ? selectedSameCategory : [item];

    if (action.id === "open-ffmpeg-studio") {
      ctx.openModal(MEDIA_STUDIO_MODAL_ID, {
        item,
        items: targets,
      } satisfies MediaStudioPayload);
    } else if (action.id === "open-image-studio") {
      ctx.openModal(IMAGE_STUDIO_MODAL_ID, {
        item,
        items: targets,
      } satisfies ImageStudioPayload);
    } else if (action.id === "compress-8mb") {
      targets.forEach((t) => runQuickCompress(t, 8, ctx));
    } else if (action.id === "compress-25mb") {
      targets.forEach((t) => runQuickCompress(t, 25, ctx));
    } else if (action.id === "compress-50mb") {
      targets.forEach((t) => runQuickCompress(t, 50, ctx));
    } else if (action.id === "convert-mp4") {
      targets.forEach((t) => {
        const stem = t.name.replace(/\.[^.]+$/, "");
        void executeFfmpegJob(
          {
            inputPath: t.path,
            outputFilename: `${stem}_h264.mp4`,
            mode: "ui",
            format: "mp4_h264",
            crf: 23,
            audioBitrateKbps: 128,
          },
          ctx
        );
      });
    } else if (action.id === "convert-webm") {
      targets.forEach((t) => {
        const stem = t.name.replace(/\.[^.]+$/, "");
        void executeFfmpegJob(
          {
            inputPath: t.path,
            outputFilename: `${stem}.webm`,
            mode: "ui",
            format: "webm_vp9",
            crf: 30,
            audioBitrateKbps: 128,
          },
          ctx
        );
      });
    } else if (action.id === "convert-mp3") {
      targets.forEach((t) => {
        const stem = t.name.replace(/\.[^.]+$/, "");
        void executeFfmpegJob(
          {
            inputPath: t.path,
            outputFilename: `${stem}.mp3`,
            mode: "ui",
            format: "mp3",
            audioBitrateKbps: 192,
          },
          ctx
        );
      });
    } else if (
      action.id === "convert-webp" ||
      action.id === "convert-jpg" ||
      action.id === "convert-png"
    ) {
      const fmt = action.id.replace("convert-", "") as "webp" | "jpg" | "png";
      targets.forEach((t) => {
        const stem = t.name.replace(/\.[^.]+$/, "");
        const sameExt = t.ext.toLowerCase() === fmt;
        void executeImageJob(
          {
            inputPath: t.path,
            outputFilename: sameExt ? `${stem}_opt.${fmt}` : `${stem}.${fmt}`,
            format: fmt,
            quality: fmt === "png" ? 90 : 84,
            lossless: fmt === "png",
            keepAspect: true,
            stripMetadata: true,
            grayscale: false,
          },
          ctx
        );
      });
    }
  },
  renderModal: (ctx) => {
    if (ctx.activeModal?.id === MEDIA_STUDIO_MODAL_ID) {
      const payload = ctx.activeModal.payload as MediaStudioPayload | undefined;
      if (!payload?.item) return null;
      return (
        <MediaStudioModal
          t={ctx.t}
          item={payload.item}
          items={payload.items}
          initialTargetMb={payload.targetMb}
          onClose={ctx.closeModal}
          onSubmit={(req) => void executeFfmpegJob(req, ctx)}
        />
      );
    }

    if (ctx.activeModal?.id === IMAGE_STUDIO_MODAL_ID) {
      const raw = ctx.activeModal.payload as
        | WorkspaceItem
        | ImageStudioPayload
        | undefined;
      if (!raw) return null;
      const item = "item" in raw ? raw.item : raw;
      const items = "item" in raw ? raw.items : [raw];
      return (
        <ImageStudioModal
          t={ctx.t}
          item={item}
          items={items}
          onClose={ctx.closeModal}
          onSubmit={(req) => void executeImageJob(req, ctx)}
        />
      );
    }

    return null;
  },
};
