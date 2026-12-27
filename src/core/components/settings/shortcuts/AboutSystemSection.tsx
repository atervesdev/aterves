import { Fragment, useSyncExternalStore } from "react";
import { getUpdaterState, subscribeUpdater } from "../../../updater";
import { SettingRow, SettingSection } from "../SettingsPrimitives";
import { SoftwareUpdatesSection } from "./SoftwareUpdatesSection";

const SYSTEM_DETAILS = [
  {
    label: "Architecture",
    description: "Thin core shell with toggleable & external plugins",
    value: "Modular Core",
  },
  {
    label: "Runtime",
    description: "Desktop shell and frontend interface stack",
    value: "Tauri v2 · React 19 · Vite",
  },
  {
    label: "Local Storage",
    description:
      "Metadata, tags, notes, and preferences live inside .aterves\\",
    value: "SQLite Ledger",
  },
  {
    label: "Watched Directories",
    description:
      "Aterves never writes hidden sidecar files into your folders",
    value: "Zero Pollution",
  },
] as const;

export function AboutSystemSection() {
  const updater = useSyncExternalStore(subscribeUpdater, getUpdaterState);
  const currentVersion = updater.status.currentVersion;

  return (
    <div className="space-y-5">
      <SettingSection padded>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-baseline gap-2.5">
              <span
                className="aterves-title text-[16px]"
                style={{ color: "var(--ink-primary)" }}
              >
                Aterves
              </span>
              <span
                className="font-mono-tech text-[11px]"
                style={{ color: "var(--accent)" }}
              >
                v{currentVersion}
              </span>
            </div>
            <p
              className="text-[12px] font-light max-w-[540px] leading-relaxed"
              style={{ color: "var(--ink-muted)" }}
            >
              Small Core, Tiny Modules — a calm, local-first desktop workspace
              combining file organization, media tools, notes, and studio
              utilities without polluting watched folders.
            </p>
          </div>
          <span
            className="font-mono-tech text-[10px] px-2.5 py-1 border"
            style={{
              borderRadius: "var(--ui-radius, 2px)",
              borderColor: "var(--rule)",
              backgroundColor: "var(--bg-canvas)",
              color: "var(--ink-secondary)",
            }}
          >
            Apache-2.0
          </span>
        </div>
      </SettingSection>

      <SoftwareUpdatesSection />

      <SettingSection title="System Details">
        {SYSTEM_DETAILS.map((item) => (
          <Fragment key={item.label}>
            <SettingRow
              label={item.label}
              description={item.description}
              control={
                <span
                  className="font-mono-tech text-[11px]"
                  style={{ color: "var(--ink-secondary)" }}
                >
                  {item.value}
                </span>
              }
            />
          </Fragment>
        ))}
      </SettingSection>
    </div>
  );
}
