import { Eye, FilePenLine, Globe, Play } from "lucide-react";
import type { Dictionary } from "../../i18n";
import { resolvePluginIcon } from "../../pluginIcons";
import type {
  AtervesModule,
  ModuleInspectorAction,
  WorkspaceItem,
} from "../../types";

interface ItemActionsSectionProps {
  item: WorkspaceItem;
  t: Dictionary;
  editingMeta: boolean;
  inspectorActions: Array<{
    module: AtervesModule;
    action: ModuleInspectorAction;
  }>;
  onOpenInEditor: (item: WorkspaceItem) => void;
  onOpenInBrowser: (path: string) => void;
  onRunInspectorAction?: (
    action: ModuleInspectorAction,
    item: WorkspaceItem
  ) => void;
}

export function ItemActionsSection({
  item,
  t,
  editingMeta,
  inspectorActions,
  onOpenInEditor,
  onOpenInBrowser,
  onRunInspectorAction,
}: ItemActionsSectionProps) {
  if (editingMeta) return null;

  const lowerExt = item.ext.toLowerCase();

  return (
    <>
      {/* Text / Code Quick Open in Aterves Editor (+ Browser for HTML) */}
      {(item.category === "code" || item.category === "text") && (
        <div className="space-y-2">
          <button
            onClick={() => onOpenInEditor(item)}
            className="aterves-btn aterves-btn-primary w-full h-8 px-3 flex items-center justify-between text-[11.5px] font-normal cursor-pointer"
            style={{
              backgroundColor: "var(--ink-primary)",
              color: "var(--bg-canvas)",
            }}
          >
            <span className="flex items-center gap-2">
              {lowerExt === "docx" || lowerExt === "pdf" ? (
                <>
                  <Eye className="w-3.5 h-3.5 stroke-[1.4]" />
                  View in Aterves
                </>
              ) : (
                <>
                  <FilePenLine className="w-3.5 h-3.5 stroke-[1.4]" />
                  {t.ctxEditInAterves}
                </>
              )}
            </span>
            <span className="font-mono-tech text-[9.5px] opacity-70">
              ENTER
            </span>
          </button>

          {(lowerExt === "html" || lowerExt === "htm") && (
            <button
              onClick={() => onOpenInBrowser(item.path)}
              className="aterves-btn aterves-btn-outline w-full h-8 px-3 border flex items-center justify-between text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{
                borderColor: "var(--rule-strong)",
                color: "var(--ink-primary)",
              }}
            >
              <span className="flex items-center gap-2">
                <Globe className="w-3.5 h-3.5 stroke-[1.3]" />
                {t.ctxOpenInBrowser}
              </span>
            </button>
          )}
        </div>
      )}

      {/* Item Primary & Plugin-Contributed Actions */}
      {(item.category === "video" ||
        item.category === "image" ||
        inspectorActions.length > 0) && (
        <div className="space-y-2">
          {item.category === "video" && (
            <button
              onClick={() => onOpenInEditor(item)}
              className="aterves-btn aterves-btn-primary w-full h-8 px-3 flex items-center justify-between text-[11.5px] font-normal cursor-pointer"
              style={{
                backgroundColor: "var(--ink-primary)",
                color: "var(--bg-canvas)",
              }}
            >
              <span className="flex items-center gap-2">
                <Play className="w-3.5 h-3.5 stroke-[1.4]" />
                {t.ctxPlayInAterves}
              </span>
              <span className="font-mono-tech text-[9.5px] opacity-70">
                ENTER
              </span>
            </button>
          )}

          {item.category === "image" && (
            <button
              onClick={() => onOpenInEditor(item)}
              className="aterves-btn aterves-btn-primary w-full h-8 px-3 flex items-center justify-between text-[11.5px] font-normal cursor-pointer"
              style={{
                backgroundColor: "var(--ink-primary)",
                color: "var(--bg-canvas)",
              }}
            >
              <span className="flex items-center gap-2">
                <FilePenLine className="w-3.5 h-3.5 stroke-[1.4]" />
                {t.ctxEditInAterves}
              </span>
              <span className="font-mono-tech text-[9.5px] opacity-70">
                ENTER
              </span>
            </button>
          )}

          {inspectorActions.map(({ module, action }) => {
            const Icon = resolvePluginIcon(action.icon);
            const label =
              (action.labelKey && typeof t[action.labelKey] === "string"
                ? (t[action.labelKey] as string)
                : undefined) || action.label;
            return (
              <button
                key={`${module.id}:${action.id}`}
                type="button"
                onClick={() => onRunInspectorAction?.(action, item)}
                className={
                  action.accent
                    ? "aterves-btn aterves-btn-accent w-full h-8 px-3 flex items-center justify-between text-[11.5px] font-normal cursor-pointer"
                    : "aterves-btn aterves-btn-outline w-full h-8 px-3 border flex items-center justify-between text-[11.5px] font-light hover:bg-[var(--bg-hover)] cursor-pointer"
                }
                style={
                  action.accent
                    ? {
                        backgroundColor: "var(--accent)",
                        color: "var(--accent-ink)",
                      }
                    : {
                        borderColor: "var(--rule-strong)",
                        color: "var(--ink-primary)",
                      }
                }
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Icon
                    className="w-3.5 h-3.5 stroke-[1.35] shrink-0"
                    style={
                      action.accent ? undefined : { color: "var(--accent)" }
                    }
                  />
                  <span className="truncate">{label}</span>
                </span>
                {action.badge && (
                  <span className="font-mono-tech text-[9.5px] opacity-80 shrink-0">
                    {action.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}
