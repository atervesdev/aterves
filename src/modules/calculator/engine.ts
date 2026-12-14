export type AngleMode = "deg" | "rad";

export interface EvalResult {
  ok: true;
  value: number;
  formatted: string;
  assignedVar?: string;
}

export interface EvalError {
  ok: false;
  error: string;
}

export type EvalOutcome = EvalResult | EvalError;

export interface SheetLineResult {
  lineNumber: number;
  raw: string;
  kind: "empty" | "comment" | "value" | "error";
  assignedVar?: string;
  value?: number;
  formatted?: string;
  error?: string;
}

type TokenKind =
  | "number"
  | "ident"
  | "op"
  | "lparen"
  | "rparen"
  | "comma"
  | "eof";

interface Token {
  kind: TokenKind;
  value: string;
  num?: number;
  pos: number;
}

export type AstNode =
  | { type: "number"; value: number }
  | { type: "ident"; name: string }
  | { type: "unary"; op: "+" | "-"; arg: AstNode }
  | { type: "postfix"; op: "!" | "%"; arg: AstNode }
  | { type: "binary"; op: string; left: AstNode; right: AstNode }
  | { type: "call"; name: string; args: AstNode[] };

const CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  "π": Math.PI,
  e: Math.E,
  tau: Math.PI * 2,
  "τ": Math.PI * 2,
  phi: (1 + Math.sqrt(5)) / 2,
  "φ": (1 + Math.sqrt(5)) / 2,
  inf: Infinity,
  infinity: Infinity,
};

function factorial(n: number): number {
  if (!Number.isFinite(n) || n < 0) return NaN;
  if (n > 170) return Infinity;
  if (Math.floor(n) !== n) {
    // Lanczos approximation for Gamma(n + 1)
    return gamma(n + 1);
  }
  let acc = 1;
  for (let i = 2; i <= n; i++) acc *= i;
  return acc;
}

function gamma(z: number): number {
  const g = 7;
  const p = [
    0.99999999999980993,
    676.5203681218851,
    -1259.1392167224028,
    771.32342877765313,
    -176.61502916214059,
    12.507343278686905,
    -0.13857109526572012,
    9.9843695780195716e-6,
    1.5056327351493116e-7,
  ];
  if (z < 0.5) {
    return Math.PI / (Math.sin(Math.PI * z) * gamma(1 - z));
  }
  const z1 = z - 1;
  let x = p[0];
  for (let i = 1; i < g + 2; i++) {
    x += p[i] / (z1 + i);
  }
  const t = z1 + g + 0.5;
  return Math.sqrt(2 * Math.PI) * Math.pow(t, z1 + 0.5) * Math.exp(-t) * x;
}

function gcdTwo(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x;
}

function lcmTwo(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return Math.abs(Math.round(a) * Math.round(b)) / gcdTwo(a, b);
}

