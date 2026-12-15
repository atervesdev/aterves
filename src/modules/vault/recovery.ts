import type { VaultRecoveryCodeEntry } from "./types";

/**
 * Parse a pasted or imported multi-line recovery / backup code block into
 * structured entries.
 *
 * - Splits by newline ONLY (never by spaces, so codes like Google's "1234 5678"
 *   stay intact).
 * - Ignores blank lines, divider rules (=== / --- / ***), and comment lines.
 * - Strips common list/index prefixes like "1.", "1)", "[01]", "-", "*", "•".
 * - Recognizes markdown checkboxes ("[ ] code" / "[x] code") as unused/used.
 */
export function parseRecoveryCodesBlock(raw: string): VaultRecoveryCodeEntry[] {
  const entries: VaultRecoveryCodeEntry[] = [];

  for (const rawLine of raw.split(/\r?\n/)) {
    let line = rawLine.trim();
    if (!line) continue;

    // Skip decorative divider lines and comments
    if (/^[=\-*_~]{3,}$/.test(line)) continue;
    if (line.startsWith("#") || line.startsWith("//")) continue;

    let used = false;

    // Strip optional bullet first so "- [x] code" works too
    line = line.replace(/^[-*•]\s+/, "");

    // Markdown checkbox prefix: [ ] / [x] / [X]
    const checkboxMatch = line.match(/^\[([ xX])\]\s+(.+)$/);
    if (checkboxMatch) {
      used = checkboxMatch[1].toLowerCase() === "x";
      line = checkboxMatch[2].trim();
    } else {
      // Numbered prefixes: "[01] CODE", "1. CODE", "01) CODE", "1: CODE"
      line = line
        .replace(/^\[\d{1,3}\]\s+/, "")
        .replace(/^\d{1,3}[.):]\s+/, "")
        .trim();
    }

    if (line) {
      entries.push({ code: line, used });
    }
  }

  return entries;
}

export function countRecoveryCodes(codes: VaultRecoveryCodeEntry[]): {
  total: number;
  unused: number;
  used: number;
} {
  const total = codes.length;
  const used = codes.filter((c) => c.used).length;
  return { total, unused: total - used, used };
}
