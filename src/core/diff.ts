export type DiffLineKind = "equal" | "add" | "del";

export interface UnifiedDiffLine {
  kind: DiffLineKind;
  leftLine: number | null;
  rightLine: number | null;
  text: string;
}

export interface SplitDiffRow {
  leftNum: number | null;
  leftText: string;
  leftKind: DiffLineKind | "empty";
  rightNum: number | null;
  rightText: string;
  rightKind: DiffLineKind | "empty";
}

export interface DiffResult {
  unified: UnifiedDiffLine[];
  split: SplitDiffRow[];
  added: number;
  removed: number;
  unchanged: number;
}

/**
 * Clean LCS line diff for text/code comparison (shared by core Notes history & Compare plugin).
 */
export function computeLineDiff(
  leftRaw: string,
  rightRaw: string,
  ignoreWhitespace = false
): DiffResult {
  const left = leftRaw.replace(/\r\n/g, "\n").split("\n");
  const right = rightRaw.replace(/\r\n/g, "\n").split("\n");

  const norm = (s: string) => (ignoreWhitespace ? s.trim().replace(/\s+/g, " ") : s);

  const m = left.length;
  const n = right.length;

  // Guard for very huge files (>4000 lines): simple prefix/suffix + linear scan fallback
  if (m * n > 2_500_000) {
    const unified: UnifiedDiffLine[] = [];
    const split: SplitDiffRow[] = [];
    const maxLen = Math.max(m, n);
    let added = 0;
    let removed = 0;
    let unchanged = 0;
    for (let i = 0; i < maxLen; i++) {
      const l = i < m ? left[i] : undefined;
      const r = i < n ? right[i] : undefined;
      if (l !== undefined && r !== undefined && norm(l) === norm(r)) {
        unchanged++;
        unified.push({ kind: "equal", leftLine: i + 1, rightLine: i + 1, text: l });
        split.push({
          leftNum: i + 1,
          leftText: l,
          leftKind: "equal",
          rightNum: i + 1,
          rightText: r,
          rightKind: "equal",
        });
      } else {
        if (l !== undefined) {
          removed++;
          unified.push({ kind: "del", leftLine: i + 1, rightLine: null, text: l });
        }
        if (r !== undefined) {
          added++;
          unified.push({ kind: "add", leftLine: null, rightLine: i + 1, text: r });
        }
        split.push({
          leftNum: l !== undefined ? i + 1 : null,
          leftText: l ?? "",
          leftKind: l !== undefined ? "del" : "empty",
          rightNum: r !== undefined ? i + 1 : null,
          rightText: r ?? "",
          rightKind: r !== undefined ? "add" : "empty",
        });
      }
    }
    return { unified, split, added, removed, unchanged };
  }

  // Standard DP LCS table
  const dp: Uint32Array[] = Array.from({ length: m + 1 }, () => new Uint32Array(n + 1));
  for (let i = m - 1; i >= 0; i--) {
    const row = dp[i];
    const nextRow = dp[i + 1];
    const ln = norm(left[i]);
    for (let j = n - 1; j >= 0; j--) {
      if (ln === norm(right[j])) {
        row[j] = nextRow[j + 1] + 1;
      } else {
        row[j] = nextRow[j] >= row[j + 1] ? nextRow[j] : row[j + 1];
      }
    }
  }

  const unified: UnifiedDiffLine[] = [];
  let i = 0;
  let j = 0;
  let added = 0;
  let removed = 0;
  let unchanged = 0;

  while (i < m && j < n) {
    if (norm(left[i]) === norm(right[j])) {
      unified.push({ kind: "equal", leftLine: i + 1, rightLine: j + 1, text: left[i] });
      unchanged++;
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      unified.push({ kind: "del", leftLine: i + 1, rightLine: null, text: left[i] });
      removed++;
      i++;
    } else {
      unified.push({ kind: "add", leftLine: null, rightLine: j + 1, text: right[j] });
      added++;
      j++;
    }
  }
  while (i < m) {
    unified.push({ kind: "del", leftLine: i + 1, rightLine: null, text: left[i] });
    removed++;
    i++;
  }
  while (j < n) {
    unified.push({ kind: "add", leftLine: null, rightLine: j + 1, text: right[j] });
    added++;
    j++;
  }

  // Pair deletions & additions into aligned split rows
  const split: SplitDiffRow[] = [];
  let idx = 0;
  while (idx < unified.length) {
    const cur = unified[idx];
    if (cur.kind === "equal") {
      split.push({
        leftNum: cur.leftLine,
        leftText: cur.text,
        leftKind: "equal",
        rightNum: cur.rightLine,
        rightText: cur.text,
        rightKind: "equal",
      });
      idx++;
      continue;
    }
    const dels: UnifiedDiffLine[] = [];
    const adds: UnifiedDiffLine[] = [];
    while (idx < unified.length && unified[idx].kind !== "equal") {
      if (unified[idx].kind === "del") dels.push(unified[idx]);
      else adds.push(unified[idx]);
      idx++;
    }
    const rows = Math.max(dels.length, adds.length);
    for (let k = 0; k < rows; k++) {
      const d = dels[k];
      const a = adds[k];
      split.push({
        leftNum: d ? d.leftLine : null,
        leftText: d ? d.text : "",
        leftKind: d ? "del" : "empty",
        rightNum: a ? a.rightLine : null,
        rightText: a ? a.text : "",
        rightKind: a ? "add" : "empty",
      });
    }
  }

  return { unified, split, added, removed, unchanged };
}

export function formatUnifiedPatch(
  leftLabel: string,
  rightLabel: string,
  unified: UnifiedDiffLine[]
): string {
  const header = `--- ${leftLabel}\n+++ ${rightLabel}\n`;
  const body = unified
    .map((l) => (l.kind === "add" ? `+${l.text}` : l.kind === "del" ? `-${l.text}` : ` ${l.text}`))
    .join("\n");
  return header + body;
}
