import { isTauriRuntime, tauriInvoke } from "../../core/ipc";

export type PackageManagerId = "bun" | "pnpm" | "yarn" | "npm";

export interface PackageScriptDto {
  name: string;
  command: string;
}

export interface PackageProjectStatusDto {
  isProject: boolean;
  projectRoot: string;
  projectName: string;
  packageManager: PackageManagerId | "";
  detectionSource: "packageManager" | "lockfile" | "default" | "";
  lockfile: string | null;
  pmAvailable: boolean;
  hasDependencies: boolean;
  hasNodeModules: boolean;
  missingNodeModules: boolean;
  isWorkspaceRoot: boolean;
  scripts: PackageScriptDto[];
  availableManagers: PackageManagerId[];
  childMissingDeps: string[];
}

export const PACKAGE_MANAGERS: PackageManagerId[] = ["bun", "pnpm", "yarn", "npm"];

export function formatPackageManagerLabel(pm: string): string {
  switch (pm) {
    case "bun":
      return "Bun";
    case "pnpm":
      return "pnpm";
    case "yarn":
      return "Yarn";
    case "npm":
      return "Node / npm";
    default:
      return pm || "JS";
  }
}

export async function getPackageProjectStatus(
  workspaceId: string,
  relDir?: string
): Promise<PackageProjectStatusDto> {
  if (!isTauriRuntime()) {
    return {
      isProject: false,
      projectRoot: "",
      projectName: "",
      packageManager: "",
      detectionSource: "",
      lockfile: null,
      pmAvailable: false,
      hasDependencies: false,
      hasNodeModules: false,
      missingNodeModules: false,
      isWorkspaceRoot: false,
      scripts: [],
      availableManagers: [],
      childMissingDeps: [],
    };
  }
  return tauriInvoke<PackageProjectStatusDto>("get_package_project_status", {
    workspaceId,
    relDir: relDir ?? null,
  });
}

export async function runPackageCommand(
  workspaceId: string,
  relDir: string | undefined,
  action: "install" | "run",
  script?: string,
  overridePm?: PackageManagerId
): Promise<string> {
  if (!isTauriRuntime()) {
    throw new Error("Terminal launch requires the desktop app.");
  }
  return tauriInvoke<string>("run_package_command", {
    workspaceId,
    relDir: relDir ?? null,
    action,
    script: script ?? null,
    overridePm: overridePm ?? null,
  });
}
