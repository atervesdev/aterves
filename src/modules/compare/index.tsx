import type { AtervesModule } from "../../core/types";
import { ComparePane } from "./ComparePane";
import { setCompareItems, setCompareSlot } from "./store";

export const compareModule: AtervesModule = {
  id: "compare",
  code: "PLG.22",
  name: "Compare / Diff",
  jpName: "差分比較",
  category: "editors",
  order: 12,
  enabled: true,
  tab: {
    title: "Compare / Diff",
    jpTitle: "差分比較",
    titleKey: "compareTitle",
    icon: "git-compare",
    singleton: true,
  },
  sidebar: {
    section: "tools",
    label: "Compare",
    jpLabel: "差分比較",
    labelKey: "compareTitle",
    icon: "git-compare",
    order: 30,
  },
  renderPane: ({ ctx }) => <ComparePane t={ctx.t} items={ctx.items} />,
  docs: {
    summary: "Side-by-side text/code diff and interactive before/after image comparison.",
    capabilities: [
      "Split and unified line diffs with ignore-whitespace and patch copy",
      "Interactive before/after image drag slider, side-by-side, and onion-skin blend",
      "Right-click 2 selected files in Explorer to compare immediately",
    ],
    aiContext: "PLG.22 Compare/Diff compares two text/code files (split/unified diff) or two images (before/after slider).",
  },
  contextActions: [
    {
      id: "compare-selected",
      moduleId: "compare",
      label: "Compare / Diff",
      target: "item",
      categories: ["code", "text", "image"],
      secondary: true,
      group: "media",
    },
  ],
  onAction: (action, item, ctx) => {
    if (action.id !== "compare-selected" || !item) return;
    const selected = ctx.items.filter(
      (it) => ctx.selectedIds.includes(it.id) && it.category !== "folder"
    );
    if (selected.length >= 2) {
      setCompareItems(selected[0], selected[1]);
    } else {
      setCompareSlot("left", item);
    }
    ctx.openCompare();
  },
};

export { ComparePane, setCompareItems, setCompareSlot };
