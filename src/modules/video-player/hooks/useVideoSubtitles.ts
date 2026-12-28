import { useEffect, useMemo, useState, type RefObject } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import JASSUB from "jassub";
import type { WorkspaceItem } from "../../../core/types";
import {
  extractVideoSubtitle,
  probeMedia,
  type VideoSubtitleStream,
} from "../../../core/mediaApi";
import {
  convertSrtToWebVtt,
  detectTextEncoding,
  filterSupportedSubtitleStreams,
  findExternalSubtitleMatch,
  pickPreferredEmbeddedSubtitle,
  type ActiveSubtitleSource,
} from "../videoHelpers";

interface UseVideoSubtitlesOptions {
  itemId: string;
  itemPath: string;
  itemRelPath: string;
  subtitleFiles: WorkspaceItem[];
  videoRef: RefObject<HTMLVideoElement | null>;
}

export function useVideoSubtitles({
  itemId,
  itemPath,
  itemRelPath,
  subtitleFiles,
  videoRef,
}: UseVideoSubtitlesOptions) {
  const [subtitleUrl, setSubtitleUrl] = useState<string | null>(null);
  const [assContent, setAssContent] = useState<string | null>(null);
  const [subtitleStatus, setSubtitleStatus] = useState("");
  const [embeddedSubtitleStreams, setEmbeddedSubtitleStreams] = useState<
    VideoSubtitleStream[]
  >([]);
  const [activeSubtitleSource, setActiveSubtitleSource] =
    useState<ActiveSubtitleSource>("off");

  const externalSubtitleMatch = useMemo(
    () => findExternalSubtitleMatch(itemRelPath, subtitleFiles),
    [itemRelPath, subtitleFiles]
  );

  // Auto-select external subtitle if present, else probe embedded streams
  useEffect(() => {
    let cancelled = false;
    setEmbeddedSubtitleStreams([]);
    setSubtitleUrl(null);
    setAssContent(null);
    setSubtitleStatus("");
    setActiveSubtitleSource(externalSubtitleMatch ? "external" : "off");

    void probeMedia(itemId, itemPath)
      .then((result) => {
        if (cancelled || !result) return;
        const supported = filterSupportedSubtitleStreams(result.subtitleStreams);
        setEmbeddedSubtitleStreams(supported);
        if (!externalSubtitleMatch) {
          const preferred = pickPreferredEmbeddedSubtitle(supported);
          if (preferred) setActiveSubtitleSource(preferred.streamIndex);
        }
      })
      .catch((err) =>
        console.info("[video-player] embedded subtitle probe failed:", err)
      );

    return () => {
      cancelled = true;
    };
  }, [itemId, itemPath, externalSubtitleMatch]);

  // Load whichever subtitle source is currently active
  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;
    setSubtitleUrl(null);
    setAssContent(null);
    setSubtitleStatus("");

    if (activeSubtitleSource === "off") return;

    if (activeSubtitleSource === "external") {
      if (!externalSubtitleMatch) return;
      void (async () => {
        try {
          const response = await fetch(
            convertFileSrc(externalSubtitleMatch.path)
          );
          if (!response.ok) {
            throw new Error(
              `Subtitle file could not be read (${response.status})`
            );
          }
          const bytes = await response.arrayBuffer();
          const encoding = detectTextEncoding(bytes);
          let text = new TextDecoder(encoding)
            .decode(bytes)
            .replace(/^\uFEFF/, "");
          if (externalSubtitleMatch.ext.toLowerCase() === "ass") {
            if (!cancelled) setAssContent(text);
            return;
          }
          if (externalSubtitleMatch.ext.toLowerCase() === "srt") {
            text = convertSrtToWebVtt(text);
          }
          objectUrl = URL.createObjectURL(
            new Blob([text], { type: "text/vtt" })
          );
          if (!cancelled) setSubtitleUrl(objectUrl);
        } catch (err) {
          console.info("[video-player] subtitle load failed:", err);
          if (!cancelled) {
            setSubtitleStatus(err instanceof Error ? err.message : String(err));
          }
        }
      })();
      return () => {
        cancelled = true;
        if (objectUrl) URL.revokeObjectURL(objectUrl);
      };
    }

    const track = embeddedSubtitleStreams.find(
      (stream) => stream.streamIndex === activeSubtitleSource
    );
    if (!track) return;

    setSubtitleStatus(`Extracting ${track.language || "subtitle"}…`);
    void extractVideoSubtitle(itemPath, track.streamIndex, track.codec)
      .then((text) => {
        if (cancelled) return;
        if (["ass", "ssa"].includes(track.codec)) {
          setAssContent(text);
        } else {
          const vtt =
            track.codec === "webvtt" ? text : convertSrtToWebVtt(text);
          objectUrl = URL.createObjectURL(
            new Blob([vtt], { type: "text/vtt" })
          );
          setSubtitleUrl(objectUrl);
        }
        setSubtitleStatus("");
      })
      .catch((err) => {
        console.error("[video-player] embedded subtitle extraction failed:", err);
        if (!cancelled) {
          setSubtitleStatus(err instanceof Error ? err.message : String(err));
        }
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [
    activeSubtitleSource,
    embeddedSubtitleStreams,
    externalSubtitleMatch,
    itemPath,
  ]);

  // JASSUB renderer for ASS/SSA subtitles
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !assContent || activeSubtitleSource === "off") return;
    let cancelled = false;
    let renderer: JASSUB | null = null;
    let workerErrorHandler: ((event: ErrorEvent) => void) | null = null;
    let readyTimer = 0;
    setSubtitleStatus("Loading ASS subtitles…");
    try {
      renderer = new JASSUB({ video, subContent: assContent });
      const worker = renderer._worker;
      workerErrorHandler = (event: ErrorEvent) => {
        console.error(
          "[video-player] JASSUB worker error:",
          event.message,
          event.filename,
          event.lineno
        );
        if (!cancelled) {
          setSubtitleStatus(
            `ASS worker failed to load${event.message ? `: ${event.message}` : ""}`
          );
        }
      };
      worker.addEventListener("error", workerErrorHandler);
      readyTimer = window.setTimeout(() => {
        if (!cancelled) {
          setSubtitleStatus("ASS renderer is taking too long to start");
        }
      }, 12000);
      void renderer.ready
        .then(() => {
          window.clearTimeout(readyTimer);
          if (!cancelled) setSubtitleStatus("");
        })
        .catch((err: unknown) => {
          window.clearTimeout(readyTimer);
          console.error("[video-player] JASSUB failed:", err);
          if (!cancelled) setSubtitleStatus("ASS subtitle rendering failed");
        });
    } catch (err) {
      window.clearTimeout(readyTimer);
      console.error("[video-player] JASSUB initialization failed:", err);
      setSubtitleStatus("ASS subtitle rendering is unavailable");
    }
    return () => {
      cancelled = true;
      window.clearTimeout(readyTimer);
      if (renderer && workerErrorHandler) {
        renderer._worker.removeEventListener("error", workerErrorHandler);
      }
      if (renderer) {
        void renderer.destroy().catch((err: unknown) =>
          console.warn("[video-player] JASSUB cleanup failed:", err)
        );
      }
    };
  }, [assContent, activeSubtitleSource, itemId, itemPath, videoRef]);

  const hasAnySubtitles =
    Boolean(externalSubtitleMatch) || embeddedSubtitleStreams.length > 0;
  const subtitlesActive = activeSubtitleSource !== "off";

  return {
    subtitleUrl,
    subtitleStatus,
    externalSubtitleMatch,
    embeddedSubtitleStreams,
    activeSubtitleSource,
    setActiveSubtitleSource,
    hasAnySubtitles,
    subtitlesActive,
  };
}
