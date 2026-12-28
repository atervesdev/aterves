import { EditorView } from "@codemirror/view";
import { convertFileSrc } from "@tauri-apps/api/core";
import { isTauriRuntime } from "../../../core/ipc";
import { openInBrowser } from "../../explorer/api";

export function slugifyHeading(rawHeading: string): string {
  const stripped = rawHeading
    .replace(/^#{1,6}\s+/, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[`*_~]/g, "")
    .trim()
    .toLowerCase();
  return stripped.replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s/g, "-");
}

export function jumpToHeadingSlug(view: EditorView, slug: string): boolean {
  const target = decodeURIComponent(slug.replace(/^#/, "")).toLowerCase();
  const doc = view.state.doc;
  for (let ln = 1; ln <= doc.lines; ln++) {
    const line = doc.line(ln);
    const trimmed = line.text.trim();
    let headingText: string | null = null;
    if (/^#{1,6}\s+/.test(trimmed)) {
      headingText = trimmed;
    } else if (
      ln < doc.lines &&
      trimmed.length > 0 &&
      /^(=+|-+)\s*$/.test(doc.line(ln + 1).text.trim())
    ) {
      headingText = trimmed;
    }
    if (headingText && slugifyHeading(headingText) === target) {
      view.dispatch({
        effects: EditorView.scrollIntoView(line.from, {
          y: "start",
          yMargin: 24,
        }),
      });
      return true;
    }
  }
  return false;
}

export function openMarkdownHref(href: string, view: EditorView): void {
  const clean = href.trim();
  if (!clean) return;
  if (clean.startsWith("#")) {
    jumpToHeadingSlug(view, clean);
    return;
  }
  if (/^(https?:\/\/|mailto:)/i.test(clean)) {
    if (isTauriRuntime()) {
      void openInBrowser(clean).catch(() => {
        window.open(clean, "_blank", "noopener,noreferrer");
      });
    } else {
      window.open(clean, "_blank", "noopener,noreferrer");
    }
  }
}

export function resolveImageSource(rawSrc: string, baseDir?: string): string {
  const src = rawSrc.trim().replace(/^<|>$/g, "");
  if (!src) return "";
  if (/^(https?:\/\/|data:image\/|blob:|asset:)/i.test(src)) return src;
  if (!isTauriRuntime()) return src;
  if (/^file:\/\//i.test(src)) {
    const local = decodeURIComponent(src.replace(/^file:\/\/\/?/i, ""));
    return convertFileSrc(local);
  }
  if (/^[a-zA-Z]:[\\/]/.test(src) || src.startsWith("/")) {
    return convertFileSrc(src);
  }
  if (baseDir) {
    const baseParts = baseDir.replace(/\\/g, "/").replace(/\/+$/, "").split("/");
    const relParts = decodeURIComponent(src).replace(/\\/g, "/").split("/");
    const merged = [...baseParts];
    for (const part of relParts) {
      if (!part || part === ".") continue;
      if (part === "..") {
        if (merged.length > 1) merged.pop();
      } else {
        merged.push(part);
      }
    }
    return convertFileSrc(merged.join("/"));
  }
  return src;
}

/**
 * Safely renders inline Markdown formatting into a DOM container without innerHTML.
 */
export function renderInlineMarkdownToDom(
  text: string,
  container: HTMLElement,
  view: EditorView
): void {
  const tokenRegex =
    /(`[^`]+`|\[([^\]]+)\]\(([^)\s]+(?:\s+"[^"]*")?)\)|<(https?:\/\/[^>]+)>|<kbd>([^<]+)<\/kbd>|<sub>([^<]+)<\/sub>|<sup>([^<]+)<\/sup>|\*\*\*([^*]+)\*\*\*|\*\*([^*]+)\*\*|__([^_]+)__|\*([^*]+)\*|_([^_]+)_|~~([^~]+)~~|==([^=]+)==|\\([\\`*_{}[\]()#+\-.!|]))/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      container.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
    }

    const full = match[0];
    if (full.startsWith("`")) {
      const code = document.createElement("code");
      code.className = "cm-md-inline-code";
      code.textContent = full.slice(1, -1);
      container.appendChild(code);
    } else if (match[2] !== undefined && match[3] !== undefined) {
      const href = match[3].split(/\s+/)[0];
      const a = document.createElement("a");
      a.className = "cm-md-link";
      a.dataset.mdHref = href;
      a.title = href.startsWith("#") ? `Jump to ${href}` : `${href} (Click to open)`;
      renderInlineMarkdownToDom(match[2], a, view);
      a.addEventListener("mousedown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        openMarkdownHref(href, view);
      });
      container.appendChild(a);
    } else if (match[4] !== undefined) {
      const href = match[4];
      const a = document.createElement("a");
      a.className = "cm-md-link";
      a.dataset.mdHref = href;
      a.textContent = href;
      a.title = `${href} (Click to open)`;
      a.addEventListener("mousedown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        openMarkdownHref(href, view);
      });
      container.appendChild(a);
    } else if (match[5] !== undefined) {
      const kbd = document.createElement("kbd");
      kbd.className = "cm-md-kbd";
      kbd.textContent = match[5];
      container.appendChild(kbd);
    } else if (match[6] !== undefined) {
      const sub = document.createElement("sub");
      sub.className = "cm-md-sub";
      sub.textContent = match[6];
      container.appendChild(sub);
    } else if (match[7] !== undefined) {
      const sup = document.createElement("sup");
      sup.className = "cm-md-sup";
      sup.textContent = match[7];
      container.appendChild(sup);
    } else if (match[8] !== undefined) {
      const strong = document.createElement("strong");
      strong.className = "cm-md-bold cm-md-italic";
      renderInlineMarkdownToDom(match[8], strong, view);
      container.appendChild(strong);
    } else if (match[9] !== undefined || match[10] !== undefined) {
      const strong = document.createElement("strong");
      strong.className = "cm-md-bold";
      renderInlineMarkdownToDom(match[9] ?? match[10], strong, view);
      container.appendChild(strong);
    } else if (match[11] !== undefined || match[12] !== undefined) {
      const em = document.createElement("em");
      em.className = "cm-md-italic";
      renderInlineMarkdownToDom(match[11] ?? match[12], em, view);
      container.appendChild(em);
    } else if (match[13] !== undefined) {
      const del = document.createElement("del");
      del.className = "cm-md-strike";
      renderInlineMarkdownToDom(match[13], del, view);
      container.appendChild(del);
    } else if (match[14] !== undefined) {
      const mark = document.createElement("mark");
      mark.className = "cm-md-highlight";
      renderInlineMarkdownToDom(match[14], mark, view);
      container.appendChild(mark);
    } else if (match[15] !== undefined) {
      container.appendChild(document.createTextNode(match[15]));
    }

    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    container.appendChild(document.createTextNode(text.slice(lastIndex)));
  }
}
