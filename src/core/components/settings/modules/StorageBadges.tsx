import type { PluginDataUsageDto } from "../../../pluginLoader";

interface StorageBadgesProps {
  usage: PluginDataUsageDto;
}

export function StorageBadges({ usage }: StorageBadgesProps) {
  return (
    <>
      {usage.hasDb && (
        <span
          className="font-mono-tech text-[9px] px-1 py-[0.5px] border"
          style={{
            borderRadius: "var(--ui-radius, 2px)",
            borderColor: "var(--rule)",
            color: "var(--ink-faint)",
          }}
        >
          SQLite
        </span>
      )}
      {usage.hasStateJson && (
        <span
          className="font-mono-tech text-[9px] px-1 py-[0.5px] border"
          style={{
            borderRadius: "var(--ui-radius, 2px)",
            borderColor: "var(--rule)",
            color: "var(--ink-faint)",
          }}
        >
          JSON
        </span>
      )}
      {usage.hasFiles && (
        <span
          className="font-mono-tech text-[9px] px-1 py-[0.5px] border"
          style={{
            borderRadius: "var(--ui-radius, 2px)",
            borderColor: "var(--rule)",
            color: "var(--ink-faint)",
          }}
        >
          Files
        </span>
      )}
      {usage.kvEntries > 0 && (
        <span
          className="font-mono-tech text-[9px] px-1 py-[0.5px] border"
          style={{
            borderRadius: "var(--ui-radius, 2px)",
            borderColor: "var(--rule)",
            color: "var(--ink-faint)",
          }}
        >
          KV ({usage.kvEntries})
        </span>
      )}
    </>
  );
}