/** Normalize natural-language / unicode math operators before tokenizing */
function normalizeSource(raw: string): string {
  let s = raw
    .replace(/[×·✕]/g, "*")
    .replace(/[÷]/g, "/")
    .replace(/[−–—]/g, "-")
    .replace(/√\s*\(/g, "sqrt(")
    .replace(/√\s*([0-9.]+|[a-zA-Zπτφ_]+)/g, "sqrt($1)");

  // Support "X% of Y" syntax (e.g. "15% of 480" -> "(15 / 100) * (480)")
  s = s.replace(
    /(\d+(?:\.\d+)?)\s*%\s+of\s+/gi,
    "($1 / 100) * "
  );

  return s;
}

function tokenize(input: string): Token[] {
  const s = normalizeSource(input);
  const tokens: Token[] = [];
  let i = 0;

  while (i < s.length) {
    const ch = s[i];

    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    // Hex / Binary / Octal integer literals
    if (ch === "0" && i + 1 < s.length) {
      const next = s[i + 1].toLowerCase();
      if (next === "x") {
        let j = i + 2;
        while (j < s.length && /[0-9a-fA-F_]/.test(s[j])) j++;
        const rawHex = s.slice(i + 2, j).replace(/_/g, "");
        if (!rawHex) throw new Error("Invalid hex literal");
        tokens.push({ kind: "number", value: s.slice(i, j), num: parseInt(rawHex, 16), pos: i });
        i = j;
        continue;
      }
      if (next === "b") {
        let j = i + 2;
        while (j < s.length && /[01_]/.test(s[j])) j++;
        const rawBin = s.slice(i + 2, j).replace(/_/g, "");
        if (!rawBin) throw new Error("Invalid binary literal");
        tokens.push({ kind: "number", value: s.slice(i, j), num: parseInt(rawBin, 2), pos: i });
        i = j;
        continue;
      }
      if (next === "o") {
        let j = i + 2;
        while (j < s.length && /[0-7_]/.test(s[j])) j++;
        const rawOct = s.slice(i + 2, j).replace(/_/g, "");
        if (!rawOct) throw new Error("Invalid octal literal");
        tokens.push({ kind: "number", value: s.slice(i, j), num: parseInt(rawOct, 8), pos: i });
        i = j;
        continue;
      }
    }

    // Decimal / scientific numbers
    if (/[0-9]/.test(ch) || (ch === "." && i + 1 < s.length && /[0-9]/.test(s[i + 1]))) {
      let j = i;
      let hasDot = false;
      while (j < s.length) {
        const c = s[j];
        if (/[0-9_]/.test(c)) {
          j++;
        } else if (c === "." && !hasDot) {
          hasDot = true;
          j++;
        } else {
          break;
        }
      }
      // Scientific notation e.g. 1.5e-4
      if (j < s.length && (s[j] === "e" || s[j] === "E")) {
        let k = j + 1;
        if (k < s.length && (s[k] === "+" || s[k] === "-")) k++;
        const expStart = k;
        while (k < s.length && /[0-9]/.test(s[k])) k++;
        if (k > expStart) {
          j = k;
        }
      }
      const rawNum = s.slice(i, j).replace(/_/g, "");
      const parsed = Number(rawNum);
      if (Number.isNaN(parsed)) throw new Error(`Invalid number "${rawNum}"`);
      tokens.push({ kind: "number", value: rawNum, num: parsed, pos: i });
      i = j;
      continue;
    }

    // Identifiers (variables, functions, constants, `mod`)
    if (/[a-zA-Z_πτφ]/.test(ch)) {
      let j = i + 1;
      while (j < s.length && /[a-zA-Z0-9_πτφ]/.test(s[j])) j++;
      const ident = s.slice(i, j);
      if (ident.toLowerCase() === "mod") {
        tokens.push({ kind: "op", value: "mod", pos: i });
      } else {
        tokens.push({ kind: "ident", value: ident, pos: i });
      }
      i = j;
      continue;
    }

    // Two-character operators
    if (ch === "*" && s[i + 1] === "*") {
      tokens.push({ kind: "op", value: "^", pos: i });
      i += 2;
      continue;
    }

    if ("+-*/%^!".includes(ch)) {
      tokens.push({ kind: "op", value: ch, pos: i });
      i++;
      continue;
    }

    if (ch === "(" || ch === "[") {
      tokens.push({ kind: "lparen", value: "(", pos: i });
      i++;
      continue;
    }
    if (ch === ")" || ch === "]") {
      tokens.push({ kind: "rparen", value: ")", pos: i });
      i++;
      continue;
    }
    if (ch === ",") {
      tokens.push({ kind: "comma", value: ",", pos: i });
      i++;
      continue;
    }

    throw new Error(`Unexpected character "${ch}"`);
  }

  tokens.push({ kind: "eof", value: "", pos: s.length });
  return tokens;
}

class Parser {
  private tokens: Token[];
  private idx = 0;

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  private peek(offset = 0): Token {
    return this.tokens[Math.min(this.idx + offset, this.tokens.length - 1)];
  }

  private consume(): Token {
    const tok = this.peek();
    if (this.idx < this.tokens.length - 1) this.idx++;
    return tok;
  }

  parse(): AstNode {
    const node = this.parseAddSub();
    if (this.peek().kind !== "eof") {
      throw new Error(`Unexpected token "${this.peek().value}"`);
    }
    return node;
  }

  private parseAddSub(): AstNode {
    let left = this.parseMulDiv();
    while (this.peek().kind === "op" && (this.peek().value === "+" || this.peek().value === "-")) {
      const op = this.consume().value;
      const right = this.parseMulDiv();
      // Special natural percentage behavior: "200 + 15%" => 200 + (200 * 0.15)
      if (right.type === "postfix" && right.op === "%") {
        left = {
          type: "binary",
          op: op === "+" ? "+%" : "-%",
          left,
          right: right.arg,
        };
      } else {
        left = { type: "binary", op, left, right };
      }
    }
    return left;
  }

  private isImplicitMulStart(tok: Token): boolean {
    return tok.kind === "lparen" || tok.kind === "ident";
  }

  private parseMulDiv(): AstNode {
    let left = this.parseUnary();
    while (true) {
      const tok = this.peek();
      if (tok.kind === "op" && (tok.value === "*" || tok.value === "/" || tok.value === "mod")) {
        const op = this.consume().value;
        const right = this.parseUnary();
        left = { type: "binary", op, left, right };
        continue;
      }
      // Binary modulo: `17 % 5` when `%` is followed by a primary expression
      if (tok.kind === "op" && tok.value === "%") {
        const next = this.peek(1);
        const startsExpr =
          next.kind === "number" ||
          next.kind === "ident" ||
          next.kind === "lparen" ||
          (next.kind === "op" && (next.value === "+" || next.value === "-"));
        if (startsExpr) {
          this.consume();
          const right = this.parseUnary();
          left = { type: "binary", op: "mod", left, right };
          continue;
        }
      }
      // Implicit multiplication: e.g. 2pi, 3(4+5), (a+b)(c+d), 2sin(30)
      if (this.isImplicitMulStart(tok)) {
        const right = this.parsePower();
        left = { type: "binary", op: "*", left, right };
        continue;
      }
      break;
    }
    return left;
  }

  private parseUnary(): AstNode {
    const tok = this.peek();
    if (tok.kind === "op" && (tok.value === "+" || tok.value === "-")) {
      this.consume();
      const arg = this.parseUnary();
      return { type: "unary", op: tok.value, arg };
    }
    return this.parsePower();
  }

  private parsePower(): AstNode {
    let base = this.parsePostfix();
    if (this.peek().kind === "op" && this.peek().value === "^") {
      this.consume();
      // Right-associative: 2^3^2 = 2^(3^2) and 2^-3 works
      const exp = this.parseUnary();
      base = { type: "binary", op: "^", left: base, right: exp };
    }
    return base;
  }

  private parsePostfix(): AstNode {
    let node = this.parsePrimary();
    while (true) {
      const tok = this.peek();
      if (tok.kind === "op" && tok.value === "!") {
        this.consume();
        node = { type: "postfix", op: "!", arg: node };
        continue;
      }
      if (tok.kind === "op" && tok.value === "%") {
        // Only treat `%` as postfix percentage if NOT followed by an operand (otherwise modulo)
        const next = this.peek(1);
        const isBinaryMod =
          next.kind === "number" ||
          next.kind === "ident" ||
          next.kind === "lparen";
        if (!isBinaryMod) {
          this.consume();
          node = { type: "postfix", op: "%", arg: node };
          continue;
        }
      }
      break;
    }
    return node;
  }

  private parsePrimary(): AstNode {
    const tok = this.peek();

    if (tok.kind === "number") {
      this.consume();
      return { type: "number", value: tok.num ?? 0 };
    }

    if (tok.kind === "ident") {
      this.consume();
      if (this.peek().kind === "lparen") {
        this.consume(); // '('
        const args: AstNode[] = [];
        if (this.peek().kind !== "rparen") {
          args.push(this.parseAddSub());
          while (this.peek().kind === "comma") {
            this.consume();
            args.push(this.parseAddSub());
          }
        }
        if (this.peek().kind !== "rparen") {
          throw new Error(`Missing ")" for ${tok.value}(...)`);
        }
        this.consume();
        return { type: "call", name: tok.value, args };
      }
      return { type: "ident", name: tok.value };
    }

    if (tok.kind === "lparen") {
      this.consume();
      const inner = this.parseAddSub();
      if (this.peek().kind !== "rparen") {
        throw new Error('Missing closing ")"');
      }
      this.consume();
      return inner;
    }

    throw new Error(
      tok.kind === "eof" ? "Incomplete expression" : `Unexpected "${tok.value}"`
    );
  }
}

export function compileExpression(expr: string): AstNode {
  const tokens = tokenize(expr);
  return new Parser(tokens).parse();
}

export function evalAst(
  node: AstNode,
  angleMode: AngleMode,
  vars: Record<string, number>
): number {
  switch (node.type) {
    case "number":
      return node.value;

    case "ident": {
      if (node.name in vars) return vars[node.name];
      const lower = node.name.toLowerCase();
      if (lower in vars) return vars[lower];
      if (lower in CONSTANTS) return CONSTANTS[lower];
      throw new Error(`Unknown symbol "${node.name}"`);
    }

    case "unary": {
      const v = evalAst(node.arg, angleMode, vars);
      return node.op === "-" ? -v : v;
    }

    case "postfix": {
      const v = evalAst(node.arg, angleMode, vars);
      if (node.op === "!") return factorial(v);
      return v / 100;
    }

    case "binary": {
      const l = evalAst(node.left, angleMode, vars);
      const r = evalAst(node.right, angleMode, vars);
      switch (node.op) {
        case "+":
          return l + r;
        case "-":
          return l - r;
        case "+%":
          return l + l * (r / 100);
        case "-%":
          return l - l * (r / 100);
        case "*":
          return l * r;
        case "/":
          if (r === 0) throw new Error("Division by zero");
          return l / r;
        case "mod":
          if (r === 0) throw new Error("Modulo by zero");
          return ((l % r) + r) % r;
        case "^":
          return Math.pow(l, r);
        default:
          throw new Error(`Unknown operator "${node.op}"`);
      }
    }

    case "call": {
      const name = node.name.toLowerCase();
      const args = node.args.map((a) => evalAst(a, angleMode, vars));
      const toRad = (v: number) => (angleMode === "deg" ? (v * Math.PI) / 180 : v);
      const fromRad = (v: number) => (angleMode === "deg" ? (v * 180) / Math.PI : v);

      const requireArgs = (min: number, max = min) => {
        if (args.length < min || args.length > max) {
          throw new Error(
            min === max
              ? `${node.name}() expects ${min} argument${min === 1 ? "" : "s"}`
              : `${node.name}() expects ${min}–${max} arguments`
          );
        }
      };

      switch (name) {
        case "sin":
          requireArgs(1);
          return Math.sin(toRad(args[0]));
        case "cos":
          requireArgs(1);
          return Math.cos(toRad(args[0]));
        case "tan":
          requireArgs(1);
          return Math.tan(toRad(args[0]));
        case "csc":
          requireArgs(1);
          return 1 / Math.sin(toRad(args[0]));
        case "sec":
          requireArgs(1);
          return 1 / Math.cos(toRad(args[0]));
        case "cot":
          requireArgs(1);
          return 1 / Math.tan(toRad(args[0]));
        case "asin":
          requireArgs(1);
          return fromRad(Math.asin(args[0]));
        case "acos":
          requireArgs(1);
          return fromRad(Math.acos(args[0]));
        case "atan":
          requireArgs(1);
          return fromRad(Math.atan(args[0]));
        case "atan2":
          requireArgs(2);
          return fromRad(Math.atan2(args[0], args[1]));
        case "deg":
          requireArgs(1);
          return (args[0] * 180) / Math.PI;
        case "rad":
          requireArgs(1);
          return (args[0] * Math.PI) / 180;
        case "sinh":
          requireArgs(1);
          return Math.sinh(args[0]);
        case "cosh":
          requireArgs(1);
          return Math.cosh(args[0]);
        case "tanh":
          requireArgs(1);
          return Math.tanh(args[0]);
        case "asinh":
          requireArgs(1);
          return Math.asinh(args[0]);
        case "acosh":
          requireArgs(1);
          return Math.acosh(args[0]);
        case "atanh":
          requireArgs(1);
          return Math.atanh(args[0]);
        case "sqrt":
          requireArgs(1);
          return Math.sqrt(args[0]);
        case "cbrt":
          requireArgs(1);
          return Math.cbrt(args[0]);
        case "abs":
          requireArgs(1);
          return Math.abs(args[0]);
        case "ln":
          requireArgs(1);
          return Math.log(args[0]);
        case "log":
          requireArgs(1, 2);
          return args.length === 2
            ? Math.log(args[0]) / Math.log(args[1])
            : Math.log10(args[0]);
        case "log10":
          requireArgs(1);
          return Math.log10(args[0]);
        case "log2":
          requireArgs(1);
          return Math.log2(args[0]);
        case "exp":
          requireArgs(1);
          return Math.exp(args[0]);
        case "pow":
          requireArgs(2);
          return Math.pow(args[0], args[1]);
        case "hypot":
          if (args.length === 0) throw new Error("hypot() expects at least 1 argument");
          return Math.hypot(...args);
        case "floor":
          requireArgs(1);
          return Math.floor(args[0]);
        case "ceil":
          requireArgs(1);
          return Math.ceil(args[0]);
        case "round":
          requireArgs(1, 2);
          if (args.length === 2) {
            const f = Math.pow(10, Math.round(args[1]));
            return Math.round(args[0] * f) / f;
          }
          return Math.round(args[0]);
        case "trunc":
          requireArgs(1);
          return Math.trunc(args[0]);
        case "sign":
          requireArgs(1);
          return Math.sign(args[0]);
        case "frac":
          requireArgs(1);
          return args[0] - Math.trunc(args[0]);
        case "clamp":
          requireArgs(3);
          return Math.min(Math.max(args[0], args[1]), args[2]);
        case "fact":
          requireArgs(1);
          return factorial(args[0]);
        case "gcd":
          if (args.length < 2) throw new Error("gcd() expects at least 2 arguments");
          return args.reduce((a, b) => gcdTwo(a, b));
        case "lcm":
          if (args.length < 2) throw new Error("lcm() expects at least 2 arguments");
          return args.reduce((a, b) => lcmTwo(a, b));
        case "ncr":
        case "comb":
          requireArgs(2);
          if (args[1] < 0 || args[1] > args[0]) return 0;
          return Math.round(
            factorial(args[0]) / (factorial(args[1]) * factorial(args[0] - args[1]))
          );
        case "npr":
        case "perm":
          requireArgs(2);
          if (args[1] < 0 || args[1] > args[0]) return 0;
          return Math.round(factorial(args[0]) / factorial(args[0] - args[1]));
        case "min":
          if (args.length === 0) throw new Error("min() expects at least 1 argument");
          return Math.min(...args);
        case "max":
          if (args.length === 0) throw new Error("max() expects at least 1 argument");
          return Math.max(...args);
        case "sum":
          return args.reduce((a, b) => a + b, 0);
        case "avg":
        case "mean":
          if (args.length === 0) throw new Error(`${node.name}() expects at least 1 argument`);
          return args.reduce((a, b) => a + b, 0) / args.length;
        case "median": {
          if (args.length === 0) throw new Error("median() expects at least 1 argument");
          const sorted = [...args].sort((a, b) => a - b);
          const mid = Math.floor(sorted.length / 2);
          return sorted.length % 2 === 0
            ? (sorted[mid - 1] + sorted[mid]) / 2
            : sorted[mid];
        }
        case "var":
        case "stdev":
        case "std": {
          if (args.length === 0) throw new Error(`${node.name}() expects at least 1 argument`);
          const mean = args.reduce((a, b) => a + b, 0) / args.length;
          const variance =
            args.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) / args.length;
          return name === "var" ? variance : Math.sqrt(variance);
        }
        case "band":
          requireArgs(2);
          return (Math.trunc(args[0]) & Math.trunc(args[1])) >>> 0;
        case "bor":
          requireArgs(2);
          return (Math.trunc(args[0]) | Math.trunc(args[1])) >>> 0;
        case "bxor":
          requireArgs(2);
          return (Math.trunc(args[0]) ^ Math.trunc(args[1])) >>> 0;
        case "bnot":
          requireArgs(1);
          return ~Math.trunc(args[0]);
        case "shl":
          requireArgs(2);
          return Math.trunc(args[0]) << Math.trunc(args[1]);
        case "shr":
          requireArgs(2);
          return Math.trunc(args[0]) >> Math.trunc(args[1]);
        default:
          throw new Error(`Unknown function "${node.name}()"`);
      }
    }
  }
}

