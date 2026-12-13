import { useState } from "react";
import { Check, ChevronDown, ChevronRight, Copy, Sparkles } from "lucide-react";
import { buildAtelierModulesContext, getModules } from "../../registry";
import type { AtelierModule, ModuleCategory } from "../../types";

interface ModulesPageProps {
  bilingual: boolean;
}

const CATEGORY_GROUPS: {
  id: ModuleCategory;
  label: string;
  jpLabel: string;
}[] = [
  { id: "workspace", label: "CORE WORKSPACE", jpLabel: "基本領域" },
  { id: "editors", label: "EDITORS & MEDIA", jpLabel: "編集・変換" },
  { id: "studio", label: "STUDIO TOOLS", jpLabel: "制作道具" },
];

export function ModulesPage({ bilingual }: ModulesPageProps) {
  const modules = getModules();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [copiedContext, setCopiedContext] = useState(false);

  const aiContextPreview = buildAtelierModulesContext();

  const grouped: {
    id: ModuleCategory;
    label: string;
    jpLabel: string;
    items: AtelierModule[];
  }[] = CATEGORY_GROUPS.map((g) => ({
    ...g,
    items: modules.filter((m) => (m.category ?? "workspace") === g.id),
  })).filter((g) => g.items.length > 0);

  const handleCopyContext = () => {
    void navigator.clipboard?.writeText(aiContextPreview);
    setCopiedContext(true);
    window.setTimeout(() => setCopiedContext(false), 1500);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-baseline justify-between gap-4">
        <p className="text-[12px] font-light" style={{ color: "var(--ink-muted)" }}>
          Registered feature modules loaded by Atelier Core ({modules.length} active). Click any module to inspect its docs and AI context.
        </p>
      </div>

      {grouped.map((group) => (
        <section key={group.id} className="space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-baseline gap-2">
              <span
                className="font-mono-tech text-[10px] uppercase tracking-[0.16em]"
                style={{ color: "var(--ink-muted)" }}
              >
                {group.label}
              </span>
              {bilingual && (
                <span
                  className="font-jp-display text-[9.5px] tracking-[0.12em] font-extralight"
                  style={{ color: "var(--ink-faint)" }}
                >
                  {group.jpLabel}
                </span>
              )}
            </div>
            <span
              className="font-mono-tech text-[9.5px]"
              style={{ color: "var(--ink-faint)" }}
            >
              {String(group.items.length).padStart(2, "0")} MODULES
            </span>
          </div>

          <div
            className="border rounded-[2px] divide-y"
            style={{
              borderColor: "var(--rule)",
              backgroundColor: "var(--bg-surface)",
            }}
          >
            {group.items.map((mod) => {
              const isExpanded = expandedId === mod.id;
              const capabilities: string[] = [];
              if (mod.contextActions && mod.contextActions.length > 0) {
                capabilities.push(`${mod.contextActions.length} ctx`);
              }
              if (mod.renderEditor) capabilities.push("editor");
              if (mod.renderModal) capabilities.push("modal");
              if (mod.onKeyDown) capabilities.push("shortcut");

              return (
                <div key={mod.id} style={{ borderColor: "var(--rule)" }}>
                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : mod.id)}
                    className="w-full px-4 py-3 text-left hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-4">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {isExpanded ? (
                          <ChevronDown
                            className="w-3 h-3 stroke-[1.35] shrink-0"
                            style={{ color: "var(--ink-faint)" }}
                          />
                        ) : (
                          <ChevronRight
                            className="w-3 h-3 stroke-[1.35] shrink-0"
                            style={{ color: "var(--ink-faint)" }}
                          />
                        )}
                        <span
                          className="font-mono-tech text-[10px] shrink-0"
                          style={{ color: "var(--accent)" }}
                        >
                          {mod.code}
                        </span>
                        <span
                          className="text-[13px] font-normal truncate"
                          style={{ color: "var(--ink-primary)" }}
                        >
                          {mod.name}
                        </span>
                        {bilingual && mod.jpName && (
                          <span
                            className="text-[11px] font-extralight truncate"
                            style={{ color: "var(--ink-faint)" }}
                          >
                            {mod.jpName}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {capabilities.map((cap) => (
                          <span
                            key={cap}
                            className="font-mono-tech text-[9.5px] px-1.5 py-[1px] rounded-[2px] border"
                            style={{
                              borderColor: "var(--rule)",
                              color: "var(--ink-muted)",
                            }}
                          >
                            {cap}
                          </span>
                        ))}
                        <span
                          className="font-mono-tech text-[9.5px] px-1.5 py-[1px] rounded-[2px]"
                          style={{
                            backgroundColor: mod.enabled
                              ? "var(--bg-active)"
                              : "transparent",
                            color: mod.enabled
                              ? "var(--ink-secondary)"
                              : "var(--ink-faint)",
                          }}
                        >
                          {mod.enabled ? "ON" : "OFF"}
                        </span>
                      </div>
                    </div>

                    {mod.docs?.summary && (
                      <p
                        className="mt-1 pl-[22px] text-[11.5px] font-light leading-relaxed"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        {mod.docs.summary}
                      </p>
                    )}
                  </button>

                  {isExpanded && mod.docs && (
                    <div
                      className="px-4 pb-3.5 pt-2.5 border-t space-y-3"
                      style={{
                        borderColor: "var(--rule)",
                        backgroundColor: "var(--bg-elevated)",
                      }}
                    >
                      {mod.docs.capabilities.length > 0 && (
                        <div className="space-y-1">
                          <div
                            className="font-mono-tech text-[9px] uppercase tracking-[0.14em]"
                            style={{ color: "var(--ink-faint)" }}
                          >
                            CAPABILITIES
                          </div>
                          <ul className="space-y-1 pl-3.5 list-disc">
                            {mod.docs.capabilities.map((cap, idx) => (
                              <li
                                key={idx}
                                className="text-[11.5px] font-light"
                                style={{ color: "var(--ink-secondary)" }}
                              >
                                {cap}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {mod.docs.shortcuts && mod.docs.shortcuts.length > 0 && (
                        <div className="flex items-center flex-wrap gap-1.5">
                          <span
                            className="font-mono-tech text-[9px] uppercase tracking-[0.14em] mr-1"
                            style={{ color: "var(--ink-faint)" }}
                          >
                            SHORTCUTS
                          </span>
                          {mod.docs.shortcuts.map((sc) => (
                            <span
                              key={sc}
                              className="font-mono-tech text-[9.5px] px-1.5 py-0.5 rounded-[2px] border"
                              style={{
                                borderColor: "var(--rule-strong)",
                                backgroundColor: "var(--bg-surface)",
                                color: "var(--ink-secondary)",
                              }}
                            >
                              {sc}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="space-y-1">
                        <div
                          className="font-mono-tech text-[9px] uppercase tracking-[0.14em]"
                          style={{ color: "var(--ink-faint)" }}
                        >
                          AI CONTEXT SNIPPET
                        </div>
                        <div
                          className="p-2 rounded-[2px] border font-mono-tech text-[10.5px] leading-relaxed select-text"
                          style={{
                            borderColor: "var(--rule)",
                            backgroundColor: "var(--bg-surface)",
                            color: "var(--ink-secondary)",
                          }}
                        >
                          {mod.docs.aiContext}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      ))}

      {/* Combined AI Context Preview */}
      <section
        className="border rounded-[2px] overflow-hidden"
        style={{
          borderColor: "var(--rule)",
          backgroundColor: "var(--bg-surface)",
        }}
      >
        <div className="px-4 py-3 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setPreviewOpen((v) => !v)}
            className="flex items-center gap-2 text-left cursor-pointer"
          >
            {previewOpen ? (
              <ChevronDown
                className="w-3 h-3 stroke-[1.35]"
                style={{ color: "var(--ink-muted)" }}
              />
            ) : (
              <ChevronRight
                className="w-3 h-3 stroke-[1.35]"
                style={{ color: "var(--ink-muted)" }}
              />
            )}
            <Sparkles
              className="w-3.5 h-3.5 stroke-[1.35]"
              style={{ color: "var(--accent)" }}
            />
            <span
              className="font-mono-tech text-[10.5px] uppercase tracking-[0.14em]"
              style={{ color: "var(--ink-primary)" }}
            >
              AI MODULES CONTEXT MANIFEST
            </span>
            <span
              className="font-mono-tech text-[9.5px]"
              style={{ color: "var(--ink-faint)" }}
            >
              ~{Math.ceil(aiContextPreview.length / 4)} TOKENS
            </span>
          </button>

          <button
            type="button"
            onClick={handleCopyContext}
            className="h-6 px-2 rounded-[2px] border flex items-center gap-1 font-mono-tech text-[9.5px] hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{
              borderColor: "var(--rule-strong)",
              color: copiedContext ? "var(--accent)" : "var(--ink-muted)",
            }}
          >
            {copiedContext ? (
              <Check className="w-2.5 h-2.5 stroke-[1.5]" />
            ) : (
              <Copy className="w-2.5 h-2.5 stroke-[1.3]" />
            )}
            <span>{copiedContext ? "COPIED" : "COPY"}</span>
          </button>
        </div>

        {previewOpen && (
          <pre
            className="px-4 py-3 border-t m-0 font-mono-tech text-[10.5px] leading-relaxed whitespace-pre-wrap break-words select-text"
            style={{
              borderColor: "var(--rule)",
              backgroundColor: "var(--bg-elevated)",
              color: "var(--ink-secondary)",
            }}
          >
            {aiContextPreview}
          </pre>
        )}
      </section>
    </div>
  );
}
