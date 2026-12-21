import { useEffect, useMemo, useState } from "react";
import { Play, Sliders, Terminal } from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import type { WorkspaceItem } from "../../core/types";
import {
  Button,
  Dropdown,
  Input,
  Modal,
  SectionLabel,
  SegmentedButton,
  Textarea,
  cn,
} from "../../core/ui";
import type { FfmpegJobRequest } from "./api";

interface MediaStudioModalProps {
  t: Dictionary;
  item: WorkspaceItem;
  items?: WorkspaceItem[];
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
  | "opus"
  | "gif";

const FORMAT_OPTIONS: { id: FormatOption; label: string; ext: string; audioOnly?: boolean }[] = [
  { id: "mp4_h264", label: "MP4 · H.264", ext: "mp4" },
  { id: "mp4_h265", label: "MP4 · H.265", ext: "mp4" },
  { id: "webm_vp9", label: "WebM · VP9", ext: "webm" },
  { id: "mp3", label: "MP3 Audio", ext: "mp3", audioOnly: true },
  { id: "opus", label: "Opus Audio", ext: "opus", audioOnly: true },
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
  items,
  initialTargetMb,
  onClose,
  onSubmit,
}: MediaStudioModalProps) {
  const batchItems = items && items.length > 1 ? items : null;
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
      else if (format === "opus") parts.push("-c:a libopus", `-b:a ${audioKbps}k`);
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

  const handleRun = (e: React.FormEvent) => {
    e.preventDefault();
    if (batchItems) {
      const suffix =
        !isAudioOnly && strategy === "target" && Number(targetMb) > 0
          ? `_${targetMb}mb`
          : "_out";
      for (const target of batchItems) {
        const stem = stemOf(target.name);
        onSubmit({
          inputPath: target.path,
          outputFilename: `${stem}${suffix}.${selectedFmt.ext}`,
          mode: tab,
          format: tab === "ui" ? format : undefined,
          targetMb:
            tab === "ui" && !isAudioOnly && strategy === "target"
              ? Math.max(0.5, Number(targetMb) || 8)
              : null,
          crf: tab === "ui" && !isAudioOnly && strategy === "quality" ? crf : null,
          audioBitrateKbps: tab === "ui" ? audioKbps : null,
          maxHeight: tab === "ui" && !isAudioOnly ? maxHeight : null,
          fps: tab === "ui" && !isAudioOnly ? fps : null,
          muteAudio: tab === "ui" && !isAudioOnly ? muteAudio : false,
          rawArgs: tab === "raw" ? rawArgs.trim() : null,
        });
      }
      onClose();
      return;
    }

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
    <Modal
      title={batchItems ? "BATCH FFMPEG STUDIO" : "FFMPEG STUDIO"}
      subtitle={
        batchItems
          ? `${batchItems.length} media files selected`
          : `${item.name} (${item.sizeLabel})`
      }
      size="xl"
      overflowHidden
      onClose={onClose}
    >
      {/* Mode Tabs: Visual UI | Raw Command */}
      <div className="px-5 pt-3 border-b border-rule flex items-center gap-4">
        <button
          type="button"
          onClick={() => setTab("ui")}
          className={cn(
            "pb-2.5 text-[11.5px] flex items-center gap-1.5 border-b-2 transition-colors cursor-pointer",
            tab === "ui"
              ? "border-accent text-ink-primary font-normal"
              : "border-transparent text-ink-muted font-light"
          )}
        >
          <Sliders className="w-3.5 h-3.5 stroke-[1.3]" />
          <span>{t.mediaUiMode}</span>
        </button>

        <button
          type="button"
          onClick={() => setTab("raw")}
          className={cn(
            "pb-2.5 text-[11.5px] flex items-center gap-1.5 border-b-2 transition-colors cursor-pointer",
            tab === "raw"
              ? "border-accent text-ink-primary font-normal"
              : "border-transparent text-ink-muted font-light"
          )}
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
              <SectionLabel className="mb-2">FORMAT</SectionLabel>
              <div className="flex flex-wrap gap-1.5">
                {FORMAT_OPTIONS.map((opt) => (
                  <SegmentedButton
                    key={opt.id}
                    active={format === opt.id}
                    tone="ink"
                    size="sm"
                    onClick={() => setFormat(opt.id)}
                  >
                    {opt.label}
                  </SegmentedButton>
                ))}
              </div>
            </div>

            {/* Compression Mode (for video formats) */}
            {!isAudioOnly && format !== "gif" && (
              <div className="space-y-3 pt-2 border-t border-rule">
                <div className="flex items-center justify-between">
                  <SectionLabel as="span">COMPRESSION</SectionLabel>
                  <div className="flex items-center gap-1">
                    {(
                      [
                        { id: "target", label: "Target Size (MB)" },
                        { id: "quality", label: "Quality (CRF)" },
                      ] as const
                    ).map((opt) => (
                      <SegmentedButton
                        key={opt.id}
                        active={strategy === opt.id}
                        tone="accent"
                        size="xs"
                        className="px-2.5 text-[10.5px]"
                        onClick={() => setStrategy(opt.id)}
                      >
                        {opt.label}
                      </SegmentedButton>
                    ))}
                  </div>
                </div>

                {strategy === "target" ? (
                  <div className="flex items-center gap-2">
                    {[8, 25, 50, 100].map((mb) => (
                      <SegmentedButton
                        key={mb}
                        active={targetMb === String(mb)}
                        tone="accent-solid"
                        size="sm"
                        mono
                        className="px-3"
                        onClick={() => setTargetMb(String(mb))}
                      >
                        {mb} MB
                      </SegmentedButton>
                    ))}
                    <Input
                      type="number"
                      min={1}
                      step="0.5"
                      size="xs"
                      mono
                      value={targetMb}
                      onChange={(e) => setTargetMb(e.target.value)}
                      className="w-20 bg-transparent"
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
                    <span className="font-mono-tech text-[11px] w-16 text-right text-ink-primary">
                      CRF {crf}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Video Scale / FPS / Audio Row */}
            <div className="grid grid-cols-3 gap-3 pt-2 border-t border-rule">
              {!isAudioOnly && (
                <div className="min-w-0">
                  <SectionLabel className="text-[9.5px] tracking-[0.14em] mb-1.5">
                    SCALE
                  </SectionLabel>
                  <Dropdown
                    variant="field"
                    size="md"
                    value={String(maxHeight)}
                    options={[
                      { value: "0", label: "Original" },
                      { value: "1080", label: "1080p" },
                      { value: "720", label: "720p" },
                      { value: "480", label: "480p" },
                    ]}
                    onChange={(v) => setMaxHeight(Number(v))}
                  />
                </div>
              )}

              {!isAudioOnly && (
                <div className="min-w-0">
                  <SectionLabel className="text-[9.5px] tracking-[0.14em] mb-1.5">
                    FPS
                  </SectionLabel>
                  <Dropdown
                    variant="field"
                    size="md"
                    value={String(fps)}
                    options={[
                      { value: "0", label: "Original" },
                      { value: "60", label: "60 FPS" },
                      { value: "30", label: "30 FPS" },
                      { value: "24", label: "24 FPS" },
                    ]}
                    onChange={(v) => setFps(Number(v))}
                  />
                </div>
              )}

              {format !== "gif" && format !== "wav" && format !== "flac" && (
                <div className="min-w-0">
                  <SectionLabel className="text-[9.5px] tracking-[0.14em] mb-1.5">
                    AUDIO
                  </SectionLabel>
                  <Dropdown
                    variant="field"
                    size="md"
                    value={String(muteAudio ? -1 : audioKbps)}
                    options={[
                      { value: "96", label: "96 kbps" },
                      { value: "128", label: "128 kbps" },
                      { value: "192", label: "192 kbps" },
                      { value: "320", label: "320 kbps" },
                      ...(!isAudioOnly
                        ? [{ value: "-1", label: "Mute (-an)" }]
                        : []),
                    ]}
                    onChange={(val) => {
                      const v = Number(val);
                      if (v === -1) setMuteAudio(true);
                      else {
                        setMuteAudio(false);
                        setAudioKbps(v);
                      }
                    }}
                  />
                </div>
              )}
            </div>

            {/* Generated CLI Preview */}
            <div className="p-2.5 rounded-[2px] border border-rule bg-surface text-ink-secondary font-mono-tech text-[10.5px] leading-relaxed break-all">
              <div className="flex items-center justify-between mb-1">
                <span className="text-ink-faint">COMMAND PREVIEW</span>
                <button
                  type="button"
                  onClick={() => {
                    setRawArgs(
                      generatedArgsPreview.replace(/<[^>]+>/g, "-b:v 1400k")
                    );
                    setTab("raw");
                  }}
                  className="text-[10px] text-accent hover:underline cursor-pointer"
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
            <div className="text-[11px] font-light leading-relaxed text-ink-secondary">
              Pass real FFmpeg arguments directly. Use{" "}
              <code className="font-mono-tech">{"{input}"}</code> and{" "}
              <code className="font-mono-tech">{"{output}"}</code> placeholders,
              or type flags only (input &amp; output are added automatically).
            </div>
            <Textarea
              autoFocus
              mono
              value={rawArgs}
              onChange={(e) => setRawArgs(e.target.value)}
              rows={4}
              placeholder="-c:v libx264 -crf 22 -vf scale=1280:-2 -c:a aac -b:a 128k"
            />
          </div>
        )}

        {/* Output Filename + Run */}
        <div className="pt-3 border-t border-rule flex items-end gap-3">
          <div className="flex-1 min-w-0">
            <SectionLabel as="label" className="text-[9.5px] mb-1.5">
              OUTPUT FILE
            </SectionLabel>
            <Input
              type="text"
              size="sm"
              mono
              value={outputFilename}
              onChange={(e) => {
                setOutputFilename(e.target.value);
                setOutputEditedManually(true);
              }}
              className="w-full"
            />
          </div>

          <Button variant="ghost" onClick={onClose} className="px-3">
            {t.newFileCancel}
          </Button>

          <Button
            type="submit"
            variant="accent"
            disabled={!outputFilename.trim() || outputFilename.trim() === item.name}
            className="px-4"
          >
            <Play className="w-3 h-3 stroke-[1.6]" />
            <span>{t.mediaRun}</span>
          </Button>
        </div>
      </form>
    </Modal>
  );
}
