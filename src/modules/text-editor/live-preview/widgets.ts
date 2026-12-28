import { type EditorView, WidgetType } from "@codemirror/view";
import { setFocusEffect } from "./focusState";

export class BulletWidget extends WidgetType {
  toDOM(): HTMLElement {
    const span = document.createElement("span");
    span.className = "cm-md-bullet-widget";
    span.textContent = "•";
    return span;
  }
  ignoreEvent(): boolean {
    return false;
  }
}

export class HrWidget extends WidgetType {
  toDOM(): HTMLElement {
    const span = document.createElement("span");
    span.className = "cm-md-hr-widget";
    return span;
  }
  ignoreEvent(): boolean {
    return false;
  }
}

export class CheckboxWidget extends WidgetType {
  constructor(
    readonly checked: boolean,
    readonly pos: number
  ) {
    super();
  }

  eq(other: CheckboxWidget): boolean {
    return this.checked === other.checked && this.pos === other.pos;
  }

  toDOM(view: EditorView): HTMLElement {
    const box = document.createElement("button");
    box.type = "button";
    box.className = "cm-md-checkbox-widget";
    box.dataset.checked = String(this.checked);
    box.textContent = this.checked ? "✓" : "";
    box.style.fontSize = "9px";
    box.style.lineHeight = "1";
    box.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const next = this.checked ? "[ ]" : "[x]";
      view.dispatch({
        changes: { from: this.pos, to: this.pos + 3, insert: next },
      });
    });
    return box;
  }

  ignoreEvent(): boolean {
    return true;
  }
}

export class CodeHeaderWidget extends WidgetType {
  constructor(
    readonly lang: string,
    readonly code: string,
    readonly pos: number
  ) {
    super();
  }

  eq(other: CodeHeaderWidget): boolean {
    return this.lang === other.lang && this.code === other.code && this.pos === other.pos;
  }

  toDOM(view: EditorView): HTMLElement {
    const bar = document.createElement("span");
    bar.className = "cm-md-code-header";

    const label = document.createElement("span");
    label.className = "cm-md-code-lang";
    label.textContent = this.lang ? this.lang.toUpperCase() : "CODE";
    bar.appendChild(label);

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "cm-md-code-copy-btn";
    copyBtn.textContent = "COPY";
    copyBtn.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      void navigator.clipboard?.writeText(this.code).then(() => {
        copyBtn.textContent = "COPIED ✓";
        copyBtn.dataset.copied = "true";
        window.setTimeout(() => {
          copyBtn.textContent = "COPY";
          delete copyBtn.dataset.copied;
        }, 1400);
      });
    });
    bar.appendChild(copyBtn);

    bar.addEventListener("mousedown", (e) => {
      if ((e.target as HTMLElement)?.closest("button")) return;
      e.preventDefault();
      view.dispatch({
        selection: { anchor: this.pos },
        effects: setFocusEffect.of(true),
      });
      view.focus();
    });

    return bar;
  }

  ignoreEvent(): boolean {
    return true;
  }
}

export type CalloutTone = "note" | "tip" | "important" | "warning" | "caution" | "quote";

export const CALLOUT_TONE_MAP: Record<string, { tone: CalloutTone; glyph: string }> = {
  NOTE: { tone: "note", glyph: "i" },
  INFO: { tone: "note", glyph: "i" },
  TODO: { tone: "note", glyph: "□" },
  TIP: { tone: "tip", glyph: "✦" },
  SUCCESS: { tone: "tip", glyph: "✓" },
  IMPORTANT: { tone: "important", glyph: "!" },
  WARNING: { tone: "warning", glyph: "▲" },
  CAUTION: { tone: "caution", glyph: "✕" },
  BUG: { tone: "caution", glyph: "✕" },
  EXAMPLE: { tone: "important", glyph: "◇" },
  QUOTE: { tone: "quote", glyph: "“" },
};

export class CalloutBadgeWidget extends WidgetType {
  constructor(
    readonly label: string,
    readonly tone: CalloutTone,
    readonly glyph: string
  ) {
    super();
  }

  eq(other: CalloutBadgeWidget): boolean {
    return this.label === other.label && this.tone === other.tone;
  }

  toDOM(): HTMLElement {
    const badge = document.createElement("span");
    badge.className = `cm-md-callout-badge cm-md-callout-badge-${this.tone}`;

    const icon = document.createElement("span");
    icon.className = "cm-md-callout-glyph";
    icon.textContent = this.glyph;
    badge.appendChild(icon);

    const text = document.createElement("span");
    text.textContent = this.label;
    badge.appendChild(text);
    return badge;
  }

  ignoreEvent(): boolean {
    return false;
  }
}

export class ImageWidget extends WidgetType {
  constructor(
    readonly alt: string,
    readonly resolvedSrc: string,
    readonly rawSrc: string,
    readonly pos: number
  ) {
    super();
  }

  eq(other: ImageWidget): boolean {
    return (
      this.alt === other.alt &&
      this.resolvedSrc === other.resolvedSrc &&
      this.pos === other.pos
    );
  }

  toDOM(view: EditorView): HTMLElement {
    const wrap = document.createElement("span");
    wrap.className = "cm-md-image-widget";
    wrap.title = `${this.alt || this.rawSrc} (Click to edit Markdown)`;

    const img = document.createElement("img");
    img.src = this.resolvedSrc;
    img.alt = this.alt;
    img.loading = "lazy";
    img.className = "cm-md-image-img";

    img.addEventListener("error", () => {
      wrap.innerHTML = "";
      const fallback = document.createElement("span");
      fallback.className = "cm-md-image-fallback";
      fallback.textContent = `[IMG] ${this.alt || this.rawSrc}`;
      wrap.appendChild(fallback);
    });

    wrap.appendChild(img);

    if (this.alt) {
      const cap = document.createElement("span");
      cap.className = "cm-md-image-caption";
      cap.textContent = this.alt;
      wrap.appendChild(cap);
    }

    wrap.addEventListener("mousedown", (e) => {
      e.preventDefault();
      view.dispatch({
        selection: { anchor: this.pos },
        effects: setFocusEffect.of(true),
      });
      view.focus();
    });

    return wrap;
  }

  ignoreEvent(): boolean {
    return true;
  }
}
