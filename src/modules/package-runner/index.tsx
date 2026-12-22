import { getModuleById } from "../../core/registry";
import type { AtelierModule } from "../../core/types";
import { PackageRunnerPopover } from "./PackageRunnerPopover";

export function isPackageRunnerEnabled(): boolean {
  return Boolean(getModuleById("package-runner")?.enabled);
}

export const packageRunnerModule: AtelierModule = {
  id: "package-runner",
  code: "PLG.36",
  name: "Package Runner",
  jpName: "実行",
  category: "workspace",
  order: 10,
  enabled: true,
  contextActions: [
    {
      id: "pkg-install",
      moduleId: "package-runner",
      label: "Install Dependencies",
      target: "background",
      secondary: true,
      group: "metadata",
    },
  ],
  onAction: async (action, _item, ctx) => {
    if (action.id === "pkg-install") {
      ctx.events.emit("package-runner:install");
    }
  },
  docs: {
    summary:
      "Auto-detects Node.js (npm), Bun, pnpm, and Yarn repositories, lists package.json scripts to run in the OS terminal, and warns when node_modules is missing.",
    capabilities: [
      "Detects Bun, pnpm, Yarn, and Node.js (npm) via packageManager field and lockfiles",
      "Status bar popover listing all package.json scripts with inline package manager switcher and one-click terminal Run",
      "Explorer warning banner, subfolder missing-deps badges, and Install button when node_modules is missing",
    ],
    aiContext:
      "PLG.36 Package Runner detects JS/TS projects, displays runnable scripts in a status popover, and installs missing dependencies in the OS terminal.",
  },
};

export { PackageRunnerPopover };
export {
  formatPackageManagerLabel,
  getPackageProjectStatus,
  PACKAGE_MANAGERS,
  runPackageCommand,
  type PackageManagerId,
  type PackageProjectStatusDto,
  type PackageScriptDto,
} from "./api";
