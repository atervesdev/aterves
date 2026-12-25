import { useMemo, useState } from "react";
import * as yaml from "js-yaml";
import {
  Check,
  Clock,
  Code2,
  Copy,
  Hash,
  KeyRound,
  RefreshCw,
  Regex,
  Wrench,
} from "lucide-react";
import type { Dictionary } from "../../core/i18n";
import { Button, Input, SegmentedButton, Textarea } from "../../core/ui";

type ToolTab = "json-yaml" | "regex" | "encode-jwt" | "id-hash" | "timestamp";

function generateUuidV7(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const now = BigInt(Date.now());
  bytes[0] = Number((now >> 40n) & 0xffn);
  bytes[1] = Number((now >> 32n) & 0xffn);
  bytes[2] = Number((now >> 24n) & 0xffn);
  bytes[3] = Number((now >> 16n) & 0xffn);
  bytes[4] = Number((now >> 8n) & 0xffn);
  bytes[5] = Number(now & 0xffn);
  bytes[6] = (bytes[6] & 0x0f) | 0x70;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

async function digestHex(algo: "SHA-1" | "SHA-256" | "SHA-512", text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const buf = await crypto.subtle.digest(algo, data);
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

function decodeJwt(token: string) {
  const parts = token.trim().split(".");
  if (parts.length < 2) return null;
  const b64Decode = (s: string) => {
    const pad = s.replace(/-/g, "+").replace(/_/g, "/");
    const padded = pad + "=".repeat((4 - (pad.length % 4)) % 4);
    return decodeURIComponent(escape(atob(padded)));
  };
  try {
    const header = JSON.parse(b64Decode(parts[0]));
    const payload = JSON.parse(b64Decode(parts[1]));
    return { header, payload, signature: parts[2] ?? "" };
  } catch {
    return null;
  }
}

function JsonTreeNode({
  name,
  value,
  path,
  onCopyPath,
}: {
  name: string;
  value: unknown;
  path: string;
  onCopyPath: (p: string) => void;
}) {
  const [open, setOpen] = useState(true);
  const isObj = value !== null && typeof value === "object";
  if (!isObj) {
    return (
      <div className="flex items-center gap-2 py-0.5 pl-4 font-mono-tech text-[11px] hover:bg-[var(--bg-hover)]">
        <button
          type="button"
          onClick={() => onCopyPath(path)}
          className="cursor-pointer hover:underline"
          style={{ color: "var(--ink-secondary)" }}
          title={`Copy path: ${path}`}
        >
          {name}:
        </button>
        <span style={{ color: typeof value === "string" ? "#22a06b" : "var(--accent)" }}>
          {JSON.stringify(value)}
        </span>
      </div>
    );
  }

  const entries = Array.isArray(value)
    ? value.map((v, i) => [String(i), v] as const)
    : Object.entries(value as Record<string, unknown>);

  return (
    <div className="pl-3">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1.5 py-0.5 font-mono-tech text-[11px] hover:bg-[var(--bg-hover)] cursor-pointer"
        style={{ color: "var(--ink-primary)" }}
      >
        <span style={{ color: "var(--ink-faint)" }}>{open ? "▾" : "▸"}</span>
        <span>{name}</span>
        <span style={{ color: "var(--ink-faint)" }}>
          {Array.isArray(value) ? `[${entries.length}]` : `{${entries.length}}`}
        </span>
      </button>
      {open &&
        entries.map(([k, v]) => (
          <JsonTreeNode
            key={k}
            name={k}
            value={v}
            path={Array.isArray(value) ? `${path}[${k}]` : path ? `${path}.${k}` : k}
            onCopyPath={onCopyPath}
          />
        ))}
    </div>
  );
}

export function DevToolsPane({ t: _t }: { t?: Dictionary }) {
  const [tool, setTool] = useState<ToolTab>("json-yaml");
  const [copied, setCopied] = useState<string | null>(null);

  // 1. JSON / YAML
  const [docInput, setDocInput] = useState(
    '{\n  "studio": "Aterves",\n  "version": 2,\n  "modules": ["PLG.21", "PLG.29"],\n  "theme": { "mode": "dark", "accent": "ember" }\n}'
  );
  const [docOutput, setDocOutput] = useState("");
  const [docErr, setDocErr] = useState<string | null>(null);

  const parsedTree = useMemo(() => {
    try {
      const parsed = yaml.load(docInput);
      return { ok: true as const, value: parsed };
    } catch (err) {
      return { ok: false as const, error: err instanceof Error ? err.message : String(err) };
    }
  }, [docInput]);

  // 2. Regex
  const [rxPattern, setRxPattern] = useState("([A-Z]{3})\\.(\\d{2})");
  const [rxFlags, setRxFlags] = useState("g");
  const [rxSample, setRxSample] = useState("Modules: PLG.01 Explorer, PLG.21 PDF Reader, PLG.29 DevTools");
  const [rxReplace, setRxReplace] = useState("[$1-$2]");

  const regexEval = useMemo(() => {
    try {
      const re = new RegExp(rxPattern, rxFlags);
      const matches: { full: string; index: number; groups: string[] }[] = [];
      if (rxFlags.includes("g")) {
        let m: RegExpExecArray | null;
        let guard = 0;
        while ((m = re.exec(rxSample)) !== null && guard++ < 200) {
          matches.push({ full: m[0], index: m.index, groups: m.slice(1) });
          if (m[0].length === 0) re.lastIndex++;
        }
      } else {
        const m = re.exec(rxSample);
        if (m) matches.push({ full: m[0], index: m.index, groups: m.slice(1) });
      }
      const replaced = rxSample.replace(new RegExp(rxPattern, rxFlags), rxReplace);
      return { ok: true as const, matches, replaced };
    } catch (err) {
      return { ok: false as const, error: err instanceof Error ? err.message : String(err) };
    }
  }, [rxPattern, rxFlags, rxSample, rxReplace]);

  // 3. Base64 / URL / JWT
  const [encInput, setEncInput] = useState("Aterves — 東京工芸スタジオ");
  const [encOutput, setEncOutput] = useState("");
  const [jwtInput, setJwtInput] = useState("");
  const decodedJwt = useMemo(() => (jwtInput.trim() ? decodeJwt(jwtInput) : null), [jwtInput]);

  // 4. UUIDv7 & Hash
  const [uuids, setUuids] = useState<string[]>(() =>
    Array.from({ length: 5 }, () => generateUuidV7())
  );
  const [hashInput, setHashInput] = useState("aterves-studio");
  const [hashes, setHashes] = useState<{ sha1: string; sha256: string; sha512: string } | null>(null);

  const computeHashes = async (val: string) => {
    const [sha1, sha256, sha512] = await Promise.all([
      digestHex("SHA-1", val),
      digestHex("SHA-256", val),
      digestHex("SHA-512", val),
    ]);
    setHashes({ sha1, sha256, sha512 });
  };

  // 5. Timestamp
  const [tsInput, setTsInput] = useState(() => String(Math.floor(Date.now() / 1000)));
  const parsedDate = useMemo(() => {
    const raw = tsInput.trim();
    if (!raw) return null;
    if (/^-?\d+$/.test(raw)) {
      const n = Number(raw);
      const ms = Math.abs(n) > 1e12 ? n : n * 1000;
      const d = new Date(ms);
      return Number.isNaN(d.getTime()) ? null : d;
    }
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? null : d;
  }, [tsInput]);

  const copy = (k: string, val: string) => {
    void navigator.clipboard.writeText(val).then(() => {
      setCopied(k);
      window.setTimeout(() => setCopied(null), 1300);
    });
  };

  const runDocTransform = (kind: "pretty-json" | "minify-json" | "to-yaml" | "to-json") => {
    setDocErr(null);
    try {
      const obj = yaml.load(docInput);
      if (kind === "pretty-json" || kind === "to-json") {
        setDocOutput(JSON.stringify(obj, null, 2));
      } else if (kind === "minify-json") {
        setDocOutput(JSON.stringify(obj));
      } else {
        setDocOutput(yaml.dump(obj, { indent: 2 }));
      }
    } catch (err) {
      setDocErr(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div
      className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      {/* Header */}
      <div
        className="h-[46px] shrink-0 px-4 border-b flex items-center justify-between gap-3 select-none"
        style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
      >
        <div className="flex items-center gap-2.5">
          <Wrench className="w-3.5 h-3.5 stroke-[1.4]" style={{ color: "var(--accent)" }} />
          <span className="text-[12.5px] font-light" style={{ color: "var(--ink-primary)" }}>
            Dev &amp; Creator Utility Belt
          </span>
          <span className="font-mono-tech text-[9.5px]" style={{ color: "var(--ink-faint)" }}>
            PLG.29 // 工具 · OFFLINE
          </span>
        </div>

        <div className="flex items-center gap-1">
          <SegmentedButton active={tool === "json-yaml"} onClick={() => setTool("json-yaml")}>
            <Code2 className="w-3 h-3 mr-1 inline" />
            JSON / YAML
          </SegmentedButton>
          <SegmentedButton active={tool === "regex"} onClick={() => setTool("regex")}>
            <Regex className="w-3 h-3 mr-1 inline" />
            Regex
          </SegmentedButton>
          <SegmentedButton active={tool === "encode-jwt"} onClick={() => setTool("encode-jwt")}>
            <KeyRound className="w-3 h-3 mr-1 inline" />
            Base64 / URL / JWT
          </SegmentedButton>
          <SegmentedButton active={tool === "id-hash"} onClick={() => { setTool("id-hash"); void computeHashes(hashInput); }}>
            <Hash className="w-3 h-3 mr-1 inline" />
            UUIDv7 / Hash
          </SegmentedButton>
          <SegmentedButton active={tool === "timestamp"} onClick={() => setTool("timestamp")}>
            <Clock className="w-3 h-3 mr-1 inline" />
            Timestamp
          </SegmentedButton>
        </div>
      </div>

      {/* Tool Body */}
      <div className="flex-1 overflow-y-auto p-5">
        {tool === "json-yaml" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="accent" size="sm" onClick={() => runDocTransform("pretty-json")}>
                Format JSON
              </Button>
              <Button variant="outline" size="sm" onClick={() => runDocTransform("minify-json")}>
                Minify JSON
              </Button>
              <Button variant="outline" size="sm" onClick={() => runDocTransform("to-yaml")}>
                Convert → YAML
              </Button>
              <Button variant="outline" size="sm" onClick={() => runDocTransform("to-json")}>
                Convert → JSON
              </Button>
              {docOutput && (
                <Button variant="ghost" size="sm" onClick={() => copy("doc", docOutput)}>
                  {copied === "doc" ? <Check className="w-3 h-3 mr-1" /> : <Copy className="w-3 h-3 mr-1" />}
                  <span>Copy Output</span>
                </Button>
              )}
              {docErr && (
                <span className="font-mono-tech text-[11px]" style={{ color: "var(--accent)" }}>
                  {docErr}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <div className="font-mono-tech text-[10px] uppercase" style={{ color: "var(--ink-muted)" }}>
                  INPUT (JSON OR YAML)
                </div>
                <Textarea
                  rows={16}
                  value={docInput}
                  onChange={(e) => setDocInput(e.target.value)}
                  className="font-mono-tech text-[11.5px]"
                />
              </div>
              <div className="space-y-1.5">
                <div className="font-mono-tech text-[10px] uppercase" style={{ color: "var(--ink-muted)" }}>
                  OUTPUT
                </div>
                <Textarea
                  rows={16}
                  readOnly
                  value={docOutput}
                  placeholder="Click a format/convert button above…"
                  className="font-mono-tech text-[11.5px]"
                />
              </div>
              <div className="space-y-1.5">
                <div className="font-mono-tech text-[10px] uppercase" style={{ color: "var(--ink-muted)" }}>
                  TREE EXPLORER (CLICK KEY TO COPY PATH)
                </div>
                <div
                  className="h-[346px] overflow-auto border rounded-[2px] p-2"
                  style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
                >
                  {parsedTree.ok ? (
                    <JsonTreeNode
                      name="root"
                      value={parsedTree.value}
                      path=""
                      onCopyPath={(p) => copy("path", p)}
                    />
                  ) : (
                    <div className="p-3 font-mono-tech text-[11px]" style={{ color: "var(--accent)" }}>
                      {parsedTree.error}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {tool === "regex" && (
          <div className="max-w-4xl space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <div className="md:col-span-3">
                <div className="font-mono-tech text-[10px] uppercase mb-1" style={{ color: "var(--ink-muted)" }}>
                  PATTERN
                </div>
                <Input value={rxPattern} onChange={(e) => setRxPattern(e.target.value)} mono />
              </div>
              <div>
                <div className="font-mono-tech text-[10px] uppercase mb-1" style={{ color: "var(--ink-muted)" }}>
                  FLAGS
                </div>
                <Input value={rxFlags} onChange={(e) => setRxFlags(e.target.value)} mono placeholder="gim" />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <div className="font-mono-tech text-[10px] uppercase mb-1" style={{ color: "var(--ink-muted)" }}>
                  TEST STRING
                </div>
                <Textarea
                  rows={6}
                  value={rxSample}
                  onChange={(e) => setRxSample(e.target.value)}
                  className="font-mono-tech text-[11.5px]"
                />
              </div>
              <div>
                <div className="font-mono-tech text-[10px] uppercase mb-1" style={{ color: "var(--ink-muted)" }}>
                  REPLACE TEMPLATE → PREVIEW
                </div>
                <Input
                  value={rxReplace}
                  onChange={(e) => setRxReplace(e.target.value)}
                  mono
                  className="mb-2"
                />
                <div
                  className="p-3 border rounded-[2px] font-mono-tech text-[11.5px] min-h-[92px] whitespace-pre-wrap"
                  style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)", color: "var(--ink-primary)" }}
                >
                  {regexEval.ok ? regexEval.replaced : regexEval.error}
                </div>
              </div>
            </div>

            <div
              className="border rounded-[2px] p-4 space-y-2"
              style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}
            >
              <div className="font-mono-tech text-[10px] uppercase" style={{ color: "var(--ink-muted)" }}>
                MATCHES ({regexEval.ok ? regexEval.matches.length : 0})
              </div>
              {regexEval.ok ? (
                <div className="space-y-1.5">
                  {regexEval.matches.map((m, idx) => (
                    <div
                      key={idx}
                      className="px-3 py-1.5 rounded-[2px] border flex flex-wrap items-center gap-3 font-mono-tech text-[11px]"
                      style={{ borderColor: "var(--rule)", backgroundColor: "var(--bg-elevated)" }}
                    >
                      <span style={{ color: "var(--accent)" }}>#{idx + 1}</span>
                      <span style={{ color: "var(--ink-primary)" }}>{JSON.stringify(m.full)}</span>
                      <span style={{ color: "var(--ink-faint)" }}>@{m.index}</span>
                      {m.groups.length > 0 && (
                        <span style={{ color: "var(--ink-secondary)" }}>
                          groups: [{m.groups.map((g) => JSON.stringify(g)).join(", ")}]
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="font-mono-tech text-[11px]" style={{ color: "var(--accent)" }}>
                  {regexEval.error}
                </div>
              )}
            </div>
          </div>
        )}

        {tool === "encode-jwt" && (
          <div className="max-w-4xl space-y-6">
            <div className="space-y-3">
              <div className="font-mono-tech text-[10px] uppercase tracking-[0.14em]" style={{ color: "var(--ink-muted)" }}>
                BASE64 &amp; URL ENCODER / DECODER
              </div>
              <Textarea
                rows={4}
                value={encInput}
                onChange={(e) => setEncInput(e.target.value)}
                className="font-mono-tech text-[11.5px]"
              />
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="accent"
                  size="sm"
                  onClick={() => {
                    try {
                      setEncOutput(btoa(unescape(encodeURIComponent(encInput))));
                    } catch (e) {
                      setEncOutput(String(e));
                    }
                  }}
                >
                  Base64 Encode
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    try {
                      setEncOutput(decodeURIComponent(escape(atob(encInput.trim()))));
                    } catch (e) {
                      setEncOutput(`Decode error: ${String(e)}`);
                    }
                  }}
                >
                  Base64 Decode
                </Button>
                <Button variant="outline" size="sm" onClick={() => setEncOutput(encodeURIComponent(encInput))}>
                  URL Encode
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    try {
                      setEncOutput(decodeURIComponent(encInput));
                    } catch (e) {
                      setEncOutput(`Decode error: ${String(e)}`);
                    }
                  }}
                >
                  URL Decode
                </Button>
                {encOutput && (
                  <Button variant="ghost" size="sm" onClick={() => copy("enc", encOutput)}>
                    {copied === "enc" ? <Check className="w-3 h-3 mr-1" /> : <Copy className="w-3 h-3 mr-1" />}
                    <span>Copy</span>
                  </Button>
                )}
              </div>
              <Textarea rows={4} readOnly value={encOutput} className="font-mono-tech text-[11.5px]" />
            </div>

            <div className="pt-4 border-t space-y-3" style={{ borderColor: "var(--rule)" }}>
              <div className="font-mono-tech text-[10px] uppercase tracking-[0.14em]" style={{ color: "var(--ink-muted)" }}>
                JWT INSPECTOR
              </div>
              <Textarea
                rows={3}
                value={jwtInput}
                onChange={(e) => setJwtInput(e.target.value)}
                placeholder="Paste a JWT token (eyJhbGci...) to inspect header & claims offline…"
                className="font-mono-tech text-[11.5px]"
              />
              {decodedJwt && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="border rounded-[2px] p-3" style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}>
                    <div className="font-mono-tech text-[9.5px] uppercase mb-1" style={{ color: "var(--accent)" }}>
                      HEADER
                    </div>
                    <pre className="font-mono-tech text-[11px] overflow-auto">
                      {JSON.stringify(decodedJwt.header, null, 2)}
                    </pre>
                  </div>
                  <div className="border rounded-[2px] p-3" style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}>
                    <div className="font-mono-tech text-[9.5px] uppercase mb-1" style={{ color: "var(--accent)" }}>
                      PAYLOAD
                    </div>
                    <pre className="font-mono-tech text-[11px] overflow-auto">
                      {JSON.stringify(decodedJwt.payload, null, 2)}
                    </pre>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {tool === "id-hash" && (
          <div className="max-w-4xl space-y-6">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono-tech text-[10px] uppercase tracking-[0.14em]" style={{ color: "var(--ink-muted)" }}>
                  UUIDv7 GENERATOR (TIME-SORTABLE)
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="accent"
                    size="sm"
                    onClick={() => setUuids(Array.from({ length: 5 }, () => generateUuidV7()))}
                  >
                    <RefreshCw className="w-3 h-3 mr-1" />
                    <span>Regenerate 5</span>
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => copy("uuids", uuids.join("\n"))}>
                    Copy All
                  </Button>
                </div>
              </div>
              <div className="border rounded-[2px] divide-y" style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}>
                {uuids.map((id) => (
                  <div
                    key={id}
                    className="px-3.5 py-2 flex items-center justify-between font-mono-tech text-[11.5px]"
                    style={{ borderColor: "var(--rule)" }}
                  >
                    <span style={{ color: "var(--ink-primary)" }}>{id}</span>
                    <button
                      type="button"
                      onClick={() => copy(id, id)}
                      className="p-1 hover:bg-[var(--bg-hover)] rounded-[2px] cursor-pointer"
                      style={{ color: copied === id ? "var(--accent)" : "var(--ink-muted)" }}
                    >
                      {copied === id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-4 border-t space-y-3" style={{ borderColor: "var(--rule)" }}>
              <div className="font-mono-tech text-[10px] uppercase tracking-[0.14em]" style={{ color: "var(--ink-muted)" }}>
                CRYPTOGRAPHIC HASH (WEB CRYPTO)
              </div>
              <div className="flex items-center gap-2">
                <Input
                  value={hashInput}
                  onChange={(e) => {
                    setHashInput(e.target.value);
                    void computeHashes(e.target.value);
                  }}
                  mono
                  className="flex-1"
                />
                <Button variant="outline" size="sm" onClick={() => void computeHashes(hashInput)}>
                  Hash
                </Button>
              </div>
              {hashes && (
                <div className="border rounded-[2px] divide-y font-mono-tech text-[11px]" style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}>
                  {[
                    { label: "SHA-1", val: hashes.sha1 },
                    { label: "SHA-256", val: hashes.sha256 },
                    { label: "SHA-512", val: hashes.sha512 },
                  ].map((h) => (
                    <div key={h.label} className="px-3.5 py-2.5 flex items-center justify-between gap-3" style={{ borderColor: "var(--rule)" }}>
                      <span className="w-16 shrink-0" style={{ color: "var(--accent)" }}>
                        {h.label}
                      </span>
                      <span className="truncate flex-1" style={{ color: "var(--ink-primary)" }}>
                        {h.val}
                      </span>
                      <button
                        type="button"
                        onClick={() => copy(h.label, h.val)}
                        className="p-1 hover:bg-[var(--bg-hover)] rounded-[2px] cursor-pointer"
                        style={{ color: copied === h.label ? "var(--accent)" : "var(--ink-muted)" }}
                      >
                        {copied === h.label ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {tool === "timestamp" && (
          <div className="max-w-3xl space-y-4">
            <div className="flex items-center gap-2">
              <Input
                value={tsInput}
                onChange={(e) => setTsInput(e.target.value)}
                mono
                placeholder="Unix seconds, milliseconds, or ISO date…"
                className="flex-1"
              />
              <Button variant="accent" size="sm" onClick={() => setTsInput(String(Math.floor(Date.now() / 1000)))}>
                Now (sec)
              </Button>
              <Button variant="outline" size="sm" onClick={() => setTsInput(String(Date.now()))}>
                Now (ms)
              </Button>
            </div>

            {parsedDate ? (
              <div className="border rounded-[2px] divide-y font-mono-tech text-[11.5px]" style={{ backgroundColor: "var(--bg-surface)", borderColor: "var(--rule)" }}>
                {[
                  { label: "UNIX (SEC)", val: String(Math.floor(parsedDate.getTime() / 1000)) },
                  { label: "UNIX (MS)", val: String(parsedDate.getTime()) },
                  { label: "ISO 8601 (UTC)", val: parsedDate.toISOString() },
                  {
                    label: "TOKYO (JST)",
                    val: parsedDate.toLocaleString("en-GB", { timeZone: "Asia/Tokyo", hour12: false }),
                  },
                  {
                    label: "JAKARTA (WIB)",
                    val: parsedDate.toLocaleString("en-GB", { timeZone: "Asia/Jakarta", hour12: false }),
                  },
                  { label: "LOCAL", val: parsedDate.toLocaleString() },
                ].map((r) => (
                  <div key={r.label} className="px-4 py-2.5 flex items-center justify-between gap-3" style={{ borderColor: "var(--rule)" }}>
                    <span className="w-32 shrink-0 text-[10px]" style={{ color: "var(--ink-muted)" }}>
                      {r.label}
                    </span>
                    <span className="flex-1" style={{ color: "var(--ink-primary)" }}>
                      {r.val}
                    </span>
                    <button
                      type="button"
                      onClick={() => copy(r.label, r.val)}
                      className="p-1 hover:bg-[var(--bg-hover)] rounded-[2px] cursor-pointer"
                      style={{ color: copied === r.label ? "var(--accent)" : "var(--ink-muted)" }}
                    >
                      {copied === r.label ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="font-mono-tech text-[11px]" style={{ color: "var(--accent)" }}>
                Unable to parse timestamp/date.
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
