import { ArrowRight, ArrowUpRight, Check } from "lucide-react";
import type { Locale } from "../../i18n";
import { Input } from "../../ui";
import {
  BUILTIN_ONBOARDING_PLUGINS,
  OnboardingChoice,
  type AfterFinishAction,
} from "./OnboardingPrimitives";

interface ReadyChoiceStepProps {
  locale: Locale;
  bilingual: boolean;
  onConfigureNow: () => void;
  onConfigureLater: () => void;
}

export function ReadyChoiceStep({
  locale,
  bilingual,
  onConfigureNow,
  onConfigureLater,
}: ReadyChoiceStepProps) {
  return (
    <div className="w-full max-w-[520px]">
      <h1
        className="aterves-display aterves-masthead-title text-[34px] leading-[1.18] mb-3"
        style={{ color: "var(--ink-primary)" }}
      >
        {locale === "ja"
          ? "ワークスペースの準備が整いました。"
          : "Your workspace is ready."}
      </h1>

      {bilingual && (
        <p
          className="font-jp-display text-[13px] font-extralight tracking-[0.1em] mb-5"
          style={{ color: "var(--ink-muted)" }}
        >
          {locale === "en"
            ? "今すぐ始めることも、先に表示やプラグインを設定することもできます。"
            : "Start right away, or customize appearance and plugins first."}
        </p>
      )}

      <p
        className="text-[13px] font-light leading-[1.7] max-w-[500px] mb-8"
        style={{ color: "var(--ink-secondary)" }}
      >
        {locale === "ja"
          ? "初期設定のまま使い始めるか、外観・言語・都市・通貨・プラグインを今すぐ調整できます。あとから設定画面でいつでも変更できます。"
          : "Start right away with Aterves defaults, or spend a moment customizing look & feel, language, cities, currencies, and optional plugins. Everything can be changed later in Settings."}
      </p>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onConfigureNow}
          className="aterves-btn aterves-btn-primary h-10 px-6 flex items-center gap-2 text-[11.5px] font-normal transition-opacity hover:opacity-90 cursor-pointer"
          style={{
            backgroundColor: "var(--ink-primary)",
            color: "var(--bg-canvas)",
          }}
        >
          <span>{locale === "ja" ? "今すぐ設定する" : "Configure now"}</span>
          <ArrowRight className="w-3.5 h-3.5 stroke-[1.6]" />
        </button>

        <button
          type="button"
          onClick={onConfigureLater}
          className="aterves-btn aterves-btn-outline h-10 px-5 rounded-[2px] border flex items-center gap-1.5 text-[11.5px] font-light transition-colors hover:bg-[var(--bg-hover)] cursor-pointer"
          style={{
            borderColor: "var(--rule-strong)",
            color: "var(--ink-secondary)",
          }}
        >
          <span>{locale === "ja" ? "あとで設定する" : "Configure later"}</span>
          <ArrowUpRight className="w-3.5 h-3.5 stroke-[1.35]" />
        </button>
      </div>
    </div>
  );
}

interface PluginsStepProps {
  selectedPlugins: string[];
  onTogglePlugin: (id: string) => void;
}

export function PluginsStep({
  selectedPlugins,
  onTogglePlugin,
}: PluginsStepProps) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {BUILTIN_ONBOARDING_PLUGINS.map((plugin) => {
          const selected = selectedPlugins.includes(plugin.id);
          return (
            <button
              key={plugin.id}
              type="button"
              onClick={() => onTogglePlugin(plugin.id)}
              className="group w-full p-3.5 border rounded-[2px] text-left transition-colors hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{
                borderColor: selected ? "var(--accent)" : "var(--rule-strong)",
                backgroundColor: selected
                  ? "var(--accent-soft)"
                  : "var(--bg-surface)",
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="text-[13.5px] font-light truncate"
                    style={{ color: "var(--ink-primary)" }}
                  >
                    {plugin.name}
                  </span>
                  <span
                    className="font-mono-tech text-[9px] uppercase px-1.5 py-[1px] rounded-[2px] shrink-0"
                    style={{
                      backgroundColor: "var(--bg-base)",
                      color: selected ? "var(--accent)" : "var(--ink-faint)",
                    }}
                  >
                    {plugin.tag}
                  </span>
                </div>
                <span
                  className="w-4 h-4 rounded-[2px] border flex items-center justify-center shrink-0"
                  style={{
                    borderColor: selected
                      ? "var(--accent)"
                      : "var(--rule-strong)",
                    backgroundColor: selected ? "var(--accent)" : "transparent",
                    color: "var(--accent-ink, #fff)",
                  }}
                >
                  {selected && <Check className="w-2.5 h-2.5 stroke-[2.2]" />}
                </span>
              </div>
              <div
                className="mt-1.5 text-[11px] font-light leading-snug"
                style={{ color: "var(--ink-muted)" }}
              >
                {plugin.desc}
              </div>
            </button>
          );
        })}
      </div>
      <p
        className="text-[11px] font-light"
        style={{ color: "var(--ink-faint)" }}
      >
        More plugins are available anytime in{" "}
        <span
          className="font-mono-tech text-[10px]"
          style={{ color: "var(--ink-muted)" }}
        >
          Settings → Plugins → Catalog
        </span>
        .
      </p>
    </div>
  );
}

interface LibraryStepProps {
  libraryFolder: string;
  onChange: (value: string) => void;
}

export function LibraryStep({ libraryFolder, onChange }: LibraryStepProps) {
  return (
    <Input
      autoFocus
      value={libraryFolder}
      onChange={(e) => onChange(e.target.value)}
      placeholder="New Library folder name"
      className="h-10 bg-surface"
    />
  );
}

interface FinishStepProps {
  hasVault: boolean;
  afterFinish: AfterFinishAction;
  onChangeAfterFinish: (action: AfterFinishAction) => void;
}

export function FinishStep({
  hasVault,
  afterFinish,
  onChangeAfterFinish,
}: FinishStepProps) {
  return (
    <div className="grid grid-cols-1 gap-2.5">
      <OnboardingChoice
        label="Open workspace"
        detail="Start using Aterves right away"
        selected={afterFinish === "none"}
        onClick={() => onChangeAfterFinish("none")}
      />
      <OnboardingChoice
        label="Browse plugin catalog"
        detail="Open Settings → Plugins to install official plugins from atervesdev/plugins"
        selected={afterFinish === "plugins"}
        onClick={() => onChangeAfterFinish("plugins")}
      />
      {hasVault && (
        <OnboardingChoice
          label="Set up Vault"
          detail="Initialize an encrypted Vault and choose its unlock method"
          selected={afterFinish === "vault"}
          onClick={() => onChangeAfterFinish("vault")}
        />
      )}
      <OnboardingChoice
        label="Set up Aterves AI"
        detail="Open AI settings to choose a provider and configure a model"
        selected={afterFinish === "ai"}
        onClick={() => onChangeAfterFinish("ai")}
      />
    </div>
  );
}
