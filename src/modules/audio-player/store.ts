import { convertFileSrc } from "@tauri-apps/api/core";
import { isTauriRuntime } from "../../core/ipc";
import type { WorkspaceItem } from "../../core/types";
import { notifyError } from "../../core/notifications";

export const AUDIO_PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;

export interface AudioDeckState {
  track: WorkspaceItem | null;
  queue: WorkspaceItem[];
  playing: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  loop: boolean;
  autoAdvance: boolean;
  rateIndex: number;
  abLoop: { a: number | null; b: number | null };
  loadError: string | null;
}

const initialState: AudioDeckState = {
  track: null,
  queue: [],
  playing: false,
  currentTime: 0,
  duration: 0,
  volume: 0.9,
  muted: false,
  loop: false,
  autoAdvance: true,
  rateIndex: 2, // 1x
  abLoop: { a: null, b: null },
  loadError: null,
};

let state: AudioDeckState = { ...initialState };
const listeners = new Set<() => void>();

let audioEl: HTMLAudioElement | null = null;
let audioCtx: AudioContext | null = null;
let analyserNode: AnalyserNode | null = null;
let sourceNodeConnected = false;

function emit() {
  state = { ...state };
  listeners.forEach((fn) => fn());
}

export function subscribeAudioDeck(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getAudioDeckState(): AudioDeckState {
  return state;
}

export function getAudioAnalyser(): AnalyserNode | null {
  return analyserNode;
}

function ensureAudioElement(): HTMLAudioElement {
  if (audioEl) return audioEl;
  const el = new Audio();
  el.crossOrigin = "anonymous";
  el.preload = "metadata";
  el.volume = state.volume;

  el.addEventListener("loadedmetadata", () => {
    state.duration = Number.isFinite(el.duration) ? el.duration : 0;
    state.loadError = null;
    emit();
  });

  el.addEventListener("timeupdate", () => {
    const t = el.currentTime;
    const { a, b } = state.abLoop;
    if (a !== null && b !== null && b > a + 0.15 && t >= b) {
      el.currentTime = a;
      state.currentTime = a;
      emit();
      return;
    }
    state.currentTime = t;
    emit();
  });

  el.addEventListener("play", () => {
    state.playing = true;
    state.loadError = null;
    if (audioCtx && audioCtx.state === "suspended") {
      void audioCtx.resume().catch(() => {});
    }
    emit();
  });

  el.addEventListener("pause", () => {
    state.playing = false;
    emit();
  });

  el.addEventListener("ended", () => {
    state.playing = false;
    if (state.loop) {
      el.currentTime = 0;
      void el.play().catch(() => {});
      return;
    }
    if (state.autoAdvance && state.track && state.queue.length > 1) {
      const idx = state.queue.findIndex((q) => q.id === state.track?.id);
      if (idx >= 0 && idx < state.queue.length - 1) {
        loadAudioTrack(state.queue[idx + 1], state.queue, true);
        return;
      }
    }
    emit();
  });

  el.addEventListener("error", () => {
    state.playing = false;
    state.loadError = "Unable to decode audio in WebView. Try converting to MP3/WAV via FFmpeg Studio.";
    notifyError("Audio playback failed", state.loadError, {
      category: "media",
      source: "MOD.17 Audio",
      message: state.track ? `${state.track.name} — ${state.loadError}` : state.loadError,
    });
    emit();
  });

  audioEl = el;
  return el;
}

function ensureAnalyser(el: HTMLAudioElement) {
  if (sourceNodeConnected) return;
  try {
    const AudioContextCtor =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) return;
    audioCtx = new AudioContextCtor();
    const src = audioCtx.createMediaElementSource(el);
    analyserNode = audioCtx.createAnalyser();
    analyserNode.fftSize = 128;
    analyserNode.smoothingTimeConstant = 0.78;
    src.connect(analyserNode);
    analyserNode.connect(audioCtx.destination);
    sourceNodeConnected = true;
  } catch {
    analyserNode = null;
  }
}

