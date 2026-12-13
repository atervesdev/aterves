export type CsvDelimiter = "," | ";" | "\t" | "|";

export const DELIMITER_OPTIONS: ReadonlyArray<{
  value: CsvDelimiter;
  label: string;
  shortLabel: string;
}> = [
  { value: ",", label: "Comma (,)", shortLabel: "," },
  { value: ";", label: "Semicolon (;)", shortLabel: ";" },
  { value: "\t", label: "Tab (TSV)", shortLabel: "TAB" },
  { value: "|", label: "Pipe (|)", shortLabel: "|" },
];

/**
 * Strip UTF-8 BOM if present and normalize line endings to LF.
 */
function stripBom(text: string): string {
  return text.startsWith("\uFEFF") ? text.slice(1) : text;
}

/**
 * Auto-detect the most likely delimiter from the first few non-empty lines.
 */
export function detectDelimiter(rawText: string, ext?: string): CsvDelimiter {
  if (ext?.toLowerCase() === "tsv") return "\t";

  const text = stripBom(rawText);
  const sampleLines = text
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0)
    .slice(0, 8);

  if (sampleLines.length === 0) return ",";

  const candidates: CsvDelimiter[] = [",", ";", "\t", "|"];
  let bestDelimiter: CsvDelimiter = ",";
  let bestScore = -1;

  for (const delim of candidates) {
    const counts = sampleLines.map((line) => countUnquotedOccurrences(line, delim));
    const total = counts.reduce((a, b) => a + b, 0);
    if (total === 0) continue;

    // Prefer delimiters that appear consistently across lines
    const first = counts[0];
    const consistent = counts.every((c) => c === first && c > 0);
    const score = total + (consistent ? 100 : 0) + (delim === "," ? 0.5 : 0);

    if (score > bestScore) {
      bestScore = score;
      bestDelimiter = delim;
    }
  }

  return bestDelimiter;
}

function countUnquotedOccurrences(line: string, delim: string): number {
  let count = 0;
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (!inQuotes && ch === delim) {
      count++;
    }
  }
  return count;
}

/**
 * RFC 4180-compliant CSV/TSV parser supporting quoted fields, escaped quotes,
 * embedded newlines, and arbitrary single-char delimiters.
 */
export function parseCsv(rawText: string, delimiter: CsvDelimiter = ","): string[][] {
  const text = stripBom(rawText);
  if (text.length === 0) return [];

  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"' && field.length === 0) {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") {
        i++;
      }
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  // Flush final field/row unless the file ended cleanly with a trailing newline
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return normalizeGrid(rows);
}

/**
 * Ensure all rows have the same column count (at least 1 column if non-empty).
 */
export function normalizeGrid(rows: string[][]): string[][] {
  if (rows.length === 0) return [];
  const maxCols = Math.max(1, ...rows.map((r) => r.length));
  return rows.map((r) => {
    if (r.length === maxCols) return [...r];
    return [...r, ...Array<string>(maxCols - r.length).fill("")];
  });
}

/**
 * Serialize a 2D string grid back to RFC 4180 CSV/TSV text.
 */
export function serializeCsv(
  rows: string[][],
  delimiter: CsvDelimiter = ","
): string {
  if (rows.length === 0) return "";
  return rows
    .map((row) =>
      row
        .map((cell) => {
          const val = cell ?? "";
          const needsQuote =
            val.includes(delimiter) ||
            val.includes('"') ||
            val.includes("\n") ||
            val.includes("\r");
          if (!needsQuote) return val;
          return `"${val.replace(/"/g, '""')}"`;
        })
        .join(delimiter)
    )
    .join("\n");
}

/**
 * Convert a 0-based column index into spreadsheet letters (0 -> A, 26 -> AA).
 */
export function columnIndexToLetter(index: number): string {
  let n = index;
  let out = "";
  while (n >= 0) {
    out = String.fromCharCode((n % 26) + 65) + out;
    n = Math.floor(n / 26) - 1;
  }
  return out;
}

/**
 * Compare two cell strings naturally (numeric-aware, case-insensitive).
 */
export function compareCellValues(a: string, b: string): number {
  const ta = a.trim();
  const tb = b.trim();
  if (ta === tb) return 0;
  if (ta === "") return 1;
  if (tb === "") return -1;

  const na = Number(ta.replace(/,/g, ""));
  const nb = Number(tb.replace(/,/g, ""));
  if (!Number.isNaN(na) && !Number.isNaN(nb)) {
    return na - nb;
  }

  return ta.localeCompare(tb, undefined, { numeric: true, sensitivity: "base" });
}
