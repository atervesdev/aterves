import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { SettingSection } from "../SettingsPrimitives";

interface AiContextManifestSectionProps {
  aiContextPreview: string;
}

export function AiContextManifestSection({
  aiContextPreview,
}: AiContextManifestSectionProps) {
  const [copiedContext, setCopiedContext] = useState(false);

  const handleCopyContext = () => {
    void navigator.clipboard?.writeText(aiContextPreview);
    setCopiedContext(true);
    window.setTimeout(() => setCopiedContext(false), 1500);
  };

  return (
    <SettingSection
      title="AI Plugins Context Manifest"
      description={`Compact module summary injected when AI module context is enabled (~${Math.ceil(
        aiContextPreview.length / 4
      )} tokens).`}
      action={
        <button
          type="button"
          onClick={handleCopyContext}
          className="h-7 px-2.5 border flex items-center gap-1.5 text-[11px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
          style={{
            borderRadius: "var(--ui-radius, 2px)",
            borderColor: "var(--rule-strong)",
            backgroundColor: "var(--bg-surface)",
            color: copiedContext ? "var(--accent)" : "var(--ink-secondary)",
          }}
        >
          {copiedContext ? (
            <Check className="w-3 h-3 stroke-[1.6]" />
          ) : (
            <Copy className="w-3 h-3 stroke-[1.35]" />
          )}
          <span>{copiedContext ? "Copied" : "Copy"}</span>
        </button>
      }
      padded
    >
      <pre
        className="m-0 max-h-[300px] overflow-y-auto p-3 border font-mono-tech text-[10.5px] leading-relaxed whitespace-pre-wrap break-words select-text"
        style={{
          borderRadius: "var(--ui-radius, 2px)",
          borderColor: "var(--rule)",
          backgroundColor: "var(--bg-canvas)",
          color: "var(--ink-secondary)",
        }}
      >
        {aiContextPreview}
      </pre>
    </SettingSection>
  );
}
