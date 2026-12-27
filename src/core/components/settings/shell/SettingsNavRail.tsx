import { ArrowLeft, ArrowUpRight, Compass, Search, X } from "lucide-react";
import type { Dictionary, Locale } from "../../../i18n";
import { getSubLabel } from "../../../i18n";
import { ZineKanjiStamp } from "../../ZineArt";
import {
  SETTINGS_PAGES,
  type SettingsPageId,
  type SettingsSearchEntry,
} from "./settingsNavigation";

interface SettingsNavRailProps {
  t: Dictionary;
  locale: Locale;
  bilingual: boolean;
  activePage: SettingsPageId;
  searchQuery: string;
  searchResults: SettingsSearchEntry[];
  updateReady: boolean;
  currentVersion: string;
  onSelectPage: (page: SettingsPageId) => void;
  onSearchQueryChange: (query: string) => void;
  onJumpToSearchResult: (entry: SettingsSearchEntry) => void;
  onBack: () => void;
  onOpenOnboarding: () => void;
}

export function SettingsNavRail({
  t,
  locale,
  bilingual,
  activePage,
  searchQuery,
  searchResults,
  updateReady,
  currentVersion,
  onSelectPage,
  onSearchQueryChange,
  onJumpToSearchResult,
  onBack,
  onOpenOnboarding,
}: SettingsNavRailProps) {
  const titleSub = getSubLabel("settingsTitle", locale, bilingual);

  return (
    <aside
      className="w-[196px] max-md:w-[164px] shrink-0 border-r flex flex-col overflow-hidden select-none transition-[width] duration-150"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--rule)",
      }}
    >
      {/* 46px Top Back Header matching app rhythm */}
      <div
        className="h-[46px] shrink-0 px-3 border-b flex items-center"
        style={{ borderColor: "var(--rule)" }}
      >
        <button
          type="button"
          onClick={onBack}
          className="w-full h-8 px-2 flex items-center gap-2 text-[12px] font-light rounded-[var(--ui-radius,2px)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
          style={{ color: "var(--ink-secondary)" }}
        >
          <ArrowLeft className="w-3.5 h-3.5 stroke-[1.35]" />
          <span>{t.settingsBack}</span>
        </button>
      </div>

      {/* Section Title + Quick Settings Search */}
      <div className="px-3 pt-3.5 pb-2 space-y-2.5 shrink-0">
        <div className="px-1 flex items-center gap-2">
          <span
            className="text-[10px] tracking-[0.2em] uppercase"
            style={{ color: "var(--ink-muted)" }}
          >
            {t.settingsTitle}
          </span>
          {bilingual && <ZineKanjiStamp kanji="設" label={titleSub} />}
        </div>

        <div className="relative">
          <Search
            className="w-3.5 h-3.5 stroke-[1.35] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
            style={{ color: "var(--ink-faint)" }}
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape" && searchQuery) {
                e.stopPropagation();
                onSearchQueryChange("");
              } else if (e.key === "Enter" && searchResults.length > 0) {
                e.preventDefault();
                onJumpToSearchResult(searchResults[0]);
              }
            }}
            placeholder={locale === "ja" ? "設定を検索…" : "Find a setting…"}
            className="w-full h-7 pl-8 pr-7 border text-[11.5px] font-light outline-none transition-colors placeholder:text-[var(--ink-faint)]"
            style={{
              borderColor: searchQuery ? "var(--rule-strong)" : "var(--rule)",
              backgroundColor: "var(--bg-canvas)",
              color: "var(--ink-primary)",
              borderRadius: "var(--ui-radius, 2px)",
            }}
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="Clear settings search"
              onClick={() => onSearchQueryChange("")}
              className="w-5 h-5 absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center justify-center rounded-[2px] hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{ color: "var(--ink-faint)" }}
            >
              <X className="w-3 h-3 stroke-[1.5]" />
            </button>
          )}
        </div>
      </div>

      {/* Page Links or Quick Search Results */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-1 space-y-0.5">
        {searchQuery.trim() ? (
          searchResults.length > 0 ? (
            <div className="space-y-0.5">
              {searchResults.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => onJumpToSearchResult(entry)}
                  className="w-full px-2.5 py-2 rounded-[var(--ui-radius,2px)] text-left hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                >
                  <div
                    className="text-[12px] font-normal truncate"
                    style={{ color: "var(--ink-primary)" }}
                  >
                    {locale === "ja" ? entry.labelJa : entry.labelEn}
                  </div>
                  <div
                    className="text-[10px] font-light truncate mt-0.5"
                    style={{ color: "var(--ink-faint)" }}
                  >
                    {locale === "ja" ? entry.pathJa : entry.pathEn}
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <div
              className="px-3 py-6 text-center text-[11px] font-light"
              style={{ color: "var(--ink-faint)" }}
            >
              {locale === "ja"
                ? "一致する設定がありません"
                : "No matching settings"}
            </div>
          )
        ) : (
          SETTINGS_PAGES.map((page) => {
            const active = page.id === activePage;
            const Icon = page.icon;
            const primary = locale === "ja" ? page.labelJa : page.labelEn;
            const secondary = bilingual
              ? locale === "ja"
                ? page.labelEn
                : page.labelJa
              : null;

            return (
              <button
                key={page.id}
                type="button"
                onClick={() => onSelectPage(page.id)}
                className="relative w-full px-2.5 py-2 rounded-[var(--ui-radius,2px)] flex items-center gap-2.5 text-left hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                style={{
                  backgroundColor: active ? "var(--bg-active)" : "transparent",
                  color: active ? "var(--ink-primary)" : "var(--ink-muted)",
                }}
              >
                {active && (
                  <span
                    className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-full"
                    style={{ backgroundColor: "var(--accent)" }}
                  />
                )}
                <Icon
                  className="w-3.5 h-3.5 stroke-[1.35] shrink-0"
                  style={{
                    color: active ? "var(--accent)" : "var(--ink-faint)",
                  }}
                />
                <div className="min-w-0 flex-1">
                  <div
                    className="text-[12px] truncate"
                    style={{ fontWeight: active ? 450 : 350 }}
                  >
                    {primary}
                  </div>
                  {secondary && (
                    <div
                      className="font-jp-display text-[9.5px] tracking-[0.1em] font-extralight truncate"
                      style={{ color: "var(--ink-faint)" }}
                    >
                      {secondary}
                    </div>
                  )}
                </div>
                <span
                  className="font-mono-tech text-[9px] shrink-0 opacity-60"
                  style={{
                    color: active ? "var(--accent)" : "var(--ink-faint)",
                  }}
                >
                  {page.index}
                </span>
              </button>
            );
          })
        )}
      </nav>

      {/* Onboarding Screen Navigation */}
      <div
        className="px-2.5 py-2 border-t shrink-0"
        style={{ borderColor: "var(--rule)" }}
      >
        <button
          type="button"
          onClick={onOpenOnboarding}
          className="w-full px-2.5 py-2 rounded-[var(--ui-radius,2px)] flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
          style={{ color: "var(--ink-muted)" }}
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <Compass
              className="w-3.5 h-3.5 stroke-[1.35] shrink-0"
              style={{ color: "var(--accent)" }}
            />
            <span className="min-w-0">
              <span
                className="block text-[12px] font-light truncate"
                style={{ color: "var(--ink-secondary)" }}
              >
                {locale === "ja" ? "導入画面" : "Onboarding"}
              </span>
              {bilingual && (
                <span
                  className="block font-jp-display text-[9.5px] tracking-[0.1em] font-extralight truncate"
                  style={{ color: "var(--ink-faint)" }}
                >
                  {locale === "ja" ? "Onboarding" : "導入画面"}
                </span>
              )}
            </span>
          </span>
          <ArrowUpRight
            className="w-3.5 h-3.5 stroke-[1.3] shrink-0"
            style={{ color: "var(--ink-faint)" }}
          />
        </button>
      </div>

      {/* Bottom Colophon Footnote */}
      <div
        className="px-4 py-2.5 border-t font-mono-tech text-[9.5px] flex items-center justify-between"
        style={{ borderColor: "var(--rule)", color: "var(--ink-faint)" }}
      >
        <span>ATERVES</span>
        <span className="inline-flex items-center gap-1.5">
          {updateReady && (
            <span
              className="w-1.5 h-1.5 rounded-full"
              style={{ backgroundColor: "var(--accent)" }}
              title="Update ready to install"
            />
          )}
          <span>v{currentVersion}</span>
        </span>
      </div>
    </aside>
  );
}
