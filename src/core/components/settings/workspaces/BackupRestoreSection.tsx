import { useState } from "react";
import {
  open as openDialog,
  save as saveDialog,
} from "@tauri-apps/plugin-dialog";
import { Download, Upload } from "lucide-react";
import { isTauriRuntime } from "../../../ipc";
import { notifyError, notifyInfo, notifySuccess } from "../../../notifications";
import {
  exportWorkspaceBackup,
  importWorkspaceBackup,
} from "../../../../modules/workspaces/backupApi";
import { SettingRow, SettingSection } from "../SettingsPrimitives";
import { formatBackupExportFilename } from "./workspaceHelpers";

interface BackupRestoreSectionProps {
  activeWorkspaceId: string;
}

export function BackupRestoreSection({
  activeWorkspaceId,
}: BackupRestoreSectionProps) {
  const [backupBusy, setBackupBusy] = useState(false);

  const handleExportBackup = async (
    scope: "active" | "all",
    format: "json" | "zip"
  ) => {
    if (!isTauriRuntime() || backupBusy) return;
    setBackupBusy(true);
    try {
      const dateStamp = new Date().toISOString().slice(0, 10);
      const defaultPath = formatBackupExportFilename(scope, format, dateStamp);
      const chosen = await saveDialog({
        title: "Export Aterves Metadata Backup",
        defaultPath,
        filters:
          format === "zip"
            ? [{ name: "Aterves Backup Archive", extensions: ["zip"] }]
            : [{ name: "Aterves Backup JSON", extensions: ["json"] }],
      });
      if (!chosen) return;
      const res = await exportWorkspaceBackup(
        chosen,
        scope === "active" ? activeWorkspaceId : null,
        format
      );
      const total =
        res.counts.files +
        res.counts.notes +
        res.counts.moodboards +
        res.counts.pluginRecords;
      const msg = `Exported ${total} metadata records (${(
        res.sizeBytes / 1024
      ).toFixed(1)} KB) → ${res.path.split(/[\\/]/).pop()}`;
      notifySuccess("Backup exported", {
        category: "backup",
        source: "Backup",
        message: msg,
      });
    } catch (err) {
      notifyError("Backup export failed", err, {
        category: "backup",
        source: "Backup",
      });
    } finally {
      setBackupBusy(false);
    }
  };

  const handleImportBackup = async () => {
    if (!isTauriRuntime() || backupBusy) return;
    setBackupBusy(true);
    try {
      const selected = await openDialog({
        title: "Import Aterves Metadata Backup",
        multiple: false,
        filters: [{ name: "Aterves Backup", extensions: ["json", "zip"] }],
      });
      const sourcePath = typeof selected === "string" ? selected : null;
      if (!sourcePath) return;
      const counts = await importWorkspaceBackup(sourcePath);
      const msg = `Imported: ${counts.workspaces} workspaces, ${counts.files} file tags/notes, ${counts.notes} notes, ${counts.pluginRecords} plugin records.`;
      notifyInfo("Backup imported", {
        category: "backup",
        source: "Backup",
        message: msg,
      });
    } catch (err) {
      notifyError("Backup import failed", err, {
        category: "backup",
        source: "Backup",
      });
    } finally {
      setBackupBusy(false);
    }
  };

  return (
    <SettingSection
      title="Metadata Backup & Restore"
      description="Export or import SQLite metadata (file tags/notes, Notes, Moodboards, YouTube, Bookmarks, and installed plugin databases) without touching media files."
    >
      <SettingRow
        label="Export all workspaces"
        description="Saves a portable .zip archive covering every workspace and module."
        control={
          <button
            type="button"
            disabled={backupBusy}
            onClick={() => void handleExportBackup("all", "zip")}
            className="h-7 px-3 border flex items-center gap-1.5 text-[11.5px] font-normal hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-50"
            style={{
              borderRadius: "var(--ui-radius, 2px)",
              borderColor: "var(--rule-strong)",
              color: "var(--ink-primary)",
            }}
          >
            <Download className="w-3.5 h-3.5 stroke-[1.35]" />
            <span>Export .zip</span>
          </button>
        }
      />

      <SettingRow
        label="Export active workspace"
        description="Saves a lightweight .aterves.json snapshot for the current workspace."
        control={
          <button
            type="button"
            disabled={backupBusy}
            onClick={() => void handleExportBackup("active", "json")}
            className="h-7 px-3 border flex items-center gap-1.5 text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-50"
            style={{
              borderRadius: "var(--ui-radius, 2px)",
              borderColor: "var(--rule-strong)",
              color: "var(--ink-secondary)",
            }}
          >
            <Download className="w-3.5 h-3.5 stroke-[1.35]" />
            <span>Export .json</span>
          </button>
        }
      />

      <SettingRow
        label="Import backup"
        description="Restore metadata from an existing .aterves.json or .zip backup."
        control={
          <button
            type="button"
            disabled={backupBusy}
            onClick={() => void handleImportBackup()}
            className="h-7 px-3 border flex items-center gap-1.5 text-[11.5px] font-normal hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-50"
            style={{
              borderRadius: "var(--ui-radius, 2px)",
              borderColor: "var(--accent)",
              backgroundColor: "var(--accent-soft)",
              color: "var(--accent)",
            }}
          >
            <Upload className="w-3.5 h-3.5 stroke-[1.35]" />
            <span>Import Backup…</span>
          </button>
        }
      />
    </SettingSection>
  );
}
