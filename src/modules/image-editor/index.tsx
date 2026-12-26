import { isTauriRuntime } from "../../core/ipc";
import { notifyInfo } from "../../core/notifications";
import { isModuleEnabled } from "../../core/registry";
import type { AtervesModule, ModuleRuntimeContext } from "../../core/types";
import { openWithDefault } from "../explorer/api";
import {
  runImageEdit,
  splitImage,
  type ImageEditRequest,
  type SplitImageRequest,
} from "./api";
import { ImageEditorPane } from "./ImageEditorPane";

async function executeImageEdit(req: ImageEditRequest, ctx: ModuleRuntimeContext) {
  if (!isTauriRuntime()) return;
  try {
    await runImageEdit(req);
  } catch (err) {
    ctx.reportJob({
      id: `err-${Date.now()}`,
      moduleId: "image-editor",
      label: "error",
      targetFile: req.outputFilename,
      progress: 0,
      status: "error",
      detail: typeof err === "string" ? err : String(err),
    });
  }
}

async function executeSplitImage(req: SplitImageRequest, ctx: ModuleRuntimeContext) {
  if (!isTauriRuntime()) return;
  try {
    await splitImage(req);
  } catch (err) {
    ctx.reportJob({
      id: `err-${Date.now()}`,
      moduleId: "image-editor",
      label: "error",
      targetFile: "split",
      progress: 0,
      status: "error",
      detail: typeof err === "string" ? err : String(err),
    });
  }
}

export const imageEditorModule: AtervesModule = {
  id: "image-editor",
  code: "PLG.08",
  order: 8,
  category: "editors",
  editorPriority: 10,
  name: "Image Editor",
  jpName: "画像編集",
  enabled: true,
  docs: {
    summary: "Canvas-based image viewer and editor with crop, rotate, adjustments, and export tools.",
    capabilities: [
      "Zoom/pan image inspection with full-canvas workspace",
      "Crop, transform, filters, and non-destructive export",
    ],
    shortcuts: ["Enter", "Esc", "Ctrl + +", "Ctrl + -", "Ctrl + 0"],
    aiContext: "Inline image viewer and canvas editor for cropping, rotating, adjusting, and exporting images.",
  },
  hideInspectorWhenEditing: true,
  contextActions: [
    {
      id: "edit-image-in-aterves",
      moduleId: "image-editor",
      labelKey: "ctxEditInAterves",
      shortcut: "enter",
      accent: true,
      target: "item",
      categories: ["image"],
      group: "core",
    },
  ],
  canEdit: (item) => item.category === "image",
  onAction: (action, item, ctx) => {
    if (action.id === "edit-image-in-aterves" && item) {
      ctx.openInEditor(item);
    }
  },
  renderEditor: ({ item, t, onClose, ctx, siblings, isActive }) => {
    const sourceItems = siblings ?? ctx.items;
    return (
      <ImageEditorPane
        t={t}
        item={item}
        siblingImages={sourceItems.filter((i) => i.category === "image")}
        onSelectImage={(next) => ctx.openInEditor(next, siblings, true)}
        isActive={isActive}
        onClose={onClose}
        onOpenExternal={(p) => void openWithDefault(p).catch(console.error)}
        onExport={(req) => void executeImageEdit(req, ctx)}
        onSplit={(req) => void executeSplitImage(req, ctx)}
        onOpenWaifu2x={() => {
          if (isModuleEnabled("aterves.waifu2x")) {
            ctx.events.emit("waifu2x:open", [item]);
          } else {
            notifyInfo("Waifu2x plugin not installed", {
              category: "module",
              source: "Image Editor",
              message: "Install Waifu2x Enlarge from Settings → Plugins → Catalog.",
            });
          }
        }}
        workspaceId={ctx.activeWorkspaceId}
        onOpenSwatches={() => ctx.openPluginTab("aterves.swatches")}
      />
    );
  },
};
