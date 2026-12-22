import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { Check, Copy, ExternalLink, FolderOpen, RefreshCw } from "lucide-react";
import { isTauriRuntime } from "../../ipc";
import { getModulesSnapshot, subscribeModules } from "../../registry";
import { checkMediaTools, type MediaToolsStatus } from "../../../modules/media/api";
import { savePreference } from "../../../modules/preferences/api";
import { GitConfigCard } from "../../../modules/git";

interface ToolsPageProps {
  ffmpegPath: string;
  onFfmpegPathChange: (val: string) => void;
  ffprobePath: string;
  onFfprobePathChange: (val: string) => void;
  ytDlpPath: string;
  onYtDlpPathChange: (val: string) => void;
  waifu2xPath: string;
  onWaifu2xPathChange: (val: string) => void;
}

interface ToolRowProps {
  name: string;
  description: string;
  prefKey: string;
  value: string;
  placeholder: string;
  found?: boolean;
  version?: string;
  testedWith?: string;
  installCmd?: string;
  sourceUrl?: string;
  models?: string[];
  onChange: (val: string) => void;
}

function ToolRow({
  name,
  description,
  prefKey,
  value,
  placeholder,
  found,
  version,
  testedWith,
  installCmd,
  sourceUrl,
  models,
  onChange,
}: ToolRowProps) {
  const [copiedCmd, setCopiedCmd] = useState(false);

  const handleBrowse = async () => {
    if (!isTauriRuntime()) return;
    try {
      const selected = await openDialog({
        multiple: false,
        directory: false,
        title: `Select ${name} executable`,
        filters: [{ name: "Executable", extensions: ["exe"] }],
      });
      if (typeof selected === "string" && selected.trim()) {
        onChange(selected);
        void savePreference(prefKey, selected);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleCopyCmd = () => {
    if (!installCmd) return;
    void navigator.clipboard?.writeText(installCmd);
    setCopiedCmd(true);
    window.setTimeout(() => setCopiedCmd(false), 1500);
  };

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
            <span
              className="font-mono-tech text-[12px] font-medium"
              style={{ color: "var(--ink-primary)" }}
            >
              {name}
            </span>
            {found !== undefined && (
              <span
                className="font-mono-tech text-[9.5px] px-1.5 py-[1px] rounded-[2px]"
                style={{
                  backgroundColor: found
                    ? "var(--bg-active)"
                    : "var(--accent-soft)",
                  color: found ? "var(--ink-secondary)" : "var(--accent)",
                }}
              >
                {found ? "READY" : "NOT FOUND"}
              </span>
            )}
          </div>
          <p
            className="text-[11.5px] font-light mt-0.5"
            style={{ color: "var(--ink-muted)" }}
          >
            {description}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <input
          type="text"
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            void savePreference(prefKey, e.target.value);
          }}
          placeholder={`${placeholder} (blank = system PATH)`}
          className="flex-1 min-w-0 h-8 px-2.5 rounded-[2px] border bg-transparent font-mono-tech text-[11.5px] font-light outline-none placeholder:text-[var(--ink-faint)]"
          style={{
            borderColor: "var(--rule-strong)",
            backgroundColor: "var(--bg-elevated)",
            color: "var(--ink-primary)",
          }}
        />

        <button
          type="button"
          onClick={() => void handleBrowse()}
          className="h-8 px-2.5 rounded-[2px] border flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
          style={{
            borderColor: "var(--rule-strong)",
            color: "var(--ink-secondary)",
          }}
          title="Browse executable"
        >
          <FolderOpen className="w-3.5 h-3.5 stroke-[1.3]" />
          <span>Browse</span>
        </button>
      </div>

      {(testedWith || installCmd || sourceUrl) && (
        <div
          className="pt-2 border-t flex flex-wrap items-center justify-between gap-2 text-[10.5px]"
          style={{ borderColor: "var(--rule)" }}
        >
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            {testedWith && (
              <span className="font-light" style={{ color: "var(--ink-muted)" }}>
                Tested with{" "}
                <span
                  className="font-mono-tech"
                  style={{ color: "var(--ink-secondary)" }}
                >
                  {testedWith}
                </span>
              </span>
            )}

            {sourceUrl && (
              <a
                href={sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-mono-tech text-[10px] hover:underline"
                style={{ color: "var(--accent)" }}
              >
                <span>Source</span>
                <ExternalLink className="w-2.5 h-2.5 stroke-[1.5]" />
              </a>
            )}
          </div>

          {installCmd && (
            <button
              type="button"
              onClick={handleCopyCmd}
              className="h-6 px-2 rounded-[2px] border flex items-center gap-1.5 font-mono-tech text-[10px] hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{
                borderColor: "var(--rule)",
                backgroundColor: "var(--bg-elevated)",
                color: copiedCmd ? "var(--accent)" : "var(--ink-secondary)",
              }}
              title="Copy install command"
            >
              <span>{installCmd}</span>
              {copiedCmd ? (
                <Check className="w-2.5 h-2.5 stroke-[1.6]" />
              ) : (
                <Copy className="w-2.5 h-2.5 stroke-[1.3]" />
              )}
            </button>
          )}
        </div>
      )}

      {models !== undefined && found && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className="font-mono-tech text-[9.5px] uppercase tracking-[0.08em]"
            style={{ color: "var(--ink-faint)" }}
          >
            Models:
          </span>
          {models.length > 0 ? (
            models.map((m) => (
              <span
                key={m}
                className="font-mono-tech text-[9.5px] px-1.5 py-[1px] rounded-[2px] border"
                style={{
                  borderColor: "var(--rule)",
                  backgroundColor: "var(--bg-elevated)",
                  color: "var(--ink-secondary)",
                }}
              >
                {m}
              </span>
            ))
          ) : (
            <span
              className="font-mono-tech text-[9.5px]"
              style={{ color: "var(--accent)" }}
            >
              No models-* folders found beside executable
            </span>
          )}
        </div>
      )}

      {version && (
        <div
          className="font-mono-tech text-[10px] truncate"
          style={{ color: "var(--ink-faint)" }}
        >
          {version}
        </div>
      )}
    </div>
  );
}

