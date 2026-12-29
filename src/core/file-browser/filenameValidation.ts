const ILLEGAL_CHARS_RE = /[<>:"/\\|?*\x00-\x1f]/;
const RESERVED_WINDOWS_NAMES = new Set([
  "CON",
  "PRN",
  "AUX",
  "NUL",
  "COM1",
  "COM2",
  "COM3",
  "COM4",
  "COM5",
  "COM6",
  "COM7",
  "COM8",
  "COM9",
  "LPT1",
  "LPT2",
  "LPT3",
  "LPT4",
  "LPT5",
  "LPT6",
  "LPT7",
  "LPT8",
  "LPT9",
]);

export interface FilenameValidationResult {
  valid: boolean;
  error: string | null;
}

/**
 * Validates a single Windows filename (not a path).
 */
export function validateFilename(raw: string): FilenameValidationResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, error: "Name cannot be empty." };
  }
  if (trimmed === "." || trimmed === "..") {
    return { valid: false, error: 'Name cannot be "." or "..".' };
  }
  if (ILLEGAL_CHARS_RE.test(trimmed)) {
    return {
      valid: false,
      error: 'Name cannot contain < > : " / \\ | ? * or control characters.',
    };
  }
  if (raw.endsWith(".") || raw.endsWith(" ")) {
    return { valid: false, error: "Name cannot end with a dot or space." };
  }

  const base = trimmed.split(".")[0]?.toUpperCase() ?? "";
  if (RESERVED_WINDOWS_NAMES.has(base)) {
    return {
      valid: false,
      error: `"${base}" is a reserved Windows device name.`,
    };
  }

  return { valid: true, error: null };
}

/**
 * Generates a unique sibling filename (e.g. "report (1).md") avoiding case-insensitive collisions.
 */
export function suggestUniqueFilename(
  name: string,
  existingNames: Iterable<string>
): string {
  const taken = new Set<string>();
  for (const existing of existingNames) {
    taken.add(existing.toLowerCase());
  }
  if (!taken.has(name.toLowerCase())) return name;

  const dotIdx = name.lastIndexOf(".");
  const hasExt = dotIdx > 0;
  const stem = hasExt ? name.slice(0, dotIdx) : name;
  const ext = hasExt ? name.slice(dotIdx) : "";

  for (let i = 1; i < 10_000; i++) {
    const candidate = `${stem} (${i})${ext}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
  return `${stem} (${Date.now()})${ext}`;
}
