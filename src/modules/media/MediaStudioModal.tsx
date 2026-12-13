import { useEffect, useMemo, useState } from "react";
import { Play, Terminal, Sliders, X } from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import type { WorkspaceItem } from "../../core/types";
import type { FfmpegJobRequest } from "./api";

interface MediaStudioModalProps {
  t: Dictionary;
  item: WorkspaceItem;
  initialTargetMb?: number | null;
  onClose: () => void;
  onSubmit: (request: FfmpegJobRequest) => void;
}

type FormatOption =
  | "mp4_h264"
  | "mp4_h265"
  | "webm_vp9"
  | "mp3"
  | "wav"
  | "flac"
  | "gif";

const FORMAT_OPTIONS: { id: FormatOption; label: string; ext: string; audioOnly?: boolean }[] = [
  { id: "mp4_h264", label: "MP4 · H.264", ext: "mp4" },
  { id: "mp4_h265", label: "MP4 · H.265", ext: "mp4" },
  { id: "webm_vp9", label: "WebM · VP9", ext: "webm" },
  { id: "mp3", label: "MP3 Audio", ext: "mp3", audioOnly: true },
  { id: "wav", label: "WAV PCM", ext: "wav", audioOnly: true },
  { id: "flac", label: "FLAC", ext: "flac", audioOnly: true },
  { id: "gif", label: "GIF", ext: "gif" },
];

function stemOf(filename: string): string {
  const dot = filename.lastIndexOf(".");
  return dot > 0 ? filename.slice(0, dot) : filename;
}

