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
      className="my-3.5 border rounded-lg overflow-hidden"
      style={{
        borderColor: "var(--chat-border, var(--rule-strong))",
        backgroundColor: "var(--chat-code-bg, var(--bg-surface))",
      }}
    >
      <div
        className="h-8 px-3.5 border-b flex items-center justify-between select-none"
        style={{
          borderColor: "var(--chat-border, var(--rule))",
          backgroundColor: "var(--chat-code-header, var(--bg-elevated))",
        }}
      >
        <span
          className="font-mono-tech text-[11px] font-medium"
          style={{ color: "var(--chat-ink-muted, var(--ink-muted))" }}
        >
          {lang}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="h-6 px-2 rounded-md flex items-center gap-1.5 text-[11px] font-medium hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
          style={{ color: copied ? "var(--accent)" : "var(--chat-ink-secondary, var(--ink-secondary))" }}
        >
          {copied ? (
            <Check className="w-3 h-3 stroke-[2]" />
          ) : (
            <Copy className="w-3 h-3 stroke-[1.75]" />
          )}
          <span>{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>
      <pre className="p-4 overflow-x-auto m-0 font-mono-tech text-[12.5px] leading-[1.65] select-text">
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
        className="font-mono-tech text-[0.87em] px-1.5 py-[1.5px] rounded-md border"
        style={{
          backgroundColor: "var(--chat-code-bg, var(--bg-surface))",
          borderColor: "var(--chat-border, var(--rule))",
          color: "var(--chat-ink, var(--ink-primary))",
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
        className="underline underline-offset-[3px] decoration-1 font-medium hover:opacity-80"
        style={{ color: "var(--accent)" }}
        {...rest}
      >
        {children}
      </a>
    );
  },
  table({ children }) {
    return (
      <div
        className="my-4 overflow-x-auto border rounded-lg"
        style={{ borderColor: "var(--chat-border, var(--rule-strong))" }}
      >
        <table className="w-full border-collapse text-[12.5px] leading-[1.55]">{children}</table>
      </div>
    );
  },
  thead({ children }) {
    return (
      <thead style={{ backgroundColor: "var(--chat-code-header, var(--bg-surface))" }}>
        {children}
      </thead>
    );
  },
  th({ children }) {
    return (
      <th
        className="px-3.5 py-2.5 text-left font-semibold border-b text-[12px]"
        style={{
          borderColor: "var(--chat-border-strong, var(--rule-strong))",
          color: "var(--chat-ink, var(--ink-primary))",
        }}
      >
        {children}
      </th>
    );
  },
  td({ children }) {
    return (
      <td
        className="px-3.5 py-2.5 border-b font-normal align-top"
        style={{
          borderColor: "var(--chat-border, var(--rule))",
          color: "var(--chat-ink, var(--ink-primary))",
        }}
      >
        {children}
      </td>
    );
  },
  blockquote({ children }) {
    return (
      <blockquote
        className="my-3.5 pl-4 pr-3.5 py-2.5 border-l-[3px] rounded-r-lg"
        style={{
          borderColor: "var(--accent)",
          backgroundColor: "var(--chat-blockquote-bg, var(--bg-surface))",
          color: "var(--chat-ink-secondary, var(--ink-secondary))",
        }}
      >
        {children}
      </blockquote>
    );
  },
  hr() {
    return (
      <hr
        className="my-5 border-0 border-t"
        style={{ borderColor: "var(--chat-border, var(--rule-strong))" }}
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
          className="inline-block w-[3px] h-[1.1em] ml-1 rounded-full align-middle animate-pulse"
          style={{ backgroundColor: "var(--accent)" }}
        />
      )}
    </div>
  );
});
