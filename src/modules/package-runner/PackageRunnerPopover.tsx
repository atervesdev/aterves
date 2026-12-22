import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Download,
  Package,
  Play,
  RefreshCw,
  Search,
  Terminal,
} from "lucide-react";
import {
  formatPackageManagerLabel,
  PACKAGE_MANAGERS,
  type PackageManagerId,
  type PackageProjectStatusDto,
} from "./api";

interface PackageRunnerPopoverProps {
  status: PackageProjectStatusDto;
  embedded?: boolean;
  onClose: () => void;
  onRunScript: (script: string, overridePm?: PackageManagerId) => Promise<void>;
  onInstall: (overridePm?: PackageManagerId) => Promise<void>;
  onRefresh: () => Promise<void>;
}

const PM_BADGE_COLORS: Record<PackageManagerId, string> = {
  bun: "#f472b6",
  pnpm: "#f59e0b",
  yarn: "#38bdf8",
  npm: "#22a06b",
};

export function PackageRunnerPopover({
  status,
  embedded = false,
  onClose,
  onRunScript,
  onInstall,
  onRefresh,
}: PackageRunnerPopoverProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const detectedPm = (status.packageManager || "npm") as PackageManagerId;
  const [selectedPm, setSelectedPm] = useState<PackageManagerId>(detectedPm);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");

  useEffect(() => {
    setSelectedPm((status.packageManager || "npm") as PackageManagerId);
  }, [status.packageManager, status.projectRoot]);

  useEffect(() => {
    if (embedded) return;
    const onMouseDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("mousedown", onMouseDown);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [embedded, onClose]);

  const overridePm = selectedPm !== detectedPm ? selectedPm : undefined;
  const selectedPmAvailable = status.availableManagers.includes(selectedPm);

  const filteredScripts = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return status.scripts;
    return status.scripts.filter(
      (s) => s.name.toLowerCase().includes(q) || s.command.toLowerCase().includes(q)
    );
  }, [status.scripts, filter]);

  const handleRun = async (scriptName: string) => {
    if (busyKey) return;
    setBusyKey(`run:${scriptName}`);
    setError(null);
    try {
      await onRunScript(scriptName, overridePm);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyKey(null);
    }
  };

  const handleInstall = async () => {
    if (busyKey) return;
    setBusyKey("install");
    setError(null);
    try {
      await onInstall(overridePm);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyKey(null);
    }
  };

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    setError(null);
    try {
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setRefreshing(false);
    }
  };

  if (embedded) {
    return (
      <div ref={ref} className="w-full h-full select-none flex flex-col min-h-0">
        {/* Top toolbar */}
        <div
          className="px-4 py-2 border-b flex flex-wrap items-center justify-between gap-3 shrink-0"
          style={{ borderColor: "var(--rule)" }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Package
              className="w-3.5 h-3.5 stroke-[1.5] shrink-0"
              style={{ color: PM_BADGE_COLORS[selectedPm] ?? "var(--accent)" }}
            />
            <span
              className="font-mono-tech text-[11px] font-medium truncate"
              style={{ color: "var(--ink-primary)" }}
              title={status.projectRoot || "/"}
            >
              {status.projectName || "project"}
            </span>
            <span
              className="font-mono-tech text-[9.5px] px-1.5 py-[1px] rounded-[2px] border uppercase shrink-0"
              style={{
                borderColor: "var(--rule)",
                color: PM_BADGE_COLORS[selectedPm] ?? "var(--ink-primary)",
              }}
            >
              {selectedPm}
              {status.isWorkspaceRoot ? " · ws" : ""}
            </span>
            <span
              className="font-mono-tech text-[9.5px] truncate hidden sm:inline"
              style={{ color: "var(--ink-faint)" }}
            >
              {status.lockfile
                ? status.lockfile
                : status.detectionSource === "packageManager"
                ? "packageManager field"
                : "default npm"}
            </span>
            {status.missingNodeModules && (
              <span
                className="font-mono-tech text-[9px] px-1.5 py-[1px] rounded-[2px] border flex items-center gap-1 shrink-0"
                style={{
                  borderColor: "rgba(217, 119, 6, 0.4)",
                  backgroundColor: "rgba(217, 119, 6, 0.12)",
                  color: "#d97706",
                }}
              >
                <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                <span>node_modules missing</span>
              </span>
            )}
            {!selectedPmAvailable && (
              <span
                className="font-mono-tech text-[9px] px-1.5 py-[1px] rounded-[2px] border flex items-center gap-1 shrink-0"
                style={{
                  borderColor: "rgba(217, 119, 6, 0.35)",
                  color: "#d97706",
                }}
              >
                <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                <span>{selectedPm} not on PATH</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Filter input */}
            {status.scripts.length > 0 && (
              <div
                className="h-6 px-2 rounded-[2px] border flex items-center gap-1.5"
                style={{
                  borderColor: "var(--rule)",
                  backgroundColor: "var(--bg-canvas)",
                }}
              >
                <Search className="w-3 h-3 shrink-0" style={{ color: "var(--ink-faint)" }} />
                <input
                  type="text"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  placeholder="Filter scripts…"
                  className="w-[120px] bg-transparent outline-none font-mono-tech text-[10px]"
                  style={{ color: "var(--ink-primary)" }}
                />
              </div>
            )}

            {/* Segmented PM switcher */}
            <div
              className="flex items-center rounded-[2px] border overflow-hidden"
              style={{ borderColor: "var(--rule)" }}
            >
              {PACKAGE_MANAGERS.map((pm, idx) => {
                const active = selectedPm === pm;
                const available = status.availableManagers.includes(pm);
                return (
                  <button
                    key={pm}
                    type="button"
                    onClick={() => setSelectedPm(pm)}
                    className={`h-6 px-2 font-mono-tech text-[9px] uppercase transition-colors cursor-pointer ${
                      idx > 0 ? "border-l" : ""
                    }`}
                    style={{
                      borderColor: "var(--rule)",
                      backgroundColor: active ? "var(--accent-soft)" : "transparent",
                      color: active
                        ? "var(--ink-primary)"
                        : available
                        ? "var(--ink-muted)"
                        : "var(--ink-faint)",
                      opacity: active || available ? 1 : 0.55,
                    }}
                    title={
                      available
                        ? `Use ${formatPackageManagerLabel(pm)}`
                        : `${formatPackageManagerLabel(pm)} (not detected on PATH)`
                    }
                  >
                    {pm}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() => void handleInstall()}
              className="h-6 px-2.5 rounded-[2px] border flex items-center gap-1.5 font-mono-tech text-[9.5px] shrink-0 cursor-pointer hover:opacity-90 disabled:opacity-40"
              style={
                status.missingNodeModules
                  ? {
                      borderColor: "#d97706",
                      backgroundColor: "#d97706",
                      color: "#fff",
                    }
                  : {
                      borderColor: "var(--rule-strong)",
                      color: "var(--ink-primary)",
                    }
              }
              title={`Open terminal and run: ${selectedPm} install`}
            >
              <Download className="w-3 h-3 stroke-[1.7]" />
              <span>
                {busyKey === "install"
                  ? "Opening…"
                  : status.missingNodeModules
                  ? "Install"
                  : `${selectedPm} install`}
              </span>
            </button>

            <button
              type="button"
              onClick={() => void handleRefresh()}
              className="h-6 w-6 rounded-[2px] border flex items-center justify-center hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
              style={{ borderColor: "var(--rule)", color: "var(--ink-muted)" }}
              title="Refresh package.json status"
            >
              <RefreshCw className={`w-3 h-3 ${refreshing ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>

        {error && (
          <div
            className="px-4 py-1.5 border-b font-mono-tech text-[9.5px] break-words shrink-0"
            style={{
              borderColor: "var(--rule)",
              color: "var(--accent)",
              backgroundColor: "var(--accent-soft)",
            }}
          >
            {error}
          </div>
        )}

        {/* Full-width scrollable scripts table */}
        <div className="flex-1 min-h-0 overflow-y-auto">
          {filteredScripts.length === 0 ? (
            <div
              className="px-4 py-8 text-center font-mono-tech text-[10.5px]"
              style={{ color: "var(--ink-faint)" }}
            >
              {status.scripts.length === 0
                ? "No scripts defined in package.json"
                : `No scripts match "${filter}"`}
            </div>
          ) : (
            <div className="divide-y" style={{ borderColor: "var(--rule)" }}>
              {filteredScripts.map((s) => (
                <div
                  key={s.name}
                  className="px-4 py-2 flex items-center gap-4 hover:bg-[var(--bg-hover)] transition-colors border-b"
                  style={{ borderColor: "var(--rule)" }}
                >
                  <div
                    className="w-[160px] shrink-0 font-mono-tech text-[11px] font-medium truncate"
                    style={{ color: "var(--ink-primary)" }}
                    title={s.name}
                  >
                    {s.name}
                  </div>
                  <div
                    className="flex-1 min-w-0 font-mono-tech text-[10px] truncate"
                    style={{ color: "var(--ink-faint)" }}
                    title={s.command}
                  >
                    {s.command}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className="font-mono-tech text-[9.5px] hidden md:inline"
                      style={{ color: "var(--ink-faint)" }}
                    >
                      {selectedPm} run {s.name}
                    </span>
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => void handleRun(s.name)}
                      className="h-6 px-2.5 rounded-[2px] border flex items-center gap-1 font-mono-tech text-[9.5px] shrink-0 cursor-pointer transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-40"
                      style={{
                        borderColor: "var(--rule-strong)",
                        backgroundColor: "var(--bg-canvas)",
                        color: "var(--ink-primary)",
                      }}
                      title={`Open terminal and run: ${selectedPm} run ${s.name}`}
                    >
                      <Play className="w-2.5 h-2.5 stroke-[2]" />
                      <span>Run</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      ref={ref}
      role="menu"
      className="w-[296px] border rounded-[4px] backdrop-blur-xl shadow-[0_12px_32px_rgba(0,0,0,0.28)] overflow-hidden select-none"
      style={{
        backgroundColor: "var(--bg-glass)",
        borderColor: "var(--rule-strong)",
      }}
    >
      {/* Header */}
      <div
        className="px-3 py-2.5 border-b space-y-1.5"
        style={{ borderColor: "var(--rule)" }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Package
              className="w-3.5 h-3.5 stroke-[1.5] shrink-0"
              style={{ color: PM_BADGE_COLORS[detectedPm] ?? "var(--accent)" }}
            />
            <span
              className="font-mono-tech text-[11px] font-medium truncate"
              style={{ color: "var(--ink-primary)" }}
              title={status.projectRoot || "/"}
            >
              {status.projectName || "project"}
            </span>
          </div>
          <span
            className="font-mono-tech text-[9px] px-1.5 py-[1px] rounded-[2px] border shrink-0 uppercase"
            style={{
              borderColor: "var(--rule)",
              color: PM_BADGE_COLORS[selectedPm] ?? "var(--ink-primary)",
            }}
          >
            {selectedPm}
            {status.isWorkspaceRoot ? " · ws" : ""}
          </span>
        </div>

        <div
          className="font-mono-tech text-[9.5px] flex items-center justify-between gap-2"
          style={{ color: "var(--ink-faint)" }}
        >
          <span className="truncate">
            {status.lockfile
              ? status.lockfile
              : status.detectionSource === "packageManager"
              ? "packageManager field"
              : "no lockfile (default npm)"}
          </span>
          <button
            type="button"
            onClick={() => void handleRefresh()}
            className="p-0.5 rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
            title="Refresh package.json status"
          >
            <RefreshCw className={`w-2.5 h-2.5 ${refreshing ? "animate-spin" : ""}`} />
          </button>
        </div>

        {/* Inline Package Manager Switcher */}
        <div className="flex items-center gap-1 pt-0.5">
          {PACKAGE_MANAGERS.map((pm) => {
            const active = selectedPm === pm;
            const available = status.availableManagers.includes(pm);
            return (
              <button
                key={pm}
                type="button"
                onClick={() => setSelectedPm(pm)}
                className="flex-1 h-5 rounded-[2px] border font-mono-tech text-[9px] uppercase transition-colors cursor-pointer"
                style={{
                  borderColor: active ? "var(--accent)" : "var(--rule)",
                  backgroundColor: active ? "var(--accent-soft)" : "transparent",
                  color: active
                    ? "var(--ink-primary)"
                    : available
                    ? "var(--ink-muted)"
                    : "var(--ink-faint)",
                  opacity: active || available ? 1 : 0.6,
                }}
                title={
                  available
                    ? `Use ${formatPackageManagerLabel(pm)}`
                    : `${formatPackageManagerLabel(pm)} (not detected on PATH)`
                }
              >
                {pm}
              </button>
            );
          })}
        </div>
      </div>

      {/* CLI not available warning */}
      {!selectedPmAvailable && (
        <div
          className="px-3 py-1.5 border-b flex items-center gap-1.5 font-mono-tech text-[9.5px]"
          style={{
            borderColor: "var(--rule)",
            backgroundColor: "rgba(217, 119, 6, 0.08)",
            color: "#d97706",
          }}
        >
          <AlertTriangle className="w-3 h-3 shrink-0" />
          <span>{selectedPm} was not found on PATH</span>
        </div>
      )}

      {/* Missing node_modules banner */}
      {status.missingNodeModules && (
        <div
          className="px-3 py-2 border-b flex items-center justify-between gap-2"
          style={{
            borderColor: "var(--rule)",
            backgroundColor: "rgba(217, 119, 6, 0.10)",
          }}
        >
          <div className="min-w-0">
            <div
              className="font-mono-tech text-[10px] font-medium flex items-center gap-1"
              style={{ color: "#d97706" }}
            >
              <AlertTriangle className="w-3 h-3 shrink-0" />
              <span>node_modules missing</span>
            </div>
            <div
              className="font-mono-tech text-[9px] truncate"
              style={{ color: "var(--ink-muted)" }}
            >
              Run {selectedPm} install in terminal
            </div>
          </div>
          <button
            type="button"
            disabled={busyKey !== null}
            onClick={() => void handleInstall()}
            className="h-6 px-2 rounded-[2px] border flex items-center gap-1 font-mono-tech text-[9.5px] shrink-0 cursor-pointer hover:opacity-90 disabled:opacity-40"
            style={{
              borderColor: "#d97706",
              backgroundColor: "#d97706",
              color: "#fff",
            }}
          >
            <Download className="w-2.5 h-2.5 stroke-[2]" />
            <span>{busyKey === "install" ? "Opening…" : "Install"}</span>
          </button>
        </div>
      )}

      {error && (
        <div
          className="px-3 py-2 border-b font-mono-tech text-[9.5px] leading-snug break-words"
          style={{
            borderColor: "var(--rule)",
            color: "var(--accent)",
            backgroundColor: "var(--accent-soft)",
          }}
        >
          {error}
        </div>
      )}

      {/* Scripts List */}
      <div className="max-h-[260px] overflow-y-auto py-1">
        {status.scripts.length === 0 ? (
          <div
            className="px-3 py-4 text-center font-mono-tech text-[10px]"
            style={{ color: "var(--ink-faint)" }}
          >
            No scripts defined in package.json
          </div>
        ) : (
          status.scripts.map((s) => (
            <div
              key={s.name}
              className="px-3 py-1.5 flex items-center justify-between gap-2 hover:bg-[var(--bg-hover)] group"
            >
              <div className="min-w-0 flex-1">
                <div
                  className="font-mono-tech text-[10.5px] font-medium truncate"
                  style={{ color: "var(--ink-primary)" }}
                >
                  {s.name}
                </div>
                <div
                  className="font-mono-tech text-[9px] truncate"
                  style={{ color: "var(--ink-faint)" }}
                  title={s.command}
                >
                  {s.command}
                </div>
              </div>
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() => void handleRun(s.name)}
                className="h-6 px-2 rounded-[2px] border flex items-center gap-1 font-mono-tech text-[9.5px] shrink-0 cursor-pointer transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-40"
                style={{
                  borderColor: "var(--rule-strong)",
                  color: "var(--ink-primary)",
                }}
                title={`Open terminal and run: ${selectedPm} run ${s.name}`}
              >
                <Play className="w-2.5 h-2.5 stroke-[2]" />
                <span>Run</span>
              </button>
            </div>
          ))
        )}
      </div>

      {/* Footer */}
      {!status.missingNodeModules && (
        <div
          className="px-2 py-1.5 border-t flex items-center justify-between gap-2"
          style={{ borderColor: "var(--rule)" }}
        >
          <div
            className="font-mono-tech text-[9px] flex items-center gap-1 truncate"
            style={{ color: "var(--ink-faint)" }}
          >
            <Terminal className="w-2.5 h-2.5 shrink-0" />
            <span>Opens OS terminal</span>
          </div>
          <button
            type="button"
            disabled={busyKey !== null}
            onClick={() => void handleInstall()}
            className="h-6 px-2 rounded-[2px] border flex items-center gap-1 font-mono-tech text-[9.5px] shrink-0 cursor-pointer hover:bg-[var(--bg-hover)] disabled:opacity-40"
            style={{
              borderColor: "var(--rule)",
              color: "var(--ink-secondary)",
            }}
            title={`Open terminal and run: ${selectedPm} install`}
          >
            <Download className="w-2.5 h-2.5 stroke-[1.6]" />
            <span>{selectedPm} install</span>
          </button>
        </div>
      )}
    </div>
  );
}
