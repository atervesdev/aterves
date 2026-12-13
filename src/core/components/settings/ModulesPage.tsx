import { getModules } from "../../registry";

interface ModulesPageProps {
  bilingual: boolean;
}

export function ModulesPage({ bilingual }: ModulesPageProps) {
  const modules = getModules();

  return (
    <div className="space-y-4">
      <p className="text-[12px] font-light" style={{ color: "var(--ink-muted)" }}>
        Registered feature modules loaded by Atelier Core ({modules.length} active).
      </p>

      <div
        className="border rounded-[2px] divide-y"
        style={{
          borderColor: "var(--rule)",
          backgroundColor: "var(--bg-surface)",
        }}
      >
        {modules.map((mod) => {
          const capabilities: string[] = [];
          if (mod.contextActions && mod.contextActions.length > 0) {
            capabilities.push(`${mod.contextActions.length} ctx`);
          }
          if (mod.renderEditor) capabilities.push("editor");
          if (mod.renderModal) capabilities.push("modal");
          if (mod.onKeyDown) capabilities.push("shortcut");

          return (
            <div
              key={mod.id}
              className="px-4 py-3 flex items-center justify-between gap-4"
              style={{ borderColor: "var(--rule)" }}
            >
              <div className="flex items-baseline gap-3 min-w-0">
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
          );
        })}
      </div>
    </div>
  );
}
