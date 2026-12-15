import { isTauriRuntime } from "../../core/ipc";
import { savePreference } from "../preferences/api";

export interface NoteColorTheme {
  id: string;
  label: string;
  swatch: string;
  headerBg: string;
  bodyBg: string;
  cardBg: string;
  border: string;
  isDefault?: boolean;
}

export const NOTE_COLORS: NoteColorTheme[] = [
  {
    id: "butter",
    label: "Butter",
    swatch: "#e7c95e",
    headerBg: "color-mix(in srgb, #e7c95e 26%, var(--bg-surface))",
    bodyBg: "color-mix(in srgb, #e7c95e 11%, var(--bg-canvas))",
    cardBg: "color-mix(in srgb, #e7c95e 14%, var(--bg-surface))",
    border: "color-mix(in srgb, #d4b038 48%, var(--rule-strong))",
  },
  {
    id: "matcha",
    label: "Matcha",
    swatch: "#7fb685",
    headerBg: "color-mix(in srgb, #7fb685 24%, var(--bg-surface))",
    bodyBg: "color-mix(in srgb, #7fb685 10%, var(--bg-canvas))",
    cardBg: "color-mix(in srgb, #7fb685 14%, var(--bg-surface))",
    border: "color-mix(in srgb, #6ba371 45%, var(--rule-strong))",
  },
  {
    id: "sakura",
    label: "Sakura",
    swatch: "#e2959c",
    headerBg: "color-mix(in srgb, #e2959c 24%, var(--bg-surface))",
    bodyBg: "color-mix(in srgb, #e2959c 10%, var(--bg-canvas))",
    cardBg: "color-mix(in srgb, #e2959c 14%, var(--bg-surface))",
    border: "color-mix(in srgb, #d07d85 45%, var(--rule-strong))",
  },
  {
    id: "mist",
    label: "Mist",
    swatch: "#7ca8d6",
    headerBg: "color-mix(in srgb, #7ca8d6 24%, var(--bg-surface))",
    bodyBg: "color-mix(in srgb, #7ca8d6 10%, var(--bg-canvas))",
    cardBg: "color-mix(in srgb, #7ca8d6 14%, var(--bg-surface))",
    border: "color-mix(in srgb, #6997c7 45%, var(--rule-strong))",
  },
  {
    id: "paper",
    label: "Paper",
    swatch: "#9a958d",
    headerBg: "var(--bg-surface)",
    bodyBg: "var(--bg-canvas)",
    cardBg: "transparent",
    border: "var(--rule-strong)",
    isDefault: true,
  },
];

export function getNoteColor(id?: string | null): NoteColorTheme {
  return NOTE_COLORS.find((c) => c.id === id) ?? NOTE_COLORS[NOTE_COLORS.length - 1];
}

const LAST_COLOR_STORAGE_KEY = "atelier:last-note-color";
const LAST_COLOR_PREF_KEY = "notesLastColor";
let cachedLastColor: string | null = null;

export function hydrateNoteColorFromPreferences(
  prefs: Record<string, string>
): void {
  const fromDb = prefs[LAST_COLOR_PREF_KEY];
  if (fromDb && NOTE_COLORS.some((c) => c.id === fromDb)) {
    cachedLastColor = fromDb;
    return;
  }
  if (typeof window === "undefined") return;
  try {
    const legacy = window.localStorage.getItem(LAST_COLOR_STORAGE_KEY);
    if (legacy && NOTE_COLORS.some((c) => c.id === legacy)) {
      cachedLastColor = legacy;
      if (isTauriRuntime()) {
        void savePreference(LAST_COLOR_PREF_KEY, legacy);
        window.localStorage.removeItem(LAST_COLOR_STORAGE_KEY);
      }
    }
  } catch {
    // ignore storage errors
  }
}

export function getLastNoteColor(): string {
  if (cachedLastColor) return cachedLastColor;
  if (!isTauriRuntime()) {
    try {
      const stored = window.localStorage.getItem(LAST_COLOR_STORAGE_KEY);
      if (stored && NOTE_COLORS.some((c) => c.id === stored)) {
        cachedLastColor = stored;
        return stored;
      }
    } catch {
      // ignore storage errors
    }
  }
  cachedLastColor = "butter";
  return cachedLastColor;
}

export function setLastNoteColor(colorId: string): void {
  if (!NOTE_COLORS.some((c) => c.id === colorId)) return;
  cachedLastColor = colorId;
  if (isTauriRuntime()) {
    void savePreference(LAST_COLOR_PREF_KEY, colorId);
    return;
  }
  try {
    window.localStorage.setItem(LAST_COLOR_STORAGE_KEY, colorId);
  } catch {
    // ignore storage errors
  }
}