export function formatNumber(
  value: number,
  options?: { grouping?: boolean; maxDecimals?: number }
): string {
  if (Number.isNaN(value)) return "NaN";
  if (!Number.isFinite(value)) return value > 0 ? "∞" : "-∞";
  if (Object.is(value, -0) || Math.abs(value) < 1e-15) return "0";

  const abs = Math.abs(value);
  if (abs >= 1e12 || (abs > 0 && abs < 1e-6)) {
    const exp = value.toExponential(6);
    return exp.replace(/\.?0+e/, "e");
  }

  // Strip IEEE-754 noise (e.g. 0.1 + 0.2 -> 0.3)
  const cleaned = Number(value.toPrecision(12));
  const maxDec = options?.maxDecimals ?? 10;
  const raw =
    Math.abs(cleaned - Math.round(cleaned)) < 1e-12
      ? String(Math.round(cleaned))
      : String(Number(cleaned.toFixed(maxDec)));

  if (!options?.grouping) return raw;

  const [intPart, fracPart] = raw.split(".");
  const groupedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return fracPart !== undefined ? `${groupedInt}.${fracPart}` : groupedInt;
}

/** Strip inline `#` or `//` comments from a single expression line */
function stripInlineComment(line: string): string {
  const slashIdx = line.indexOf("//");
  const hashIdx = line.indexOf("#");
  let cut = line.length;
  if (slashIdx >= 0) cut = Math.min(cut, slashIdx);
  if (hashIdx >= 0) cut = Math.min(cut, hashIdx);
  return line.slice(0, cut).trim();
}

