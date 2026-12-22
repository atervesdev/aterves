import { useCallback, useEffect, useState } from "react";
import { GitBranch, RefreshCw, Save } from "lucide-react";
import { Button, Input } from "../../core/ui";
import { notifyError, notifySuccess } from "../../core/notifications";
import {
  getGlobalGitConfig,
  setGlobalGitConfig,
  type GlobalGitConfigDto,
} from "./api";

export function GitConfigCard() {
  const [config, setConfig] = useState<GlobalGitConfigDto | null>(null);
  const [userName, setUserName] = useState("");
  const [userEmail, setUserEmail] = useState("");
  const [defaultBranch, setDefaultBranch] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadConfig = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getGlobalGitConfig();
      setConfig(data);
      setUserName(data.userName);
      setUserEmail(data.userEmail);
      setDefaultBranch(data.defaultBranch);
    } catch (err) {
      notifyError("Failed to read global Git config", err, {
        category: "system",
        source: "Git",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const handleSave = async () => {
    if (saving || !config?.gitAvailable) return;
    setSaving(true);
    try {
      const updated = await setGlobalGitConfig(userName, userEmail, defaultBranch);
      setConfig(updated);
      setUserName(updated.userName);
      setUserEmail(updated.userEmail);
      setDefaultBranch(updated.defaultBranch);
      notifySuccess("Saved global Git config", {
        category: "system",
        source: "Git",
      });
    } catch (err) {
      notifyError("Failed to save global Git config", err, {
        category: "system",
        source: "Git",
      });
    } finally {
      setSaving(false);
    }
  };

  const dirty =
    config !== null &&
    (userName !== config.userName ||
      userEmail !== config.userEmail ||
      defaultBranch !== config.defaultBranch);

  return (
    <div
      className="p-4 border rounded-[2px] space-y-3"
      style={{
        borderColor: "var(--rule)",
        backgroundColor: "var(--bg-surface)",
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <GitBranch
              className="w-3.5 h-3.5 stroke-[1.4]"
              style={{ color: "var(--accent)" }}
            />
            <span
              className="font-mono-tech text-[12px] font-medium"
              style={{ color: "var(--ink-primary)" }}
            >
              git (Global Config)
            </span>
            {config && (
              <span
                className="font-mono-tech text-[9.5px] px-1.5 py-[1px] rounded-[2px]"
                style={{
                  backgroundColor: config.gitAvailable
                    ? "var(--bg-active)"
                    : "var(--accent-soft)",
                  color: config.gitAvailable ? "var(--ink-secondary)" : "var(--accent)",
                }}
              >
                {config.gitAvailable ? "READY" : "NOT FOUND"}
              </span>
            )}
          </div>
          <p
            className="text-[11.5px] font-light mt-0.5"
            style={{ color: "var(--ink-muted)" }}
          >
            Global identity and default branch used across all Git workspaces (PLG.26).
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadConfig()}
          disabled={loading}
          className="h-7 px-2 rounded-[2px] border flex items-center gap-1 text-[10.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-40 shrink-0"
          style={{
            borderColor: "var(--rule-strong)",
            color: "var(--ink-secondary)",
          }}
        >
          <RefreshCw className={`w-3 h-3 stroke-[1.3] ${loading ? "animate-spin" : ""}`} />
          <span>Reload</span>
        </button>
      </div>

      {config?.gitAvailable && (
        <div className="space-y-2.5 pt-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label
                className="block font-mono-tech text-[9.5px] uppercase tracking-[0.12em] mb-1"
                style={{ color: "var(--ink-muted)" }}
              >
                user.name
              </label>
              <Input
                type="text"
                value={userName}
                onChange={(e) => setUserName(e.target.value)}
                placeholder="Your Name"
                className="font-mono-tech text-[11.5px]"
              />
            </div>

            <div>
              <label
                className="block font-mono-tech text-[9.5px] uppercase tracking-[0.12em] mb-1"
                style={{ color: "var(--ink-muted)" }}
              >
                user.email
              </label>
              <Input
                type="email"
                value={userEmail}
                onChange={(e) => setUserEmail(e.target.value)}
                placeholder="you@example.com"
                className="font-mono-tech text-[11.5px]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label
                className="block font-mono-tech text-[9.5px] uppercase tracking-[0.12em] mb-1"
                style={{ color: "var(--ink-muted)" }}
              >
                init.defaultBranch
              </label>
              <Input
                type="text"
                value={defaultBranch}
                onChange={(e) => setDefaultBranch(e.target.value)}
                placeholder="main"
                className="font-mono-tech text-[11.5px]"
              />
            </div>

            <div>
              <label
                className="block font-mono-tech text-[9.5px] uppercase tracking-[0.12em] mb-1"
                style={{ color: "var(--ink-muted)" }}
              >
                credential.helper (read-only)
              </label>
              <div
                className="h-8 px-2.5 rounded-[2px] border flex items-center font-mono-tech text-[11px] truncate"
                style={{
                  borderColor: "var(--rule)",
                  backgroundColor: "var(--bg-canvas)",
                  color: config.credentialHelper ? "var(--ink-secondary)" : "var(--ink-faint)",
                }}
              >
                {config.credentialHelper || "not configured"}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <span
              className="font-mono-tech text-[10px] truncate"
              style={{ color: "var(--ink-faint)" }}
            >
              {config.version || "git"}
            </span>
            <Button
              variant="primary"
              size="sm"
              disabled={!dirty || saving}
              onClick={() => void handleSave()}
            >
              <Save className="w-3 h-3 mr-1" />
              <span>{saving ? "Saving..." : "Save Global Config"}</span>
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
