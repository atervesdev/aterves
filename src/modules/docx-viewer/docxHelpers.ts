export type ViewMode = "page" | "flow";

export interface OutlineHeading {
  id: string;
  level: number;
  text: string;
  element: HTMLElement;
}

export function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const binary = atob(b64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export function clearFindHighlights(root: HTMLElement): void {
  const marks = root.querySelectorAll("mark.aterves-docx-find-hit");
  marks.forEach((mark) => {
    const parent = mark.parentNode;
    if (!parent) return;
    parent.replaceChild(document.createTextNode(mark.textContent ?? ""), mark);
    parent.normalize();
  });
}

export function applyFindHighlights(root: HTMLElement, query: string): HTMLElement[] {
  clearFindHighlights(root);
  const q = query.trim();
  if (!q) return [];

  const qLower = q.toLowerCase();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      const tag = parent.tagName;
      if (tag === "STYLE" || tag === "SCRIPT" || tag === "NOSCRIPT") {
        return NodeFilter.FILTER_REJECT;
      }
      if (!node.nodeValue || !node.nodeValue.toLowerCase().includes(qLower)) {
        return NodeFilter.FILTER_SKIP;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  const textNodes: Text[] = [];
  let currentNode = walker.nextNode();
  while (currentNode) {
    textNodes.push(currentNode as Text);
    currentNode = walker.nextNode();
  }

  const hits: HTMLElement[] = [];
  const maxHits = 500;

  for (const textNode of textNodes) {
    if (hits.length >= maxHits) break;
    const raw = textNode.nodeValue ?? "";
    const lower = raw.toLowerCase();
    let idx = lower.indexOf(qLower);
    if (idx < 0) continue;

    const frag = document.createDocumentFragment();
    let cursor = 0;

    while (idx >= 0 && hits.length < maxHits) {
      if (idx > cursor) {
        frag.appendChild(document.createTextNode(raw.slice(cursor, idx)));
      }
      const mark = document.createElement("mark");
      mark.className = "aterves-docx-find-hit";
      mark.textContent = raw.slice(idx, idx + q.length);
      frag.appendChild(mark);
      hits.push(mark);

      cursor = idx + q.length;
      idx = lower.indexOf(qLower, cursor);
    }

    if (cursor < raw.length) {
      frag.appendChild(document.createTextNode(raw.slice(cursor)));
    }
    textNode.parentNode?.replaceChild(frag, textNode);
  }

  return hits;
}

export function collectOutlineHeadings(root: HTMLElement): OutlineHeading[] {
  const candidates = root.querySelectorAll<HTMLElement>(
    'h1, h2, h3, h4, h5, h6, p[class*="heading"], p[class*="Heading"], p[class*="title"], p[class*="Title"]'
  );
  const headings: OutlineHeading[] = [];
  const seen = new Set<HTMLElement>();

  candidates.forEach((el, idx) => {
    if (seen.has(el)) return;
    const text = (el.textContent ?? "").replace(/\s+/g, " ").trim();
    if (!text || text.length > 180) return;

    let level = 1;
    const tag = el.tagName.toLowerCase();
    if (/^h[1-6]$/.test(tag)) {
      level = Number(tag.slice(1));
    } else {
      const cls = el.className || "";
      const m = cls.match(/heading[_-]?([1-6])/i);
      if (m) {
        level = Number(m[1]);
      } else if (/subtitle/i.test(cls)) {
        level = 2;
      } else if (/title/i.test(cls)) {
        level = 1;
      } else {
        return;
      }
    }

    seen.add(el);
    headings.push({
      id: `docx-h-${idx}`,
      level: Math.max(1, Math.min(4, level)),
      text,
      element: el,
    });
  });

  return headings;
}

export function formatIsoDate(raw?: string | null): string | null {
  if (!raw) return null;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}