export function evaluateExpression(
  rawExpr: string,
  angleMode: AngleMode = "deg",
  vars: Record<string, number> = {}
): EvalOutcome {
  const cleaned = stripInlineComment(rawExpr);
  if (!cleaned) {
    return { ok: false, error: "Empty expression" };
  }

  try {
    // Check variable assignment: `name = expr` (avoid `==`)
    const assignMatch = cleaned.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*(.+)$/);
    let assignedVar: string | undefined;
    let exprPart = cleaned;
    if (assignMatch && !assignMatch[2].startsWith("=")) {
      assignedVar = assignMatch[1];
      exprPart = assignMatch[2].trim();
    }

    const ast = compileExpression(exprPart);
    const value = evalAst(ast, angleMode, vars);
    if (Number.isNaN(value)) {
      return { ok: false, error: "Undefined (NaN)" };
    }
    return {
      ok: true,
      value,
      formatted: formatNumber(value, { grouping: true }),
      assignedVar,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Syntax error",
    };
  }
}

export function evaluateSheet(
  content: string,
  angleMode: AngleMode = "deg"
): { lines: SheetLineResult[]; vars: Record<string, number>; sum: number; count: number } {
  const rawLines = content.split(/\r?\n/);
  const vars: Record<string, number> = {};
  const lines: SheetLineResult[] = [];
  let runningSum = 0;
  let valueCount = 0;

  for (let i = 0; i < rawLines.length; i++) {
    const raw = rawLines[i];
    const trimmed = raw.trim();

    if (!trimmed) {
      lines.push({ lineNumber: i + 1, raw, kind: "empty" });
      continue;
    }

    if (trimmed.startsWith("#") || trimmed.startsWith("//")) {
      lines.push({ lineNumber: i + 1, raw, kind: "comment" });
      continue;
    }

    const outcome = evaluateExpression(trimmed, angleMode, {
      ...vars,
      total: runningSum,
    });

    if (outcome.ok) {
      if (outcome.assignedVar) {
        vars[outcome.assignedVar] = outcome.value;
      }
      vars.ans = outcome.value;
      vars.prev = outcome.value;
      if (Number.isFinite(outcome.value)) {
        runningSum += outcome.value;
        valueCount += 1;
      }
      lines.push({
        lineNumber: i + 1,
        raw,
        kind: "value",
        assignedVar: outcome.assignedVar,
        value: outcome.value,
        formatted: outcome.formatted,
      });
    } else {
      lines.push({
        lineNumber: i + 1,
        raw,
        kind: "error",
        error: outcome.error,
      });
    }
  }

  return { lines, vars, sum: runningSum, count: valueCount };
}