export function ToolsPage({
  ffmpegPath,
  onFfmpegPathChange,
  ffprobePath,
  onFfprobePathChange,
  ytDlpPath,
  onYtDlpPathChange,
  waifu2xPath,
  onWaifu2xPathChange,
}: ToolsPageProps) {
  const [status, setStatus] = useState<MediaToolsStatus | null>(null);
  const [checking, setChecking] = useState(false);
  const modules = useSyncExternalStore(subscribeModules, getModulesSnapshot);
  const gitEnabled = modules.some((m) => m.id === "git" && m.enabled);

  const recheck = useCallback(async () => {
    setChecking(true);
    try {
      const res = await checkMediaTools();
      setStatus(res);
    } catch (err) {
      console.error(err);
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    void recheck();
  }, [ffmpegPath, ffprobePath, ytDlpPath, waifu2xPath, recheck]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <p className="text-[12px] font-light" style={{ color: "var(--ink-muted)" }}>
          Leave blank to resolve binaries automatically from your system PATH, or browse directly to an executable.
        </p>

        <button
          onClick={() => void recheck()}
          disabled={checking}
          className="h-7 px-2.5 rounded-[2px] border flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer disabled:opacity-40"
          style={{
            borderColor: "var(--rule-strong)",
            color: "var(--ink-secondary)",
          }}
        >
          <RefreshCw
            className={`w-3 h-3 stroke-[1.3] ${checking ? "animate-spin" : ""}`}
          />
          <span>Re-scan</span>
        </button>
      </div>

      <ToolRow
        name="ffmpeg"
        description="Video compression, format conversion, and image optimization."
        prefKey="ffmpegPath"
        value={ffmpegPath}
        placeholder="ffmpeg"
        found={status?.ffmpegFound}
        version={status?.ffmpegVersion}
        testedWith="Winget (Gyan.FFmpeg)"
        installCmd="winget install Gyan.FFmpeg"
        onChange={onFfmpegPathChange}
      />

      <ToolRow
        name="ffprobe"
        description="Media telemetry (resolution, codec, FPS, bitrate, duration)."
        prefKey="ffprobePath"
        value={ffprobePath}
        placeholder="ffprobe"
        found={status?.ffprobeFound}
        testedWith="Winget (Gyan.FFmpeg)"
        onChange={onFfprobePathChange}
      />

      <ToolRow
        name="yt-dlp"
        description="Downloads YouTube videos (MP4) and audio (MP3) from Smart Clipboard & Embedded YouTube."
        prefKey="ytDlpPath"
        value={ytDlpPath}
        placeholder="yt-dlp"
        found={status?.ytDlpFound}
        version={status?.ytDlpVersion ? `yt-dlp ${status.ytDlpVersion}` : undefined}
        testedWith="Winget (yt-dlp.yt-dlp)"
        installCmd="winget install yt-dlp.yt-dlp"
        onChange={onYtDlpPathChange}
      />

      <ToolRow
        name="waifu2x-ncnn-vulkan"
        description="AI image enlargement & denoising (2×–32×) with Vulkan GPU acceleration."
        prefKey="waifu2xPath"
        value={waifu2xPath}
        placeholder="waifu2x-ncnn-vulkan.exe"
        found={status?.waifu2xFound}
        testedWith="nihui/waifu2x-ncnn-vulkan"
        sourceUrl="https://github.com/nihui/waifu2x-ncnn-vulkan/releases"
        models={status?.waifu2xModels}
        onChange={onWaifu2xPathChange}
      />

      {gitEnabled && <GitConfigCard />}
    </div>
  );
}
