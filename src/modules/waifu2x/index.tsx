import { isTauriRuntime } from "../../core/ipc";
import type {
  AtelierModule,
  ModuleRuntimeContext,
  WorkspaceItem,
} from "../../core/types";
import {
  runWaifu2xJob,
  type Waifu2xDoneEvent,
  type Waifu2xJobRequest,
  type Waifu2xModelId,
  type Waifu2xNoise,
  type Waifu2xScale,
} from "./api";
import { Waifu2xModal } from "./Waifu2xModal";

export type { Waifu2xDoneEvent };
export const WAIFU2X_MODAL_ID = "waifu2x:enlarge";

export async function executeWaifu2xJob(
  req: Waifu2xJobRequest,
  ctx: ModuleRuntimeContext
): Promise<void> {
  if (!isTauriRuntime()) {
    ctx.reportJob({
      id: `W2X-${Date.now()}`,
      moduleId: "waifu2x",
      label: "done",
      targetFile: req.outputFilename ?? `${req.inputPaths.length} images`,
      progress: 100,
      status: "done",
      detail: "preview",
    });
    return;
  }
  try {
    await runWaifu2xJob(req);
  } catch (err) {
    ctx.reportJob({
      id: `err-${Date.now()}`,
      moduleId: "waifu2x",
      label: "error",
      targetFile: req.outputFilename ?? `${req.inputPaths.length} images`,
      progress: 0,
      status: "error",
      detail: typeof err === "string" ? err : String(err),
    });
  }
}

function resolveTargetImages(
  item: WorkspaceItem,
  ctx: ModuleRuntimeContext
): WorkspaceItem[] {
  const selectedImages = ctx.items.filter(
    (it) => ctx.selectedIds.includes(it.id) && it.category === "image"
  );
  if (selectedImages.length > 1 && selectedImages.some((it) => it.id === item.id)) {
    return selectedImages;
  }
  return [item];
}

function runQuickWaifu2xPreset(
  targets: WorkspaceItem[],
  model: Waifu2xModelId,
  scale: Waifu2xScale,
  noise: Waifu2xNoise,
  ctx: ModuleRuntimeContext
): void {
  void executeWaifu2xJob(
    {
      inputPaths: targets.map((t) => t.path),
      outputFilename: null,
      scale,
      noise,
      model,
      tta: false,
      tileSize: 0,
      gpuId: null,
    },
    ctx
  );
}

export const waifu2xModule: AtelierModule = {
  id: "waifu2x",
  code: "PLG.35",
  order: 9.5,
  category: "editors",
  name: "Waifu2x Enlarge",
  jpName: "AI高解像度化",
  enabled: true,
  docs: {
    summary:
      "AI image enlargement (2×–32×) and denoising powered by waifu2x-ncnn-vulkan.",
    capabilities: [
      "One-click 2× / 4× neural enlargement for illustrations, general art, and photos",
      "1× denoise-only mode with CUNet",
      "Batch enlargement for multi-selected images with lossless PNG output",
    ],
    aiContext:
      "PLG.35 Waifu2x Enlarge upscales and denoises images to lossless PNG via waifu2x-ncnn-vulkan (use PLG.09 Image Studio / PLG.08 Image Editor for format conversion & compression).",
  },
  contextActions: [
    {
      id: "cat-waifu2x",
      moduleId: "waifu2x",
      labelKey: "ctxEnlarge",
      accent: true,
      target: "item",
      categories: ["image"],
      group: "media",
      children: [
        {
          id: "waifu2x-2x-anime",
          moduleId: "waifu2x",
          labelKey: "ctxEnlarge2xAnime",
          shortcut: "2x",
          accent: true,
          categories: ["image"],
          group: "media",
        },
        {
          id: "waifu2x-2x-photo",
          moduleId: "waifu2x",
          labelKey: "ctxEnlarge2xPhoto",
          shortcut: "2x",
          categories: ["image"],
          group: "media",
        },
        {
          id: "waifu2x-2x-cunet",
          moduleId: "waifu2x",
          labelKey: "ctxEnlarge2xCunet",
          shortcut: "2x",
          categories: ["image"],
          group: "media",
        },
        {
          id: "waifu2x-4x-anime",
          moduleId: "waifu2x",
          labelKey: "ctxEnlarge4xAnime",
          shortcut: "4x",
          categories: ["image"],
          group: "media",
        },
        {
          id: "waifu2x-1x-denoise",
          moduleId: "waifu2x",
          labelKey: "ctxDenoise1x",
          shortcut: "1x",
          categories: ["image"],
          group: "media",
        },
        {
          id: "open-waifu2x-modal",
          moduleId: "waifu2x",
          labelKey: "ctxOpenWaifu2x",
          accent: true,
          categories: ["image"],
          group: "media",
        },
      ],
    },
  ],
  onAction: (action, item, ctx) => {
    if (!item || item.category !== "image") return;
    const targets = resolveTargetImages(item, ctx);

    if (action.id === "open-waifu2x-modal") {
      ctx.openModal(WAIFU2X_MODAL_ID, targets);
    } else if (action.id === "waifu2x-2x-anime") {
      runQuickWaifu2xPreset(
        targets,
        "models-upconv_7_anime_style_art_rgb",
        2,
        1,
        ctx
      );
    } else if (action.id === "waifu2x-2x-photo") {
      runQuickWaifu2xPreset(targets, "models-upconv_7_photo", 2, 1, ctx);
    } else if (action.id === "waifu2x-2x-cunet") {
      runQuickWaifu2xPreset(targets, "models-cunet", 2, 1, ctx);
    } else if (action.id === "waifu2x-4x-anime") {
      runQuickWaifu2xPreset(
        targets,
        "models-upconv_7_anime_style_art_rgb",
        4,
        1,
        ctx
      );
    } else if (action.id === "waifu2x-1x-denoise") {
      runQuickWaifu2xPreset(targets, "models-cunet", 1, 2, ctx);
    }
  },
  renderModal: (ctx) => {
    if (ctx.activeModal?.id !== WAIFU2X_MODAL_ID) return null;
    const payload = ctx.activeModal.payload as
      | WorkspaceItem
      | WorkspaceItem[]
      | undefined;
    const items = Array.isArray(payload)
      ? payload
      : payload
      ? [payload]
      : [];
    if (items.length === 0) return null;

    return (
      <Waifu2xModal
        t={ctx.t}
        items={items}
        onClose={ctx.closeModal}
        onSubmit={(req) => void executeWaifu2xJob(req, ctx)}
      />
    );
  },
};
