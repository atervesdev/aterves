import { EditorView } from "@codemirror/view";
import type { Extension } from "@codemirror/state";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags as t } from "@lezer/highlight";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { languages } from "@codemirror/language-data";
import { python } from "@codemirror/lang-python";
import { html } from "@codemirror/lang-html";
import { css } from "@codemirror/lang-css";
import { javascript } from "@codemirror/lang-javascript";
import { json } from "@codemirror/lang-json";
import { rust } from "@codemirror/lang-rust";
import { sql } from "@codemirror/lang-sql";
import { xml } from "@codemirror/lang-xml";
import { yaml } from "@codemirror/lang-yaml";

const atervesHighlightStyle = HighlightStyle.define([
  { tag: [t.keyword, t.controlKeyword, t.operatorKeyword, t.moduleKeyword], color: "var(--syn-keyword)" },
  { tag: [t.tagName, t.angleBracket], color: "var(--syn-keyword)" },
  { tag: [t.string, t.special(t.string), t.regexp], color: "var(--syn-string)" },
  { tag: [t.number, t.bool, t.null, t.atom], color: "var(--syn-number)" },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.propertyName, t.attributeName], color: "var(--syn-func)" },
  { tag: [t.typeName, t.className, t.namespace, t.definition(t.typeName)], color: "var(--syn-type)" },
  { tag: [t.comment, t.lineComment, t.blockComment, t.docComment], color: "var(--syn-comment)", fontStyle: "italic" },
  { tag: [t.operator, t.punctuation], color: "var(--ink-muted)" },
  { tag: [t.heading], color: "var(--ink-primary)", fontWeight: "400" },
  { tag: [t.strong], fontWeight: "500" },
  { tag: [t.emphasis], fontStyle: "italic" },
  { tag: [t.link, t.url], color: "var(--accent)" },
  { tag: [t.meta, t.processingInstruction], color: "var(--ink-muted)" },
]);