export function loadAudioTrack(
  item: WorkspaceItem,
  queue: WorkspaceItem[],
  autoplay = false
): void {
  const el = ensureAudioElement();
  const isSame = state.track?.path === item.path;
  state.queue = queue;

  if (!isSame) {
    state.track = item;
    state.currentTime = 0;
    state.duration = 0;
    state.abLoop = { a: null, b: null };
    state.loadError = null;
    const src = isTauriRuntime() ? convertFileSrc(item.path) : "";
    if (src) {
      el.src = src;
      el.playbackRate = AUDIO_PLAYBACK_RATES[state.rateIndex];
      el.loop = state.loop;
      el.volume = state.muted ? 0 : state.volume;
      el.load();
    } else {
      state.loadError = "Audio playback requires Tauri desktop runtime.";
    }
  }
  emit();

  if (autoplay && el.src) {
    ensureAnalyser(el);
    void el.play().catch((err) => {
      state.loadError = String(err);
      emit();
    });
  }
}

export function toggleAudioPlay(): void {
  const el = ensureAudioElement();
  if (!state.track || !el.src) return;
  if (el.paused) {
    ensureAnalyser(el);
    if (audioCtx && audioCtx.state === "suspended") {
      void audioCtx.resume().catch(() => {});
    }
    void el.play().catch((err) => {
      state.loadError = String(err);
      emit();
    });
  } else {
    el.pause();
  }
}

export function seekAudio(seconds: number): void {
  const el = ensureAudioElement();
  if (!Number.isFinite(seconds)) return;
  const clamped = Math.max(0, Math.min(seconds, state.duration || el.duration || 0));
  el.currentTime = clamped;
  state.currentTime = clamped;
  emit();
}

export function skipAudio(deltaSec: number): void {
  seekAudio((audioEl?.currentTime ?? state.currentTime) + deltaSec);
}

export function setAudioVolume(vol: number): void {
  const el = ensureAudioElement();
  const clamped = Math.max(0, Math.min(1, vol));
  state.volume = clamped;
  state.muted = clamped === 0;
  el.volume = clamped;
  emit();
}

export function toggleAudioMute(): void {
  const el = ensureAudioElement();
  state.muted = !state.muted;
  el.volume = state.muted ? 0 : state.volume;
  emit();
}

export function toggleAudioLoop(): void {
  const el = ensureAudioElement();
  state.loop = !state.loop;
  el.loop = state.loop;
  emit();
}

export function toggleAudioAutoAdvance(): void {
  state.autoAdvance = !state.autoAdvance;
  emit();
}

export function cycleAudioRate(): void {
  const el = ensureAudioElement();
  state.rateIndex = (state.rateIndex + 1) % AUDIO_PLAYBACK_RATES.length;
  el.playbackRate = AUDIO_PLAYBACK_RATES[state.rateIndex];
  emit();
}

export function setAbPoint(point: "a" | "b" | "clear"): void {
  if (point === "clear") {
    state.abLoop = { a: null, b: null };
  } else if (point === "a") {
    const t = audioEl?.currentTime ?? state.currentTime;
    state.abLoop = {
      a: t,
      b: state.abLoop.b !== null && state.abLoop.b > t ? state.abLoop.b : null,
    };
  } else {
    const t = audioEl?.currentTime ?? state.currentTime;
    if (state.abLoop.a !== null && t > state.abLoop.a + 0.15) {
      state.abLoop = { ...state.abLoop, b: t };
    } else {
      state.abLoop = { a: 0, b: t };
    }
  }
  emit();
}

export function stopAndCloseAudioDeck(): void {
  if (audioEl) {
    audioEl.pause();
    audioEl.removeAttribute("src");
    audioEl.load();
  }
  state = { ...initialState, volume: state.volume };
  emit();
}

export function formatAudioTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00";
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}
