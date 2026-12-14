import type { AtelierModule } from "../../core/types";
import { TasksPane } from "./TasksPane";

export const tasksModule: AtelierModule = {
  id: "tasks",
  code: "MOD.24",
  name: "Tasks / Kanban",
  jpName: "課題",
  category: "studio",
  order: 21,
  enabled: true,
  docs: {
    summary: "Per-workspace Kanban board and task list with optional TODO.md sync and Home Today strip.",
    capabilities: [
      "3-column Kanban board (To Do / In Progress / Done) and compact list view",
      "Priorities, due dates, tags, and workspace vs global scope",
      "Bidirectional TODO.md export and import in the workspace root",
    ],
    aiContext: "MOD.24 Tasks/Kanban manages workspace tasks with priorities, due dates, and TODO.md sync.",
  },
  quickActions: [
    {
      id: "open-tasks",
      moduleId: "tasks",
      label: "Tasks / Kanban",
      description: "Open workspace task board & TODO.md sync",
      icon: "tasks",
      order: 65,
    },
  ],
  onQuickAction: (action, ctx) => {
    if (action.id === "open-tasks") {
      ctx.openTasks();
    }
  },
};

export { TasksPane };