export function createAtervesTheme(isMarkdownLive: boolean): Extension {
  const baseTheme = EditorView.theme({
    "&": {
      height: "100%",
      backgroundColor: "var(--bg-canvas)",
      color: "var(--ink-primary)",
      fontSize: isMarkdownLive
        ? "calc(14px * var(--font-scale, 1.12))"
        : "calc(13px * var(--font-scale, 1.12))",
      fontFamily: isMarkdownLive ? "var(--font-sans)" : "var(--font-mono)",
      fontWeight: "300",
    },
    "&.cm-focused": {
      outline: "none",
    },
    ".cm-scroller": {
      overflow: "auto",
      fontFamily: "inherit",
      lineHeight: isMarkdownLive ? "1.8" : "1.7",
    },
    ".cm-content": {
      padding: isMarkdownLive ? "28px 36px 80px 36px" : "16px 20px 64px 12px",
      caretColor: "var(--accent)",
      maxWidth: isMarkdownLive ? "760px" : "none",
      margin: isMarkdownLive ? "0 auto" : "0",
    },
    ".cm-cursor, .cm-dropCursor": {
      borderLeftColor: "var(--accent)",
      borderLeftWidth: "1.5px",
    },
    ".cm-selectionBackground, ::selection": {
      backgroundColor: "var(--accent-soft) !important",
    },
    "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground": {
      backgroundColor: "var(--accent-soft)",
    },
    ".cm-activeLine": {
      backgroundColor: isMarkdownLive ? "transparent" : "var(--bg-hover)",
    },
    ".cm-placeholder": {
      color: "var(--ink-faint)",
      fontStyle: isMarkdownLive ? "italic" : "normal",
      pointerEvents: "none",
    },
    ".cm-gutters": {
      backgroundColor: "var(--bg-canvas)",
      color: "var(--ink-faint)",
      borderRight: "1px solid var(--rule)",
      paddingRight: "6px",
      fontFamily: "var(--font-mono)",
      fontSize: "calc(11.5px * var(--font-scale, 1.12))",
      userSelect: "none",
    },
    ".cm-activeLineGutter": {
      backgroundColor: "transparent",
      color: "var(--ink-secondary)",
    },
    ".cm-lineNumbers .cm-gutterElement": {
      minWidth: "40px",
      paddingLeft: "10px",
      paddingRight: "8px",
    },
    ".cm-matchingBracket": {
      backgroundColor: "var(--accent-soft)",
      outline: "1px solid var(--accent)",
    },
    /* Search panel (Ctrl+F) styled in Aterves flat minimalism */
    ".cm-panels": {
      backgroundColor: "var(--bg-surface)",
      color: "var(--ink-primary)",
      borderColor: "var(--rule)",
    },
    ".cm-panels.cm-panels-top": {
      borderBottom: "1px solid var(--rule)",
    },
    ".cm-panels.cm-panels-bottom": {
      borderTop: "1px solid var(--rule)",
    },
    ".cm-search": {
      padding: "6px 12px",
      fontSize: "12px",
      fontFamily: "var(--font-sans)",
      display: "flex",
      flexWrap: "wrap",
      alignItems: "center",
      gap: "6px",
    },
    ".cm-textfield": {
      backgroundColor: "var(--bg-elevated)",
      color: "var(--ink-primary)",
      border: "1px solid var(--rule-strong)",
      borderRadius: "2px",
      padding: "3px 8px",
      fontSize: "12px",
      fontWeight: "300",
      outline: "none",
    },
    ".cm-button": {
      backgroundImage: "none",
      backgroundColor: "var(--bg-elevated)",
      color: "var(--ink-primary)",
      border: "1px solid var(--rule-strong)",
      borderRadius: "2px",
      padding: "3px 8px",
      fontSize: "11px",
      cursor: "pointer",
    },
    ".cm-button:hover": {
      backgroundColor: "var(--bg-hover)",
    },
    ".cm-search label": {
      fontSize: "11px",
      color: "var(--ink-muted)",
      display: "inline-flex",
      alignItems: "center",
      gap: "4px",
    },
    ".cm-searchMatch": {
      backgroundColor: "var(--accent-soft)",
      borderRadius: "2px",
    },
    ".cm-searchMatch.cm-searchMatch-selected": {
      backgroundColor: "var(--accent)",
      color: "var(--accent-ink)",
      borderRadius: "2px",
    },
  });

  return [baseTheme, syntaxHighlighting(atervesHighlightStyle)];
}

export function getLanguageExtension(ext: string): Extension[] {
  const lower = ext.toLowerCase();
  switch (lower) {
    case "md":
    case "markdown":
      return [markdown({ base: markdownLanguage, codeLanguages: languages })];
    case "py":
      return [python()];
    case "html":
    case "htm":
      return [html()];
    case "css":
    case "scss":
      return [css()];
    case "js":
      return [javascript()];
    case "jsx":
      return [javascript({ jsx: true })];
    case "ts":
      return [javascript({ typescript: true })];
    case "tsx":
      return [javascript({ jsx: true, typescript: true })];
    case "json":
      return [json()];
    case "rs":
      return [rust()];
    case "sql":
      return [sql()];
    case "xml":
    case "svg":
      return [xml()];
    case "yaml":
    case "yml":
      return [yaml()];
    default:
      return [];
  }
}

export function getLanguageLabel(ext: string): string {
  const map: Record<string, string> = {
    py: "Python",
    ts: "TypeScript",
    tsx: "TypeScript JSX",
    js: "JavaScript",
    jsx: "JavaScript JSX",
    html: "HTML",
    css: "CSS",
    scss: "SCSS",
    json: "JSON",
    rs: "Rust",
    md: "Markdown",
    markdown: "Markdown",
    txt: "Plain Text",
    toml: "TOML",
    yaml: "YAML",
    yml: "YAML",
    sh: "Shell",
    sql: "SQL",
    xml: "XML",
    svg: "SVG",
  };
  return map[ext.toLowerCase()] ?? ext.toUpperCase();
}
