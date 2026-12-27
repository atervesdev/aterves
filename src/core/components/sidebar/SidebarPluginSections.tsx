import type { RefObject } from "react";
import { createPortal } from "react-dom";
import {
  Boxes,
  ChevronRight,
  Layers,
  Lock,
  LockOpen,
  ShieldCheck,
} from "lucide-react";
import type { Dictionary } from "../../i18n";
import { resolvePluginIcon } from "../../pluginIcons";
import type { AtervesModule } from "../../types";
import type { CategoryId, SidebarCategory, SidebarNavItem } from "./types";

export function buildSidebarPluginSections({
  modules,
  t,
  activePluginId,
  onOpenPlugin,
  pluginCounts,
  vaultUnlocked,
  vpnConnected,
}: {
  modules: readonly AtervesModule[];
  t: Dictionary;
  activePluginId?: string | null;
  onOpenPlugin?: (pluginId: string) => void;
  pluginCounts?: Record<string, number>;
  vaultUnlocked: boolean;
  vpnConnected: boolean;
}): { coreItems: SidebarNavItem[]; categories: SidebarCategory[] } {
  const enabledPlugins = modules.filter(
    (m) => m.enabled && m.sidebar && m.renderPane
  );

  const toSidebarItem = (p: AtervesModule): SidebarNavItem => {
    const labelKey = p.sidebar?.labelKey;
    const localized = labelKey ? t[labelKey] : undefined;
    let label =
      (typeof localized === "string" ? localized : undefined) ||
      p.sidebar?.label ||
      p.name;
    let icon = resolvePluginIcon(p.sidebar?.icon);
    let count = pluginCounts?.[p.id] ?? 0;

    if (p.id === "vault") {
      icon = vaultUnlocked ? LockOpen : Lock;
      count = vaultUnlocked ? count : 0;
    } else if (p.id === "vpn") {
      icon = vpnConnected ? ShieldCheck : icon;
      count = vpnConnected ? 1 : 0;
      if (vpnConnected) label = `${label} · ON`;
    }

    return {
      key: p.id,
      active: activePluginId === p.id,
      count,
      label,
      onClick: () => onOpenPlugin?.(p.id),
      icon,
    };
  };

  const coreItems: SidebarNavItem[] = enabledPlugins
    .filter((p) => p.sidebar?.section === "pillars")
    .sort((a, b) => (a.sidebar?.order ?? 999) - (b.sidebar?.order ?? 999))
    .map(toSidebarItem);

  const allCategories: SidebarCategory[] = [
    {
      id: "organize",
      label: t.sidebarOrganize,
      jpLabel: "整理",
      icon: Layers,
      items: enabledPlugins
        .filter((p) => p.sidebar?.section === "workspace")
        .sort((a, b) => (a.sidebar?.order ?? 999) - (b.sidebar?.order ?? 999))
        .map(toSidebarItem),
    },
    {
      id: "tools",
      label: t.sidebarTools,
      jpLabel: "道具",
      icon: Boxes,
      items: enabledPlugins
        .filter(
          (p) =>
            p.sidebar &&
            p.sidebar.section !== "workspace" &&
            p.sidebar.section !== "pillars"
        )
        .sort((a, b) => (a.sidebar?.order ?? 999) - (b.sidebar?.order ?? 999))
        .map(toSidebarItem),
    },
  ];

  return {
    coreItems,
    categories: allCategories.filter((cat) => cat.items.length > 0),
  };
}

interface CorePillarsSectionProps {
  t: Dictionary;
  bilingual: boolean;
  coreItems: SidebarNavItem[];
  collapsed: boolean;
  isVaultDrop: boolean;
}

