import { useState, useSyncExternalStore } from "react";
import {
  ArrowDownToLine,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Loader2,
  RefreshCw,
  RotateCw,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  cancelUpdateDownload,
  checkForUpdates,
  downloadAvailableUpdate,
  getUpdaterState,
  requestRestartToUpdate,
  setUpdaterApplyOnQuit,
  setUpdaterAutoCheck,
  setUpdaterAutoDownload,
  setUpdaterChannel,
  subscribeUpdater,
  type UpdateChannel,
} from "../../../updater";
import { openInBrowser } from "../../../../modules/explorer/api";
import {
  SettingRow,
  SettingSection,
  SettingSegment,
  SettingSwitch,
  StatusDot,
} from "../SettingsPrimitives";
import { formatBytes, formatCheckedAt } from "./shortcutsData";

export function SoftwareUpdatesSection() {
  const [notesExpanded, setNotesExpanded] = useState(false);
  const updater = useSyncExternalStore(subscribeUpdater, getUpdaterState);
  const upd = updater.status;

  return (
    <SettingSection
      title="Software Updates"
      description="Ed25519-signed background updates via GitHub Releases — applies seamlessly without launching a setup wizard."
      action={
        <div className="flex items-center gap-2">
          {upd.phase === "ready" && upd.release ? (
            <button
              type="button"
              onClick={() => requestRestartToUpdate()}
              className="h-7 px-3 font-mono-tech text-[10.5px] uppercase tracking-[0.08em] inline-flex items-center gap-1.5 border transition-opacity hover:opacity-90 cursor-pointer"
              style={{
                borderRadius: "var(--ui-radius, 2px)",
                backgroundColor: "var(--accent)",
                borderColor: "var(--accent)",
                color: "var(--accent-ink)",
              }}
            >
              <RotateCw className="w-3 h-3 stroke-[1.6]" />
              <span>Restart &amp; Update</span>
            </button>
          ) : upd.phase === "downloading" ? (
            <button
              type="button"
              onClick={() => void cancelUpdateDownload()}
              className="h-7 px-2.5 font-mono-tech text-[10.5px] uppercase tracking-[0.08em] inline-flex items-center gap-1.5 border hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
              style={{
                borderRadius: "var(--ui-radius, 2px)",
                borderColor: "var(--rule-strong)",
                color: "var(--ink-secondary)",
              }}
            >
              <X className="w-3 h-3 stroke-[1.5]" />
              <span>Cancel</span>
            </button>
          ) : upd.phase === "available" && upd.release ? (
            <button
              type="button"
              onClick={() => void downloadAvailableUpdate({ silent: false })}
              className="h-7 px-3 font-mono-tech text-[10.5px] uppercase tracking-[0.08em] inline-flex items-center gap-1.5 border transition-opacity hover:opacity-90 cursor-pointer"
              style={{
                borderRadius: "var(--ui-radius, 2px)",
                backgroundColor: "var(--accent)",
                borderColor: "var(--accent)",
                color: "var(--accent-ink)",
              }}
            >
              <ArrowDownToLine className="w-3 h-3 stroke-[1.6]" />
              <span>Download v{upd.release.version}</span>
            </button>
          ) : null}

          <button
            type="button"
            disabled={
              upd.phase === "checking" ||
              upd.phase === "downloading" ||
              upd.phase === "applying"
            }
            onClick={() => void checkForUpdates({ silent: false })}
            className="h-7 px-2.5 font-mono-tech text-[10.5px] uppercase tracking-[0.08em] inline-flex items-center gap-1.5 border hover:bg-[var(--bg-hover)] transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            style={{
              borderRadius: "var(--ui-radius, 2px)",
              borderColor: "var(--rule-strong)",
              color: "var(--ink-primary)",
            }}
          >
            {upd.phase === "checking" ? (
              <Loader2 className="w-3 h-3 stroke-[1.6] animate-spin" />
            ) : (
              <RefreshCw className="w-3 h-3 stroke-[1.45]" />
            )}
            <span>{upd.phase === "checking" ? "Checking…" : "Check Now"}</span>
          </button>
        </div>
      }
    >
      {/* Status Summary Row */}
      <div className="px-4 py-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {upd.phase === "ready" && upd.release ? (
              <StatusDot
                tone="accent"
                label={`v${upd.release.version} downloaded & verified — ready to install`}
              />
            ) : upd.phase === "downloading" && upd.release ? (
              <StatusDot
                tone="accent"
                label={`Downloading v${upd.release.version} (${upd.progressPercent}% · ${formatBytes(
                  upd.downloadedBytes
                )} / ${formatBytes(upd.totalBytes)})`}
              />
            ) : upd.phase === "available" && upd.release ? (
              <StatusDot
                tone="accent"
                label={`v${upd.release.version} available (${formatBytes(
                  upd.release.installerSize
                )})`}
              />
            ) : upd.phase === "checking" ? (
              <StatusDot tone="muted" label="Checking GitHub Releases…" />
            ) : upd.phase === "applying" ? (
              <StatusDot
                tone="accent"
                label="Handing off to headless updater…"
              />
            ) : upd.phase === "error" ? (
              <StatusDot tone="warn" label={upd.error || "Update check failed"} />
            ) : (
              <StatusDot tone="ok" label={`Up to date (v${upd.currentVersion})`} />
            )}
          </div>

          <div className="flex items-center gap-3 shrink-0 font-mono-tech text-[10px]">
            {upd.signingConfigured ? (
              <span
                className="inline-flex items-center gap-1"
                style={{ color: "var(--ink-muted)" }}
                title="Ed25519 signature verification is active"
              >
                <ShieldCheck
                  className="w-3 h-3 stroke-[1.5]"
                  style={{ color: "var(--accent)" }}
                />
                <span>Ed25519</span>
              </span>
            ) : (
              <span
                style={{ color: "var(--accent)" }}
                title="Run `bun run release:keygen` before building a release"
              >
                Signing key unset
              </span>
            )}
            <span style={{ color: "var(--ink-faint)" }}>
              Last checked: {formatCheckedAt(upd.lastCheckedAt)}
            </span>
          </div>
        </div>

        {upd.phase === "downloading" && (
          <div
            className="w-full h-[3px] overflow-hidden"
            style={{ backgroundColor: "var(--rule)" }}
          >
            <div
              className="h-full transition-all duration-150"
              style={{
                width: `${upd.progressPercent}%`,
                backgroundColor: "var(--accent)",
              }}
            />
          </div>
        )}

        {upd.isDevBuild && (
          <div
            className="text-[11px] font-light"
            style={{ color: "var(--ink-faint)" }}
          >
            Development build detected — self-update installation is disabled
            until running an installed release build.
          </div>
        )}

        {upd.release && (
          <div className="pt-0.5 flex flex-wrap items-center gap-3 text-[11px]">
            {upd.release.notes.trim() && (
              <button
                type="button"
                onClick={() => setNotesExpanded((v) => !v)}
                className="inline-flex items-center gap-1 font-mono-tech text-[10.5px] hover:underline cursor-pointer"
                style={{ color: "var(--ink-secondary)" }}
              >
                {notesExpanded ? (
                  <ChevronDown className="w-3 h-3" />
                ) : (
                  <ChevronRight className="w-3 h-3" />
                )}
                <span>Release notes ({upd.release.tag})</span>
              </button>
            )}
            {upd.release.releaseUrl && (
              <button
                type="button"
                onClick={() => void openInBrowser(upd.release!.releaseUrl)}
                className="inline-flex items-center gap-1 font-mono-tech text-[10.5px] hover:underline cursor-pointer"
                style={{ color: "var(--ink-muted)" }}
              >
                <span>View on GitHub</span>
                <ExternalLink className="w-3 h-3" />
              </button>
            )}
          </div>
        )}

        {notesExpanded && upd.release?.notes.trim() && (
          <pre
            className="p-3 border text-[11px] font-mono-tech whitespace-pre-wrap leading-relaxed max-h-[220px] overflow-y-auto"
            style={{
              borderRadius: "var(--ui-radius, 2px)",
              borderColor: "var(--rule)",
              backgroundColor: "var(--bg-canvas)",
              color: "var(--ink-secondary)",
            }}
          >
            {upd.release.notes.trim()}
          </pre>
        )}
      </div>

      <SettingRow
        label="Automatic Update Checks"
        description="Check GitHub Releases shortly after startup and every 4 hours while Aterves is running"
        control={
          <SettingSwitch
            checked={updater.autoCheck}
            onChange={setUpdaterAutoCheck}
            ariaLabel="Toggle automatic update checks"
          />
        }
      />

      <SettingRow
        label="Background Download"
        description="Silently download and verify new releases in the background so restarting is instant"
        control={
          <SettingSwitch
            checked={updater.autoDownload}
            onChange={setUpdaterAutoDownload}
            ariaLabel="Toggle background update downloads"
          />
        }
      />

      <SettingRow
        label="Install Ready Update on Quit"
        description="If an update is already verified when you close Aterves, apply it silently in the background"
        control={
          <SettingSwitch
            checked={updater.applyOnQuit}
            onChange={setUpdaterApplyOnQuit}
            ariaLabel="Toggle installing ready updates on quit"
          />
        }
      />

      <SettingRow
        label="Release Channel"
        description="Pre-release tracks alpha/beta builds alongside stable; Stable waits for full releases"
        control={
          <SettingSegment<UpdateChannel>
            size="xs"
            value={updater.channel}
            onChange={setUpdaterChannel}
            options={[
              { value: "stable", label: "Stable" },
              {
                value: "prerelease",
                label: "Pre-release",
                accentWhenActive: true,
              },
            ]}
          />
        }
      />
    </SettingSection>
  );
}
