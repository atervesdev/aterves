import { isValidElement, memo, useState, type ComponentProps, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";
import { Check, Copy } from "lucide-react";
import { openInBrowser } from "../explorer/api";
import { isTauriRuntime } from "../../core/ipc";

function extractTextFromChildren(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(extractTextFromChildren).join("");
  }
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return extractTextFromChildren(node.props.children);
  }
  return "";
}

function CodeBlock({
  className,
  children,
}: {
  className?: string;
  children?: ReactNode;
}) {
  const [copied, setCopied] = useState(false);
  const langMatch = /language-([^\s]+)/.exec(className || "");
  const lang = langMatch ? langMatch[1] : "text";
  const rawText = extractTextFromChildren(children).replace(/\n$/, "");

  const handleCopy = () => {
    void navigator.clipboard?.writeText(rawText);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  };

  return (
    <div
      className="my-3 border rounded-[2px] overflow-hidden"
      style={{
        borderColor: "var(--rule-strong)",
        backgroundColor: "var(--bg-surface)",
      }}
    >
      <div
        className="h-7 px-3 border-b flex items-center justify-between select-none"
        style={{
          borderColor: "var(--rule)",
          backgroundColor: "var(--bg-elevated)",
        }}
      >
        <span
          className="font-mono-tech text-[9.5px] uppercase tracking-[0.14em]"
          style={{ color: "var(--ink-muted)" }}
        >
          {lang}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="h-5 px-1.5 rounded-[2px] flex items-center gap-1 font-mono-tech text-[9.5px] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
          style={{ color: copied ? "var(--accent)" : "var(--ink-muted)" }}
        >
          {copied ? (
            <Check className="w-2.5 h-2.5 stroke-[1.5]" />
          ) : (
            <Copy className="w-2.5 h-2.5 stroke-[1.3]" />
          )}
          <span>{copied ? "COPIED" : "COPY"}</span>
        </button>
      </div>
      <pre className="p-3.5 overflow-x-auto m-0 font-mono-tech text-[12px] leading-[1.6] select-text">
        <code className={className}>{children}</code>
      </pre>
    </div>
  );
}

interface MarkdownMessageProps {
  content: string;
  streaming?: boolean;
}

const REMARK_PLUGINS = [remarkGfm];
const REHYPE_PLUGINS_HIGHLIGHT = [
  [rehypeHighlight, { detect: true, ignoreMissing: true }] as [
    typeof rehypeHighlight,
    { detect: boolean; ignoreMissing: boolean },
  ],
];

const MARKDOWN_COMPONENTS: ComponentProps<typeof ReactMarkdown>["components"] = {
  pre({ children }) {
    if (isValidElement<{ className?: string; children?: ReactNode }>(children)) {
      return (
        <CodeBlock className={children.props.className}>
          {children.props.children}
        </CodeBlock>
      );
    }
    return <CodeBlock>{children}</CodeBlock>;
  },
  code({ className, children, ...rest }) {
    const isBlock = Boolean(className && /language-|hljs/.test(className));
    if (isBlock) {
      return (
        <code className={className} {...rest}>
          {children}
        </code>
      );
    }
    return (
      <code
        className="font-mono-tech text-[0.88em] px-1.5 py-[1px] rounded-[2px] border"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--rule)",
          color: "var(--ink-primary)",
        }}
        {...rest}
      >
        {children}
      </code>
    );
  },
  a({ href, children, ...rest }) {
    return (
      <a
        href={href}
        onClick={(e) => {
          if (!href) return;
          if (isTauriRuntime() && /^https?:\/\//i.test(href)) {
            e.preventDefault();
            void openInBrowser(href).catch(console.error);
          }
        }}
        target="_blank"
        rel="noreferrer"
        className="underline underline-offset-[3px] decoration-1 hover:opacity-80"
        style={{ color: "var(--accent)" }}
        {...rest}
      >
        {children}
      </a>
    );
  },
  table({ children }) {
    return (
      <div className="my-3 overflow-x-auto border rounded-[2px]" style={{ borderColor: "var(--rule-strong)" }}>
        <table className="w-full border-collapse text-[12px]">{children}</table>
      </div>
    );
  },
  thead({ children }) {
    return (
      <thead style={{ backgroundColor: "var(--bg-surface)" }}>
        {children}
      </thead>
    );
  },
  th({ children }) {
    return (
      <th
        className="px-3 py-1.5 text-left font-normal border-b font-mono-tech text-[10.5px] uppercase tracking-[0.08em]"
        style={{
          borderColor: "var(--rule-strong)",
          color: "var(--ink-secondary)",
        }}
      >
        {children}
      </th>
    );
  },
  td({ children }) {
    return (
      <td
        className="px-3 py-1.5 border-b font-light align-top"
        style={{
          borderColor: "var(--rule)",
          color: "var(--ink-primary)",
        }}
      >
        {children}
      </td>
    );
  },
  blockquote({ children }) {
    return (
      <blockquote
        className="my-3 pl-3.5 py-0.5 border-l-2 italic"
        style={{
          borderColor: "var(--accent)",
          color: "var(--ink-secondary)",
        }}
      >
        {children}
      </blockquote>
    );
  },
  hr() {
    return (
      <hr
        className="my-4 border-0 border-t"
        style={{ borderColor: "var(--rule-strong)" }}
      />
    );
  },
};

export const MarkdownMessage = memo(function MarkdownMessage({
  content,
  streaming,
}: MarkdownMessageProps) {
  return (
    <div className="atelier-markdown select-text break-words">
      <ReactMarkdown
        remarkPlugins={REMARK_PLUGINS}
        rehypePlugins={streaming ? undefined : REHYPE_PLUGINS_HIGHLIGHT}
        components={MARKDOWN_COMPONENTS}
      >
        {content}
      </ReactMarkdown>
      {streaming && (
        <span
          className="inline-block w-1.5 h-3.5 ml-0.5 align-middle animate-pulse"
          style={{ backgroundColor: "var(--accent)" }}
        />
      )}
    </div>
  );
});