export function MediaStudioModal({
  t,
  item,
  initialTargetMb,
  onClose,
  onSubmit,
}: MediaStudioModalProps) {
  const isAudioInput = item.category === "audio";
  const [tab, setTab] = useState<"ui" | "raw">("ui");

  const [strategy, setStrategy] = useState<"target" | "quality">(
    initialTargetMb ? "target" : isAudioInput ? "quality" : "target"
  );
  const [targetMb, setTargetMb] = useState<string>(
    String(initialTargetMb ?? 8)
  );
  const [format, setFormat] = useState<FormatOption>(
    isAudioInput ? "mp3" : "mp4_h264"
  );
  const [crf, setCrf] = useState<number>(24);
  const [audioKbps, setAudioKbps] = useState<number>(128);
  const [maxHeight, setMaxHeight] = useState<number>(0); // 0 = original
  const [fps, setFps] = useState<number>(0); // 0 = original
  const [muteAudio, setMuteAudio] = useState<boolean>(false);

  const selectedFmt =
    FORMAT_OPTIONS.find((f) => f.id === format) ?? FORMAT_OPTIONS[0];
  const isAudioOnly = Boolean(selectedFmt.audioOnly);

  const suggestedFilename = useMemo(() => {
    const stem = stemOf(item.name);
    const suffix =
      !isAudioOnly && strategy === "target" && Number(targetMb) > 0
        ? `_${targetMb}mb`
        : "_out";
    return `${stem}${suffix}.${selectedFmt.ext}`;
  }, [item.name, isAudioOnly, strategy, targetMb, selectedFmt.ext]);

  const [outputFilename, setOutputFilename] = useState<string>(suggestedFilename);
  const [outputEditedManually, setOutputEditedManually] = useState<boolean>(false);

  useEffect(() => {
    if (!outputEditedManually) {
      setOutputFilename(suggestedFilename);
    }
  }, [suggestedFilename, outputEditedManually]);

  const generatedArgsPreview = useMemo(() => {
    const parts: string[] = [];
    if (isAudioOnly) {
      parts.push("-vn");
      if (format === "mp3") parts.push("-c:a libmp3lame", `-b:a ${audioKbps}k`);
      else if (format === "wav") parts.push("-c:a pcm_s16le");
      else parts.push("-c:a flac");
    } else {
      const vf: string[] = [];
      if (maxHeight > 0) vf.push(`scale=-2:'min(${maxHeight},ih)'`);
      if (fps > 0) vf.push(`fps=${fps}`);
      if (vf.length > 0) parts.push(`-vf "${vf.join(",")}"`);

      if (format === "gif") {
        parts.push("-loop 0");
      } else {
        if (format === "mp4_h265") parts.push("-c:v libx265 -pix_fmt yuv420p");
        else if (format === "webm_vp9") parts.push("-c:v libvpx-vp9");
        else parts.push("-c:v libx264 -pix_fmt yuv420p");

        if (strategy === "target" && Number(targetMb) > 0) {
          parts.push(`<auto-bitrate for ${targetMb}MB>`);
        } else {
          parts.push(`-crf ${crf}`);
          if (format === "webm_vp9") parts.push("-b:v 0");
        }

        if (muteAudio) parts.push("-an");
        else if (format === "webm_vp9") parts.push(`-c:a libopus -b:a ${audioKbps}k`);
        else parts.push(`-c:a aac -b:a ${audioKbps}k`);

        if (format.startsWith("mp4")) parts.push("-movflags +faststart");
      }
    }
    return parts.join(" ");
  }, [isAudioOnly, format, audioKbps, maxHeight, fps, strategy, targetMb, crf, muteAudio]);

  const [rawArgs, setRawArgs] = useState<string>(
    isAudioInput
      ? "-vn -c:a libmp3lame -b:a 192k"
      : "-c:v libx264 -crf 23 -pix_fmt yuv420p -c:a aac -b:a 128k"
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const handleRun = (e: React.FormEvent) => {
    e.preventDefault();
    const outName = outputFilename.trim();
    if (!outName || outName === item.name) return;

    if (tab === "raw") {
      onSubmit({
        inputPath: item.path,
        outputFilename: outName,
        mode: "raw",
        rawArgs: rawArgs.trim(),
      });
    } else {
      onSubmit({
        inputPath: item.path,
        outputFilename: outName,
        mode: "ui",
        format,
        targetMb:
          !isAudioOnly && strategy === "target" ? Number(targetMb) || 8 : null,
        crf: strategy === "quality" ? crf : null,
        audioBitrateKbps: audioKbps,
        maxHeight: maxHeight > 0 ? maxHeight : null,
        fps: fps > 0 ? fps : null,
        muteAudio,
      });
    }
    onClose();
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: "rgba(0, 0, 0, 0.28)" }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[540px] border rounded-[3px] backdrop-blur-xl overflow-hidden"
        style={{
          backgroundColor: "var(--bg-glass)",
          borderColor: "var(--rule-strong)",
        }}
      >
        {/* Header */}
        <div
          className="px-5 py-3.5 border-b flex items-center justify-between"
          style={{ borderColor: "var(--rule)" }}
        >
          <div className="min-w-0 flex items-baseline gap-2.5">
            <span
              className="text-[10.5px] tracking-[0.2em] font-normal shrink-0"
              style={{ color: "var(--ink-muted)" }}
            >
              FFMPEG STUDIO
            </span>
            <span
              className="font-mono-tech text-[11px] truncate"
              style={{ color: "var(--ink-secondary)" }}
            >
              {item.name} ({item.sizeLabel})
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-6 h-6 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
            style={{ color: "var(--ink-muted)" }}
          >
            <X className="w-3.5 h-3.5 stroke-[1.3]" />
          </button>
        </div>

        {/* Mode Tabs: Visual UI | Raw Command */}
        <div
          className="px-5 pt-3 border-b flex items-center gap-4"
          style={{ borderColor: "var(--rule)" }}
        >
          <button
            type="button"
            onClick={() => setTab("ui")}
            className="pb-2.5 text-[11.5px] flex items-center gap-1.5 border-b-2 transition-colors cursor-pointer"
            style={{
              borderColor: tab === "ui" ? "var(--accent)" : "transparent",
              color: tab === "ui" ? "var(--ink-primary)" : "var(--ink-muted)",
              fontWeight: tab === "ui" ? 400 : 300,
            }}
          >
            <Sliders className="w-3.5 h-3.5 stroke-[1.3]" />
            <span>{t.mediaUiMode}</span>
          </button>

          <button
            type="button"
            onClick={() => setTab("raw")}
            className="pb-2.5 text-[11.5px] flex items-center gap-1.5 border-b-2 transition-colors cursor-pointer"
            style={{
              borderColor: tab === "raw" ? "var(--accent)" : "transparent",
              color: tab === "raw" ? "var(--ink-primary)" : "var(--ink-muted)",
              fontWeight: tab === "raw" ? 400 : 300,
            }}
          >
            <Terminal className="w-3.5 h-3.5 stroke-[1.3]" />
            <span>{t.mediaRawMode}</span>
          </button>
        </div>

        <form onSubmit={handleRun} className="p-5 space-y-4">
          {tab === "ui" ? (
            <>
              {/* Format Pills */}
              <div>
                <div
                  className="text-[10px] tracking-[0.16em] mb-2"
                  style={{ color: "var(--ink-muted)" }}
                >
                  FORMAT
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {FORMAT_OPTIONS.map((opt) => {
                    const active = format === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setFormat(opt.id)}
                        className="h-7 px-2.5 rounded-[2px] text-[11px] transition-colors cursor-pointer"
                        style={{
                          backgroundColor: active
                            ? "var(--ink-primary)"
                            : "var(--bg-surface)",
                          color: active
                            ? "var(--bg-canvas)"
                            : "var(--ink-secondary)",
                          fontWeight: active ? 400 : 300,
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Compression Mode (for video formats) */}
              {!isAudioOnly && format !== "gif" && (
                <div className="space-y-3 pt-2 border-t" style={{ borderColor: "var(--rule)" }}>
                  <div className="flex items-center justify-between">
                    <span
                      className="text-[10px] tracking-[0.16em]"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      COMPRESSION
                    </span>
                    <div className="flex items-center gap-1">
                      {(
                        [
                          { id: "target", label: "Target Size (MB)" },
                          { id: "quality", label: "Quality (CRF)" },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setStrategy(opt.id)}
                          className="h-6 px-2.5 rounded-[2px] text-[10.5px] cursor-pointer"
                          style={{
                            backgroundColor:
                              strategy === opt.id
                                ? "var(--accent-soft)"
                                : "var(--bg-surface)",
                            color:
                              strategy === opt.id
                                ? "var(--accent)"
                                : "var(--ink-muted)",
                          }}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {strategy === "target" ? (
                    <div className="flex items-center gap-2">
                      {[8, 25, 50, 100].map((mb) => (
                        <button
                          key={mb}
                          type="button"
                          onClick={() => setTargetMb(String(mb))}
                          className="h-7 px-3 rounded-[2px] font-mono-tech text-[11px] cursor-pointer"
                          style={{
                            backgroundColor:
                              targetMb === String(mb)
                                ? "var(--accent)"
                                : "var(--bg-surface)",
                            color:
                              targetMb === String(mb)
                                ? "var(--accent-ink)"
                                : "var(--ink-secondary)",
                          }}
                        >
                          {mb} MB
                        </button>
                      ))}
                      <input
                        type="number"
                        min={1}
                        step="0.5"
                        value={targetMb}
                        onChange={(e) => setTargetMb(e.target.value)}
                        className="w-20 h-7 px-2 rounded-[2px] border bg-transparent font-mono-tech text-[11px] outline-none"
                        style={{
                          borderColor: "var(--rule-strong)",
                          color: "var(--ink-primary)",
                        }}
                        placeholder="MB"
                      />
                    </div>
                  ) : (
                    <div className="flex items-center gap-3">
                      <input
                        type="range"
                        min={16}
                        max={36}
                        value={crf}
                        onChange={(e) => setCrf(Number(e.target.value))}
                        className="flex-1 accent-[var(--accent)] cursor-pointer"
                      />
                      <span
                        className="font-mono-tech text-[11px] w-16 text-right"
                        style={{ color: "var(--ink-primary)" }}
                      >
                        CRF {crf}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Video Scale / FPS / Audio Row */}
              <div
                className="grid grid-cols-3 gap-3 pt-2 border-t"
                style={{ borderColor: "var(--rule)" }}
              >
                {!isAudioOnly && (
                  <div>
                    <div
                      className="text-[9.5px] tracking-[0.14em] mb-1.5"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      SCALE
                    </div>
                    <select
                      value={maxHeight}
                      onChange={(e) => setMaxHeight(Number(e.target.value))}
                      className="w-full h-8 px-2 rounded-[2px] border text-[11.5px] font-light outline-none"
                      style={{
                        borderColor: "var(--rule-strong)",
                        backgroundColor: "var(--bg-elevated)",
                        color: "var(--ink-primary)",
                      }}
                    >
                      <option value={0}>Original</option>
                      <option value={1080}>1080p</option>
                      <option value={720}>720p</option>
                      <option value={480}>480p</option>
                    </select>
                  </div>
                )}

                {!isAudioOnly && (
                  <div>
                    <div
                      className="text-[9.5px] tracking-[0.14em] mb-1.5"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      FPS
                    </div>
                    <select
                      value={fps}
                      onChange={(e) => setFps(Number(e.target.value))}
                      className="w-full h-8 px-2 rounded-[2px] border text-[11.5px] font-light outline-none"
                      style={{
                        borderColor: "var(--rule-strong)",
                        backgroundColor: "var(--bg-elevated)",
                        color: "var(--ink-primary)",
                      }}
                    >
                      <option value={0}>Original</option>
                      <option value={60}>60 FPS</option>
                      <option value={30}>30 FPS</option>
                      <option value={24}>24 FPS</option>
                    </select>
                  </div>
                )}

                {format !== "gif" && format !== "wav" && format !== "flac" && (
                  <div>
                    <div
                      className="text-[9.5px] tracking-[0.14em] mb-1.5"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      AUDIO
                    </div>
                    <select
                      value={muteAudio ? -1 : audioKbps}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (v === -1) setMuteAudio(true);
                        else {
                          setMuteAudio(false);
                          setAudioKbps(v);
                        }
                      }}
                      className="w-full h-8 px-2 rounded-[2px] border text-[11.5px] font-light outline-none"
                      style={{
                        borderColor: "var(--rule-strong)",
                        backgroundColor: "var(--bg-elevated)",
                        color: "var(--ink-primary)",
                      }}
                    >
                      <option value={96}>96 kbps</option>
                      <option value={128}>128 kbps</option>
                      <option value={192}>192 kbps</option>
                      <option value={320}>320 kbps</option>
                      {!isAudioOnly && <option value={-1}>Mute (-an)</option>}
                    </select>
                  </div>
                )}
              </div>

              {/* Generated CLI Preview */}
              <div
                className="p-2.5 rounded-[2px] border font-mono-tech text-[10.5px] leading-relaxed break-all"
                style={{
                  borderColor: "var(--rule)",
                  backgroundColor: "var(--bg-surface)",
                  color: "var(--ink-secondary)",
                }}
              >
                <div className="flex items-center justify-between mb-1">
                  <span style={{ color: "var(--ink-faint)" }}>COMMAND PREVIEW</span>
                  <button
                    type="button"
                    onClick={() => {
                      setRawArgs(
                        generatedArgsPreview.replace(/<[^>]+>/g, "-b:v 1400k")
                      );
                      setTab("raw");
                    }}
                    className="text-[10px] hover:underline cursor-pointer"
                    style={{ color: "var(--accent)" }}
                  >
                    Edit raw →
                  </button>
                </div>
                <code>
                  ffmpeg -i "{item.name}" {generatedArgsPreview} "{outputFilename}"
                </code>
              </div>
            </>
          ) : (
            /* Raw FFmpeg CLI Mode */
            <div className="space-y-3">
              <div
                className="text-[11px] font-light leading-relaxed"
                style={{ color: "var(--ink-secondary)" }}
              >
                Pass real FFmpeg arguments directly. Use{" "}
                <code className="font-mono-tech">{"{input}"}</code> and{" "}
                <code className="font-mono-tech">{"{output}"}</code> placeholders,
                or type flags only (input &amp; output are added automatically).
              </div>
              <textarea
                autoFocus
                value={rawArgs}
                onChange={(e) => setRawArgs(e.target.value)}
                rows={4}
                placeholder="-c:v libx264 -crf 22 -vf scale=1280:-2 -c:a aac -b:a 128k"
                className="w-full p-3 rounded-[2px] border font-mono-tech text-[12px] font-light leading-relaxed outline-none resize-none"
                style={{
                  borderColor: "var(--rule-strong)",
                  backgroundColor: "var(--bg-elevated)",
                  color: "var(--ink-primary)",
                }}
              />
            </div>
          )}

          {/* Output Filename + Run */}
          <div
            className="pt-3 border-t flex items-end gap-3"
            style={{ borderColor: "var(--rule)" }}
          >
            <div className="flex-1 min-w-0">
              <label
                className="block text-[9.5px] tracking-[0.16em] mb-1.5"
                style={{ color: "var(--ink-muted)" }}
              >
                OUTPUT FILE
              </label>
              <input
                type="text"
                value={outputFilename}
                onChange={(e) => {
                  setOutputFilename(e.target.value);
                  setOutputEditedManually(true);
                }}
                className="w-full h-8 px-2.5 rounded-[2px] border font-mono-tech text-[11.5px] font-light outline-none"
                style={{
                  borderColor: "var(--rule-strong)",
                  backgroundColor: "var(--bg-elevated)",
                  color: "var(--ink-primary)",
                }}
              />
            </div>

            <button
              type="button"
              onClick={onClose}
              className="h-8 px-3 rounded-[2px] text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ color: "var(--ink-secondary)" }}
            >
              {t.newFileCancel}
            </button>

            <button
              type="submit"
              disabled={!outputFilename.trim() || outputFilename.trim() === item.name}
              className="h-8 px-4 rounded-[2px] flex items-center gap-1.5 text-[11.5px] font-normal transition-opacity hover:opacity-90 cursor-pointer disabled:opacity-35 disabled:cursor-default"
              style={{
                backgroundColor: "var(--accent)",
                color: "var(--accent-ink)",
              }}
            >
              <Play className="w-3 h-3 stroke-[1.6]" />
              <span>{t.mediaRun}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