export function CorePillarsSection({
  t,
  bilingual,
  coreItems,
  collapsed,
  isVaultDrop,
}: CorePillarsSectionProps) {
  return (
    <div
      className="pt-2.5 border-t space-y-0.5"
      style={{ borderColor: "var(--rule)" }}
    >
      <div className="px-2 pb-1 flex items-center justify-between gap-2">
        <div className="flex items-baseline gap-1.5 min-w-0">
          <span
            className="font-mono-tech text-[9.5px] uppercase tracking-[0.16em]"
            style={{ color: "var(--ink-faint)" }}
          >
            {t.sidebarCore}
          </span>
          {bilingual && t.sidebarCore !== "主要" && (
            <span
              className="font-jp-display text-[9px] font-extralight tracking-[0.12em] truncate"
              style={{ color: "var(--ink-faint)", opacity: 0.75 }}
            >
              主要
            </span>
          )}
        </div>
      </div>

      {coreItems.map((item) => {
        const Icon = item.icon;
        const isVaultTarget = item.key === "vault" && isVaultDrop;
        return (
          <button
            key={item.key}
            type="button"
            data-drop-kind={
              !collapsed && item.key === "vault" ? "vault" : undefined
            }
            onClick={item.onClick}
            className="w-full px-2.5 h-8 rounded-[2px] flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
            style={{
              backgroundColor: isVaultTarget
                ? "var(--accent-soft)"
                : item.active
                ? "var(--bg-active)"
                : "transparent",
              color: isVaultTarget
                ? "var(--accent)"
                : item.active
                ? "var(--ink-primary)"
                : "var(--ink-muted)",
              outline: isVaultTarget ? "1px solid var(--accent)" : "none",
            }}
          >
            <span className="flex items-center gap-2 min-w-0">
              <Icon
                className="w-3.5 h-3.5 stroke-[1.25] shrink-0"
                style={{ color: "var(--accent)" }}
              />
              <span
                className="aterves-control text-[11.5px] truncate"
                style={{ fontWeight: item.active ? 500 : 300 }}
              >
                {item.label}
              </span>
            </span>

            {item.count > 0 && (
              <span
                className="font-mono-tech text-[10px] shrink-0"
                style={{ color: "var(--ink-faint)" }}
              >
                {String(item.count).padStart(2, "0")}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

interface PluginCategoriesSectionProps {
  categories: SidebarCategory[];
  openCategories: Record<CategoryId, boolean>;
  bilingual: boolean;
  onToggleCategory: (id: CategoryId) => void;
}

export function PluginCategoriesSection({
  categories,
  openCategories,
  bilingual,
  onToggleCategory,
}: PluginCategoriesSectionProps) {
  return (
    <div
      className="pt-2 border-t space-y-1"
      style={{ borderColor: "var(--rule)" }}
    >
      {categories.map((category) => {
        const isOpen = openCategories[category.id];
        const hasActive = category.items.some((i) => i.active);
        const showJp = bilingual && category.label !== category.jpLabel;

        return (
          <div key={category.id}>
            <button
              type="button"
              onClick={() => onToggleCategory(category.id)}
              aria-expanded={isOpen}
              className="w-full px-1.5 h-7 rounded-[2px] flex items-center justify-between gap-1.5 text-left hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
              style={{
                color:
                  hasActive && !isOpen
                    ? "var(--ink-primary)"
                    : "var(--ink-muted)",
              }}
            >
              <span className="flex items-center gap-1.5 min-w-0">
                <ChevronRight
                  className="w-2.5 h-2.5 stroke-[1.4] shrink-0 transition-transform duration-150"
                  style={{
                    color:
                      hasActive && !isOpen
                        ? "var(--accent)"
                        : "var(--ink-faint)",
                    transform: isOpen ? "rotate(90deg)" : "rotate(0deg)",
                  }}
                />
                <span className="font-mono-tech text-[9.5px] uppercase tracking-[0.16em] truncate">
                  {category.label}
                </span>
                {showJp && (
                  <span
                    className="font-jp-display text-[9px] font-extralight tracking-[0.12em] shrink-0"
                    style={{ color: "var(--ink-faint)", opacity: 0.75 }}
                  >
                    {category.jpLabel}
                  </span>
                )}
              </span>

              <span className="flex items-center gap-1.5 shrink-0 pr-0.5">
                {hasActive && !isOpen && (
                  <span
                    className="w-1.5 h-1.5 rounded-full"
                    style={{ backgroundColor: "var(--accent)" }}
                  />
                )}
                <span
                  className="font-mono-tech text-[9.5px]"
                  style={{ color: "var(--ink-faint)" }}
                >
                  {String(category.items.length).padStart(2, "0")}
                </span>
              </span>
            </button>

            {isOpen && (
              <div
                className="mt-0.5 ml-[10px] pl-1.5 border-l space-y-0.5"
                style={{ borderColor: "var(--rule)" }}
              >
                {category.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={item.onClick}
                      className="w-full px-2 h-7 rounded-[2px] flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
                      style={{
                        backgroundColor: item.active
                          ? "var(--bg-active)"
                          : "transparent",
                        color: item.active
                          ? "var(--ink-primary)"
                          : "var(--ink-muted)",
                      }}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Icon
                          className="w-3.5 h-3.5 stroke-[1.25] shrink-0"
                          style={{
                            color: item.active
                              ? "var(--accent)"
                              : "var(--ink-faint)",
                          }}
                        />
                        <span
                          className="aterves-control text-[11.5px] truncate"
                          style={{ fontWeight: item.active ? 500 : 300 }}
                        >
                          {item.label}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

interface CollapsedRailFlyoutProps {
  flyoutRef: RefObject<HTMLDivElement | null>;
  category: SidebarCategory;
  top: number;
  bilingual: boolean;
  onClose: () => void;
}

export function CollapsedRailFlyout({
  flyoutRef,
  category,
  top,
  bilingual,
  onClose,
}: CollapsedRailFlyoutProps) {
  return createPortal(
    <div
      ref={flyoutRef}
      role="menu"
      className="aterves-modal fixed z-50 min-w-[184px] py-1.5 border backdrop-blur-xl select-none"
      style={{
        left: 52,
        top,
        backgroundColor: "var(--bg-glass)",
        borderColor: "var(--rule-strong)",
        boxShadow: "0 10px 28px rgba(0,0,0,0.22)",
      }}
    >
      <div
        className="px-2.5 pb-1.5 mb-1 border-b flex items-baseline justify-between gap-2"
        style={{ borderColor: "var(--rule)" }}
      >
        <span
          className="font-mono-tech text-[9.5px] uppercase tracking-[0.16em]"
          style={{ color: "var(--ink-muted)" }}
        >
          {category.label}
        </span>
        {bilingual && category.label !== category.jpLabel && (
          <span
            className="font-jp-display text-[9px] font-extralight tracking-[0.12em]"
            style={{ color: "var(--ink-faint)" }}
          >
            {category.jpLabel}
          </span>
        )}
      </div>

      <div className="px-1 space-y-0.5">
        {category.items.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.key}
              type="button"
              role="menuitem"
              onClick={() => {
                onClose();
                item.onClick();
              }}
              className="w-full px-2 h-7 rounded-[2px] flex items-center gap-2 text-left hover:bg-[var(--bg-hover)] transition-colors duration-100 cursor-pointer"
              style={{
                backgroundColor: item.active
                  ? "var(--bg-active)"
                  : "transparent",
                color: item.active
                  ? "var(--ink-primary)"
                  : "var(--ink-secondary)",
              }}
            >
              <Icon
                className="w-3.5 h-3.5 stroke-[1.25] shrink-0"
                style={{
                  color: item.active ? "var(--accent)" : "var(--ink-faint)",
                }}
              />
              <span
                className="aterves-control text-[11.5px] truncate"
                style={{ fontWeight: item.active ? 500 : 300 }}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>,
    document.body
  );
}
